package com.bluesense.gateway

import android.content.Context
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Ağ yardımcıları.
 *
 * Android 6 (API 23) Let's Encrypt'in ISRG Root X1/X2 kök sertifikalarını tanımaz; sunucumuzun
 * sertifikası bunlara dayanır. Bu yüzden iki kökü uygulamaya gömüp sistemin güvendikleriyle
 * birlikte kullanıyoruz: önce sistem denenir, olmazsa gömülü kökler.
 */
object Net {
    @Volatile private var factory: SSLSocketFactory? = null

    fun init(ctx: Context) {
        if (factory != null) return
        try {
            val cf = CertificateFactory.getInstance("X.509")
            val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
            listOf(R.raw.isrg_root_x1, R.raw.isrg_root_x2).forEachIndexed { i, res ->
                ctx.resources.openRawResource(res).use { ks.setCertificateEntry("isrg$i", cf.generateCertificate(it)) }
            }
            val bundled = trustManager(ks)
            val system = trustManager(null)
            val combined = object : X509TrustManager {
                override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) =
                    system.checkClientTrusted(chain, authType)

                override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                    try {
                        system.checkServerTrusted(chain, authType)
                    } catch (e: CertificateException) {
                        bundled.checkServerTrusted(chain, authType)
                    }
                }

                override fun getAcceptedIssuers(): Array<X509Certificate> =
                    system.acceptedIssuers + bundled.acceptedIssuers
            }
            factory = SSLContext.getInstance("TLS").apply { init(null, arrayOf(combined), null) }.socketFactory
        } catch (_: Exception) {
            // Olmazsa sistem varsayılanı kullanılır.
        }
    }

    private fun trustManager(ks: KeyStore?): X509TrustManager {
        val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        tmf.init(ks)
        return tmf.trustManagers.first { it is X509TrustManager } as X509TrustManager
    }

    class Response(val code: Int, val body: String)

    /** İstek gönderir; 301/302/307/308 yönlendirmelerini (POST dahil) en fazla 3 kez kendisi izler. */
    fun request(url: String, method: String = "GET", body: String? = null, timeoutMs: Int = 15_000): Response {
        var target = url
        repeat(4) {
            val conn = (URL(target).openConnection() as HttpURLConnection)
            if (conn is HttpsURLConnection) factory?.let { conn.sslSocketFactory = it }
            conn.instanceFollowRedirects = false
            conn.requestMethod = method
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.setRequestProperty("User-Agent", "BlueSenseGateway")
            if (body != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            if (code in listOf(301, 302, 307, 308)) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (loc.isNullOrEmpty()) return Response(code, "")
                target = URL(URL(target), loc).toString()
                return@repeat
            }
            val stream: InputStream? = if (code in 200..399) conn.inputStream else conn.errorStream
            val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            conn.disconnect()
            return Response(code, text)
        }
        return Response(-1, "Çok fazla yönlendirme")
    }
}

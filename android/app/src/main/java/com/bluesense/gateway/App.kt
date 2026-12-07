package com.bluesense.gateway

import android.app.Application
import android.content.Context
import java.io.PrintWriter
import java.io.StringWriter

/**
 * Uygulama çökerse hatanın ayrıntısını kaydeder: bir sonraki açılışta ekranda gösterilir ve
 * tanı raporuyla sunucuya gider (uzaktan sorun giderme; telefonda geliştirici aracı gerekmez).
 */
class App : Application() {
    override fun onCreate() {
        super.onCreate()
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            try {
                val sw = StringWriter()
                e.printStackTrace(PrintWriter(sw))
                getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE).edit()
                    .putString(Prefs.LAST_CRASH, sw.toString().take(4000))
                    .putLong(Prefs.LAST_CRASH_AT, System.currentTimeMillis())
                    .commit() // süreç ölmeden diske yazılsın
            } catch (_: Throwable) {
            }
            previous?.uncaughtException(thread, e)
        }
    }
}

package com.bluesense.gateway

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Kodla kurulan sade arayüz için küçük yardımcılar (ek kütüphane yok, Android 6 uyumlu). */
object Ui {
    const val BG = 0xFFF2F5FA.toInt()
    const val CARD = 0xFFFFFFFF.toInt()
    const val TEXT = 0xFF0F172A.toInt()
    const val MUTED = 0xFF64748B.toInt()
    const val ACCENT = 0xFF0EA5E9.toInt()
    const val OK = 0xFF059669.toInt()
    const val BAD = 0xFFDC2626.toInt()
    const val WARN = 0xFFD97706.toInt()

    fun dp(c: Context, v: Int) = (v * c.resources.displayMetrics.density).toInt()

    fun rounded(color: Int, radius: Float, stroke: Int? = null, c: Context? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = radius
        if (stroke != null && c != null) setStroke(dp(c, 1), stroke)
    }

    fun card(c: Context): LinearLayout = LinearLayout(c).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(CARD, dp(c, 18).toFloat())
        val p = dp(c, 16)
        setPadding(p, p, p, p)
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(c, 12) }
        if (android.os.Build.VERSION.SDK_INT >= 21) elevation = dp(c, 1).toFloat()
    }

    fun text(c: Context, s: CharSequence, size: Float = 15f, color: Int = TEXT, bold: Boolean = false) =
        TextView(c).apply {
            text = s
            textSize = size
            setTextColor(color)
            if (bold) typeface = Typeface.DEFAULT_BOLD
        }

    fun title(c: Context, s: String) = text(c, s, 13f, MUTED, true).apply {
        isAllCaps = true
        letterSpacing = 0.08f
        setPadding(dp(c, 4), dp(c, 20), 0, 0)
    }

    fun button(c: Context, label: String, color: Int = ACCENT, onClick: () -> Unit) = Button(c).apply {
        text = label
        isAllCaps = false
        setTextColor(Color.WHITE)
        textSize = 15f
        typeface = Typeface.DEFAULT_BOLD
        background = rounded(color, dp(c, 12).toFloat())
        minHeight = dp(c, 46)
        setOnClickListener { onClick() }
    }

    fun smallButton(c: Context, label: String, onClick: () -> Unit) = Button(c).apply {
        text = label
        isAllCaps = false
        textSize = 13f
        setTextColor(ACCENT)
        background = rounded(0x1A0EA5E9, dp(c, 10).toFloat())
        minHeight = dp(c, 36)
        minimumHeight = dp(c, 36)
        setPadding(dp(c, 14), 0, dp(c, 14), 0)
        setOnClickListener { onClick() }
    }

    /** Durum satırı: ✓/✗ işareti + metin + (gerekirse) düğme. */
    fun checkRow(c: Context, ok: Boolean, label: String, detail: String?, action: View?): LinearLayout =
        LinearLayout(c).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(c, 8), 0, dp(c, 8))
            addView(text(c, if (ok) "✓" else "✗", 18f, if (ok) OK else BAD, true).apply {
                layoutParams = LinearLayout.LayoutParams(dp(c, 28), LinearLayout.LayoutParams.WRAP_CONTENT)
            })
            addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                addView(text(c, label, 15f))
                if (detail != null) addView(text(c, detail, 12.5f, MUTED))
            })
            if (action != null) addView(action)
        }

    fun ago(ts: Long): String {
        if (ts <= 0) return "hiç"
        val s = ((System.currentTimeMillis() - ts) / 1000).coerceAtLeast(0)
        return when {
            s < 60 -> "$s sn önce"
            s < 3600 -> "${s / 60} dk önce"
            s < 86400 -> "${s / 3600} sa önce"
            else -> "${s / 86400} gün önce"
        }
    }
}

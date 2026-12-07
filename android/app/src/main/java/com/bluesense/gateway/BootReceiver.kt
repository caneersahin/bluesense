package com.bluesense.gateway

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Telefon yeniden başladığında (ya da uygulama güncellendiğinde) eşleştirilmişse servisi başlatır. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val prefs = context.getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
        if (!prefs.getString(Prefs.TOKEN, "").isNullOrEmpty() && !prefs.getBoolean(Prefs.STOPPED, false)) {
            context.startService(Intent(context, ScannerService::class.java))
        }
    }
}

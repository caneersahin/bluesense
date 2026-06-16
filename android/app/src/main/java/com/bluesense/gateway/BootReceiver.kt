package com.bluesense.gateway

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Telefon yeniden başladığında, token kayıtlıysa servisi otomatik başlatır. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            val prefs = context.getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
            if (!prefs.getString(Prefs.TOKEN, "").isNullOrEmpty()) {
                context.startService(Intent(context, ScannerService::class.java))
            }
        }
    }
}

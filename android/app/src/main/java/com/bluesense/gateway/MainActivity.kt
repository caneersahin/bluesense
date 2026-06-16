package com.bluesense.gateway

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView

class MainActivity : Activity() {
    private lateinit var urlInput: EditText
    private lateinit var tokenInput: EditText
    private lateinit var statusText: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        urlInput = findViewById(R.id.urlInput)
        tokenInput = findViewById(R.id.tokenInput)
        statusText = findViewById(R.id.statusText)

        val prefs = getSharedPreferences(Prefs.NAME, Context.MODE_PRIVATE)
        urlInput.setText(prefs.getString(Prefs.URL, "https://bluesense.vercel.app"))
        tokenInput.setText(prefs.getString(Prefs.TOKEN, ""))

        findViewById<Button>(R.id.startButton).setOnClickListener {
            prefs.edit()
                .putString(Prefs.URL, urlInput.text.toString().trim())
                .putString(Prefs.TOKEN, tokenInput.text.toString().trim())
                .apply()
            ensureLocationPermission()
            startService(Intent(this, ScannerService::class.java))
            statusText.text = "Durum: calisiyor (bildirim cubuguna bak)"
        }

        findViewById<Button>(R.id.stopButton).setOnClickListener {
            stopService(Intent(this, ScannerService::class.java))
            statusText.text = "Durum: durduruldu"
        }
    }

    private fun ensureLocationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED
            ) {
                requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION), 1)
            }
        }
    }
}

package com.retailerp.retail_erp_mobile

import android.content.pm.ApplicationInfo
import android.os.Bundle
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Equivalent to !BuildConfig.DEBUG under AGP 8+ (where BuildConfig generation is off by default):
        // blocks OS task-switcher snapshots and screen capture in production/release builds while
        // preserving emulator/device screenshot debugging in debug builds.
        val isDebuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        if (!isDebuggable) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
}

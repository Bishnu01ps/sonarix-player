package com.sonarix.player

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.sonarix.core.audio.NativeAudioBridge
import com.sonarix.core.audio.SonarixPlaybackService
import com.sonarix.player.ui.console.DjConsoleScreen
import com.sonarix.player.ui.theme.SonarixTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // True immersive fullscreen landscape so status bar & nav bar never overlap deck controls
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())

        // Start foreground playback service & Oboe native low-latency engine immediately
        ContextCompat.startForegroundService(this, Intent(this, SonarixPlaybackService::class.java))
        runCatching { NativeAudioBridge.nativeStart(256) }

        setContent {
            SonarixTheme {
                DjConsoleScreen()
            }
        }
    }

    override fun onDestroy() {
        runCatching { NativeAudioBridge.nativeStop() }
        super.onDestroy()
    }
}

package com.sonarix.player.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

object SonarixColors {
    val MatteBlack = Color(0xFF0B0D10)
    val Graphite = Color(0xFF151920)
    val Panel = Color(0xFF1B212A)
    val Line = Color(0xFF27303D)
    val DeckABlue = Color(0xFF1E90FF)
    val DeckBOrange = Color(0xFFFF7A18)
    val CyanAccent = Color(0xFF00D4FF)
    val EmeraldMeter = Color(0xFF22C55E)
    val ClipRed = Color(0xFFEF4444)
    val TextPrimary = Color(0xFFF1F5F9)
    val TextMuted = Color(0xFF94A3B8)
}

private val DarkScheme = darkColorScheme(
    primary = SonarixColors.CyanAccent,
    secondary = SonarixColors.DeckABlue,
    tertiary = SonarixColors.DeckBOrange,
    background = SonarixColors.MatteBlack,
    surface = SonarixColors.Graphite,
    onPrimary = SonarixColors.MatteBlack,
    onBackground = SonarixColors.TextPrimary,
    onSurface = SonarixColors.TextPrimary
)

@Composable
fun SonarixTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = DarkScheme, content = content)
}

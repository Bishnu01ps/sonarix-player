package com.sonarix.player.ui.console

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sonarix.core.audio.NativeAudioBridge
import com.sonarix.player.ui.components.JogWheel
import com.sonarix.player.ui.components.VuMeterBar
import com.sonarix.player.ui.components.WaveformStrip
import com.sonarix.player.ui.theme.SonarixColors
import kotlin.math.sin

@Composable
fun DjConsoleScreen() {
    var deckAPlaying by remember { mutableStateOf(false) }
    var deckBPlaying by remember { mutableStateOf(false) }
    var crossfader by remember { mutableFloatStateOf(0f) }
    var gainA by remember { mutableFloatStateOf(0.85f) }
    var gainB by remember { mutableFloatStateOf(0.85f) }
    var filterA by remember { mutableFloatStateOf(0f) }
    var filterB by remember { mutableFloatStateOf(0f) }
    var liveMode by remember { mutableStateOf(false) }

    val waveA = remember { FloatArray(96) { 0.2f + 0.7f * kotlin.math.abs(sin(it * 0.28)).toFloat() } }
    val waveB = remember { FloatArray(96) { 0.25f + 0.65f * kotlin.math.abs(sin(it * 0.34 + 1.1)).toFloat() } }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SonarixColors.MatteBlack)
            .padding(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        // Top Header + Aligned Dual Waveforms
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "SONARIX  •  OFFLINE ENGINE",
                color = SonarixColors.CyanAccent,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold
            )
            Button(
                onClick = { liveMode = !liveMode },
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (liveMode) SonarixColors.DeckBOrange else SonarixColors.Panel
                )
            ) {
                Text(if (liveMode) "LIVE LOCK ON" else "LIVE MODE", fontSize = 10.sp)
            }
        }

        Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).border(1.dp, SonarixColors.Line, RoundedCornerShape(8.dp))) {
            WaveformStrip(bins = waveA, color = SonarixColors.DeckABlue, progress = 0.35f, modifier = Modifier.fillMaxWidth().height(26.dp))
            WaveformStrip(bins = waveB, color = SonarixColors.DeckBOrange, progress = 0.22f, modifier = Modifier.fillMaxWidth().height(26.dp))
        }

        // Main Landscape Layout: Deck A | Center Mixer | Deck B
        Row(modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DeckColumn(
                label = "DECK A",
                bpm = "128.0 BPM",
                keyLabel = "8A",
                accent = SonarixColors.DeckABlue,
                playing = deckAPlaying,
                onPlayToggle = {
                    deckAPlaying = !deckAPlaying
                    NativeAudioBridge.nativeSetPlaying(0, deckAPlaying)
                },
                onCue = { NativeAudioBridge.nativeJumpToCue(0, false) },
                onScratch = { v, active -> NativeAudioBridge.nativeSetScratch(0, v, active) },
                onPadTrigger = { idx -> NativeAudioBridge.nativeTriggerSamplePad(idx, 1f, false) },
                modifier = Modifier.weight(1f).fillMaxHeight()
            )

            // Center Mixer
            Column(
                modifier = Modifier
                    .width(190.dp)
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(12.dp))
                    .background(SonarixColors.Graphite)
                    .border(1.dp, SonarixColors.Line, RoundedCornerShape(12.dp))
                    .padding(10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Text("MIXER", color = SonarixColors.TextMuted, fontSize = 11.sp, fontWeight = FontWeight.Bold)

                Row(modifier = Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                    VuMeterBar(level = if (deckAPlaying) gainA * 0.85f else 0.08f, isClipping = false, modifier = Modifier.width(14.dp).fillMaxHeight())
                    VuMeterBar(level = if (deckBPlaying) gainB * 0.82f else 0.05f, isClipping = false, modifier = Modifier.width(14.dp).fillMaxHeight())
                }

                Spacer(Modifier.height(6.dp))
                Text("CH A / B GAIN", color = SonarixColors.TextMuted, fontSize = 9.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Slider(
                        value = gainA,
                        onValueChange = { gainA = it; NativeAudioBridge.nativeSetDeckGain(0, it) },
                        modifier = Modifier.weight(1f),
                        colors = SliderDefaults.colors(thumbColor = SonarixColors.DeckABlue, activeTrackColor = SonarixColors.DeckABlue)
                    )
                    Slider(
                        value = gainB,
                        onValueChange = { gainB = it; NativeAudioBridge.nativeSetDeckGain(1, it) },
                        modifier = Modifier.weight(1f),
                        colors = SliderDefaults.colors(thumbColor = SonarixColors.DeckBOrange, activeTrackColor = SonarixColors.DeckBOrange)
                    )
                }

                Text("COLOR FILTER A / B", color = SonarixColors.TextMuted, fontSize = 9.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Slider(
                        value = filterA,
                        valueRange = -1f..1f,
                        onValueChange = { filterA = it; NativeAudioBridge.nativeSetDeckFilter(0, it) },
                        modifier = Modifier.weight(1f)
                    )
                    Slider(
                        value = filterB,
                        valueRange = -1f..1f,
                        onValueChange = { filterB = it; NativeAudioBridge.nativeSetDeckFilter(1, it) },
                        modifier = Modifier.weight(1f)
                    )
                }

                Text("CROSSFADER", color = SonarixColors.CyanAccent, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                Slider(
                    value = crossfader,
                    valueRange = -1f..1f,
                    onValueChange = {
                        crossfader = it
                        NativeAudioBridge.nativeSetCrossfader(it)
                    },
                    colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = SonarixColors.CyanAccent)
                )
            }

            DeckColumn(
                label = "DECK B",
                bpm = "128.0 BPM",
                keyLabel = "9A",
                accent = SonarixColors.DeckBOrange,
                playing = deckBPlaying,
                onPlayToggle = {
                    deckBPlaying = !deckBPlaying
                    NativeAudioBridge.nativeSetPlaying(1, deckBPlaying)
                },
                onCue = { NativeAudioBridge.nativeJumpToCue(1, false) },
                onScratch = { v, active -> NativeAudioBridge.nativeSetScratch(1, v, active) },
                onPadTrigger = { idx -> NativeAudioBridge.nativeTriggerSamplePad(idx + 8, 1f, false) },
                modifier = Modifier.weight(1f).fillMaxHeight()
            )
        }
    }
}

@Composable
private fun DeckColumn(
    label: String,
    bpm: String,
    keyLabel: String,
    accent: Color,
    playing: Boolean,
    onPlayToggle: () -> Unit,
    onCue: () -> Unit,
    onScratch: (Float, Boolean) -> Unit,
    onPadTrigger: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(SonarixColors.Graphite)
            .border(1.dp, accent.copy(alpha = 0.45f), RoundedCornerShape(12.dp))
            .padding(10.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(label, color = accent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Text("$bpm  •  $keyLabel", color = SonarixColors.TextPrimary, fontSize = 11.sp)
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(vertical = 4.dp), contentAlignment = Alignment.Center) {
            JogWheel(
                accentColor = accent,
                rotationAngleDeg = if (playing) 45f else 0f,
                modifier = Modifier.fillMaxHeight(0.95f),
                onScratchDelta = onScratch
            )
        }

        // 8 Performance Pads (2x4)
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (p in 0..3) {
                    Button(
                        onClick = { onPadTrigger(p) },
                        modifier = Modifier.weight(1f).height(28.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = SonarixColors.Panel)
                    ) { Text("C${p + 1}", fontSize = 9.sp, color = accent) }
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (p in 4..7) {
                    Button(
                        onClick = { onPadTrigger(p) },
                        modifier = Modifier.weight(1f).height(28.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = SonarixColors.Panel)
                    ) { Text("P${p + 1}", fontSize = 9.sp, color = SonarixColors.TextPrimary) }
                }
            }
        }

        Spacer(Modifier.height(6.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = onCue,
                modifier = Modifier.weight(1f).height(38.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SonarixColors.Panel)
            ) { Text("CUE", fontSize = 11.sp, fontWeight = FontWeight.Bold) }
            Button(
                onClick = onPlayToggle,
                modifier = Modifier.weight(1.3f).height(38.dp),
                colors = ButtonDefaults.buttonColors(containerColor = if (playing) accent else SonarixColors.EmeraldMeter)
            ) { Text(if (playing) "PAUSE" else "PLAY", color = SonarixColors.MatteBlack, fontSize = 11.sp, fontWeight = FontWeight.Bold) }
        }
    }
}

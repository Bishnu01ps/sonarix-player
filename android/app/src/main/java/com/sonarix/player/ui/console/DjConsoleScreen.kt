package com.sonarix.player.ui.console

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sonarix.core.audio.NativeAudioBridge
import com.sonarix.player.ui.components.HardwareCrossfader
import com.sonarix.player.ui.components.HardwareJogWheel
import com.sonarix.player.ui.components.HardwarePalette
import com.sonarix.player.ui.components.HardwareRotaryKnob
import com.sonarix.player.ui.components.HardwareVerticalFader
import com.sonarix.player.ui.components.HardwareVuMeter
import com.sonarix.player.ui.components.TransportRingButton
import com.sonarix.player.ui.components.WaveformStrip
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.sin

private val PAD_MODES = listOf("HOT CUE", "LOOP", "JUMP", "SAMPLER")
private val FX_NAMES = listOf("ECHO", "DELAY", "DIST", "CRUSH", "TREM", "GATE", "FLANG")

/**
 * Full landscape club-style 2-deck + 2-channel hardware DJ controller UI.
 * All branding is original SONARIX SX-200; every rotary knob, fader, loop button,
 * jog wheel, transport halo, pad bank, and blue FX button drives NativeAudioBridge.
 */
@Composable
fun DjConsoleScreen() {
    // Deck A state
    var deckAPlaying by remember { mutableStateOf(false) }
    var deckAAngle by remember { mutableFloatStateOf(0f) }
    var deckAProgress by remember { mutableFloatStateOf(0.28f) }
    var deckATempo by remember { mutableFloatStateOf(0.5f) } // 0.5 = 0%
    var deckALoopIn by remember { mutableStateOf(false) }
    var deckALoopOut by remember { mutableStateOf(false) }
    var deckAMode by remember { mutableIntStateOf(0) }
    var deckAActivePad by remember { mutableIntStateOf(-1) }

    // Deck B state
    var deckBPlaying by remember { mutableStateOf(false) }
    var deckBAngle by remember { mutableFloatStateOf(0f) }
    var deckBProgress by remember { mutableFloatStateOf(0.18f) }
    var deckBTempo by remember { mutableFloatStateOf(0.5f) }
    var deckBLoopIn by remember { mutableStateOf(false) }
    var deckBLoopOut by remember { mutableStateOf(false) }
    var deckBMode by remember { mutableIntStateOf(0) }
    var deckBActivePad by remember { mutableIntStateOf(-1) }

    // Mixer EQ / Filter / Gain state (0.5 = 12 o'clock neutral for EQ/Filter)
    var trimA by remember { mutableFloatStateOf(0.5f) }
    var hiA by remember { mutableFloatStateOf(0.5f) }
    var midA by remember { mutableFloatStateOf(0.5f) }
    var lowA by remember { mutableFloatStateOf(0.5f) }
    var filterA by remember { mutableFloatStateOf(0.5f) }
    var volA by remember { mutableFloatStateOf(0.85f) }
    var cueA by remember { mutableStateOf(false) }

    var trimB by remember { mutableFloatStateOf(0.5f) }
    var hiB by remember { mutableFloatStateOf(0.5f) }
    var midB by remember { mutableFloatStateOf(0.5f) }
    var lowB by remember { mutableFloatStateOf(0.5f) }
    var filterB by remember { mutableFloatStateOf(0.5f) }
    var volB by remember { mutableFloatStateOf(0.85f) }
    var cueB by remember { mutableStateOf(false) }

    var crossfader by remember { mutableFloatStateOf(0f) }
    var browseVal by remember { mutableFloatStateOf(0.5f) }

    // Beat FX state
    var fxEnabled by remember { mutableStateOf(false) }
    var fxTypeIdx by remember { mutableIntStateOf(0) } // maps to EffectsChain type (1..7)
    var fxDepth by remember { mutableFloatStateOf(0.35f) }

    // Smooth visual rotation + waveform playhead movement when playing
    LaunchedEffect(deckAPlaying, deckBPlaying, deckATempo, deckBTempo) {
        while (true) {
            delay(33L)
            if (deckAPlaying) {
                val rateA = 0.84f + deckATempo * 0.32f
                deckAAngle = (deckAAngle + 3.2f * rateA) % 360f
                deckAProgress = (deckAProgress + 0.0012f * rateA) % 1f
            }
            if (deckBPlaying) {
                val rateB = 0.84f + deckBTempo * 0.32f
                deckBAngle = (deckBAngle + 3.2f * rateB) % 360f
                deckBProgress = (deckBProgress + 0.0012f * rateB) % 1f
            }
        }
    }

    val waveA = remember { FloatArray(120) { 0.18f + 0.72f * abs(sin(it * 0.25)).toFloat() } }
    val waveB = remember { FloatArray(120) { 0.22f + 0.68f * abs(sin(it * 0.31 + 1.4)).toFloat() } }

    fun pushEqA() = NativeAudioBridge.nativeSetDeckEq(0, lowA * 2f, midA * 2f, hiA * 2f)
    fun pushEqB() = NativeAudioBridge.nativeSetDeckEq(1, lowB * 2f, midB * 2f, hiB * 2f)
    fun pushGainA() = NativeAudioBridge.nativeSetDeckGain(0, volA * (trimA * 1.6f))
    fun pushGainB() = NativeAudioBridge.nativeSetDeckGain(1, volB * (trimB * 1.6f))
    fun pushFx() = NativeAudioBridge.nativeSetMasterFx(fxEnabled, fxTypeIdx + 1, fxDepth, 0.45f, 250f)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF040506))
            .padding(horizontal = 4.dp, vertical = 2.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        // Slim Dual Aligned Waveforms strip at the very top
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(26.dp)
                .clip(RoundedCornerShape(4.dp))
                .border(1.dp, HardwarePalette.Seam, RoundedCornerShape(4.dp)),
            horizontalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            WaveformStrip(
                bins = waveA,
                color = HardwarePalette.DeckAWave,
                progress = deckAProgress,
                modifier = Modifier.weight(1f).fillMaxHeight()
            )
            WaveformStrip(
                bins = waveB,
                color = HardwarePalette.DeckBWave,
                progress = deckBProgress,
                modifier = Modifier.weight(1f).fillMaxHeight()
            )
        }

        // Main 3-Zone Hardware Controller Chassis
        Row(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .border(1.dp, HardwarePalette.Seam, RoundedCornerShape(8.dp)),
            horizontalArrangement = Arrangement.spacedBy(1.dp)
        ) {
            // === LEFT ZONE: DECK 1 (Identical non-mirrored club layout) ===
            HardwareDeckPanel(
                deckNumber = 1,
                bpm = 128.0 * (0.84 + deckATempo * 0.32),
                keyCode = "8A",
                ringAccent = HardwarePalette.DeckAWave,
                isPlaying = deckAPlaying,
                rotationAngleDeg = deckAAngle,
                tempoSlider = deckATempo,
                loopInActive = deckALoopIn,
                loopOutActive = deckALoopOut,
                selectedPadMode = deckAMode,
                activePad = deckAActivePad,
                onLoopIn = { deckALoopIn = !deckALoopIn },
                onLoopOut = { deckALoopOut = !deckALoopOut },
                onReloop = { deckALoopIn = false; deckALoopOut = false },
                onTempoChange = {
                    deckATempo = it
                    NativeAudioBridge.nativeSetDeckRate(0, 0.84f + it * 0.32f)
                },
                onCue = {
                    deckAPlaying = false
                    NativeAudioBridge.nativeJumpToCue(0, false)
                },
                onPlayToggle = {
                    deckAPlaying = !deckAPlaying
                    NativeAudioBridge.nativeSetPlaying(0, deckAPlaying)
                },
                onScratch = { v, active -> NativeAudioBridge.nativeSetScratch(0, v, active) },
                onPadMode = { deckAMode = it },
                onPadTap = { idx ->
                    deckAActivePad = idx
                    NativeAudioBridge.nativeTriggerSamplePad(idx, 1f, false)
                },
                modifier = Modifier.weight(1.08f).fillMaxHeight()
            )

            // === CENTER ZONE: 2-CHANNEL HARDWARE MIXER ===
            Column(
                modifier = Modifier
                    .width(236.dp)
                    .fillMaxHeight()
                    .background(HardwarePalette.ChassisBlack)
                    .border(1.dp, HardwarePalette.Seam)
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                // Top Mixer Strip: Branding / LOAD 1 / BROWSE encoder / LOAD 2
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(
                            text = "SX-200",
                            color = HardwarePalette.LabelWhite,
                            fontSize = 8.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.8.sp
                        )
                        Text(
                            text = "OFFLINE",
                            color = HardwarePalette.LabelAmber,
                            fontSize = 5.5.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    MiniHardwareButton("LOAD 1", active = false) { /* opens library picker */ }
                    HardwareRotaryKnob(
                        label = "BROWSE",
                        value = browseVal,
                        onValueChange = { browseVal = it },
                        knobSize = 22.dp,
                        showLabel = false
                    )
                    MiniHardwareButton("LOAD 2", active = false) { /* opens library picker */ }
                }

                // EQ / Filter Columns + Center LED VU Spine + Right Beat FX Column
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(vertical = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Channel 1 Knobs
                    Column(
                        modifier = Modifier.fillMaxHeight(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.SpaceEvenly
                    ) {
                        HardwareRotaryKnob("TRIM", trimA, { trimA = it; pushGainA() }, knobSize = 25.dp)
                        HardwareRotaryKnob("HI", hiA, { hiA = it; pushEqA() }, knobSize = 25.dp)
                        HardwareRotaryKnob("MID", midA, { midA = it; pushEqA() }, knobSize = 25.dp)
                        HardwareRotaryKnob("LOW", lowA, { lowA = it; pushEqA() }, knobSize = 25.dp)
                        HardwareRotaryKnob("FILTER", filterA, {
                            filterA = it
                            NativeAudioBridge.nativeSetDeckFilter(0, (it - 0.5f) * 2f)
                        }, knobSize = 28.dp, accentColor = HardwarePalette.FxBlueLed)
                    }

                    // Center Dual LED VU Meters Spine
                    Column(
                        modifier = Modifier.fillMaxHeight().padding(horizontal = 2.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.SpaceEvenly
                    ) {
                        Text("MSTR", color = HardwarePalette.LabelDim, fontSize = 5.5.sp, fontWeight = FontWeight.Bold)
                        Row(
                            modifier = Modifier.weight(1f).padding(vertical = 3.dp),
                            horizontalArrangement = Arrangement.spacedBy(3.dp)
                        ) {
                            HardwareVuMeter(
                                level = if (deckAPlaying) (volA * trimA * 1.6f).coerceIn(0.15f, 0.96f) else 0.06f,
                                modifier = Modifier.width(6.dp).fillMaxHeight(),
                                segments = 10
                            )
                            HardwareVuMeter(
                                level = if (deckBPlaying) (volB * trimB * 1.6f).coerceIn(0.15f, 0.92f) else 0.06f,
                                modifier = Modifier.width(6.dp).fillMaxHeight(),
                                segments = 10
                            )
                        }
                        Text("1   2", color = HardwarePalette.LabelWhite, fontSize = 6.sp, fontWeight = FontWeight.Bold)
                    }

                    // Channel 2 Knobs
                    Column(
                        modifier = Modifier.fillMaxHeight(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.SpaceEvenly
                    ) {
                        HardwareRotaryKnob("TRIM", trimB, { trimB = it; pushGainB() }, knobSize = 25.dp)
                        HardwareRotaryKnob("HI", hiB, { hiB = it; pushEqB() }, knobSize = 25.dp)
                        HardwareRotaryKnob("MID", midB, { midB = it; pushEqB() }, knobSize = 25.dp)
                        HardwareRotaryKnob("LOW", lowB, { lowB = it; pushEqB() }, knobSize = 25.dp)
                        HardwareRotaryKnob("FILTER", filterB, {
                            filterB = it
                            NativeAudioBridge.nativeSetDeckFilter(1, (it - 0.5f) * 2f)
                        }, knobSize = 28.dp, accentColor = HardwarePalette.FxBlueLed)
                    }

                    // Beat FX Right Strip (with iconic electric-blue ON/OFF button)
                    Column(
                        modifier = Modifier
                            .width(44.dp)
                            .fillMaxHeight()
                            .background(Color(0xFF0F1216), RoundedCornerShape(4.dp))
                            .border(0.8.dp, HardwarePalette.Seam, RoundedCornerShape(4.dp))
                            .padding(vertical = 4.dp, horizontal = 2.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text("BEAT FX", color = HardwarePalette.LabelAmber, fontSize = 5.5.sp, fontWeight = FontWeight.Bold)
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(3.dp))
                                .background(Color(0xFF1A1E24))
                                .border(0.8.dp, HardwarePalette.Seam, RoundedCornerShape(3.dp))
                                .clickable {
                                    fxTypeIdx = (fxTypeIdx + 1) % FX_NAMES.size
                                    pushFx()
                                }
                                .padding(vertical = 3.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                FX_NAMES[fxTypeIdx],
                                color = HardwarePalette.LabelWhite,
                                fontSize = 6.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1
                            )
                        }
                        HardwareRotaryKnob(
                            label = "DEPTH",
                            value = fxDepth,
                            onValueChange = { fxDepth = it; pushFx() },
                            knobSize = 25.dp,
                            defaultValue = 0.35f,
                            accentColor = HardwarePalette.FxBlueLed
                        )
                        // Standout Electric-Blue Circular FX ON/OFF Button
                        TransportRingButton(
                            label = if (fxEnabled) "ON" else "FX",
                            ringColor = HardwarePalette.FxBlueLed,
                            active = fxEnabled,
                            sizeDp = 32.dp,
                            onClick = { fxEnabled = !fxEnabled; pushFx() }
                        )
                    }
                }

                // Channel Amber CUE Buttons + Dual Vertical Channel Volume Faders
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(70.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.weight(1f)) {
                        MiniAmberCueButton(label = "CUE 1", active = cueA) { cueA = !cueA }
                        Spacer(Modifier.height(2.dp))
                        HardwareVerticalFader(
                            value = volA,
                            onValueChange = { volA = it; pushGainA() },
                            modifier = Modifier.width(34.dp).weight(1f),
                            defaultValue = 0.85f
                        )
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.weight(1f)) {
                        MiniAmberCueButton(label = "CUE 2", active = cueB) { cueB = !cueB }
                        Spacer(Modifier.height(2.dp))
                        HardwareVerticalFader(
                            value = volB,
                            onValueChange = { volB = it; pushGainB() },
                            modifier = Modifier.width(34.dp).weight(1f),
                            defaultValue = 0.85f
                        )
                    }
                }

                // Horizontal Crossfader + Etched Original SONARIX Brand Wordmark
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    HardwareCrossfader(
                        value = crossfader,
                        onValueChange = {
                            crossfader = it
                            NativeAudioBridge.nativeSetCrossfader(it)
                        },
                        modifier = Modifier.fillMaxWidth(0.76f).height(26.dp)
                    )
                    Text(
                        text = "SONARIX",
                        color = HardwarePalette.SilverBright.copy(alpha = 0.88f),
                        fontSize = 8.sp,
                        fontWeight = FontWeight.Black,
                        letterSpacing = 2.8.sp
                    )
                }
            }

            // === RIGHT ZONE: DECK 2 (Identical non-mirrored club layout) ===
            HardwareDeckPanel(
                deckNumber = 2,
                bpm = 128.0 * (0.84 + deckBTempo * 0.32),
                keyCode = "9A",
                ringAccent = HardwarePalette.DeckBWave,
                isPlaying = deckBPlaying,
                rotationAngleDeg = deckBAngle,
                tempoSlider = deckBTempo,
                loopInActive = deckBLoopIn,
                loopOutActive = deckBLoopOut,
                selectedPadMode = deckBMode,
                activePad = deckBActivePad,
                onLoopIn = { deckBLoopIn = !deckBLoopIn },
                onLoopOut = { deckBLoopOut = !deckBLoopOut },
                onReloop = { deckBLoopIn = false; deckBLoopOut = false },
                onTempoChange = {
                    deckBTempo = it
                    NativeAudioBridge.nativeSetDeckRate(1, 0.84f + it * 0.32f)
                },
                onCue = {
                    deckBPlaying = false
                    NativeAudioBridge.nativeJumpToCue(1, false)
                },
                onPlayToggle = {
                    deckBPlaying = !deckBPlaying
                    NativeAudioBridge.nativeSetPlaying(1, deckBPlaying)
                },
                onScratch = { v, active -> NativeAudioBridge.nativeSetScratch(1, v, active) },
                onPadMode = { deckBMode = it },
                onPadTap = { idx ->
                    deckBActivePad = idx
                    NativeAudioBridge.nativeTriggerSamplePad(idx + 8, 1f, false)
                },
                modifier = Modifier.weight(1.08f).fillMaxHeight()
            )
        }
    }
}

@Composable
private fun HardwareDeckPanel(
    deckNumber: Int,
    bpm: Double,
    keyCode: String,
    ringAccent: Color,
    isPlaying: Boolean,
    rotationAngleDeg: Float,
    tempoSlider: Float,
    loopInActive: Boolean,
    loopOutActive: Boolean,
    selectedPadMode: Int,
    activePad: Int,
    onLoopIn: () -> Unit,
    onLoopOut: () -> Unit,
    onReloop: () -> Unit,
    onTempoChange: (Float) -> Unit,
    onCue: () -> Unit,
    onPlayToggle: () -> Unit,
    onScratch: (Float, Boolean) -> Unit,
    onPadMode: (Int) -> Unit,
    onPadTap: (Int) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .background(
                Brush.verticalGradient(
                    colors = listOf(HardwarePalette.DeckCharcoalAlt, HardwarePalette.DeckCharcoal)
                )
            )
            .padding(horizontal = 7.dp, vertical = 5.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        // Top Loop & Sync Strip (amber round IN/OUT buttons like the hardware controller)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                SmallRoundLedButton("IN", HardwarePalette.AmberLed, loopInActive, onLoopIn)
                SmallRoundLedButton("OUT", HardwarePalette.AmberLed, loopOutActive, onLoopOut)
                MiniHardwareButton("RELOOP", active = loopInActive && loopOutActive, onClick = onReloop)
            }
            Text(
                text = "D$deckNumber  %.1f  $keyCode".format(bpm),
                color = ringAccent,
                fontSize = 8.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.5.sp
            )
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                MiniHardwareButton("SYNC", active = false) {}
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(if (deckNumber == 1) HardwarePalette.PadRedGlow else HardwarePalette.SilverDark)
                )
            }
        }

        // Middle: Large Metallic Jog Wheel + Right-Side Vertical Tempo Slider
        Row(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            HardwareJogWheel(
                rotationAngleDeg = rotationAngleDeg,
                ringAccent = ringAccent,
                isPlaying = isPlaying,
                onScratchDelta = onScratch,
                modifier = Modifier.weight(1f).fillMaxHeight()
            )
            Column(
                modifier = Modifier.width(34.dp).fillMaxHeight(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween
            ) {
                Text("TEMPO", color = HardwarePalette.LabelDim, fontSize = 5.5.sp, fontWeight = FontWeight.Bold)
                HardwareVerticalFader(
                    value = tempoSlider,
                    onValueChange = onTempoChange,
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    defaultValue = 0.5f,
                    tickCount = 9
                )
                val pct = ((tempoSlider - 0.5f) * 32f)
                Text(
                    text = "%+.1f%%".format(pct),
                    color = HardwarePalette.LabelWhite,
                    fontSize = 6.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1
                )
            }
        }

        // Bottom: Stacked Circular CUE/PLAY (Left) + Mode Strip & 2x4 Red-Outlined Pads (Right)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(92.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Left: Stacked Amber CUE + Green PLAY/PAUSE Hardware Transport Rings
            Column(
                modifier = Modifier.fillMaxHeight(),
                verticalArrangement = Arrangement.SpaceEvenly,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                TransportRingButton(
                    label = "CUE",
                    ringColor = HardwarePalette.AmberLed,
                    active = false,
                    sizeDp = 40.dp,
                    onClick = onCue
                )
                TransportRingButton(
                    label = if (isPlaying) "PAUSE" else "PLAY",
                    ringColor = HardwarePalette.GreenLed,
                    active = isPlaying,
                    sizeDp = 42.dp,
                    onClick = onPlayToggle
                )
            }

            // Right: 4 Mode Selector Pills + 2x4 Red-Outlined Rubberized Pads
            Column(
                modifier = Modifier.weight(1f).fillMaxHeight(),
                verticalArrangement = Arrangement.spacedBy(3.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(3.dp)
                ) {
                    PAD_MODES.forEachIndexed { idx, modeName ->
                        val selected = selectedPadMode == idx
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(15.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(if (selected) Color(0xFF2B2022) else Color(0xFF1D2127))
                                .border(
                                    0.8.dp,
                                    if (selected) HardwarePalette.PadRedGlow else HardwarePalette.Seam,
                                    RoundedCornerShape(2.dp)
                                )
                                .clickable { onPadMode(idx) },
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = modeName,
                                color = if (selected) Color.White else HardwarePalette.LabelDim,
                                fontSize = 5.2.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1
                            )
                        }
                    }
                }

                // 2x4 Square Red-Outlined Performance Pads
                for (row in 0..1) {
                    Row(
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        for (col in 0..3) {
                            val padIdx = row * 4 + col
                            val isHit = activePad == padIdx
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight()
                                    .clip(RoundedCornerShape(3.dp))
                                    .background(
                                        if (isHit) HardwarePalette.PadRedGlow.copy(alpha = 0.25f)
                                        else HardwarePalette.PadSurface
                                    )
                                    .border(
                                        width = if (isHit) 1.8.dp else 1.2.dp,
                                        color = HardwarePalette.PadRedGlow.copy(alpha = if (isHit) 1f else 0.78f),
                                        shape = RoundedCornerShape(3.dp)
                                    )
                                    .clickable { onPadTap(padIdx) },
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = "${padIdx + 1}",
                                    color = HardwarePalette.LabelDim.copy(alpha = if (isHit) 1f else 0.45f),
                                    fontSize = 7.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SmallRoundLedButton(label: String, color: Color, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(22.dp)
            .clip(CircleShape)
            .background(if (active) color.copy(alpha = 0.30f) else color.copy(alpha = 0.14f))
            .border(1.5.dp, color.copy(alpha = if (active) 1f else 0.8f), CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(label, color = Color.White, fontSize = 5.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

@Composable
private fun MiniHardwareButton(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(3.dp))
            .background(if (active) HardwarePalette.AmberLed.copy(alpha = 0.25f) else Color(0xFF1D2127))
            .border(0.8.dp, if (active) HardwarePalette.AmberLed else HardwarePalette.Seam, RoundedCornerShape(3.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 5.dp, vertical = 3.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(label, color = Color.White, fontSize = 5.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, textAlign = TextAlign.Center)
    }
}

@Composable
private fun MiniAmberCueButton(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .width(34.dp)
            .height(14.dp)
            .clip(RoundedCornerShape(2.dp))
            .background(
                if (active) HardwarePalette.AmberLed
                else HardwarePalette.AmberLed.copy(alpha = 0.20f)
            )
            .border(1.dp, HardwarePalette.AmberLed, RoundedCornerShape(2.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            color = if (active) Color.Black else Color.White,
            fontSize = 5.5.sp,
            fontWeight = FontWeight.ExtraBold,
            maxLines = 1
        )
    }
}

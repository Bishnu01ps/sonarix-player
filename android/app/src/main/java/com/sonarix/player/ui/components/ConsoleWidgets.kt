package com.sonarix.player.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

object HardwarePalette {
    val ChassisBlack = Color(0xFF0A0C0E)
    val DeckCharcoal = Color(0xFF14171B)
    val DeckCharcoalAlt = Color(0xFF1B1F25)
    val Seam = Color(0xFF2B313B)
    val PadSurface = Color(0xFF15181C)
    val PadRedGlow = Color(0xFFFF334B)
    val AmberLed = Color(0xFFFF9E1B)
    val GreenLed = Color(0xFF28E070)
    val FxBlueLed = Color(0xFF00B8FF)
    val SilverBright = Color(0xFFE5EAF0)
    val SilverMid = Color(0xFF8B94A0)
    val SilverDark = Color(0xFF3E4550)
    val LabelWhite = Color(0xFFE6ECF2)
    val LabelDim = Color(0xFF9AA4B2)
    val LabelAmber = Color(0xFFFFB240)
    val DeckAWave = Color(0xFF1E90FF)
    val DeckBWave = Color(0xFFFF8C24)
}

/**
 * Metallic club-style jog wheel with concentric silver bezels, radial center emblem,
 * rotation marker needle, and velocity-sensitive touch scratching.
 */
@Composable
fun HardwareJogWheel(
    rotationAngleDeg: Float,
    ringAccent: Color,
    isPlaying: Boolean,
    modifier: Modifier = Modifier,
    onScratchDelta: (velocity: Float, active: Boolean) -> Unit
) {
    var localAngle by remember { mutableFloatStateOf(0f) }
    val totalAngle = localAngle + rotationAngleDeg

    Box(modifier = modifier.clipToBounds(), contentAlignment = Alignment.Center) {
        Canvas(
            modifier = Modifier
                .fillMaxSize(0.96f)
                .aspectRatio(1f)
                .pointerInput(Unit) {
                    detectDragGestures(
                        onDragStart = { onScratchDelta(0f, true) },
                        onDragEnd = { onScratchDelta(0f, false) },
                        onDragCancel = { onScratchDelta(0f, false) },
                        onDrag = { change, dragAmount ->
                            change.consume()
                            val vel = (dragAmount.x - dragAmount.y) * 0.085f
                            localAngle += vel * 20f
                            onScratchDelta(vel.coerceIn(-8f, 8f), true)
                        }
                    )
                }
        ) {
            val r = size.minDimension / 2f
            val c = Offset(size.width / 2f, size.height / 2f)

            // Outer recessed well shadow
            drawCircle(color = Color(0xFF050607), radius = r)

            // Outer brushed metallic silver rim (specular top-left highlight)
            drawCircle(
                brush = Brush.linearGradient(
                    colors = listOf(
                        HardwarePalette.SilverBright,
                        HardwarePalette.SilverDark,
                        HardwarePalette.SilverMid,
                        Color(0xFF1F2329)
                    ),
                    start = Offset(c.x - r, c.y - r),
                    end = Offset(c.x + r, c.y + r)
                ),
                radius = r * 0.96f,
                style = Stroke(width = r * 0.055f)
            )

            // Main black matte platter body
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF262A31), Color(0xFF0D0F12), Color(0xFF060708)),
                    center = c,
                    radius = r * 0.93f
                ),
                radius = r * 0.93f
            )

            // Fine vinyl groove rings
            for (f in listOf(0.87f, 0.80f, 0.72f, 0.64f)) {
                drawCircle(
                    color = Color.White.copy(alpha = if (f == 0.80f) 0.12f else 0.06f),
                    radius = r * f,
                    style = Stroke(width = 1.2f)
                )
            }

            // Inner polished chrome bevel ring
            drawCircle(
                brush = Brush.sweepGradient(
                    colors = listOf(
                        HardwarePalette.SilverDark,
                        HardwarePalette.SilverBright,
                        HardwarePalette.SilverDark,
                        HardwarePalette.SilverMid,
                        HardwarePalette.SilverDark
                    ),
                    center = c
                ),
                radius = r * 0.56f,
                style = Stroke(width = r * 0.03f)
            )

            // Subtle side status LED arc when playing
            if (isPlaying) {
                drawCircle(
                    color = ringAccent.copy(alpha = 0.5f),
                    radius = r * 0.525f,
                    style = Stroke(width = 2.5f)
                )
            }

            // Center black cap
            drawCircle(color = Color(0xFF090A0C), radius = r * 0.42f)

            // Geometric white concentric center emblem (rotates with platter!)
            for (i in 0 until 6) {
                val a = (totalAngle + i * 60f) * (PI / 180.0)
                val p1 = Offset(
                    c.x + (r * 0.14f * cos(a)).toFloat(),
                    c.y + (r * 0.14f * sin(a)).toFloat()
                )
                val p2 = Offset(
                    c.x + (r * 0.28f * cos(a)).toFloat(),
                    c.y + (r * 0.28f * sin(a)).toFloat()
                )
                drawLine(
                    color = HardwarePalette.SilverBright.copy(alpha = 0.85f),
                    start = p1,
                    end = p2,
                    strokeWidth = (r * 0.025f).coerceAtLeast(1.5f),
                    cap = StrokeCap.Round
                )
            }
            drawCircle(
                color = HardwarePalette.SilverBright.copy(alpha = 0.7f),
                radius = r * 0.20f,
                style = Stroke(width = (r * 0.018f).coerceAtLeast(1.2f))
            )
            drawCircle(color = HardwarePalette.SilverBright.copy(alpha = 0.9f), radius = r * 0.06f)

            // Platter position indicator needle
            val rad = (totalAngle - 90f) * (PI / 180.0)
            drawLine(
                color = Color.White,
                start = Offset(
                    c.x + (r * 0.30f * cos(rad)).toFloat(),
                    c.y + (r * 0.30f * sin(rad)).toFloat()
                ),
                end = Offset(
                    c.x + (r * 0.54f * cos(rad)).toFloat(),
                    c.y + (r * 0.54f * sin(rad)).toFloat()
                ),
                strokeWidth = (r * 0.032f).coerceAtLeast(2.5f),
                cap = StrokeCap.Round
            )
        }
    }
}

/**
 * Tactile hardware rotary knob with radial white scale ticks, vertical drag control,
 * white position indicator line, and double-tap to reset to defaultValue.
 */
@Composable
fun HardwareRotaryKnob(
    label: String,
    value: Float,
    onValueChange: (Float) -> Unit,
    modifier: Modifier = Modifier,
    knobSize: Dp = 28.dp,
    defaultValue: Float = 0.5f,
    accentColor: Color = HardwarePalette.LabelWhite,
    showLabel: Boolean = true
) {
    val clamped = value.coerceIn(0f, 1f)
    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(1.dp)
    ) {
        Canvas(
            modifier = Modifier
                .size(knobSize)
                .pointerInput(defaultValue) {
                    detectTapGestures(onDoubleTap = { onValueChange(defaultValue) })
                }
                .pointerInput(Unit) {
                    detectDragGestures { change, dragAmount ->
                        change.consume()
                        val delta = (-dragAmount.y + dragAmount.x * 0.4f) * 0.008f
                        onValueChange((clamped + delta).coerceIn(0f, 1f))
                    }
                }
        ) {
            val r = size.minDimension / 2f
            val c = Offset(size.width / 2f, size.height / 2f)

            // Radial tick marks from -135 deg to +135 deg
            for (i in 0..8) {
                val frac = i / 8f
                val ang = (-225f + frac * 270f) * (PI / 180.0)
                val isCenter = i == 4
                val inner = r * if (isCenter) 0.78f else 0.83f
                drawLine(
                    color = if (isCenter) accentColor else HardwarePalette.LabelDim.copy(alpha = 0.65f),
                    start = Offset(c.x + (inner * cos(ang)).toFloat(), c.y + (inner * sin(ang)).toFloat()),
                    end = Offset(c.x + (r * 0.99f * cos(ang)).toFloat(), c.y + (r * 0.99f * sin(ang)).toFloat()),
                    strokeWidth = if (isCenter) 2f else 1.2f,
                    cap = StrokeCap.Round
                )
            }

            // Knob shadow + dark metallic cylinder
            drawCircle(color = Color(0xFF030405), radius = r * 0.76f)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF333942), Color(0xFF14171B)),
                    center = Offset(c.x - r * 0.15f, c.y - r * 0.15f),
                    radius = r * 0.85f
                ),
                radius = r * 0.71f
            )
            drawCircle(
                color = HardwarePalette.SilverDark,
                radius = r * 0.71f,
                style = Stroke(width = 1.2f)
            )

            // White indicator line
            val valAng = (-225f + clamped * 270f) * (PI / 180.0)
            drawLine(
                color = accentColor,
                start = Offset(c.x + (r * 0.22f * cos(valAng)).toFloat(), c.y + (r * 0.22f * sin(valAng)).toFloat()),
                end = Offset(c.x + (r * 0.68f * cos(valAng)).toFloat(), c.y + (r * 0.68f * sin(valAng)).toFloat()),
                strokeWidth = 2.4f,
                cap = StrokeCap.Round
            )
        }
        if (showLabel) {
            Text(
                text = label,
                color = HardwarePalette.LabelDim,
                fontSize = 6.5.sp,
                lineHeight = 7.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.4.sp,
                textAlign = TextAlign.Center,
                maxLines = 1
            )
        }
    }
}

/**
 * Hardware vertical fader with white horizontal tick-mark scale and metallic rectangular cap.
 * Value 0f = bottom, 1f = top.
 */
@Composable
fun HardwareVerticalFader(
    value: Float,
    onValueChange: (Float) -> Unit,
    modifier: Modifier = Modifier,
    capAccent: Color = Color.White,
    defaultValue: Float = 0.5f,
    tickCount: Int = 9
) {
    val clamped = value.coerceIn(0f, 1f)
    Canvas(
        modifier = modifier
            .pointerInput(defaultValue) {
                detectTapGestures(onDoubleTap = { onValueChange(defaultValue) })
            }
            .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                    change.consume()
                    val h = size.height.toFloat().coerceAtLeast(1f)
                    onValueChange((clamped - dragAmount.y / h).coerceIn(0f, 1f))
                }
            }
    ) {
        val midX = size.width / 2f
        val padY = 12f
        val travel = (size.height - padY * 2f).coerceAtLeast(1f)

        // Horizontal scale ticks on both sides
        for (i in 0 until tickCount) {
            val frac = i.toFloat() / (tickCount - 1)
            val y = padY + frac * travel
            val isMid = i == tickCount / 2
            val tickW = if (isMid) size.width * 0.40f else size.width * 0.25f
            drawLine(
                color = if (isMid) Color.White else HardwarePalette.LabelDim.copy(alpha = 0.65f),
                start = Offset(midX - tickW, y),
                end = Offset(midX - 5f, y),
                strokeWidth = if (isMid) 1.8f else 1f
            )
            drawLine(
                color = if (isMid) Color.White else HardwarePalette.LabelDim.copy(alpha = 0.65f),
                start = Offset(midX + 5f, y),
                end = Offset(midX + tickW, y),
                strokeWidth = if (isMid) 1.8f else 1f
            )
        }

        // Recessed center slot
        drawRoundRect(
            color = Color(0xFF020304),
            topLeft = Offset(midX - 2.5f, padY),
            size = Size(5f, travel),
            cornerRadius = CornerRadius(2.5f, 2.5f)
        )

        // Hardware rectangular black fader cap
        val capY = padY + (1f - clamped) * travel
        val capW = (size.width * 0.78f).coerceAtLeast(18f)
        val capH = 14f
        drawRoundRect(
            brush = Brush.verticalGradient(
                colors = listOf(Color(0xFF39404A), Color(0xFF15181C), Color(0xFF282E36)),
                startY = capY - capH / 2f,
                endY = capY + capH / 2f
            ),
            topLeft = Offset(midX - capW / 2f, capY - capH / 2f),
            size = Size(capW, capH),
            cornerRadius = CornerRadius(3f, 3f)
        )
        drawRoundRect(
            color = HardwarePalette.SilverDark,
            topLeft = Offset(midX - capW / 2f, capY - capH / 2f),
            size = Size(capW, capH),
            cornerRadius = CornerRadius(3f, 3f),
            style = Stroke(width = 1f)
        )
        // Crisp center indicator line on fader cap
        drawLine(
            color = capAccent,
            start = Offset(midX - capW * 0.42f, capY),
            end = Offset(midX + capW * 0.42f, capY),
            strokeWidth = 2.2f,
            cap = StrokeCap.Round
        )
    }
}

/**
 * Hardware horizontal crossfader (-1f left Deck 1 .. +1f right Deck 2).
 */
@Composable
fun HardwareCrossfader(
    value: Float,
    onValueChange: (Float) -> Unit,
    modifier: Modifier = Modifier
) {
    val clamped = value.coerceIn(-1f, 1f)
    Canvas(
        modifier = modifier
            .pointerInput(Unit) {
                detectTapGestures(onDoubleTap = { onValueChange(0f) })
            }
            .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                    change.consume()
                    val w = size.width.toFloat().coerceAtLeast(1f)
                    onValueChange((clamped + (dragAmount.x / w) * 2f).coerceIn(-1f, 1f))
                }
            }
    ) {
        val midY = size.height / 2f
        val padX = 16f
        val travel = (size.width - padX * 2f).coerceAtLeast(1f)

        // Vertical scale tick marks
        for (i in 0..8) {
            val frac = i / 8f
            val x = padX + frac * travel
            val isMid = i == 4
            val tickH = if (isMid) size.height * 0.42f else size.height * 0.25f
            drawLine(
                color = if (isMid) Color.White else HardwarePalette.LabelDim.copy(alpha = 0.6f),
                start = Offset(x, midY - tickH),
                end = Offset(x, midY - 4f),
                strokeWidth = if (isMid) 1.8f else 1f
            )
            drawLine(
                color = if (isMid) Color.White else HardwarePalette.LabelDim.copy(alpha = 0.6f),
                start = Offset(x, midY + 4f),
                end = Offset(x, midY + tickH),
                strokeWidth = if (isMid) 1.8f else 1f
            )
        }

        // Recessed track slot
        drawRoundRect(
            color = Color(0xFF020304),
            topLeft = Offset(padX, midY - 2.5f),
            size = Size(travel, 5f),
            cornerRadius = CornerRadius(2.5f, 2.5f)
        )

        // Black hardware crossfader cap
        val t = (clamped + 1f) * 0.5f
        val capX = padX + t * travel
        val capW = 14f
        val capH = (size.height * 0.78f).coerceAtLeast(20f)
        drawRoundRect(
            brush = Brush.horizontalGradient(
                colors = listOf(Color(0xFF39404A), Color(0xFF15181C), Color(0xFF282E36)),
                startX = capX - capW / 2f,
                endX = capX + capW / 2f
            ),
            topLeft = Offset(capX - capW / 2f, midY - capH / 2f),
            size = Size(capW, capH),
            cornerRadius = CornerRadius(3f, 3f)
        )
        drawLine(
            color = Color.White,
            start = Offset(capX, midY - capH * 0.42f),
            end = Offset(capX, midY + capH * 0.42f),
            strokeWidth = 2.2f,
            cap = StrokeCap.Round
        )
    }
}

/**
 * Iconic circular DJ hardware transport button (CUE amber ring, PLAY/PAUSE green ring, FX blue ring).
 */
@Composable
fun TransportRingButton(
    label: String,
    ringColor: Color,
    active: Boolean,
    sizeDp: Dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .size(sizeDp)
            .clip(CircleShape)
            .background(
                Brush.radialGradient(
                    colors = listOf(Color(0xFF272C33), Color(0xFF0D0F12))
                )
            )
            .border(
                width = if (active) 3.dp else 2.dp,
                color = if (active) ringColor else ringColor.copy(alpha = 0.72f),
                shape = CircleShape
            )
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize(0.76f)
                .clip(CircleShape)
                .background(if (active) ringColor.copy(alpha = 0.16f) else Color(0xFF121519))
                .border(1.dp, HardwarePalette.SilverMid.copy(alpha = 0.55f), CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = label,
                color = Color.White,
                fontSize = if (sizeDp >= 40.dp) 8.sp else 6.5.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.4.sp,
                maxLines = 1
            )
        }
    }
}

/**
 * Compact vertical LED VU level meter (green low, amber mid, red peak clip).
 */
@Composable
fun HardwareVuMeter(level: Float, modifier: Modifier = Modifier, segments: Int = 8) {
    Canvas(modifier = modifier) {
        val clamped = level.coerceIn(0f, 1f)
        val gap = 2.5f
        val segH = ((size.height - gap * (segments - 1)) / segments).coerceAtLeast(2f)
        for (i in 0 until segments) {
            val frac = (i + 1).toFloat() / segments
            val lit = clamped >= frac - 0.04f
            val color = when {
                i == segments - 1 -> HardwarePalette.PadRedGlow
                i >= segments - 3 -> HardwarePalette.AmberLed
                else -> HardwarePalette.GreenLed
            }
            val top = size.height - (i + 1) * segH - i * gap
            drawRoundRect(
                color = if (lit) color else color.copy(alpha = 0.16f),
                topLeft = Offset(0f, top),
                size = Size(size.width, segH),
                cornerRadius = CornerRadius(1.5f, 1.5f)
            )
        }
    }
}

/**
 * Sleek dual-deck aligned scrolling waveform strip above the hardware chassis.
 */
@Composable
fun WaveformStrip(
    bins: FloatArray,
    color: Color,
    progress: Float,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        drawRect(color = Color(0xFF06080A))
        if (bins.isNotEmpty()) {
            val step = size.width / bins.size.toFloat()
            val midY = size.height / 2f
            for (i in bins.indices) {
                val h = bins[i].coerceIn(0.08f, 1f) * midY * 0.88f
                val x = i * step + step * 0.5f
                val played = (i.toFloat() / bins.size) <= progress
                drawLine(
                    color = if (played) color else color.copy(alpha = 0.30f),
                    start = Offset(x, midY - h),
                    end = Offset(x, midY + h),
                    strokeWidth = (step * 0.70f).coerceAtLeast(1.2f),
                    cap = StrokeCap.Round
                )
            }
        }
        drawLine(
            color = Color.White,
            start = Offset(size.width * progress, 0f),
            end = Offset(size.width * progress, size.height),
            strokeWidth = 2f
        )
    }
}

package com.sonarix.player.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import com.sonarix.player.ui.theme.SonarixColors
import kotlin.math.cos
import kotlin.math.sin

/**
 * Velocity-sensitive metallic jog wheel tied directly to native audio scratch velocity.
 */
@Composable
fun JogWheel(
    accentColor: Color,
    rotationAngleDeg: Float,
    modifier: Modifier = Modifier,
    onScratchDelta: (velocity: Float, active: Boolean) -> Unit
) {
    var localAngle by remember { mutableFloatStateOf(rotationAngleDeg) }
    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(1f)
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { onScratchDelta(0f, true) },
                    onDragEnd = { onScratchDelta(0f, false) },
                    onDragCancel = { onScratchDelta(0f, false) },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        val vel = (dragAmount.x - dragAmount.y) * 0.08f
                        localAngle += vel * 18f
                        onScratchDelta(vel.coerceIn(-8f, 8f), true)
                    }
                )
            }
    ) {
        val radius = size.minDimension / 2f
        val center = Offset(size.width / 2f, size.height / 2f)

        // Outer metallic ring
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(Color(0xFF2B3442), Color(0xFF0E1217)),
                center = center,
                radius = radius
            ),
            radius = radius
        )
        drawCircle(
            color = accentColor.copy(alpha = 0.85f),
            radius = radius * 0.94f,
            style = Stroke(width = radius * 0.05f)
        )
        // Vinyl groove rings
        for (f in listOf(0.76f, 0.64f, 0.52f)) {
            drawCircle(color = Color.White.copy(alpha = 0.08f), radius = radius * f, style = Stroke(width = 1.5f))
        }
        // Center spindle cap
        drawCircle(color = SonarixColors.MatteBlack, radius = radius * 0.28f)
        drawCircle(color = accentColor.copy(alpha = 0.6f), radius = radius * 0.28f, style = Stroke(width = 3f))

        // Position marker tied to platter rotation
        val rad = Math.toRadians((localAngle + rotationAngleDeg).toDouble())
        val start = Offset(
            center.x + (radius * 0.30f * cos(rad)).toFloat(),
            center.y + (radius * 0.30f * sin(rad)).toFloat()
        )
        val end = Offset(
            center.x + (radius * 0.88f * cos(rad)).toFloat(),
            center.y + (radius * 0.88f * sin(rad)).toFloat()
        )
        drawLine(color = accentColor, start = start, end = end, strokeWidth = 5f, cap = StrokeCap.Round)
    }
}

/**
 * Dual-color scrolling frequency waveform bar canvas.
 */
@Composable
fun WaveformStrip(
    bins: FloatArray,
    color: Color,
    progress: Float,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        drawRect(color = SonarixColors.MatteBlack)
        if (bins.isNotEmpty()) {
            val step = size.width / bins.size.toFloat()
            val midY = size.height / 2f
            for (i in bins.indices) {
                val h = bins[i].coerceIn(0.05f, 1f) * midY * 0.9f
                val x = i * step + step * 0.5f
                val played = (i.toFloat() / bins.size) <= progress
                drawLine(
                    color = if (played) color else color.copy(alpha = 0.35f),
                    start = Offset(x, midY - h),
                    end = Offset(x, midY + h),
                    strokeWidth = (step * 0.72f).coerceAtLeast(1.5f),
                    cap = StrokeCap.Round
                )
            }
        }
        // Center playhead needle
        drawLine(
            color = Color.White,
            start = Offset(size.width * progress, 0f),
            end = Offset(size.width * progress, size.height),
            strokeWidth = 3f
        )
    }
}

/**
 * Stereo LED VU meter with clip warning indicator.
 */
@Composable
fun VuMeterBar(level: Float, isClipping: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        drawRect(color = Color(0xFF0A0C0F))
        val clamped = level.coerceIn(0f, 1f)
        val segments = 12
        val gap = 3f
        val segH = (size.height - gap * (segments - 1)) / segments
        for (i in 0 until segments) {
            val frac = (i + 1).toFloat() / segments
            val active = clamped >= frac
            val c = when {
                isClipping && i == segments - 1 -> SonarixColors.ClipRed
                frac > 0.85f -> SonarixColors.ClipRed
                frac > 0.65f -> SonarixColors.DeckBOrange
                else -> SonarixColors.EmeraldMeter
            }
            val top = size.height - (i + 1) * segH - i * gap
            drawRect(
                color = if (active) c else c.copy(alpha = 0.14f),
                topLeft = Offset(0f, top),
                size = androidx.compose.ui.geometry.Size(size.width, segH)
            )
        }
    }
}

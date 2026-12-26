package com.sonarix.core.analysis

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

data class TrackAnalysisResult(
    val estimatedBpm: Double,
    val confidence: Float,
    val peakLevel: Float,
    val rmsLoudness: Float,
    val leadingSilenceMs: Long,
    val waveformLow: FloatArray,
    val waveformMid: FloatArray,
    val waveformHigh: FloatArray
)

/**
 * Permissive Apache-2.0 background audio analyzer (no GPL aubio dependency).
 * Extracts waveform energy envelopes (low/mid/high bands), peak/RMS loudness,
 * leading silence, and autocorrelation-based tempo estimation.
 */
object AudioAnalyzer {
    fun analyzeMono(samples: FloatArray, sampleRate: Int, overviewBins: Int = 256): TrackAnalysisResult {
        if (samples.isEmpty()) {
            return TrackAnalysisResult(120.0, 0f, 0f, 0f, 0L, FloatArray(0), FloatArray(0), FloatArray(0))
        }
        var peak = 0f
        var sumSq = 0.0
        var firstAudible = -1
        for (i in samples.indices) {
            val a = abs(samples[i])
            if (a > peak) peak = a
            sumSq += (samples[i] * samples[i]).toDouble()
            if (firstAudible == -1 && a > 0.01f) firstAudible = i
        }
        val rms = sqrt(sumSq / samples.size).toFloat()
        val leadingSilenceMs = if (firstAudible > 0) (firstAudible * 1000L) / sampleRate else 0L

        val bins = overviewBins.coerceAtMost(samples.size)
        val binSize = max(1, samples.size / bins)
        val low = FloatArray(bins)
        val mid = FloatArray(bins)
        val high = FloatArray(bins)

        var lp = 0f
        for (b in 0 until bins) {
            val start = b * binSize
            val end = (start + binSize).coerceAtMost(samples.size)
            var lE = 0f
            var mE = 0f
            var hE = 0f
            for (i in start until end) {
                val x = samples[i]
                lp += 0.04f * (x - lp)
                val hi = x - lp
                lE += abs(lp)
                mE += abs(x) * 0.6f
                hE += abs(hi)
            }
            val inv = 1f / (end - start)
            low[b] = (lE * inv * 2.2f).coerceIn(0f, 1f)
            mid[b] = (mE * inv * 1.8f).coerceIn(0f, 1f)
            high[b] = (hE * inv * 2.5f).coerceIn(0f, 1f)
        }

        // Autocorrelation onset energy BPM estimation (range 75..175 BPM)
        val hop = sampleRate / 100 // 10ms frames
        val envLen = samples.size / hop
        val env = FloatArray(envLen)
        var prevE = 0f
        for (f in 0 until envLen) {
            var e = 0f
            val base = f * hop
            for (k in 0 until hop) {
                val idx = base + k
                if (idx < samples.size) e += abs(samples[idx])
            }
            env[f] = (e - prevE).coerceAtLeast(0f)
            prevE = e
        }
        var bestBpm = 128.0
        var bestCorr = 0.0
        var totalEnergy = 0.0
        for (v in env) totalEnergy += v * v
        if (envLen > 120 && totalEnergy > 1e-6) {
            for (bpm in 75..175) {
                val lag = ((60.0 / bpm) * 100.0).toInt()
                if (lag >= envLen) continue
                var corr = 0.0
                for (i in 0 until envLen - lag) {
                    corr += (env[i] * env[i + lag]).toDouble()
                }
                if (corr > bestCorr) {
                    bestCorr = corr
                    bestBpm = bpm.toDouble()
                }
            }
        }
        val confidence = if (totalEnergy > 1e-6) (bestCorr / totalEnergy).toFloat().coerceIn(0f, 1f) else 0f
        return TrackAnalysisResult(bestBpm, confidence, peak, rms, leadingSilenceMs, low, mid, high)
    }
}

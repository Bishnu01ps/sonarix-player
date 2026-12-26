package com.sonarix.core.audio

/**
 * JNI bridge to the real-time C++17 Oboe audio engine (`libsonarix_engine.so`).
 */
object NativeAudioBridge {
    init {
        runCatching { System.loadLibrary("sonarix_engine") }
    }

    external fun nativeStart(preferredBufferFrames: Int): Boolean
    external fun nativeStop()
    external fun nativeLoadDeckWav(deckIndex: Int, path: String): Boolean
    external fun nativeSetPlaying(deckIndex: Int, playing: Boolean)
    external fun nativeSetCrossfader(value: Float)
    external fun nativeSetDeckGain(deckIndex: Int, gain: Float)
    external fun nativeSetDeckRate(deckIndex: Int, rate: Float)
    external fun nativeSetDeckEq(deckIndex: Int, low: Float, mid: Float, high: Float)
    external fun nativeSetDeckFilter(deckIndex: Int, filter: Float)
    external fun nativeSetScratch(deckIndex: Int, velocity: Float, active: Boolean)
    external fun nativeJumpToCue(deckIndex: Int, play: Boolean)
    external fun nativeTriggerSamplePad(padIndex: Int, gain: Float, loop: Boolean)
    external fun nativeSetMasterFx(enabled: Boolean, fxType: Int, dryWet: Float, feedback: Float, timeMs: Float)
    external fun nativeGetTelemetry(): FloatArray
}

data class AudioTelemetry(
    val masterPeakL: Float = 0f,
    val masterPeakR: Float = 0f,
    val deckAPeak: Float = 0f,
    val deckBPeak: Float = 0f,
    val underruns: Int = 0,
    val sampleRate: Int = 48000,
    val framesPerBurst: Int = 256,
    val isClipping: Boolean = false
)

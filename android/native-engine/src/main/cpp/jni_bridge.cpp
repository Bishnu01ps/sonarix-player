#include "AudioEngine.h"
#include <jni.h>
#include <memory>

static std::unique_ptr<sonarix::AudioEngine> gEngine;

extern "C" {

JNIEXPORT jboolean JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeStart(JNIEnv*, jobject, jint preferredBufferFrames) {
    if (!gEngine) gEngine = std::make_unique<sonarix::AudioEngine>();
    return gEngine->start(preferredBufferFrames) ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeStop(JNIEnv*, jobject) {
    if (gEngine) gEngine->stop();
}

JNIEXPORT jboolean JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeLoadDeckWav(JNIEnv* env, jobject, jint deckIndex, jstring path) {
    if (!gEngine || !path) return JNI_FALSE;
    const char* cPath = env->GetStringUTFChars(path, nullptr);
    const bool ok = gEngine->loadWavIntoDeck(deckIndex, cPath);
    env->ReleaseStringUTFChars(path, cPath);
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetPlaying(JNIEnv*, jobject, jint deckIndex, jboolean playing) {
    if (gEngine) gEngine->deck(deckIndex).setPlaying(playing == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetCrossfader(JNIEnv*, jobject, jfloat value) {
    if (gEngine) gEngine->mixer().setCrossfader(value);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetDeckGain(JNIEnv*, jobject, jint deckIndex, jfloat gain) {
    if (gEngine) gEngine->deck(deckIndex).setGain(gain);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetDeckRate(JNIEnv*, jobject, jint deckIndex, jfloat rate) {
    if (gEngine) gEngine->deck(deckIndex).setRate(rate);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetDeckEq(JNIEnv*, jobject, jint deckIndex, jfloat low, jfloat mid, jfloat high) {
    if (gEngine) gEngine->deck(deckIndex).setEq(low, mid, high);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetDeckFilter(JNIEnv*, jobject, jint deckIndex, jfloat filter) {
    if (gEngine) gEngine->deck(deckIndex).setFilter(filter);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetScratch(JNIEnv*, jobject, jint deckIndex, jfloat velocity, jboolean active) {
    if (gEngine) gEngine->deck(deckIndex).setScratchVelocity(velocity, active == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeJumpToCue(JNIEnv*, jobject, jint deckIndex, jboolean play) {
    if (gEngine) gEngine->deck(deckIndex).jumpToCue(play == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeTriggerSamplePad(JNIEnv*, jobject, jint padIndex, jfloat gain, jboolean loop) {
    if (gEngine) gEngine->sampler().triggerPad(static_cast<size_t>(padIndex), gain, loop == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeSetMasterFx(JNIEnv*, jobject, jboolean enabled, jint fxType, jfloat dryWet, jfloat feedback, jfloat timeMs) {
    if (!gEngine) return;
    gEngine->masterFx().setEnabled(enabled == JNI_TRUE);
    gEngine->masterFx().setEffectType(fxType);
    gEngine->masterFx().setDryWet(dryWet);
    gEngine->masterFx().setFeedback(feedback);
    gEngine->masterFx().setTimeMs(timeMs);
}

JNIEXPORT jfloatArray JNICALL
Java_com_sonarix_core_audio_NativeAudioBridge_nativeGetTelemetry(JNIEnv* env, jobject) {
    jfloat values[8] = {0};
    if (gEngine) {
        values[0] = gEngine->masterPeakL();
        values[1] = gEngine->masterPeakR();
        values[2] = gEngine->deck(0).peakLevel();
        values[3] = gEngine->deck(1).peakLevel();
        values[4] = static_cast<float>(gEngine->underrunCount());
        values[5] = static_cast<float>(gEngine->sampleRate());
        values[6] = static_cast<float>(gEngine->framesPerBurst());
        values[7] = gEngine->isClipping() ? 1.0f : 0.0f;
    }
    jfloatArray out = env->NewFloatArray(8);
    env->SetFloatArrayRegion(out, 0, 8, values);
    return out;
}

} // extern "C"

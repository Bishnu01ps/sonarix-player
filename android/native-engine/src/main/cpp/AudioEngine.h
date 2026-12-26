#pragma once
#include "Deck.h"
#include "EffectsChain.h"
#include "Limiter.h"
#include "LockFreeRingBuffer.h"
#include "Mixer.h"
#include "SamplerEngine.h"
#include <oboe/Oboe.h>
#include <atomic>
#include <memory>
#include <string>

namespace sonarix {

/**
 * Real-time Oboe audio engine driving Deck A, Deck B, 16-pad Sampler, Master FX,
 * Soft-knee Limiter, Lock-free Recording Tap, and stereo VU metering.
 * No allocations, locks, file I/O, or logging occur inside onAudioReady().
 */
class AudioEngine : public oboe::AudioStreamDataCallback, public oboe::AudioStreamErrorCallback {
public:
    AudioEngine();
    ~AudioEngine() override;

    bool start(int32_t preferredBufferFrames = 256);
    void stop();

    Deck& deck(int index) noexcept { return index == 0 ? deckA_ : deckB_; }
    Mixer& mixer() noexcept { return mixer_; }
    EffectsChain& masterFx() noexcept { return masterFx_; }
    SamplerEngine& sampler() noexcept { return sampler_; }
    Limiter& limiter() noexcept { return limiter_; }

    bool loadWavIntoDeck(int deckIndex, const std::string& filePath);
    bool loadWavIntoSamplePad(int padIndex, const std::string& filePath);

    void setRecordingEnabled(bool enabled) noexcept { recordingEnabled_.store(enabled, std::memory_order_relaxed); }
    size_t drainRecordingSamples(float* out, size_t maxFloats) noexcept { return recordTap_.read(out, maxFloats); }

    int32_t sampleRate() const noexcept { return sampleRate_.load(std::memory_order_relaxed); }
    int32_t framesPerBurst() const noexcept { return framesPerBurst_.load(std::memory_order_relaxed); }
    int32_t underrunCount() const noexcept { return underruns_.load(std::memory_order_relaxed); }
    float masterPeakL() const noexcept { return peakL_.load(std::memory_order_relaxed); }
    float masterPeakR() const noexcept { return peakR_.load(std::memory_order_relaxed); }
    bool isClipping() const noexcept { return clipping_.load(std::memory_order_relaxed); }

    oboe::DataCallbackResult onAudioReady(oboe::AudioStream* stream, void* audioData, int32_t numFrames) override;
    void onErrorAfterClose(oboe::AudioStream* stream, oboe::Result error) override;

private:
    std::shared_ptr<oboe::AudioStream> stream_;
    Deck deckA_;
    Deck deckB_;
    Mixer mixer_;
    EffectsChain masterFx_;
    SamplerEngine sampler_;
    Limiter limiter_;
    LockFreeRingBuffer<float> recordTap_{1 << 18}; // 262k floats (~2.7s stereo buffer)

    std::atomic<bool> recordingEnabled_{false};
    std::atomic<int32_t> sampleRate_{48000};
    std::atomic<int32_t> framesPerBurst_{256};
    std::atomic<int32_t> underruns_{0};
    std::atomic<float> peakL_{0.0f};
    std::atomic<float> peakR_{0.0f};
    std::atomic<bool> clipping_{false};
};

} // namespace sonarix

#pragma once
#include <atomic>

namespace sonarix {

/** Stereo FX processor supporting Echo/Delay, Bit Crusher, Distortion, Gate/Tremolo, and Bypass. */
class EffectsChain {
public:
    enum class EffectType : int {
        None = 0,
        Echo = 1,
        Delay = 2,
        Distortion = 3,
        BitCrusher = 4,
        Tremolo = 5,
        Gate = 6,
        Flanger = 7
    };

    void setSampleRate(float sr) noexcept;
    void setEnabled(bool enabled) noexcept { enabled_.store(enabled, std::memory_order_relaxed); }
    void setEffectType(int type) noexcept { type_.store(type, std::memory_order_relaxed); }
    void setDryWet(float mix) noexcept { dryWet_.store(mix, std::memory_order_relaxed); }
    void setFeedback(float fb) noexcept { feedback_.store(fb, std::memory_order_relaxed); }
    void setTimeMs(float ms) noexcept { timeMs_.store(ms, std::memory_order_relaxed); }
    void processStereo(float& l, float& r) noexcept;

private:
    static constexpr int kMaxDelaySamples = 96000; // 2 sec at 48 kHz
    float delayL_[kMaxDelaySamples]{};
    float delayR_[kMaxDelaySamples]{};
    int writeIdx_ = 0;
    float sampleRate_ = 48000.0f;
    float lfoPhase_ = 0.0f;
    std::atomic<bool> enabled_{false};
    std::atomic<int> type_{0};
    std::atomic<float> dryWet_{0.35f};
    std::atomic<float> feedback_{0.4f};
    std::atomic<float> timeMs_{250.0f};
};

} // namespace sonarix

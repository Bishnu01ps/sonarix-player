#pragma once
#include "WavDecoder.h"
#include "LockFreeRingBuffer.h"
#include <atomic>
#include <cstdint>
#include <memory>

namespace sonarix {

/**
 * Independent deck playback processor feeding the shared hardware sample clock.
 * All audio-thread operations are lock-free and allocation-free.
 */
class Deck {
public:
    void setOutputSampleRate(float sr) noexcept;
    void loadBuffer(std::shared_ptr<PcmBuffer> buffer) noexcept;
    void unload() noexcept;

    void setPlaying(bool playing) noexcept;
    bool isPlaying() const noexcept { return playing_.load(std::memory_order_relaxed); }

    void setRate(float rate) noexcept { targetRate_.store(rate, std::memory_order_relaxed); }
    void setPitchBend(float delta) noexcept { pitchBend_.store(delta, std::memory_order_relaxed); }
    void setScratchVelocity(float velocity, bool active) noexcept;
    void setReverse(bool reverse) noexcept { reverse_.store(reverse, std::memory_order_relaxed); }
    void setSlipMode(bool slip) noexcept { slip_.store(slip, std::memory_order_relaxed); }
    void setVinylBrake(bool braking) noexcept { braking_.store(braking, std::memory_order_relaxed); }
    void setGain(float gain) noexcept { gainTarget_.store(gain, std::memory_order_relaxed); }
    void setLoop(double startFrame, double endFrame, bool enabled) noexcept;
    void seekFrames(double frame) noexcept;
    void setCuePoint(double frame) noexcept { cueFrame_.store(frame, std::memory_order_relaxed); }
    void jumpToCue(bool play) noexcept;

    // 3-band EQ & resonant filter per deck
    void setEq(float low, float mid, float high) noexcept;
    void setEqKills(bool killLow, bool killMid, bool killHigh) noexcept;
    void setFilter(float value) noexcept; // -1 = LPF, 0 = bypass, +1 = HPF

    void renderFrame(float& outL, float& outR) noexcept;

    double positionFrames() const noexcept { return playhead_.load(std::memory_order_relaxed); }
    double durationFrames() const noexcept;
    float peakLevel() const noexcept { return peak_.load(std::memory_order_relaxed); }

private:
    float outputSampleRate_ = 48000.0f;
    std::shared_ptr<PcmBuffer> ownedBuffer_;
    std::atomic<const PcmBuffer*> buffer_{nullptr};
    std::atomic<bool> playing_{false};
    std::atomic<bool> reverse_{false};
    std::atomic<bool> slip_{false};
    std::atomic<bool> braking_{false};
    std::atomic<bool> scratchActive_{false};
    std::atomic<float> scratchVelocity_{0.0f};
    std::atomic<float> targetRate_{1.0f};
    std::atomic<float> pitchBend_{0.0f};
    std::atomic<float> gainTarget_{1.0f};
    std::atomic<double> playhead_{0.0};
    std::atomic<double> slipHead_{0.0};
    std::atomic<double> cueFrame_{0.0};
    std::atomic<bool> loopEnabled_{false};
    std::atomic<double> loopStart_{0.0};
    std::atomic<double> loopEnd_{0.0};
    std::atomic<float> peak_{0.0f};

    std::atomic<float> eqLow_{1.0f}, eqMid_{1.0f}, eqHigh_{1.0f};
    std::atomic<bool> killLow_{false}, killMid_{false}, killHigh_{false};
    std::atomic<float> filterAmount_{0.0f};

    // Per-channel state variables for 3-band split + resonant filter (no allocations)
    float lpStateL_ = 0.0f, lpStateR_ = 0.0f;
    float hpStateL_ = 0.0f, hpStateR_ = 0.0f;
    float filterStateL_ = 0.0f, filterStateR_ = 0.0f;
    float currentSpeed_ = 0.0f;
    ParamSmoother gainSmoother_;
};

} // namespace sonarix

#pragma once
#include <atomic>

namespace sonarix {

/** Computes crossfader deck gains according to selectable DJ curves. */
class Mixer {
public:
    enum class Curve : int { Smooth = 0, Linear = 1, Sharp = 2, Scratch = 3 };

    void setCrossfader(float pos) noexcept { crossfader_.store(pos, std::memory_order_relaxed); } // -1..+1
    void setCurve(int curve) noexcept { curve_.store(curve, std::memory_order_relaxed); }
    void setReverse(bool rev) noexcept { reverse_.store(rev, std::memory_order_relaxed); }
    void setMasterGain(float gain) noexcept { masterGain_.store(gain, std::memory_order_relaxed); }
    void setMono(bool mono) noexcept { mono_.store(mono, std::memory_order_relaxed); }

    void computeCrossfaderGains(float& gainA, float& gainB) const noexcept;
    float masterGain() const noexcept { return masterGain_.load(std::memory_order_relaxed); }
    bool isMono() const noexcept { return mono_.load(std::memory_order_relaxed); }

private:
    std::atomic<float> crossfader_{0.0f};
    std::atomic<int> curve_{0};
    std::atomic<bool> reverse_{false};
    std::atomic<float> masterGain_{1.0f};
    std::atomic<bool> mono_{false};
};

} // namespace sonarix

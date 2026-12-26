#pragma once
#include <cmath>
#include <cstdint>

namespace sonarix {

/** Soft-knee brickwall limiter protecting output hardware from digital clipping. */
class Limiter {
public:
    void setEnabled(bool enabled) noexcept { enabled_ = enabled; }
    void setThreshold(float linear) noexcept { threshold_ = linear; }
    void setSampleRate(float sr) noexcept {
        releaseCoeff_ = std::exp(-1.0f / (sr * 0.08f));
    }

    void processStereo(float& l, float& r) noexcept {
        if (!enabled_) return;
        const float peak = std::fmax(std::fabs(l), std::fabs(r));
        if (peak > envelope_) {
            envelope_ = peak;
        } else {
            envelope_ = peak + releaseCoeff_ * (envelope_ - peak);
        }
        float gain = 1.0f;
        if (envelope_ > threshold_) {
            gain = threshold_ / envelope_;
        }
        l = std::tanh(l * gain);
        r = std::tanh(r * gain);
    }

private:
    bool enabled_ = true;
    float threshold_ = 0.95f;
    float envelope_ = 0.0f;
    float releaseCoeff_ = 0.999f;
};

} // namespace sonarix

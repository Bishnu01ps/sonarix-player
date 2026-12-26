#include "Mixer.h"
#include <algorithm>
#include <cmath>

namespace sonarix {

void Mixer::computeCrossfaderGains(float& gainA, float& gainB) const noexcept {
    float x = std::clamp(crossfader_.load(std::memory_order_relaxed), -1.0f, 1.0f);
    if (reverse_.load(std::memory_order_relaxed)) x = -x;
    const float t = (x + 1.0f) * 0.5f; // 0 = full A, 1 = full B

    switch (static_cast<Curve>(curve_.load(std::memory_order_relaxed))) {
        case Curve::Linear:
            gainA = 1.0f - t;
            gainB = t;
            break;
        case Curve::Sharp:
            gainA = t < 0.75f ? 1.0f : (1.0f - t) * 4.0f;
            gainB = t > 0.25f ? 1.0f : t * 4.0f;
            break;
        case Curve::Scratch:
            gainA = t < 0.96f ? 1.0f : (1.0f - t) / 0.04f;
            gainB = t > 0.04f ? 1.0f : t / 0.04f;
            break;
        case Curve::Smooth:
        default: {
            constexpr float kHalfPi = 1.5707963f;
            gainA = std::cos(t * kHalfPi);
            gainB = std::sin(t * kHalfPi);
            break;
        }
    }
}

} // namespace sonarix

#include "EffectsChain.h"
#include <algorithm>
#include <cmath>

namespace sonarix {

void EffectsChain::setSampleRate(float sr) noexcept {
    sampleRate_ = sr > 8000.0f ? sr : 48000.0f;
}

void EffectsChain::processStereo(float& l, float& r) noexcept {
    if (!enabled_.load(std::memory_order_relaxed)) return;
    const int t = type_.load(std::memory_order_relaxed);
    if (t == static_cast<int>(EffectType::None)) return;

    const float mix = std::clamp(dryWet_.load(std::memory_order_relaxed), 0.0f, 1.0f);
    const float fb = std::clamp(feedback_.load(std::memory_order_relaxed), 0.0f, 0.92f);
    const float ms = std::clamp(timeMs_.load(std::memory_order_relaxed), 10.0f, 1800.0f);

    float wetL = l;
    float wetR = r;

    switch (static_cast<EffectType>(t)) {
        case EffectType::Echo:
        case EffectType::Delay: {
            const int delaySamples = std::clamp(static_cast<int>((ms * 0.001f) * sampleRate_), 1, kMaxDelaySamples - 1);
            int readIdx = writeIdx_ - delaySamples;
            if (readIdx < 0) readIdx += kMaxDelaySamples;
            const float dL = delayL_[readIdx];
            const float dR = delayR_[readIdx];
            delayL_[writeIdx_] = l + dL * fb;
            delayR_[writeIdx_] = r + dR * fb;
            wetL = dL;
            wetR = dR;
            break;
        }
        case EffectType::Distortion: {
            const float drive = 1.0f + fb * 12.0f;
            wetL = std::tanh(l * drive);
            wetR = std::tanh(r * drive);
            break;
        }
        case EffectType::BitCrusher: {
            const float levels = std::fmax(4.0f, 64.0f * (1.0f - fb * 0.9f));
            wetL = std::round(l * levels) / levels;
            wetR = std::round(r * levels) / levels;
            break;
        }
        case EffectType::Tremolo: {
            const float rateHz = std::clamp(1000.0f / ms, 0.5f, 20.0f);
            lfoPhase_ += rateHz / sampleRate_;
            if (lfoPhase_ >= 1.0f) lfoPhase_ -= 1.0f;
            const float mod = 0.5f + 0.5f * std::sin(lfoPhase_ * 6.2831853f);
            wetL = l * mod;
            wetR = r * mod;
            break;
        }
        case EffectType::Gate: {
            const float rateHz = std::clamp(1000.0f / ms, 1.0f, 32.0f);
            lfoPhase_ += rateHz / sampleRate_;
            if (lfoPhase_ >= 1.0f) lfoPhase_ -= 1.0f;
            const float gate = lfoPhase_ < (0.25f + fb * 0.5f) ? 1.0f : 0.0f;
            wetL = l * gate;
            wetR = r * gate;
            break;
        }
        case EffectType::Flanger: {
            lfoPhase_ += 0.35f / sampleRate_;
            if (lfoPhase_ >= 1.0f) lfoPhase_ -= 1.0f;
            const int modSamples = 20 + static_cast<int>((0.5f + 0.5f * std::sin(lfoPhase_ * 6.2831853f)) * 220.0f);
            int readIdx = writeIdx_ - modSamples;
            if (readIdx < 0) readIdx += kMaxDelaySamples;
            delayL_[writeIdx_] = l + delayL_[readIdx] * (fb * 0.6f);
            delayR_[writeIdx_] = r + delayR_[readIdx] * (fb * 0.6f);
            wetL = 0.5f * (l + delayL_[readIdx]);
            wetR = 0.5f * (r + delayR_[readIdx]);
            break;
        }
        default:
            break;
    }

    writeIdx_ = (writeIdx_ + 1) % kMaxDelaySamples;
    l = l * (1.0f - mix) + wetL * mix;
    r = r * (1.0f - mix) + wetR * mix;
}

} // namespace sonarix

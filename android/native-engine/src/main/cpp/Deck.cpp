#include "Deck.h"
#include <algorithm>
#include <cmath>

namespace sonarix {

void Deck::setOutputSampleRate(float sr) noexcept {
    outputSampleRate_ = sr > 8000.0f ? sr : 48000.0f;
    gainSmoother_.setSampleRate(outputSampleRate_, 8.0f);
    gainSmoother_.snap(gainTarget_.load(std::memory_order_relaxed));
}

void Deck::loadBuffer(std::shared_ptr<PcmBuffer> buffer) noexcept {
    playing_.store(false, std::memory_order_relaxed);
    ownedBuffer_ = std::move(buffer);
    buffer_.store(ownedBuffer_.get(), std::memory_order_release);
    playhead_.store(0.0, std::memory_order_relaxed);
    slipHead_.store(0.0, std::memory_order_relaxed);
    cueFrame_.store(0.0, std::memory_order_relaxed);
    loopEnabled_.store(false, std::memory_order_relaxed);
    currentSpeed_ = 0.0f;
}

void Deck::unload() noexcept {
    playing_.store(false, std::memory_order_relaxed);
    buffer_.store(nullptr, std::memory_order_release);
    ownedBuffer_.reset();
    playhead_.store(0.0, std::memory_order_relaxed);
    peak_.store(0.0f, std::memory_order_relaxed);
}

void Deck::setPlaying(bool playing) noexcept {
    playing_.store(playing, std::memory_order_relaxed);
    if (!playing && slip_.load(std::memory_order_relaxed)) {
        // Return to background slip position when resuming
        playhead_.store(slipHead_.load(std::memory_order_relaxed), std::memory_order_relaxed);
    }
}

void Deck::setScratchVelocity(float velocity, bool active) noexcept {
    scratchVelocity_.store(velocity, std::memory_order_relaxed);
    scratchActive_.store(active, std::memory_order_relaxed);
}

void Deck::setLoop(double startFrame, double endFrame, bool enabled) noexcept {
    if (endFrame > startFrame) {
        loopStart_.store(startFrame, std::memory_order_relaxed);
        loopEnd_.store(endFrame, std::memory_order_relaxed);
        loopEnabled_.store(enabled, std::memory_order_relaxed);
    } else {
        loopEnabled_.store(false, std::memory_order_relaxed);
    }
}

void Deck::seekFrames(double frame) noexcept {
    const double maxF = durationFrames();
    const double clamped = std::max(0.0, std::min(frame, maxF));
    playhead_.store(clamped, std::memory_order_relaxed);
}

void Deck::jumpToCue(bool play) noexcept {
    playhead_.store(cueFrame_.load(std::memory_order_relaxed), std::memory_order_relaxed);
    playing_.store(play, std::memory_order_relaxed);
}

void Deck::setEq(float low, float mid, float high) noexcept {
    eqLow_.store(std::clamp(low, 0.0f, 2.0f), std::memory_order_relaxed);
    eqMid_.store(std::clamp(mid, 0.0f, 2.0f), std::memory_order_relaxed);
    eqHigh_.store(std::clamp(high, 0.0f, 2.0f), std::memory_order_relaxed);
}

void Deck::setEqKills(bool killLow, bool killMid, bool killHigh) noexcept {
    killLow_.store(killLow, std::memory_order_relaxed);
    killMid_.store(killMid, std::memory_order_relaxed);
    killHigh_.store(killHigh, std::memory_order_relaxed);
}

void Deck::setFilter(float value) noexcept {
    filterAmount_.store(std::clamp(value, -1.0f, 1.0f), std::memory_order_relaxed);
}

double Deck::durationFrames() const noexcept {
    const PcmBuffer* buf = buffer_.load(std::memory_order_acquire);
    return buf ? static_cast<double>(buf->frameCount()) : 0.0;
}

void Deck::renderFrame(float& outL, float& outR) noexcept {
    outL = 0.0f;
    outR = 0.0f;
    const PcmBuffer* buf = buffer_.load(std::memory_order_acquire);
    if (!buf || buf->frameCount() < 2) {
        peak_.store(0.0f, std::memory_order_relaxed);
        return;
    }

    const bool scratching = scratchActive_.load(std::memory_order_relaxed);
    const bool playing = playing_.load(std::memory_order_relaxed);
    const bool braking = braking_.load(std::memory_order_relaxed);
    const float baseRate = targetRate_.load(std::memory_order_relaxed) + pitchBend_.load(std::memory_order_relaxed);
    const float dir = reverse_.load(std::memory_order_relaxed) ? -1.0f : 1.0f;

    float desiredSpeed = 0.0f;
    if (scratching) {
        desiredSpeed = scratchVelocity_.load(std::memory_order_relaxed);
    } else if (playing && !braking) {
        desiredSpeed = baseRate * dir;
    }

    // Inertia smoothing simulates platter spin-up / vinyl brake
    const float slew = scratching ? 0.25f : (braking ? 0.00025f : 0.004f);
    currentSpeed_ += slew * (desiredSpeed - currentSpeed_);

    const double srRatio = static_cast<double>(buf->sampleRate) / static_cast<double>(outputSampleRate_);
    double pos = playhead_.load(std::memory_order_relaxed);
    const double maxFrame = static_cast<double>(buf->frameCount() - 2);

    if (std::fabs(currentSpeed_) < 0.0001f && !playing && !scratching) {
        peak_.store(0.0f, std::memory_order_relaxed);
        return;
    }

    // Linear interpolation (fast & zipper-free for scratching and tempo shifts)
    const size_t i0 = static_cast<size_t>(std::clamp(pos, 0.0, maxFrame));
    const float frac = static_cast<float>(pos - static_cast<double>(i0));
    const float l0 = buf->samples[i0 * 2];
    const float r0 = buf->samples[i0 * 2 + 1];
    const float l1 = buf->samples[(i0 + 1) * 2];
    const float r1 = buf->samples[(i0 + 1) * 2 + 1];
    float l = l0 + frac * (l1 - l0);
    float r = r0 + frac * (r1 - r0);

    // 3-band crossover EQ (one-pole low/high split)
    const float lowC = 0.035f;   // ~250 Hz split at 44.1/48 kHz
    const float highC = 0.40f;   // ~4 kHz split
    lpStateL_ += lowC * (l - lpStateL_);
    lpStateR_ += lowC * (r - lpStateR_);
    hpStateL_ += highC * (l - hpStateL_);
    hpStateR_ += highC * (r - hpStateR_);

    const float lowL = lpStateL_;
    const float lowR = lpStateR_;
    const float highL = l - hpStateL_;
    const float highR = r - hpStateR_;
    const float midL = hpStateL_ - lpStateL_;
    const float midR = hpStateR_ - lpStateR_;

    const float gLow = killLow_.load(std::memory_order_relaxed) ? 0.0f : eqLow_.load(std::memory_order_relaxed);
    const float gMid = killMid_.load(std::memory_order_relaxed) ? 0.0f : eqMid_.load(std::memory_order_relaxed);
    const float gHigh = killHigh_.load(std::memory_order_relaxed) ? 0.0f : eqHigh_.load(std::memory_order_relaxed);

    l = lowL * gLow + midL * gMid + highL * gHigh;
    r = lowR * gLow + midR * gMid + highR * gHigh;

    // Bipolar Color Filter (LPF < 0 < HPF)
    const float filt = filterAmount_.load(std::memory_order_relaxed);
    if (std::fabs(filt) > 0.01f) {
        const float cutoff = filt < 0.0f
                                 ? (1.0f - std::fabs(filt) * 0.94f)
                                 : (0.04f + filt * 0.55f);
        filterStateL_ += cutoff * (l - filterStateL_);
        filterStateR_ += cutoff * (r - filterStateR_);
        if (filt < 0.0f) {
            l = filterStateL_;
            r = filterStateR_;
        } else {
            l -= filterStateL_;
            r -= filterStateR_;
        }
    }

    gainSmoother_.setTarget(gainTarget_.load(std::memory_order_relaxed));
    const float g = gainSmoother_.next();
    outL = l * g;
    outR = r * g;

    const float p = std::fmax(std::fabs(outL), std::fabs(outR));
    const float prevP = peak_.load(std::memory_order_relaxed);
    peak_.store(p > prevP ? p : prevP * 0.9992f, std::memory_order_relaxed);

    // Advance playhead & handle loop wrap
    pos += static_cast<double>(currentSpeed_) * srRatio;
    if (loopEnabled_.load(std::memory_order_relaxed)) {
        const double ls = loopStart_.load(std::memory_order_relaxed);
        const double le = loopEnd_.load(std::memory_order_relaxed);
        if (pos >= le && le > ls) pos = ls + std::fmod(pos - ls, le - ls);
        else if (pos < ls && le > ls) pos = le - std::fmod(ls - pos, le - ls);
    }
    if (pos > maxFrame) {
        pos = maxFrame;
        if (!scratching) playing_.store(false, std::memory_order_relaxed);
    } else if (pos < 0.0) {
        pos = 0.0;
    }
    playhead_.store(pos, std::memory_order_relaxed);

    if (slip_.load(std::memory_order_relaxed) && playing) {
        double sPos = slipHead_.load(std::memory_order_relaxed) + static_cast<double>(baseRate * dir) * srRatio;
        slipHead_.store(std::clamp(sPos, 0.0, maxFrame), std::memory_order_relaxed);
    } else {
        slipHead_.store(pos, std::memory_order_relaxed);
    }
}

} // namespace sonarix

#include "SamplerEngine.h"

namespace sonarix {

void SamplerEngine::loadPad(size_t index, std::shared_ptr<PcmBuffer> buf) noexcept {
    if (index >= kNumPads) return;
    voices_[index].active.store(false, std::memory_order_relaxed);
    voices_[index].ownedBuffer = std::move(buf);
    voices_[index].buffer.store(voices_[index].ownedBuffer.get(), std::memory_order_release);
}

void SamplerEngine::triggerPad(size_t index, float gain, bool loop) noexcept {
    if (index >= kNumPads) return;
    auto& v = voices_[index];
    v.gain.store(gain, std::memory_order_relaxed);
    v.loop.store(loop, std::memory_order_relaxed);
    v.pos.store(0, std::memory_order_relaxed);
    v.active.store(true, std::memory_order_release);
}

void SamplerEngine::stopPad(size_t index) noexcept {
    if (index >= kNumPads) return;
    voices_[index].active.store(false, std::memory_order_relaxed);
}

void SamplerEngine::stopAll() noexcept {
    for (auto& v : voices_) v.active.store(false, std::memory_order_relaxed);
}

void SamplerEngine::renderFrame(float& outL, float& outR) noexcept {
    outL = 0.0f;
    outR = 0.0f;
    for (auto& v : voices_) {
        if (!v.active.load(std::memory_order_acquire)) continue;
        const PcmBuffer* buf = v.buffer.load(std::memory_order_acquire);
        if (!buf || buf->frameCount() == 0) {
            v.active.store(false, std::memory_order_relaxed);
            continue;
        }
        size_t pos = v.pos.load(std::memory_order_relaxed);
        if (pos >= buf->frameCount()) {
            if (v.loop.load(std::memory_order_relaxed)) {
                pos = 0;
            } else {
                v.active.store(false, std::memory_order_relaxed);
                continue;
            }
        }
        const float g = v.gain.load(std::memory_order_relaxed);
        outL += buf->samples[pos * 2] * g;
        outR += buf->samples[pos * 2 + 1] * g;
        v.pos.store(pos + 1, std::memory_order_relaxed);
    }
}

} // namespace sonarix

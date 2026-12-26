#pragma once
#include "WavDecoder.h"
#include <array>
#include <atomic>
#include <memory>

namespace sonarix {

/** 16-slot polyphonic sampler engine allowing simultaneous triggering across banks. */
class SamplerEngine {
public:
    static constexpr size_t kNumPads = 16;

    void loadPad(size_t index, std::shared_ptr<PcmBuffer> buf) noexcept;
    void triggerPad(size_t index, float gain, bool loop) noexcept;
    void stopPad(size_t index) noexcept;
    void stopAll() noexcept;
    void renderFrame(float& outL, float& outR) noexcept;

private:
    struct PadVoice {
        std::shared_ptr<PcmBuffer> ownedBuffer;
        std::atomic<const PcmBuffer*> buffer{nullptr};
        std::atomic<bool> active{false};
        std::atomic<bool> loop{false};
        std::atomic<float> gain{1.0f};
        std::atomic<size_t> pos{0};
    };
    std::array<PadVoice, kNumPads> voices_{};
};

} // namespace sonarix

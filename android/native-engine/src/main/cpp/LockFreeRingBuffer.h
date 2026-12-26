#pragma once
#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstring>
#include <vector>

namespace sonarix {

/**
 * Single-producer, single-consumer lock-free ring buffer for audio callback communication
 * (recording tap, telemetry, and sample transport without mutexes or allocations on RT thread).
 */
template <typename T>
class LockFreeRingBuffer {
public:
    explicit LockFreeRingBuffer(size_t capacityPow2)
        : buffer_(capacityPow2), mask_(capacityPow2 - 1), readPos_(0), writePos_(0) {}

    size_t write(const T* data, size_t count) noexcept {
        const size_t w = writePos_.load(std::memory_order_relaxed);
        const size_t r = readPos_.load(std::memory_order_acquire);
        const size_t avail = buffer_.size() - (w - r);
        const size_t toWrite = count < avail ? count : avail;
        for (size_t i = 0; i < toWrite; ++i) {
            buffer_[(w + i) & mask_] = data[i];
        }
        writePos_.store(w + toWrite, std::memory_order_release);
        return toWrite;
    }

    size_t read(T* out, size_t count) noexcept {
        const size_t r = readPos_.load(std::memory_order_relaxed);
        const size_t w = writePos_.load(std::memory_order_acquire);
        const size_t avail = w - r;
        const size_t toRead = count < avail ? count : avail;
        for (size_t i = 0; i < toRead; ++i) {
            out[i] = buffer_[(r + i) & mask_];
        }
        readPos_.store(r + toRead, std::memory_order_release);
        return toRead;
    }

    void reset() noexcept {
        readPos_.store(0, std::memory_order_relaxed);
        writePos_.store(0, std::memory_order_relaxed);
    }

private:
    std::vector<T> buffer_;
    size_t mask_;
    std::atomic<size_t> readPos_;
    std::atomic<size_t> writePos_;
};

/** One-pole parameter smoother preventing zipper noise on faders, EQ, and jog nudges. */
class ParamSmoother {
public:
    void setSampleRate(float sr, float timeMs = 8.0f) noexcept {
        coeff_ = 1.0f - std::exp(-1.0f / (sr * (timeMs * 0.001f)));
    }
    void setTarget(float target) noexcept { target_ = target; }
    void snap(float val) noexcept { current_ = target_ = val; }
    float next() noexcept {
        current_ += coeff_ * (target_ - current_);
        return current_;
    }
    float value() const noexcept { return current_; }
private:
    float coeff_ = 0.01f;
    float current_ = 0.0f;
    float target_ = 0.0f;
};

} // namespace sonarix

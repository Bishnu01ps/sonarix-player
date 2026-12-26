#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace sonarix {

struct PcmBuffer {
    std::vector<float> samples; // Interleaved stereo float32
    int32_t sampleRate = 44100;
    int32_t channels = 2;
    size_t frameCount() const noexcept { return channels > 0 ? samples.size() / channels : 0; }
};

/**
 * Minimal, dependency-free DRM-free WAV decoder (16/24/32-bit PCM & 32-bit float).
 * Compressed formats (MP3, AAC, M4A, FLAC, OGG, Opus) are decoded on a background worker thread
 * via Android MediaExtractor/MediaCodec into float PCM buffers fed to the Deck.
 */
bool decodeWavFile(const std::string& path, PcmBuffer& out);

} // namespace sonarix

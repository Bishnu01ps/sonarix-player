#include "WavDecoder.h"
#include <cstdio>
#include <cstring>

namespace sonarix {

static uint16_t readU16(const uint8_t* p) {
    return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
}

static uint32_t readU32(const uint8_t* p) {
    return static_cast<uint32_t>(p[0]) |
           (static_cast<uint32_t>(p[1]) << 8) |
           (static_cast<uint32_t>(p[2]) << 16) |
           (static_cast<uint32_t>(p[3]) << 24);
}

bool decodeWavFile(const std::string& path, PcmBuffer& out) {
    FILE* f = std::fopen(path.c_str(), "rb");
    if (!f) return false;

    uint8_t header[12];
    if (std::fread(header, 1, 12, f) != 12 ||
        std::memcmp(header, "RIFF", 4) != 0 ||
        std::memcmp(header + 8, "WAVE", 4) != 0) {
        std::fclose(f);
        return false;
    }

    uint16_t audioFormat = 0;
    uint16_t numChannels = 0;
    uint32_t sampleRate = 0;
    uint16_t bitsPerSample = 0;
    std::vector<uint8_t> rawData;

    uint8_t chunkHeader[8];
    while (std::fread(chunkHeader, 1, 8, f) == 8) {
        const uint32_t chunkSize = readU32(chunkHeader + 4);
        if (std::memcmp(chunkHeader, "fmt ", 4) == 0 && chunkSize >= 16) {
            std::vector<uint8_t> fmt(chunkSize);
            if (std::fread(fmt.data(), 1, chunkSize, f) != chunkSize) {
                std::fclose(f);
                return false;
            }
            audioFormat = readU16(fmt.data());
            numChannels = readU16(fmt.data() + 2);
            sampleRate = readU32(fmt.data() + 4);
            bitsPerSample = readU16(fmt.data() + 14);
        } else if (std::memcmp(chunkHeader, "data", 4) == 0) {
            rawData.resize(chunkSize);
            if (std::fread(rawData.data(), 1, chunkSize, f) != chunkSize) {
                std::fclose(f);
                return false;
            }
        } else {
            std::fseek(f, static_cast<long>(chunkSize + (chunkSize & 1)), SEEK_CUR);
        }
    }
    std::fclose(f);

    if (numChannels == 0 || sampleRate == 0 || rawData.empty()) return false;
    const size_t bytesPerSample = bitsPerSample / 8;
    if (bytesPerSample == 0) return false;
    const size_t totalFrames = rawData.size() / (numChannels * bytesPerSample);
    out.sampleRate = static_cast<int32_t>(sampleRate);
    out.channels = 2;
    out.samples.assign(totalFrames * 2, 0.0f);

    const uint8_t* ptr = rawData.data();
    for (size_t i = 0; i < totalFrames; ++i) {
        float chVals[2] = {0.0f, 0.0f};
        for (uint16_t c = 0; c < numChannels; ++c) {
            const uint8_t* s = ptr + (i * numChannels + c) * bytesPerSample;
            float v = 0.0f;
            if (audioFormat == 1 && bitsPerSample == 16) {
                int16_t iv = static_cast<int16_t>(readU16(s));
                v = static_cast<float>(iv) / 32768.0f;
            } else if (audioFormat == 1 && bitsPerSample == 24) {
                int32_t iv = static_cast<int32_t>(s[0] | (s[1] << 8) | (s[2] << 16));
                if (iv & 0x800000) iv |= ~0xFFFFFF;
                v = static_cast<float>(iv) / 8388608.0f;
            } else if (audioFormat == 3 && bitsPerSample == 32) {
                std::memcpy(&v, s, 4);
            }
            if (c < 2) chVals[c] = v;
        }
        if (numChannels == 1) chVals[1] = chVals[0];
        out.samples[i * 2] = chVals[0];
        out.samples[i * 2 + 1] = chVals[1];
    }
    return true;
}

} // namespace sonarix

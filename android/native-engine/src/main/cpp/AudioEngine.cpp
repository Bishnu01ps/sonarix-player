#include "AudioEngine.h"
#include <algorithm>
#include <cmath>

namespace sonarix {

AudioEngine::AudioEngine() = default;

AudioEngine::~AudioEngine() {
    stop();
}

bool AudioEngine::start(int32_t preferredBufferFrames) {
    stop();
    oboe::AudioStreamBuilder builder;
    builder.setDirection(oboe::Direction::Output)
        ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
        ->setSharingMode(oboe::SharingMode::Exclusive)
        ->setFormat(oboe::AudioFormat::Float)
        ->setChannelCount(2)
        ->setDataCallback(this)
        ->setErrorCallback(this);

    oboe::Result res = builder.openStream(stream_);
    if (res != oboe::Result::OK || !stream_) {
        // Fallback to shared mode if exclusive hardware route is unavailable
        builder.setSharingMode(oboe::SharingMode::Shared);
        res = builder.openStream(stream_);
        if (res != oboe::Result::OK || !stream_) return false;
    }

    const int32_t sr = stream_->getSampleRate();
    const int32_t burst = stream_->getFramesPerBurst();
    sampleRate_.store(sr, std::memory_order_relaxed);
    framesPerBurst_.store(burst, std::memory_order_relaxed);

    const int32_t desiredFrames = std::max(burst, preferredBufferFrames);
    stream_->setBufferSizeInFrames(desiredFrames);

    deckA_.setOutputSampleRate(static_cast<float>(sr));
    deckB_.setOutputSampleRate(static_cast<float>(sr));
    masterFx_.setSampleRate(static_cast<float>(sr));
    limiter_.setSampleRate(static_cast<float>(sr));

    res = stream_->requestStart();
    return res == oboe::Result::OK;
}

void AudioEngine::stop() {
    if (stream_) {
        stream_->requestStop();
        stream_->close();
        stream_.reset();
    }
}

bool AudioEngine::loadWavIntoDeck(int deckIndex, const std::string& filePath) {
    auto buf = std::make_shared<PcmBuffer>();
    if (!decodeWavFile(filePath, *buf)) return false;
    deck(deckIndex).loadBuffer(std::move(buf));
    return true;
}

bool AudioEngine::loadWavIntoSamplePad(int padIndex, const std::string& filePath) {
    auto buf = std::make_shared<PcmBuffer>();
    if (!decodeWavFile(filePath, *buf)) return false;
    sampler_.loadPad(static_cast<size_t>(padIndex), std::move(buf));
    return true;
}

oboe::DataCallbackResult AudioEngine::onAudioReady(oboe::AudioStream* stream, void* audioData, int32_t numFrames) {
    auto* out = static_cast<float*>(audioData);
    float gainA = 1.0f, gainB = 1.0f;
    mixer_.computeCrossfaderGains(gainA, gainB);
    const float masterGain = mixer_.masterGain();
    const bool mono = mixer_.isMono();
    const bool recording = recordingEnabled_.load(std::memory_order_relaxed);

    float maxL = 0.0f;
    float maxR = 0.0f;
    bool clipped = false;

    for (int32_t i = 0; i < numFrames; ++i) {
        float aL = 0.0f, aR = 0.0f;
        float bL = 0.0f, bR = 0.0f;
        float sL = 0.0f, sR = 0.0f;

        deckA_.renderFrame(aL, aR);
        deckB_.renderFrame(bL, bR);
        sampler_.renderFrame(sL, sR);

        float mixL = (aL * gainA + bL * gainB + sL) * masterGain;
        float mixR = (aR * gainA + bR * gainB + sR) * masterGain;

        masterFx_.processStereo(mixL, mixR);

        if (mono) {
            const float m = 0.5f * (mixL + mixR);
            mixL = m;
            mixR = m;
        }

        if (std::fabs(mixL) > 1.0f || std::fabs(mixR) > 1.0f) clipped = true;
        limiter_.processStereo(mixL, mixR);

        out[i * 2] = mixL;
        out[i * 2 + 1] = mixR;

        if (recording) {
            const float pair[2] = {mixL, mixR};
            recordTap_.write(pair, 2);
        }

        maxL = std::fmax(maxL, std::fabs(mixL));
        maxR = std::fmax(maxR, std::fabs(mixR));
    }

    peakL_.store(maxL, std::memory_order_relaxed);
    peakR_.store(maxR, std::memory_order_relaxed);
    clipping_.store(clipped, std::memory_order_relaxed);
    underruns_.store(stream->getXRunCount().value(), std::memory_order_relaxed);
    return oboe::DataCallbackResult::Continue;
}

void AudioEngine::onErrorAfterClose(oboe::AudioStream* /*stream*/, oboe::Result error) {
    if (error == oboe::Result::ErrorDisconnected) {
        // Attempt graceful recovery on headset/Bluetooth/USB route change
        start(framesPerBurst_.load(std::memory_order_relaxed));
    }
}

} // namespace sonarix

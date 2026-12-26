// Host-compilable DSP unit tests for SONARIX Mixer, Limiter, and EffectsChain.
// Compile & run on any host with g++ or clang++:
//   g++ -std=c++17 -I.. ../Mixer.cpp ../EffectsChain.cpp dsp_unit_tests.cpp -o dsp_tests && ./dsp_tests
#include "Mixer.h"
#include "Limiter.h"
#include "EffectsChain.h"
#include <cassert>
#include <cmath>
#include <cstdio>

int main() {
    // 1. Crossfader curves
    sonarix::Mixer mixer;
    float gA = 0.0f, gB = 0.0f;
    mixer.setCurve(static_cast<int>(sonarix::Mixer::Curve::Smooth));
    mixer.setCrossfader(-1.0f);
    mixer.computeCrossfaderGains(gA, gB);
    assert(gA > 0.99f && std::fabs(gB) < 0.01f);

    mixer.setCrossfader(0.0f);
    mixer.computeCrossfaderGains(gA, gB);
    assert(std::fabs(gA - 0.7071f) < 0.01f && std::fabs(gB - 0.7071f) < 0.01f);

    mixer.setReverse(true);
    mixer.setCrossfader(-1.0f);
    mixer.computeCrossfaderGains(gA, gB);
    assert(gB > 0.99f && std::fabs(gA) < 0.01f);

    // 2. Soft-knee limiter suppresses extreme peaks
    sonarix::Limiter limiter;
    limiter.setSampleRate(48000.0f);
    limiter.setEnabled(true);
    float l = 5.0f, r = -5.0f;
    limiter.processStereo(l, r);
    assert(std::fabs(l) <= 1.0f && std::fabs(r) <= 1.0f);

    // 3. Effects chain echo produces wet output after delay
    sonarix::EffectsChain fx;
    fx.setSampleRate(48000.0f);
    fx.setEnabled(true);
    fx.setEffectType(static_cast<int>(sonarix::EffectsChain::EffectType::Echo));
    fx.setDryWet(1.0f);
    fx.setTimeMs(10.0f);
    float impL = 1.0f, impR = 1.0f;
    fx.processStereo(impL, impR);
    float delayedEnergy = 0.0f;
    for (int i = 0; i < 600; ++i) {
        float xL = 0.0f, xR = 0.0f;
        fx.processStereo(xL, xR);
        delayedEnergy += std::fabs(xL);
    }
    assert(delayedEnergy > 0.5f);

    std::puts("PASS: SONARIX native DSP unit tests (Mixer, Limiter, EffectsChain).");
    return 0;
}

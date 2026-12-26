cmake_minimum_required(VERSION 3.22.1)
project(sonarix_engine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(oboe REQUIRED CONFIG)

add_library(
    sonarix_engine
    SHARED
    AudioEngine.cpp
    Deck.cpp
    Mixer.cpp
    EffectsChain.cpp
    SamplerEngine.cpp
    WavDecoder.cpp
    jni_bridge.cpp
)

target_include_directories(sonarix_engine PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})

target_link_libraries(
    sonarix_engine
    oboe::oboe
    log
    android
)

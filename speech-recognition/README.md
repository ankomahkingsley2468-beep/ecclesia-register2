# Ecclesia Register Offline Speech Engine

## Engine
The native speech-to-text engine is **whisper.cpp**, the open-source C/C++ implementation of OpenAI Whisper maintained by ggml-org:
https://github.com/ggml-org/whisper.cpp

The earlier WhisperFlow repository was reviewed as a UI/workflow reference only. The runtime used by this application is whisper.cpp, not a WhisperFlow service and not a paid API. The whisper.cpp project is MIT-licensed; retain its upstream license and notices when distributing builds.

## Platform integration
- **Android:** The shared React secretary UI records microphone audio, converts it to 16 kHz mono PCM WAV, and passes it through the EcclesiaSpeech JavaScript bridge to the JNI library built from whisper.cpp. Model files are downloaded into the app's private files directory.
- **Windows:** Electron records audio in the shared UI, passes WAV data through the preload IPC bridge, and runs the packaged whisper-cli.exe. Model files are downloaded into the user's Ecclesia application data directory.
- **Browser preview:** Uses the browser Web Speech API only as a fallback; it does not claim to be offline.

## Models
The multilingual model files are downloaded on first visit to the Secretary workspace:
- whisper-tiny — default, approximately 75 MiB disk / 273 MB memory.
- whisper-base — optional upgrade, approximately 142 MiB disk / 388 MB memory.
- whisper-small — optional upgrade, approximately 466 MiB disk / 852 MB memory.

Model downloads require an internet connection. After a model is installed, transcription runs locally and does not send audio to a cloud speech service. The app does not bundle the large model files inside the installer.

## Language notes
English (Ghana) and English (US) are passed to Whisper as English. Akan/Twi is experimental: Whisper's multilingual model may attempt automatic language detection, but Twi accuracy is not guaranteed and must be tested with local speakers before operational reliance.

## Build requirements
- Android build: Android NDK and CMake are used to fetch and compile whisper.cpp as a JNI library.
- Windows build: CMake compiles whisper-cli.exe, which is packaged as an Electron extra resource.
- The Android and Windows CI workflows build their native speech runtimes from upstream source; no runtime binary is checked into this repository.

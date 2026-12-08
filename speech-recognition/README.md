# WhisperFlow Speech-to-Text Integration Architecture

Reference Inspected: `https://github.com/namandhakad712/whisperflow`

## Technical Evaluation
- **Core Engine**: `whisper.cpp` (C/C++ port of OpenAI Whisper, MIT License), enabling CPU-only local transcription with zero mandatory API keys.
- **Platform Constraint**: The referenced WhisperFlow repository is primarily a Windows desktop utility (`whisper.cpp` + Windows audio capture). It does not run directly as-is on Android.
- **Modular Solution Implemented**:
  1. **Decoupled Interface (`src/services/speechEngine.ts`)**: Secretary UI calls `startLiveDictation()` and model profile selectors independently of the underlying engine.
  2. **Web / Computer Administration**: Uses Browser Web Speech API when supported, with optional local audio capture fallback.
  3. **Windows Desktop (`windows/main.cjs`)**: Provides an IPC bridge (`whisper:transcribe-local`) invoking a bundled CPU-compatible `whisper-cli.exe` binary with user-downloaded quantized models (`tiny` 32 MB, `base` 78 MB, `small` 244 MB) optimized for 8 GB RAM laptops.
  4. **Android Mobile (`android/`)**: Designed to pair with `whisper.cpp` JNI / Vosk offline model packs without blocking core app installation.
  5. **Language Support & Honesty**: Supports English (`en-GH`, `en-US`) and provides an experimental `ak-TW` (Akan/Twi) selector. Akan transcription is explicitly flagged as experimental until tested against recorded Akan church speech samples.

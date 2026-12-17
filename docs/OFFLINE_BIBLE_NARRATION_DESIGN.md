# Ecclesia Register — Offline Bible Narration Design

Status: implementation design only; no audio engine or narrator has been shipped yet.

## Chosen runtime direction

Use the upstream sherpa-onnx Android Kotlin API as the candidate runtime. It is Apache-2.0 and documents offline Android TTS support. Do not copy HayaiTTS application code into Ecclesia Register; that app is GPL-3.0. The runtime licence does not automatically grant rights to any model or voice weights.

References:
- sherpa-onnx project and licence: https://github.com/k2-fsa/sherpa-onnx
- Android integration guidance: https://k2-fsa.github.io/sherpa/onnx/android/index.html
- TTS model API and model families: https://k2-fsa.github.io/sherpa/onnx/tts/index.html
- Android TTS examples: https://github.com/k2-fsa/sherpa-onnx/tree/master/android

## Initial narrator candidate

Evaluate a compact, quantized English Kokoro model through sherpa-onnx. The official documentation lists Kokoro English models and Android TTS examples. Before selecting a downloadable package, record and verify:
- exact model repository and immutable revision;
- model/voice licence and redistribution permission;
- model archive size and SHA-256;
- supported English voice and pronunciation quality;
- Android ABI coverage and minimum Android version;
- cold-start time, RAM peak, synthesis speed and battery use on a representative mid-range phone.

Do not bundle model weights into the base APK. Provide a model manager with explicit download, checksum verification, pause/resume, retry, storage estimate, delete, and offline-ready status. Default to Wi-Fi only; require a deliberate user setting before mobile-data downloads.

## App integration boundaries

- Keep SpeechNativeBridge dedicated to Whisper speech-to-text. Do not repurpose it.
- Add a separate TTS bridge/service and keep synthesis off the UI thread.
- Stream or synthesize verse-sized/chunked segments; preserve verse order and expose current verse to the React reader.
- Provide play, pause, resume, stop, previous/next verse, previous/next chapter, speed, and a clear playback-progress state.
- Add a foreground media playback service and notification/lock-screen controls only after Android lifecycle and permission behavior is tested.
- Keep a working system-TTS fallback when no neural model is installed. Label it honestly as device voice, not AI narrator.
- If a model is missing or fails, Bible reading, search, bookmarks, notes, study and completion must continue to work.

## Personal voice profiles

Personal voice creation is a separate opt-in feature, not part of the first narrator release. Only permit a voice recording made by the user or a voice for which the user has explicit permission. For teen accounts, require guardian permission before creating a personal voice profile. Keep reference recordings and generated profile data local, protected, with clear preview and delete controls. Never upload a voice sample or train on it by default.

## Release gates

1. Verify runtime and every model/voice licence independently.
2. Build the Android AAR/JNI integration for the app's supported ABIs without changing the application ID or signing configuration.
3. Run offline synthesis with network disabled.
4. Test on physical Android devices for latency, memory, heat, battery, pronunciation, interruption and background playback.
5. Confirm that model download failure and low storage never break Bible reading.
6. Do not claim personal voice cloning or background playback until implemented and physically verified.
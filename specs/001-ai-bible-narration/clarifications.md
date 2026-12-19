# Clarifications: AI Bible Narration

The following decisions resolve the current specification ambiguities based on the user's approved request and repository evidence.

1. **Default narrator:** Preserve Android device TTS and keep it available without any model download. It remains the safe fallback.
2. **AI narrator catalogue:** Show male/female narrator choices only when the exact model/voice assets are available, licensed for intended distribution, and validated. The request for five candidates is a research shortlist, not a requirement to ship five models regardless of quality.
3. **Offline requirement:** After a selected model is downloaded and verified, synthesis must run without a network connection.
4. **Personal voice:** Scope is the user's own voice only, with explicit consent and private local storage. Do not support cloning another person without their informed permission.
5. **Cloud processing:** No automatic remote processing or upload. If an on-device personal voice model cannot meet target-device constraints, do not implement a hidden cloud fallback.
6. **Accent:** Preserve accent characteristics to the extent supported by the model; do not promise exact accent preservation.
7. **Language:** English is the first supported language. Akan/Twi is a separate validation requirement and must not be advertised until an appropriate model passes native-speaker review.
8. **Compatibility:** Preserve the current Bible reader, TinyVoca model, Android package identity, database, signing key, and all existing church features.
9. **Distribution:** Audit code, model weights, and voice datasets independently. Exclude official F5-TTS pretrained weights under CC-BY-NC from general app distribution.
10. **Release:** Feature branch only. No main merge, production deployment, public release, or signed APK distribution without separate explicit approval.

## Remaining evidence questions (not user preference questions)

- Exact target-phone available RAM and storage during synthesis.
- Exact Kokoro archive size/checksum and all voice asset notices for the pinned package.
- Whether Sherpa-ONNX v1.13.8 AAR can load the selected Kokoro package through the needed Kotlin API.
- Whether OpenVoice can run entirely on-device at acceptable quality/performance.
- Whether any tested offline model supports Akan/Twi.

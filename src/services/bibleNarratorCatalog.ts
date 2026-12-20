/**
 * Evidence-backed narrator catalogue metadata.
 *
 * Entries marked research-only are deliberately not selectable in the UI.
 * A successful archive audit is not equivalent to a working Android adapter
 * or approval for redistribution.
 */
export type NarratorCatalogueStatus =
  | "available"
  | "research-only"
  | "requires-device-validation";

export interface NarratorCatalogueEntry {
  id: string;
  label: string;
  engine: "device-tts" | "tiny-voca-worker" | "sherpa-onnx" | "mediapipe-web";
  status: NarratorCatalogueStatus;
  languages: readonly string[];
  voices: readonly {
    id: string;
    label: string;
    presentation: "female" | "male" | "neutral";
  }[];
  sourceUrl?: string;
  archiveSha256?: string;
  licence?: string;
  requiredFiles?: readonly string[];
  notes: string;
}

/**
 * The catalogue records candidates and evidence without making a candidate
 * appear installed or usable. Runtime availability is resolved separately.
 */
export const BIBLE_NARRATOR_CATALOGUE: readonly NarratorCatalogueEntry[] = [
  {
    id: "device-default",
    label: "Device voice",
    engine: "device-tts",
    status: "available",
    languages: ["en-US"],
    voices: [],
    notes:
      "No-download fallback. Actual voice and offline availability depend on the Android TTS engine and installed voice packages.",
  },
  {
    id: "tiny-voca-en-q8-js-v1",
    label: "TinyVoca English",
    engine: "tiny-voca-worker",
    status: "requires-device-validation",
    languages: ["en-US"],
    voices: [
      { id: "F2", label: "Female 2", presentation: "female" },
      { id: "M2", label: "Male 2", presentation: "male" },
    ],
    licence: "Apache-2.0; retain upstream and phonemizer notices",
    notes:
      "Existing optional model. Keep available as the current neural prototype while new Android voices are evaluated.",
  },
  {
    id: "kitten-nano-en-v0_8-int8",
    label: "Kitten Nano 0.8 INT8",
    engine: "sherpa-onnx",
    status: "research-only",
    languages: ["en-US"],
    voices: [
      { id: "0", label: "Male voice 1", presentation: "male" },
      { id: "2", label: "Male voice 2", presentation: "male" },
      { id: "4", label: "Male voice 3", presentation: "male" },
      { id: "6", label: "Male voice 4", presentation: "male" },
      { id: "1", label: "Female voice 1", presentation: "female" },
      { id: "3", label: "Female voice 2", presentation: "female" },
      { id: "5", label: "Female voice 3", presentation: "female" },
      { id: "7", label: "Female voice 4", presentation: "female" },
    ],
    sourceUrl:
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_8-int8.tar.bz2",
    archiveSha256:
      "6fa5be852612ce761094ba74ee6123b4fc4acfefa79bf64dc63acae4a83af2fd",
    licence: "Apache-2.0 model card; review and retain exact archive notices",
    requiredFiles: [
      "model.int8.onnx",
      "voices.bin",
      "tokens.txt",
      "espeak-ng-data/",
    ],
    notes:
      "Archive checksum and required-file inventory passed CI audit. Not selectable until the pinned Sherpa Android inference adapter, exact asset licensing review, and physical-device playback validation pass. English only; no Akan/Twi support is claimed.",
  },
  {
    id: "kokoro-82m-mediapipe-web",
    label: "Kokoro 82M English Narrators",
    engine: "mediapipe-web",
    status: "research-only",
    languages: ["en-US", "en-GB"],
    voices: [
      { id: "af_heart", label: "Heart", presentation: "female" },
      { id: "af_bella", label: "Bella", presentation: "female" },
      { id: "af_nicole", label: "Nicole", presentation: "female" },
      { id: "am_fenrir", label: "Fenrir", presentation: "male" },
      { id: "bf_emma", label: "Emma", presentation: "female" },
    ],
    sourceUrl: "https://huggingface.co/litert-community/Kokoro-82M",
    licence: "Apache-2.0 model package; preserve upstream notices and audit runtime dependencies",
    requiredFiles: ["kokoro_int8_gpu_fp16.litertlm", "MediaPipe Tasks Audio WebAssembly runtime"],
    notes:
      "Five real Kokoro speaker IDs are recorded for implementation. Upstream documents a WebAssembly API and local model path, but the complete locally bundled WebView runtime, offline operation, Android API 24/25 compatibility, memory, and device playback have not been validated. Keep research-only and do not expose as ready. No Akan/Twi support is claimed.",
  },
];

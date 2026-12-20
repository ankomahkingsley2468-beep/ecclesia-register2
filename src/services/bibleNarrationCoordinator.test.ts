import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveBibleNarrator,
  type NarratorDescriptor,
} from "./bibleNarrationCoordinator";
import { BIBLE_NARRATOR_CATALOGUE } from "./bibleNarratorCatalog";

const device: NarratorDescriptor = {
  id: "device-default",
  label: "Device voice",
  engine: "device-tts",
  availability: "ready",
  languages: ["en-US"],
  voices: [],
};

const kitten: NarratorDescriptor = {
  id: "kitten-nano-en-v0_8-int8",
  label: "Kitten Nano",
  engine: "sherpa-onnx",
  availability: "ready",
  languages: ["en-US"],
  voices: [
    { id: "expr-voice-2-f", label: "Voice 2 Female", presentation: "female", language: "en-US" },
    { id: "expr-voice-2-m", label: "Voice 2 Male", presentation: "male", language: "en-US" },
  ],
  downloadBytes: 25_000_000,
  licence: "Apache-2.0",
};

test("device voice is selected by default without a saved choice", () => {
  const result = resolveBibleNarrator({
    narrators: [device, kitten],
    defaultId: device.id,
    language: "en-US",
  });
  assert.equal(result.selectedId, device.id);
  assert.equal(result.reason, "default");
  assert.equal(result.usedFallback, false);
});

test("a ready requested AI narrator is selected", () => {
  const result = resolveBibleNarrator({
    requestedId: kitten.id,
    narrators: [device, kitten],
    defaultId: device.id,
    language: "en-US",
  });
  assert.equal(result.selectedId, kitten.id);
  assert.equal(result.reason, "selected");
  assert.equal(result.usedFallback, false);
});

test("an uninstalled requested narrator falls back to device TTS", () => {
  const result = resolveBibleNarrator({
    requestedId: kitten.id,
    narrators: [device, { ...kitten, availability: "not-installed" }],
    defaultId: device.id,
    language: "en-US",
  });
  assert.equal(result.selectedId, device.id);
  assert.equal(result.reason, "unavailable");
  assert.equal(result.usedFallback, true);
});

test("an unsupported requested narrator falls back when the device voice supports the language", () => {
  const multilingualDevice = { ...device, languages: ["en-US", "ak-GH"] };
  const result = resolveBibleNarrator({
    requestedId: kitten.id,
    narrators: [multilingualDevice, kitten],
    defaultId: device.id,
    language: "ak-GH",
  });
  assert.equal(result.selectedId, device.id);
  assert.equal(result.reason, "unsupported-language");
  assert.equal(result.usedFallback, true);
});

test("no narrator is returned if the device fallback is unavailable", () => {
  const result = resolveBibleNarrator({
    requestedId: kitten.id,
    narrators: [
      { ...device, availability: "error" },
      { ...kitten, availability: "not-installed" },
    ],
    defaultId: device.id,
    language: "en-US",
  });
  assert.equal(result.narrator, null);
  assert.equal(result.reason, "fallback-unavailable");
});
test("a corrupt or failed neural model falls back to the no-download device voice", () => {
  for (const availability of ["error", "unsupported"] as const) {
    const result = resolveBibleNarrator({
      requestedId: kitten.id,
      narrators: [device, { ...kitten, availability }],
      defaultId: device.id,
      language: "en-US",
    });
    assert.equal(result.selectedId, device.id);
    assert.equal(result.usedFallback, true);
    assert.equal(result.reason, "unavailable");
  }
});

test("device narration remains available when no neural model has been downloaded", () => {
  const result = resolveBibleNarrator({
    narrators: [device, { ...kitten, availability: "not-installed" }],
    defaultId: device.id,
    language: "en-US",
  });
  assert.equal(result.selectedId, device.id);
  assert.equal(result.reason, "default");
  assert.equal(result.usedFallback, false);
});

test("Kitten Nano stays research-only until Android inference and device gates pass", () => {
  const kittenEntry = BIBLE_NARRATOR_CATALOGUE.find(
    (entry) => entry.id === "kitten-nano-en-v0_8-int8",
  );
  assert.ok(kittenEntry);
  assert.equal(kittenEntry.status, "research-only");
  assert.equal(kittenEntry.languages.includes("ak-GH"), false);
  assert.equal(kittenEntry.requiredFiles?.includes("model.int8.onnx"), true);
  assert.match(kittenEntry.archiveSha256 || "", /^[a-f0-9]{64}$/);
});

test("Kokoro catalogue records five real speaker IDs but does not advertise an unvalidated runtime", () => {
  const kokoro = BIBLE_NARRATOR_CATALOGUE.find(
    (entry) => entry.id === "kokoro-82m-mediapipe-web",
  );
  assert.ok(kokoro);
  assert.equal(kokoro.engine, "mediapipe-web");
  assert.equal(kokoro.status, "research-only");
  assert.deepEqual(
    kokoro.voices.map((voice) => voice.id),
    ["af_heart", "af_bella", "af_nicole", "am_fenrir", "bf_emma"],
  );
  assert.equal(kokoro.languages.includes("ak-GH"), false);
  assert.match(kokoro.sourceUrl || "", /litert-community\/Kokoro-82M/);
});

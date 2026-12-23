import assert from "node:assert/strict";
import test from "node:test";
import { selectBundledBibleFiles } from "./bibleTranslationLoader";

test("loads only the active primary translation when comparison is disabled", () => {
  assert.deepEqual(selectBundledBibleFiles("KJV", false, "TWI_ASANTE"), [
    { id: "KJV", file: "kjv" },
  ]);
});

test("does not load the full Asante Twi corpus for the starter sample comparison", () => {
  assert.deepEqual(selectBundledBibleFiles("KJV", true, "TWI_PUBLIC_SAMPLE"), [
    { id: "KJV", file: "kjv" },
  ]);
});

test("loads the selected comparison corpus only when comparison is enabled", () => {
  assert.deepEqual(selectBundledBibleFiles("KJV", true, "TWI_ASANTE"), [
    { id: "KJV", file: "kjv" },
    { id: "TWI_ASANTE", file: "twi_asante" },
  ]);
});

test("deduplicates the same translation selected for primary and comparison", () => {
  assert.deepEqual(selectBundledBibleFiles("KJV", true, "KJV"), [
    { id: "KJV", file: "kjv" },
  ]);
});

test("custom/imported translations do not request a bundled corpus", () => {
  assert.deepEqual(selectBundledBibleFiles("MY_IMPORTED_BIBLE", true, "TWI_PUBLIC_SAMPLE"), []);
});

test("comparison disabled ignores a selected bundled comparison translation", () => {
  assert.deepEqual(selectBundledBibleFiles("WEB", false, "TWI_ASANTE"), [
    { id: "WEB", file: "web" },
  ]);
});

test("rejects inherited object property names as custom translation IDs", () => {
  assert.deepEqual(selectBundledBibleFiles("toString", false, "constructor"), []);
});

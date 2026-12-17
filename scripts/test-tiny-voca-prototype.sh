#!/usr/bin/env bash
set -euo pipefail

# Reproducible, isolated smoke test for the upstream tiny-voca plain-JavaScript
# prototype. This does not integrate or redistribute the model in Ecclesia.
WORK_DIR="${1:-$(pwd)/build/tiny-voca-prototype-audit}"
SOURCE_REV="8ecb8f250ef9a7fea00a885662b80053e9de81ed"
MODEL_REV="1e73262226dbf4ef02e9df277e81aaa1db5ce16c"
MODEL_SHA256="8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653"
MODEL_URL="https://huggingface.co/n4ze3m/tiny-voca/resolve/${MODEL_REV}/gguf/tiny-voca-js.gguf"

mkdir -p "$WORK_DIR"
SOURCE_DIR="$WORK_DIR/source"
MODEL_FILE="$WORK_DIR/tiny-voca-js.gguf"

if [[ ! -d "$SOURCE_DIR/.git" ]]; then
  git init "$SOURCE_DIR"
  git -C "$SOURCE_DIR" remote add origin https://github.com/n4ze3m/tiny-voca.git
fi
git -C "$SOURCE_DIR" fetch --depth=1 origin "$SOURCE_REV"
git -C "$SOURCE_DIR" checkout --detach FETCH_HEAD

curl --fail --location --retry 3 --retry-delay 2 "$MODEL_URL" --output "$MODEL_FILE"
printf '%s  %s\n' "$MODEL_SHA256" "$MODEL_FILE" | sha256sum --check -

# Retain the two exact upstream phonemizer notices in the audit output.
for notice in LICENSE.cmudict LICENSE.homograph-data; do
  curl --fail --location --retry 3 --retry-delay 2 \
    "https://huggingface.co/n4ze3m/tiny-voca/resolve/${MODEL_REV}/phonemizer/${notice}" \
    --output "$WORK_DIR/$notice"
done
grep -q "Carnegie Mellon University" "$WORK_DIR/LICENSE.cmudict"
grep -q "Apache License" "$WORK_DIR/LICENSE.homograph-data"

# Synthesize a multi-sentence Bible-style sample with each fixed voice.
node "$SOURCE_DIR/js/say.mjs" \
  "In the beginning God created the heaven and the earth. The Lord is my shepherd; I shall not want. Chapter 3, verse 5." \
  --voice F2 --output "$WORK_DIR/sample-F2.wav" --file "$MODEL_FILE"
node "$SOURCE_DIR/js/say.mjs" \
  "In the beginning God created the heaven and the earth. The Lord is my shepherd; I shall not want. Chapter 3, verse 5." \
  --voice M2 --output "$WORK_DIR/sample-M2.wav" --file "$MODEL_FILE"

# Check WAV structure, 24 kHz mono PCM16 output and non-empty audio.
node --input-type=module - "$WORK_DIR" <<'NODE'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
for (const voice of ["F2", "M2"]) {
  const wav = readFileSync(join(dir, `sample-${voice}.wav`));
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.readUInt16LE(20), 1, "PCM encoding");
  assert.equal(wav.readUInt16LE(22), 1, "mono channel");
  assert.equal(wav.readUInt32LE(24), 24000, "24 kHz sample rate");
  assert.equal(wav.readUInt16LE(34), 16, "16-bit samples");
  assert.ok(wav.length > 44 + 24000, "at least one second of audio");
  const duration = (wav.length - 44) / (2 * 24000);
  console.log(`${voice}: valid 24 kHz mono PCM16 WAV, ${duration.toFixed(2)} seconds`);
}
NODE

cat > "$WORK_DIR/audit-summary.txt" <<EOF
tiny-voca prototype smoke test
Source revision: $SOURCE_REV
Model revision: $MODEL_REV
Model SHA-256: $MODEL_SHA256
Both F2 and M2 inference runs produced structurally valid 24 kHz mono PCM16 WAV files.
The two upstream phonemizer licence notices were retrieved and checked for their expected licence identifiers.
This is a CI/host-runtime smoke test, not an Android device performance or listening-quality certification.
EOF
cat "$WORK_DIR/audit-summary.txt"

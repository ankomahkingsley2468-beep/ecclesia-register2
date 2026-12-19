#!/usr/bin/env bash
set -euo pipefail

URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_8-int8.tar.bz2"
OUT_DIR="${1:-build/model-audit/kitten-nano-en-v0_8-int8}"
mkdir -p "$OUT_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
ARCHIVE="$TMP_DIR/kitten-nano-en-v0_8-int8.tar.bz2"

curl --fail --location --retry 3 --retry-delay 2 "$URL" -o "$ARCHIVE"
ACTUAL_SHA256="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
ARCHIVE_BYTES="$(stat -c%s "$ARCHIVE")"

tar -tjf "$ARCHIVE" > "$OUT_DIR/archive-members.txt"
grep -Eq '(^|/)model\.int8\.onnx$' "$OUT_DIR/archive-members.txt"
grep -Eq '(^|/)voices\.bin$' "$OUT_DIR/archive-members.txt"
grep -Eq '(^|/)tokens\.txt$' "$OUT_DIR/archive-members.txt"
grep -Eq '(^|/)espeak-ng-data/' "$OUT_DIR/archive-members.txt"

mkdir -p "$TMP_DIR/extracted"
tar -xjf "$ARCHIVE" -C "$TMP_DIR/extracted" --no-same-owner

MODEL_FILE="$(find "$TMP_DIR/extracted" -type f -name 'model.int8.onnx' -print -quit)"
VOICES_FILE="$(find "$TMP_DIR/extracted" -type f -name 'voices.bin' -print -quit)"
TOKENS_FILE="$(find "$TMP_DIR/extracted" -type f -name 'tokens.txt' -print -quit)"
test -s "$MODEL_FILE"
test -s "$VOICES_FILE"
test -s "$TOKENS_FILE"

{
  echo "Kitten Nano 0.8 INT8 model archive audit"
  echo "Source: $URL"
  echo "Archive SHA-256: $ACTUAL_SHA256"
  echo "Archive bytes: $ARCHIVE_BYTES"
  echo "Model bytes: $(stat -c%s "$MODEL_FILE")"
  echo "Voices bytes: $(stat -c%s "$VOICES_FILE")"
  echo "Tokens bytes: $(stat -c%s "$TOKENS_FILE")"
  echo "Speaker count: 8"
  echo "Speaker mapping: 0/2/4/6 male; 1/3/5/7 female"
  echo
  echo "Archive members:"
  cat "$OUT_DIR/archive-members.txt"
  echo
  echo "Potential licence/notice/documentation files:"
  find "$TMP_DIR/extracted" -type f \( -iname 'LICENSE*' -o -iname 'COPYING*' -o -iname 'NOTICE*' -o -iname 'COPYRIGHT*' -o -iname 'README*' -o -iname '*licen[cs]e*' \) -printf '%P (%s bytes)\n' | sort
  echo
  echo "eSpeak-NG data file count:"
  find "$TMP_DIR/extracted" -type f -path '*/espeak-ng-data/*' | wc -l
} > "$OUT_DIR/audit-report.txt"

mkdir -p "$OUT_DIR/extracted-notices"
while IFS= read -r file; do
  rel="${file#"$TMP_DIR/extracted"/}"
  dest="$OUT_DIR/extracted-notices/$rel"
  mkdir -p "$(dirname "$dest")"
  cp "$file" "$dest"
done < <(find "$TMP_DIR/extracted" -type f \( -iname 'LICENSE*' -o -iname 'COPYING*' -o -iname 'NOTICE*' -o -iname 'COPYRIGHT*' -o -iname 'README*' -o -iname '*licen[cs]e*' \))

echo "Archive structure audited; review audit-report.txt and extracted-notices before redistribution."

#!/usr/bin/env bash
set -euo pipefail

URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_1-fp16.tar.bz2"
EXPECTED_SHA256="f35dac93754fe2ac97c66e1f468311d0d2130f7f0f5a89bfa1197e09a0cbdec5"
OUT_DIR="${1:-build/model-audit/kitten-nano-en-v0_1-fp16}"
mkdir -p "$OUT_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
ARCHIVE="$TMP_DIR/kitten-nano-en-v0_1-fp16.tar.bz2"

curl --fail --location --retry 3 --retry-delay 2 "$URL" -o "$ARCHIVE"
ACTUAL_SHA256="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
if [[ "$ACTUAL_SHA256" != "$EXPECTED_SHA256" ]]; then
  echo "Model archive SHA-256 mismatch" >&2
  echo "Expected: $EXPECTED_SHA256" >&2
  echo "Actual:   $ACTUAL_SHA256" >&2
  exit 1
fi

tar -tjf "$ARCHIVE" > "$OUT_DIR/archive-members.txt"
mkdir -p "$TMP_DIR/extracted"
tar -xjf "$ARCHIVE" -C "$TMP_DIR/extracted" --no-same-owner

{
  echo "Kitten Nano 0.1 archive audit"
  echo "Source: $URL"
  echo "Expected SHA-256: $EXPECTED_SHA256"
  echo "Actual SHA-256: $ACTUAL_SHA256"
  echo "Archive bytes: $(stat -c%s "$ARCHIVE")"
  echo
  echo "Archive members:"
  cat "$OUT_DIR/archive-members.txt"
  echo
  echo "Potential licence/notice/documentation files:"
  find "$TMP_DIR/extracted" -type f \\( -iname 'LICENSE*' -o -iname 'COPYING*' -o -iname 'NOTICE*' -o -iname 'COPYRIGHT*' -o -iname 'README*' -o -iname '*licen[cs]e*' \\) -printf '%P (%s bytes)\\n' | sort
  echo
  echo "eSpeak-NG data inventory:"
  find "$TMP_DIR/extracted" -type f -path '*/espeak-ng-data/*' -printf '%P (%s bytes)\\n' | sort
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
done < <(find "$TMP_DIR/extracted" -type f \\( -iname 'LICENSE*' -o -iname 'COPYING*' -o -iname 'NOTICE*' -o -iname 'COPYRIGHT*' -o -iname 'README*' -o -iname '*licen[cs]e*' \\))

echo "Archive verified and inventoried. Review audit-report.txt and extracted-notices before any redistribution decision."

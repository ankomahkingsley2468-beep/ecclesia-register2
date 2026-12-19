#!/usr/bin/env bash
set -euo pipefail

# Reproducibly build the sherpa-onnx Android AAR used by Ecclesia Bible narration.
# Run from any directory: scripts/build-sherpa-onnx-android-aar.sh [output-aar-path]

VERSION="v1.13.8"
ARCHIVE="sherpa-onnx-${VERSION}-android.tar.bz2"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/${VERSION}/${ARCHIVE}"
EXPECTED_SHA256="2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT_AAR="${1:-${ROOT_DIR}/build/third_party/sherpa-onnx-${VERSION}.aar}"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT

command -v curl >/dev/null || { echo "curl is required" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum is required" >&2; exit 1; }
command -v tar >/dev/null || { echo "tar is required" >&2; exit 1; }
command -v git >/dev/null || { echo "git is required" >&2; exit 1; }

curl --fail --location --retry 3 --output "${WORK_DIR}/${ARCHIVE}" "${URL}"
echo "${EXPECTED_SHA256}  ${WORK_DIR}/${ARCHIVE}" | sha256sum --check -

mkdir -p "${WORK_DIR}/archive"
tar -xjf "${WORK_DIR}/${ARCHIVE}" -C "${WORK_DIR}/archive"
test -d "${WORK_DIR}/archive/jniLibs" || {
  echo "Pinned release archive did not contain the expected jniLibs directory" >&2
  exit 1
}

git clone --quiet --depth 1 --branch "${VERSION}" https://github.com/k2-fsa/sherpa-onnx.git "${WORK_DIR}/sherpa-onnx"
test "$(git -C "${WORK_DIR}/sherpa-onnx" describe --tags --exact-match)" = "${VERSION}" || {
  echo "Checked out sherpa-onnx source does not match the pinned release tag" >&2
  exit 1
}
AAR_PROJECT="${WORK_DIR}/sherpa-onnx/android/SherpaOnnxAar"
JNI_DEST="${AAR_PROJECT}/sherpa_onnx/src/main/jniLibs"

# Maven Central can temporarily rate-limit shared CI runners. Add its alternate
# official Central endpoint ahead of the canonical hostname for this temporary
# upstream checkout only; keep the original repositories as fallbacks.
python3 - "${AAR_PROJECT}/settings.gradle.kts" <<'PY'
from pathlib import Path
import sys

settings = Path(sys.argv[1])
text = settings.read_text(encoding="utf-8")
needle = "        mavenCentral()"
mirror = """        maven {
            name = "MavenCentralAlternateEndpoint"
            url = uri("https://repo1.maven.org/maven2/")
        }
        mavenCentral()"""
if "MavenCentralAlternateEndpoint" not in text:
    count = text.count(needle)
    if count != 2:
        raise SystemExit(
            f"Expected exactly 2 Maven Central repository declarations; found {count}"
        )
    text = text.replace(needle, mirror)
    settings.write_text(text, encoding="utf-8")
PY

for abi in arm64-v8a armeabi-v7a x86 x86_64; do
  source_dir="${WORK_DIR}/archive/jniLibs/${abi}"
  test -d "${source_dir}" || {
    echo "Pinned release is missing required upstream ABI directory: ${abi}" >&2
    exit 1
  }
  mkdir -p "${JNI_DEST}/${abi}"
  cp -a "${source_dir}/." "${JNI_DEST}/${abi}/"
done

# Retry transient repository throttling/network failures after trying the
# alternate Central endpoint. Fail promptly on the final attempt with full logs.
gradle_attempt=1
while true; do
  if (
    cd "${AAR_PROJECT}"
    ./gradlew --no-daemon --stacktrace :sherpa_onnx:assembleRelease
  ); then
    break
  fi
  if test "${gradle_attempt}" -ge 3; then
    echo "Sherpa-ONNX AAR build failed after ${gradle_attempt} attempts" >&2
    exit 1
  fi
  delay=$((gradle_attempt * 20))
  echo "Sherpa-ONNX dependency resolution failed; retrying in ${delay}s (attempt $((gradle_attempt + 1))/3)" >&2
  sleep "${delay}"
  gradle_attempt=$((gradle_attempt + 1))
done

BUILT_AAR="${AAR_PROJECT}/sherpa_onnx/build/outputs/aar/sherpa_onnx-release.aar"
test -s "${BUILT_AAR}" || {
  echo "AAR build completed without producing the expected output" >&2
  exit 1
}
mkdir -p "$(dirname "${OUTPUT_AAR}")"
cp "${BUILT_AAR}" "${OUTPUT_AAR}"

# Preserve the upstream licence alongside the generated binary so downstream
# packaging/release steps can include the required third-party notice.
UPSTREAM_LICENSE="${WORK_DIR}/sherpa-onnx/LICENSE"
test -s "${UPSTREAM_LICENSE}" || {
  echo "Pinned upstream source is missing its LICENSE file" >&2
  exit 1
}
cp "${UPSTREAM_LICENSE}" "${OUTPUT_AAR%.aar}-LICENSE.txt"
if test -s "${WORK_DIR}/sherpa-onnx/NOTICE"; then
  cp "${WORK_DIR}/sherpa-onnx/NOTICE" "${OUTPUT_AAR%.aar}-NOTICE.txt"
fi

echo "Built verified sherpa-onnx AAR: ${OUTPUT_AAR}"
echo "Preserved upstream licence: ${OUTPUT_AAR%.aar}-LICENSE.txt"

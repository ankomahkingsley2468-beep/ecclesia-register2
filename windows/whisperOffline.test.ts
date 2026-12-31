import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createWhisperManager } = require('./whisperManager.cjs');

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

let cachedLinuxBinaryDir: string | null = null;

async function ensureLinuxWhisperBinary(): Promise<string | null> {
  const preExisting = '/tmp/whisper-check/whisper-bin-ubuntu-x64/whisper-cli';
  if (fs.existsSync(preExisting)) {
    return preExisting;
  }
  if (cachedLinuxBinaryDir && fs.existsSync(path.join(cachedLinuxBinaryDir, 'whisper-cli'))) {
    return path.join(cachedLinuxBinaryDir, 'whisper-cli');
  }
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    return null;
  }
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-bin-linux-'));
  tempDirs.push(dest);
  const tgzPath = path.join(dest, 'whisper-bin-ubuntu-x64.tar.gz');
  const resp = await fetch('https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-ubuntu-x64.tar.gz');
  if (!resp.ok) return null;
  fs.writeFileSync(tgzPath, Buffer.from(await resp.arrayBuffer()));
  execFileSync('tar', ['-xzf', tgzPath, '-C', dest]);
  const candidate = path.join(dest, 'whisper-bin-ubuntu-x64', 'whisper-cli');
  if (!fs.existsSync(candidate)) return null;
  cachedLinuxBinaryDir = path.dirname(candidate);
  return candidate;
}

describe('Phase 3: Offline Whisper.cpp model management & real audio transcription', () => {
  it('returns crisp errors when binary or model weights are missing or WAV buffer is invalid', async () => {
    const userDataDir = makeTempDir('ecclesia-whisper-missing-');
    const mgrNoBin = createWhisperManager({ userDataDir, binaryPath: '/nonexistent/whisper-cli' });

    const missingBin = await mgrNoBin.transcribeAudio({
      audioBytes: Buffer.alloc(64),
      modelId: 'whisper-tiny-q5',
      language: 'en-GH',
    });
    assert.equal(missingBin.ok, false);
    assert.equal(missingBin.code, 'binary_missing');

    // A placeholder executable is sufficient here: the missing-model path
    // returns before the binary is spawned. Keep this test fully offline.
    const binaryPath = path.join(userDataDir, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
    fs.writeFileSync(binaryPath, '');
    const mgrWithBin = createWhisperManager({ userDataDir, binaryPath });
    const missingModel = await mgrWithBin.transcribeAudio({
      audioBytes: Buffer.alloc(64),
      modelId: 'whisper-tiny-q5',
      language: 'en-GH',
    });
    assert.equal(missingModel.ok, false);
    assert.equal(missingModel.code, 'model_missing');
  });

  it('downloads real GGML model weights with SHA-256 verification, transcribes real speech 100% offline, and cleanly deletes model', { skip: process.env.RUN_WHISPER_INTEGRATION !== '1' }, async () => {
    const binaryPath = await ensureLinuxWhisperBinary();
    assert.ok(binaryPath, 'Linux whisper-cli test binary required for offline execution test');

    const userDataDir = makeTempDir('ecclesia-whisper-real-');
    const progressPoints: number[] = [];
    const mgr = createWhisperManager({ userDataDir, binaryPath });

    // 1. Download genuine ggml-tiny-q5_1.bin model weights (~32 MB)
    const dl = await mgr.downloadModel('whisper-tiny-q5', {
      onProgress: (p: { percent: number }) => progressPoints.push(p.percent),
    });
    assert.equal(dl.ok, true, `Download error: ${dl.error}`);
    assert.equal(dl.sizeBytes, 32152673);
    assert.equal(dl.sha256, '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7');
    assert.equal(progressPoints.includes(100), true);
    assert.equal(fs.existsSync(dl.filePath), true);

    const verification = await mgr.verifyModel('whisper-tiny-q5');
    assert.equal(verification.ok, true);

    // Confirm invalid audio rejected even when binary and model exist
    const badWav = await mgr.transcribeAudio({
      audioBytes: Buffer.from('not-a-wav-file'),
      modelId: 'whisper-tiny-q5',
      language: 'en-GH',
    });
    assert.equal(badWav.ok, false);
    assert.equal(badWav.code, 'invalid_audio');

    // 2. Fetch official whisper.cpp JFK speech WAV sample before verifying offline execution
    const jfkResp = await fetch('https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/samples/jfk.wav');
    assert.equal(jfkResp.ok, true, 'Failed to fetch JFK WAV test audio sample');
    const jfkBytes = Buffer.from(await jfkResp.arrayBuffer());
    assert.ok(jfkBytes.byteLength > 10000);

    // 3. Run offline transcription using a locked-down manager with fetch blocked
    const offlineMgr = createWhisperManager({
      userDataDir,
      binaryPath,
      fetchImpl: () => {
        throw new Error('Network calls are forbidden during offline transcription');
      },
    });
    const tx = await offlineMgr.transcribeAudio({
      audioBytes: jfkBytes,
      modelId: 'whisper-tiny-q5',
      language: 'en-GH',
    });
    assert.equal(tx.ok, true, `Offline transcription error: ${tx.error}`);
    assert.match(tx.transcript.toLowerCase(), /fellow americans/);
    assert.match(tx.transcript.toLowerCase(), /country can do for you/);

    // Verify temp wav files in whisper-tmp were cleaned up
    assert.equal(fs.readdirSync(mgr.tmpDir).length, 0);

    // 4. Verify removal removes binary model weights and updates manifest
    const removed = mgr.removeModel('whisper-tiny-q5');
    assert.equal(removed.ok, true);
    assert.equal(fs.existsSync(dl.filePath), false);
    const listedAfter = mgr.listModels().models.find((m: any) => m.id === 'whisper-tiny-q5');
    assert.equal(listedAfter.installed, false);
  });
});

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const WHISPER_MODEL_CATALOG = [
  {
    id: 'whisper-tiny-q5',
    name: 'Whisper Tiny (Quantized Q5_1)',
    fileName: 'ggml-tiny-q5_1.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/0b364b566045a405be7225ee1e415a073e04da77/ggml-tiny-q5_1.bin',
    expectedBytes: 32152673,
    sha256: '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7',
    sizeLabel: '32 MB',
    ramEstimate: '~250 MB RAM',
    languages: 'English (Fast)',
  },
  {
    id: 'whisper-base-en',
    name: 'Whisper Base (English)',
    fileName: 'ggml-base.en.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/0b364b566045a405be7225ee1e415a073e04da77/ggml-base.en.bin',
    expectedBytes: 147964211,
    sha256: 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002',
    sizeLabel: '148 MB',
    ramEstimate: '~450 MB RAM',
    languages: 'English (Standard & Ghanaian Accent)',
  },
  {
    id: 'whisper-small-multi',
    name: 'Whisper Small (Quantized Q5_1 Multilingual)',
    fileName: 'ggml-small-q5_1.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/0b364b566045a405be7225ee1e415a073e04da77/ggml-small-q5_1.bin',
    expectedBytes: 190085487,
    sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb',
    sizeLabel: '190 MB',
    ramEstimate: '~850 MB RAM',
    languages: 'Multilingual (Experimental Akan/Twi phonetic fallback)',
  },
];

function getCatalogModel(modelId) {
  return WHISPER_MODEL_CATALOG.find((m) => m.id === modelId) || null;
}

function resolveInsideDir(baseDir, targetPath) {
  const baseResolved = path.resolve(baseDir);
  const fullResolved = path.resolve(targetPath);
  if (!fullResolved.startsWith(baseResolved + path.sep)) {
    throw new Error('Path traversal outside permitted directory is blocked.');
  }
  return fullResolved;
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function mapWhisperLanguage(language) {
  if (!language || typeof language !== 'string') return 'en';
  if (language.startsWith('en')) return 'en';
  if (language === 'ak-TW' || language.startsWith('ak')) return 'auto';
  return language.slice(0, 2).toLowerCase();
}

function resolveWhisperBinary(options = {}) {
  const exeName = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const candidates = [
    options.binaryPath,
    process.env.WHISPER_CLI_PATH,
    options.resourcesPath ? path.join(options.resourcesPath, 'bin', exeName) : null,
    path.join(__dirname, 'bin', exeName),
    path.join(__dirname, '..', 'speech-recognition', 'bin', exeName),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return path.resolve(candidate);
      }
    } catch {
      // continue checking next candidate
    }
  }
  return null;
}

function createWhisperManager(options = {}) {
  if (!options.userDataDir) {
    throw new Error('userDataDir is required for WhisperManager.');
  }
  const userDataDir = path.resolve(options.userDataDir);
  const modelsDir = path.join(userDataDir, 'whisper-models');
  const tmpDir = path.join(userDataDir, 'whisper-tmp');
  const manifestPath = path.join(modelsDir, 'models-manifest.json');
  const downloadImpl = options.fetchImpl || fetch;

  fs.mkdirSync(modelsDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  function readManifest() {
    try {
      if (!fs.existsSync(manifestPath)) return {};
      return JSON.parse(fs.readFileSync(manifestPath, 'utf8')) || {};
    } catch {
      return {};
    }
  }

  function writeManifest(manifest) {
    fs.mkdirSync(modelsDir, { recursive: true });
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  }

  function getModelPath(modelId) {
    const model = getCatalogModel(modelId);
    if (!model) return null;
    return resolveInsideDir(modelsDir, path.join(modelsDir, model.fileName));
  }

  function listModels() {
    const manifest = readManifest();
    const binaryPath = resolveWhisperBinary(options);
    return {
      modelsDir,
      binaryAvailable: Boolean(binaryPath),
      binaryPath: binaryPath || '',
      models: WHISPER_MODEL_CATALOG.map((m) => {
        const filePath = getModelPath(m.id);
        const exists = Boolean(filePath && fs.existsSync(filePath));
        const statSize = exists ? fs.statSync(filePath).size : 0;
        const manifestEntry = manifest[m.id];
        const installed = exists && statSize > 1024;
        const verified = Boolean(
          installed &&
            manifestEntry &&
            manifestEntry.sha256 === m.sha256 &&
            statSize === m.expectedBytes
        );
        return {
          ...m,
          installed,
          verified,
          sizeOnDisk: statSize,
          installedAt: manifestEntry?.installedAt || null,
          filePath: exists ? filePath : '',
        };
      }),
    };
  }

  async function verifyModel(modelId) {
    const model = getCatalogModel(modelId);
    if (!model) {
      return { ok: false, error: `Unknown Whisper model profile: ${modelId}` };
    }
    const filePath = getModelPath(modelId);
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: `${model.name} is not downloaded yet.` };
    }
    const size = fs.statSync(filePath).size;
    if (size !== model.expectedBytes) {
      return {
        ok: false,
        error: `Model file size mismatch for ${model.fileName} (expected ${model.expectedBytes} bytes, found ${size}).`,
      };
    }
    const sha256 = await computeFileSha256(filePath);
    if (sha256 !== model.sha256) {
      return {
        ok: false,
        error: `Checksum verification failed for ${model.fileName}. Re-download the model weights.`,
      };
    }
    const manifest = readManifest();
    manifest[modelId] = {
      id: model.id,
      fileName: model.fileName,
      sizeBytes: size,
      sha256,
      verified: true,
      installedAt: manifest[modelId]?.installedAt || new Date().toISOString(),
    };
    writeManifest(manifest);
    return { ok: true, modelId, filePath, sizeBytes: size, sha256 };
  }

  async function downloadModel(modelId, opts = {}) {
    const model = getCatalogModel(modelId);
    if (!model) {
      return { ok: false, error: `Unsupported model ID: ${modelId}` };
    }

    const destPath = getModelPath(modelId);
    const partPath = `${destPath}.part`;
    fs.mkdirSync(modelsDir, { recursive: true });

    try {
      const response = await downloadImpl(model.url, { signal: opts.signal });
      if (!response.ok || !response.body) {
        return { ok: false, error: `Download failed (${response.status || 'network error'}).` };
      }

      const contentLengthHeader = Number(response.headers?.get?.('content-length') || 0);
      const totalBytes = contentLengthHeader > 0 ? contentLengthHeader : model.expectedBytes;

      const hash = crypto.createHash('sha256');
      const writeStream = fs.createWriteStream(partPath);
      const reader = response.body.getReader();
      let downloadedBytes = 0;
      let lastReportedPct = -1;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            const buf = Buffer.from(value);
            hash.update(buf);
            if (!writeStream.write(buf)) {
              await new Promise((resolve) => writeStream.once('drain', resolve));
            }
            downloadedBytes += buf.byteLength;
            const percent = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
            if (typeof opts.onProgress === 'function' && percent !== lastReportedPct) {
              lastReportedPct = percent;
              opts.onProgress({
                modelId,
                downloadedBytes,
                totalBytes,
                percent,
              });
            }
          }
        }
      } finally {
        await new Promise((resolve, reject) => {
          writeStream.end((err) => (err ? reject(err) : resolve()));
        });
      }

      const computedSha = hash.digest('hex');
      const expectedSha = opts.expectedSha256Override || model.sha256;
      const expectedSize = opts.expectedBytesOverride || model.expectedBytes;

      if (downloadedBytes !== expectedSize) {
        fs.rmSync(partPath, { force: true });
        return {
          ok: false,
          error: `Downloaded model size mismatch (expected ${expectedSize} bytes, received ${downloadedBytes}).`,
        };
      }
      if (computedSha !== expectedSha) {
        fs.rmSync(partPath, { force: true });
        return {
          ok: false,
          error: 'Downloaded model checksum mismatch. Partial file discarded.',
        };
      }

      fs.renameSync(partPath, destPath);
      const manifest = readManifest();
      manifest[modelId] = {
        id: model.id,
        fileName: model.fileName,
        sizeBytes: downloadedBytes,
        sha256: computedSha,
        verified: true,
        installedAt: new Date().toISOString(),
      };
      writeManifest(manifest);

      return {
        ok: true,
        modelId,
        filePath: destPath,
        sizeBytes: downloadedBytes,
        sha256: computedSha,
      };
    } catch (err) {
      fs.rmSync(partPath, { force: true });
      return {
        ok: false,
        error: err?.name === 'AbortError' ? 'Model download cancelled.' : err?.message || 'Model download failed.',
      };
    }
  }

  function removeModel(modelId) {
    const model = getCatalogModel(modelId);
    if (!model) {
      return { ok: false, error: `Unknown model ID: ${modelId}` };
    }
    const filePath = getModelPath(modelId);
    if (filePath && fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
    }
    if (filePath && fs.existsSync(`${filePath}.part`)) {
      fs.rmSync(`${filePath}.part`, { force: true });
    }
    const manifest = readManifest();
    delete manifest[modelId];
    writeManifest(manifest);
    return { ok: true, modelId };
  }

  async function transcribeAudio({ audioBytes, audioFilePath, modelId = 'whisper-tiny-q5', language = 'en-GH', timeoutMs = 120000 }) {
    const binaryPath = resolveWhisperBinary(options);
    if (!binaryPath) {
      return {
        ok: false,
        code: 'binary_missing',
        error: 'Offline whisper-cli engine binary is missing from this desktop package.',
      };
    }

    const model = getCatalogModel(modelId);
    if (!model) {
      return { ok: false, code: 'model_invalid', error: `Unsupported Whisper model: ${modelId}` };
    }
    const modelPath = getModelPath(modelId);
    if (!modelPath || !fs.existsSync(modelPath)) {
      return {
        ok: false,
        code: 'model_missing',
        error: `${model.name} is not downloaded yet. Open Speech Models & Language to download the model weights.`,
      };
    }

    let createdTempFile = null;
    let wavPath = null;

    try {
      if (audioBytes !== undefined && audioBytes !== null) {
        const buf = Buffer.isBuffer(audioBytes) ? audioBytes : Buffer.from(audioBytes);
        if (buf.byteLength < 44 || buf.subarray(0, 4).toString('ascii') !== 'RIFF') {
          return {
            ok: false,
            code: 'invalid_audio',
            error: 'Recorded audio buffer is empty or not a valid PCM WAV stream.',
          };
        }
        createdTempFile = resolveInsideDir(tmpDir, path.join(tmpDir, `clip_${crypto.randomUUID()}.wav`));
        fs.writeFileSync(createdTempFile, buf);
        wavPath = createdTempFile;
      } else if (typeof audioFilePath === 'string' && audioFilePath.trim()) {
        const resolvedInput = path.resolve(audioFilePath.trim());
        if (!fs.existsSync(resolvedInput) || fs.statSync(resolvedInput).size < 44) {
          return {
            ok: false,
            code: 'invalid_audio',
            error: 'Audio input file is missing or empty.',
          };
        }
        wavPath = resolvedInput;
      } else {
        return {
          ok: false,
          code: 'invalid_audio',
          error: 'No microphone audio was captured for transcription.',
        };
      }

      const binDir = path.dirname(binaryPath);
      const env = { ...process.env };
      if (process.platform === 'linux') {
        env.LD_LIBRARY_PATH = env.LD_LIBRARY_PATH ? `${binDir}:${env.LD_LIBRARY_PATH}` : binDir;
      } else if (process.platform === 'win32') {
        env.PATH = env.PATH ? `${binDir};${env.PATH}` : binDir;
      }

      const whisperLang = mapWhisperLanguage(language);
      const started = Date.now();

      const execResult = await new Promise((resolve) => {
        const proc = spawn(
          binaryPath,
          ['-m', modelPath, '-f', wavPath, '-l', whisperLang, '-nt', '-np'],
          { shell: false, env, windowsHide: true }
        );

        let stdout = '';
        let stderr = '';
        let timedOut = false;

        const timer = setTimeout(() => {
          timedOut = true;
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
        }, timeoutMs);

        proc.stdout.on('data', (chunk) => {
          stdout += chunk.toString('utf8');
        });
        proc.stderr.on('data', (chunk) => {
          stderr += chunk.toString('utf8');
        });
        proc.on('error', (err) => {
          clearTimeout(timer);
          resolve({ code: -1, stdout, stderr: err.message, timedOut });
        });
        proc.on('close', (code) => {
          clearTimeout(timer);
          resolve({ code, stdout, stderr, timedOut });
        });
      });

      const durationMs = Date.now() - started;
      if (execResult.timedOut) {
        return {
          ok: false,
          code: 'timeout',
          error: 'Offline transcription timed out before completing.',
        };
      }
      if (execResult.code !== 0) {
        return {
          ok: false,
          code: 'transcription_failed',
          error: `Whisper engine exited cleanly with code ${execResult.code}: ${execResult.stderr.slice(0, 220)}`,
        };
      }

      const transcript = execResult.stdout
        .replace(/\[BLANK_AUDIO\]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      return {
        ok: true,
        transcript,
        modelId,
        language: whisperLang,
        durationMs,
        experimentalLanguageNotice:
          language === 'ak-TW'
            ? 'Akan/Twi offline recognition uses multilingual phonetic fallback and should be reviewed carefully.'
            : undefined,
      };
    } finally {
      if (createdTempFile) {
        fs.rmSync(createdTempFile, { force: true });
      }
    }
  }

  return {
    modelsDir,
    tmpDir,
    listModels,
    verifyModel,
    downloadModel,
    removeModel,
    transcribeAudio,
    getModelPath,
    resolveBinary: () => resolveWhisperBinary(options),
  };
}

module.exports = {
  WHISPER_MODEL_CATALOG,
  getCatalogModel,
  mapWhisperLanguage,
  resolveWhisperBinary,
  createWhisperManager,
};

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const userDataDir = app.getPath('userData');
const dbFilePath = path.join(userDataDir, 'church_ecosystem_local.db');
const speechModelDir = path.join(userDataDir, 'speech-models');
const speechModels = {
  'whisper-tiny': 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin',
  'whisper-base': 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin',
  'whisper-small': 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
};

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 1024, minHeight: 700,
    title: 'Ecclesia Register — Church Management System',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  const bundledIndexCandidates = [path.join(__dirname, 'app-dist', 'index.html'), path.join(__dirname, '..', 'dist', 'index.html')];
  const bundledIndex = bundledIndexCandidates.find((candidate) => fs.existsSync(candidate));
  if (bundledIndex) win.loadFile(bundledIndex); else win.loadURL('http://localhost:3000');
}

ipcMain.handle('speech:get-model-status', () => {
  fs.mkdirSync(speechModelDir, { recursive: true });
  return Object.fromEntries(Object.keys(speechModels).map((id) => [id, fs.existsSync(path.join(speechModelDir, id + '.bin'))]));
});

ipcMain.handle('speech:download-model', async (_event, modelId) => {
  const url = speechModels[modelId];
  if (!url) return { ok: false, error: 'Unknown speech model.' };
  fs.mkdirSync(speechModelDir, { recursive: true });
  const target = path.join(speechModelDir, modelId + '.bin');
  const temp = target + '.download';
  try {
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok || !response.body) throw new Error('Model download failed: HTTP ' + response.status);
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(temp));
    if (fs.statSync(temp).size < 1024 * 1024) throw new Error('Downloaded model file is incomplete.');
    fs.renameSync(temp, target);
    return { ok: true };
  } catch (error) {
    try { fs.rmSync(temp, { force: true }); } catch {}
    return { ok: false, error: error.message || 'Model download failed.' };
  }
});

ipcMain.handle('speech:transcribe-wav', async (_event, { audioBase64, modelId, language }) => {
  if (!speechModels[modelId]) return { ok: false, error: 'Unknown speech model.' };
  if (typeof audioBase64 !== 'string' || audioBase64.length > 100_000_000) return { ok: false, error: 'Recording is too long or invalid.' };
  const modelPath = path.join(speechModelDir, modelId + '.bin');
  const whisperBin = path.join(process.resourcesPath || __dirname, 'bin', 'whisper-cli.exe');
  if (!fs.existsSync(whisperBin)) return { ok: false, error: 'The bundled Whisper.cpp engine is missing from this Windows build.' };
  if (!fs.existsSync(modelPath)) return { ok: false, error: 'Download the selected speech model first.' };
  const wavPath = path.join(speechModelDir, 'recording-' + Date.now() + '.wav');
  try {
    fs.writeFileSync(wavPath, Buffer.from(audioBase64, 'base64'));
    return await new Promise((resolve) => {
      const proc = spawn(whisperBin, ['-m', modelPath, '-f', wavPath, '-l', language === 'ak-TW' ? 'auto' : 'en', '--no-timestamps'], { windowsHide: true });
      let stdout = ''; let stderr = '';
      proc.stdout.on('data', (data) => { stdout += data.toString(); });
      proc.stderr.on('data', (data) => { stderr += data.toString(); });
      proc.on('error', (error) => resolve({ ok: false, error: error.message }));
      proc.on('close', (code) => resolve(code === 0 ? { ok: true, transcript: stdout.trim() } : { ok: false, error: stderr.trim() || 'Whisper transcription failed.' }));
    });
  } finally {
    try { fs.rmSync(wavPath, { force: true }); } catch {}
  }
});

ipcMain.handle('app:get-storage-info', () => ({ dbFilePath, version: app.getVersion() }));
app.whenReady().then(createMainWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

// Persistent local database in user AppData so upgrades never delete church records
const userDataDir = app.getPath('userData');
const dbFilePath = path.join(userDataDir, 'church_ecosystem_local.db');

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'Ecclesia Register — Church Management System',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Load bundled offline web app build or embedded local server
  const bundledIndexCandidates = [
    path.join(__dirname, 'app-dist', 'index.html'),
    path.join(__dirname, '..', 'dist', 'index.html'),
  ];
  const bundledIndex = bundledIndexCandidates.find((candidate) => fs.existsSync(candidate));
  if (bundledIndex) {
    win.loadFile(bundledIndex);
  } else {
    win.loadURL('http://localhost:3000');
  }
}

ipcMain.handle('whisper:transcribe-local', async (_event, { audioWavPath, modelPath, language }) => {
  // Executes local whisper.cpp binary (no paid API key, CPU-compatible)
  const whisperBin = path.join(process.resourcesPath || __dirname, 'bin', 'whisper-cli.exe');
  if (!fs.existsSync(whisperBin) || !fs.existsSync(modelPath)) {
    return { ok: false, error: 'Whisper.cpp model not downloaded yet. Download model from Secretary -> Speech Models.' };
  }
  return new Promise((resolve) => {
    const proc = spawn(whisperBin, ['-m', modelPath, '-f', audioWavPath, '-l', language || 'en', '--no-timestamps']);
    let stdout = '';
    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.on('close', (code) => {
      resolve({ ok: code === 0, transcript: stdout.trim() });
    });
  });
});

ipcMain.handle('app:get-storage-info', () => ({
  dbFilePath,
  version: app.getVersion(),
}));

app.whenReady().then(createMainWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

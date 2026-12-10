const path = require('node:path');
const fs = require('node:fs');
const { createWhisperManager } = require('./whisperManager.cjs');

function loadDesktopBackendModule(customBackendPath) {
  const candidates = [
    customBackendPath,
    path.join(__dirname, 'backend-dist', 'desktop-backend.cjs'),
  ].filter(Boolean);

  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      'Compiled desktop backend bundle (windows/backend-dist/desktop-backend.cjs) was not found. Run build:windows-bundle first.'
    );
  }
  return require(found);
}

function createDesktopController(options = {}) {
  if (!options.userDataDir) {
    throw new Error('userDataDir is required for DesktopController.');
  }

  const userDataDir = path.resolve(options.userDataDir);
  const appDistDir =
    options.appDistDir ||
    [
      path.join(__dirname, 'app-dist'),
      path.join(__dirname, '..', 'dist'),
    ].find((p) => fs.existsSync(path.join(p, 'index.html'))) ||
    '';

  const schemaPath =
    options.schemaPath ||
    [
      path.join(__dirname, 'backend-dist', 'database', 'schema.sql'),
      path.join(__dirname, '..', 'database', 'schema.sql'),
    ].find((p) => fs.existsSync(p));

  const assetsDir =
    options.assetsDir ||
    [
      path.join(__dirname, 'backend-dist', 'src', 'assets'),
      path.join(__dirname, '..', 'src', 'assets'),
    ].find((p) => fs.existsSync(p));

  const backendMod = loadDesktopBackendModule(options.backendBundlePath);
  const whisper = createWhisperManager({
    userDataDir,
    resourcesPath: options.resourcesPath || path.join(__dirname, 'bin'),
    binaryPath: options.whisperBinaryPath,
    fetchImpl: options.fetchImpl,
  });

  let backendInstance = null;
  let healthTimer = null;
  let stopping = false;
  let restartCount = 0;
  let lastError = '';
  let currentDownloadAbort = null;

  async function start() {
    stopping = false;
    if (backendInstance) {
      return backendInstance.getStatus();
    }
    backendInstance = await backendMod.startDesktopBackend({
      userDataDir,
      appDistDir,
      assetsDir,
      schemaPath,
      port: options.port ?? 0,
      host: '127.0.0.1',
    });
    lastError = '';
    startHealthMonitor();
    return getBackendStatus();
  }

  async function stop() {
    stopping = true;
    stopHealthMonitor();
    if (currentDownloadAbort) {
      try {
        currentDownloadAbort.abort();
      } catch {
        // ignore
      }
      currentDownloadAbort = null;
    }
    if (backendInstance) {
      await backendInstance.stop();
      backendInstance = null;
    }
  }

  async function restart() {
    await stop();
    restartCount += 1;
    return start();
  }

  async function checkHealth() {
    if (!backendInstance || stopping) return false;
    try {
      const resp = await fetch(`${backendInstance.baseUrl}/api/health`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!resp.ok) throw new Error(`Health HTTP ${resp.status}`);
      return true;
    } catch (err) {
      lastError = err?.message || 'Embedded backend health check failed.';
      if (!stopping) {
        try {
          backendInstance = null;
          restartCount += 1;
          await start();
          return true;
        } catch (restartErr) {
          lastError = restartErr?.message || lastError;
        }
      }
      return false;
    }
  }

  function startHealthMonitor() {
    stopHealthMonitor();
    const intervalMs = options.healthIntervalMs ?? 15000;
    if (intervalMs <= 0) return;
    healthTimer = setInterval(() => {
      checkHealth().catch(() => {});
    }, intervalMs);
    if (typeof healthTimer.unref === 'function') {
      healthTimer.unref();
    }
  }

  function stopHealthMonitor() {
    if (healthTimer) {
      clearInterval(healthTimer);
      healthTimer = null;
    }
  }

  function getBackendStatus() {
    const configPath = path.join(userDataDir, 'desktop-config.json');
    const cfg = backendMod.readDesktopConfig(configPath);
    if (!backendInstance) {
      return {
        running: false,
        baseUrl: '',
        port: 0,
        dbFilePath: path.join(userDataDir, 'church_ecosystem_local.db'),
        backupDir: path.join(userDataDir, 'backups'),
        startedAt: '',
        remoteServerUrl: cfg.remoteServerUrl,
        autoSyncOnOnline: cfg.autoSyncOnOnline,
        restartCount,
        lastError,
      };
    }
    return {
      ...backendInstance.getStatus(),
      restartCount,
      lastError,
    };
  }

  function registerIpcHandlers(ipcMain, getMainWindow, appVersion = '1.0.0') {
    const sendProgress = (payload) => {
      const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
      if (win && !win.isDestroyed() && win.webContents) {
        win.webContents.send('whisper:download-progress', payload);
      }
    };

    ipcMain.handle('app:get-storage-info', () => {
      const status = getBackendStatus();
      return {
        isElectron: true,
        dbFilePath: status.dbFilePath,
        backupDir: status.backupDir,
        modelsDir: whisper.modelsDir,
        backendUrl: status.baseUrl,
        remoteServerUrl: status.remoteServerUrl,
        version: appVersion,
        restartCount: status.restartCount,
      };
    });

    ipcMain.handle('backend:get-status', () => getBackendStatus());

    ipcMain.handle('backend:restart', async () => restart());

    ipcMain.handle('whisper:list-models', () => whisper.listModels());

    ipcMain.handle('whisper:download-model', async (_event, modelId) => {
      if (currentDownloadAbort) {
        return { ok: false, error: 'Another model download is already in progress.' };
      }
      currentDownloadAbort = new AbortController();
      try {
        return await whisper.downloadModel(modelId, {
          signal: currentDownloadAbort.signal,
          onProgress: (p) => sendProgress(p),
        });
      } finally {
        currentDownloadAbort = null;
      }
    });

    ipcMain.handle('whisper:verify-model', async (_event, modelId) => whisper.verifyModel(modelId));

    ipcMain.handle('whisper:remove-model', async (_event, modelId) => whisper.removeModel(modelId));

    ipcMain.handle('whisper:transcribe-local', async (_event, opts = {}) => {
      return whisper.transcribeAudio({
        audioBytes: opts.audioBytes,
        audioFilePath: opts.audioWavPath,
        modelId: opts.modelId || 'whisper-tiny-q5',
        language: opts.language || 'en-GH',
      });
    });
  }

  return {
    userDataDir,
    whisper,
    start,
    stop,
    restart,
    checkHealth,
    getBackendStatus,
    registerIpcHandlers,
  };
}

module.exports = {
  createDesktopController,
  loadDesktopBackendModule,
};

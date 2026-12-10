const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { createDesktopController } = require('./desktopLifecycle.cjs');

let mainWindow = null;
let controller = null;

function resolveResourcesPath() {
  return process.resourcesPath && process.resourcesPath !== process.cwd()
    ? process.resourcesPath
    : path.join(__dirname, 'bin');
}

async function bootstrapDesktopApp() {
  const userDataDir = app.getPath('userData');
  controller = createDesktopController({
    userDataDir,
    resourcesPath: resolveResourcesPath(),
  });

  const status = await controller.start();
  controller.registerIpcHandlers(ipcMain, () => mainWindow, app.getVersion());

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'Ecclesia Register — Church Management System',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Always load from the embedded loopback HTTP server (resolves all file:// /api/* failures)
  await mainWindow.loadURL(status.baseUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(bootstrapDesktopApp).catch((err) => {
  console.error('[ecclesia-desktop] Startup failed:', err);
  app.quit();
});

let cleanupInProgress = false;
app.on('will-quit', (event) => {
  if (!controller || cleanupInProgress) return;
  event.preventDefault();
  cleanupInProgress = true;
  controller
    .stop()
    .catch(() => {})
    .finally(() => {
      app.quit();
    });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

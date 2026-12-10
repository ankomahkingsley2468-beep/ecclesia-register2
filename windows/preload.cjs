const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ecclesiaDesktop', {
  isElectron: true,
  getStorageInfo: () => ipcRenderer.invoke('app:get-storage-info'),
  getBackendStatus: () => ipcRenderer.invoke('backend:get-status'),
  restartBackend: () => ipcRenderer.invoke('backend:restart'),
  listWhisperModels: () => ipcRenderer.invoke('whisper:list-models'),
  downloadWhisperModel: (modelId) => ipcRenderer.invoke('whisper:download-model', modelId),
  verifyWhisperModel: (modelId) => ipcRenderer.invoke('whisper:verify-model', modelId),
  removeWhisperModel: (modelId) => ipcRenderer.invoke('whisper:remove-model', modelId),
  onWhisperDownloadProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('whisper:download-progress', handler);
    return () => ipcRenderer.removeListener('whisper:download-progress', handler);
  },
  transcribeLocalAudio: (opts) => ipcRenderer.invoke('whisper:transcribe-local', opts),
});

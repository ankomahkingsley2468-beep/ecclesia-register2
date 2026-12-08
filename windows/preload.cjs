const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ecclesiaDesktop', {
  transcribeLocalAudio: (opts) => ipcRenderer.invoke('whisper:transcribe-local', opts),
  getStorageInfo: () => ipcRenderer.invoke('app:get-storage-info'),
});

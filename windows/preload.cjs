const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ecclesiaDesktop', {
  getSpeechModelStatus: () => ipcRenderer.invoke('speech:get-model-status'),
  downloadSpeechModel: (modelId) => ipcRenderer.invoke('speech:download-model', modelId),
  transcribeWav: (audioBase64, modelId, language) => ipcRenderer.invoke('speech:transcribe-wav', { audioBase64, modelId, language }),
  getStorageInfo: () => ipcRenderer.invoke('app:get-storage-info'),
});

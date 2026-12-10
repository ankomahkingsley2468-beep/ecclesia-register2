export interface DesktopStorageInfo {
  isElectron: boolean;
  dbFilePath: string;
  backupDir: string;
  modelsDir: string;
  backendUrl: string;
  remoteServerUrl: string;
  version: string;
  restartCount: number;
}

export interface DesktopBackendStatus {
  running: boolean;
  mode?: string;
  baseUrl: string;
  port: number;
  dbFilePath: string;
  backupDir: string;
  startedAt: string;
  remoteServerUrl: string;
  autoSyncOnOnline: boolean;
  restartCount: number;
  lastError: string;
}

export interface WhisperModelInfo {
  id: string;
  name: string;
  fileName: string;
  url: string;
  expectedBytes: number;
  sha256: string;
  sizeLabel: string;
  ramEstimate: string;
  languages: string;
  installed: boolean;
  verified: boolean;
  sizeOnDisk: number;
  installedAt: string | null;
  filePath: string;
}

export interface WhisperModelListResponse {
  modelsDir: string;
  binaryAvailable: boolean;
  binaryPath: string;
  models: WhisperModelInfo[];
}

export interface WhisperDownloadProgress {
  modelId: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
}

export interface WhisperActionResult {
  ok: boolean;
  modelId?: string;
  filePath?: string;
  sizeBytes?: number;
  sha256?: string;
  error?: string;
}

export interface WhisperTranscribeResponse {
  ok: boolean;
  code?: string;
  transcript?: string;
  modelId?: string;
  language?: string;
  durationMs?: number;
  experimentalLanguageNotice?: string;
  error?: string;
}

export interface EcclesiaDesktopBridge {
  isElectron: boolean;
  getStorageInfo: () => Promise<DesktopStorageInfo>;
  getBackendStatus: () => Promise<DesktopBackendStatus>;
  restartBackend: () => Promise<DesktopBackendStatus>;
  listWhisperModels: () => Promise<WhisperModelListResponse>;
  downloadWhisperModel: (modelId: string) => Promise<WhisperActionResult>;
  verifyWhisperModel: (modelId: string) => Promise<WhisperActionResult>;
  removeWhisperModel: (modelId: string) => Promise<WhisperActionResult>;
  onWhisperDownloadProgress: (callback: (payload: WhisperDownloadProgress) => void) => () => void;
  transcribeLocalAudio: (opts: {
    audioBytes?: Uint8Array | ArrayBuffer;
    audioWavPath?: string;
    modelId?: string;
    language?: string;
  }) => Promise<WhisperTranscribeResponse>;
}

declare global {
  interface Window {
    ecclesiaDesktop?: EcclesiaDesktopBridge;
  }
}

export {};

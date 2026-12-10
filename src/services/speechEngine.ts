// Offline speech-to-text powered by the open-source whisper.cpp runtime.
// Android uses the JNI bridge; Windows uses the Electron IPC bridge.
// Browser-only preview keeps the Web Speech API as a clearly identified fallback.

export type SpeechLanguage = 'en-GH' | 'en-US' | 'ak-TW';
export type SpeechModelId = 'whisper-tiny' | 'whisper-base' | 'whisper-small';

export interface VoiceModelOption {
  id: SpeechModelId;
  name: string;
  sizeLabel: string;
  ramEstimate: string;
  languages: string;
  notes: string;
  default?: boolean;
}

export const WHISPER_MODEL_OPTIONS: VoiceModelOption[] = [
  { id: 'whisper-tiny', name: 'Whisper Tiny', sizeLabel: '75 MB', ramEstimate: '~273 MB RAM', languages: 'Multilingual', notes: 'Default model. Downloads automatically on first use; fastest and lightest.', default: true },
  { id: 'whisper-base', name: 'Whisper Base', sizeLabel: '142 MB', ramEstimate: '~388 MB RAM', languages: 'Multilingual', notes: 'Optional upgrade for improved recognition accuracy.' },
  { id: 'whisper-small', name: 'Whisper Small', sizeLabel: '466 MB', ramEstimate: '~852 MB RAM', languages: 'Multilingual', notes: 'Optional larger model for higher accuracy; slower on phones.' },
];

type NativeStatus = Record<string, boolean> & { engineReady?: boolean };
type NativeAndroidBridge = {
  getModelStatus: () => string;
  downloadModel: (modelId: string) => void;
  transcribeWav: (audioBase64: string, modelId: string, language: string, requestId: string) => void;
};
type DesktopBridge = {
  getSpeechModelStatus: () => Promise<NativeStatus>;
  downloadSpeechModel: (modelId: SpeechModelId) => Promise<{ ok: boolean; error?: string }>;
  transcribeWav: (audioBase64: string, modelId: SpeechModelId, language: string) => Promise<{ ok: boolean; transcript?: string; error?: string }>;
};

declare global {
  interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
    EcclesiaSpeech?: NativeAndroidBridge;
    ecclesiaDesktop?: DesktopBridge;
    __ecclesiaSpeechModelResult?: (payload: string) => void;
    __ecclesiaSpeechResult?: (payload: string) => void;
  }
}

export interface SpeechSessionHandle {
  stop: () => void;
  engineUsed: 'whisper_cpp' | 'web_speech_api';
}

const DEFAULT_MODEL: SpeechModelId = 'whisper-tiny';
const selectedModelKey = 'ecclesia.speech.selectedModel';
const installedModelKey = 'ecclesia.speech.installedModels';
const pendingTranscriptions = new Map<string, { resolve: (value: { ok: boolean; transcript?: string; error?: string }) => void }>();
const modelListeners = new Set<(modelId: SpeechModelId, ok: boolean, error?: string) => void>();

function isModelId(value: string): value is SpeechModelId {
  return WHISPER_MODEL_OPTIONS.some((m) => m.id === value);
}

function readInstalled(): Set<SpeechModelId> {
  try {
    const parsed = JSON.parse(localStorage.getItem(installedModelKey) || '[]');
    return new Set((Array.isArray(parsed) ? parsed : []).filter(isModelId));
  } catch { return new Set(); }
}
function saveInstalled(models: Set<SpeechModelId>) {
  try { localStorage.setItem(installedModelKey, JSON.stringify([...models])); } catch { /* storage may be disabled */ }
}

export function getSelectedSpeechModel(): SpeechModelId {
  try {
    const saved = localStorage.getItem(selectedModelKey) || DEFAULT_MODEL;
    return isModelId(saved) ? saved : DEFAULT_MODEL;
  } catch { return DEFAULT_MODEL; }
}
export function setSelectedSpeechModel(modelId: SpeechModelId) {
  try { localStorage.setItem(selectedModelKey, modelId); } catch { /* ignore */ }
}

export function getSpeechModelStatus(): Promise<NativeStatus> {
  if (window.EcclesiaSpeech) {
    try { return Promise.resolve(JSON.parse(window.EcclesiaSpeech.getModelStatus())); } catch { return Promise.resolve({}); }
  }
  if (window.ecclesiaDesktop) return window.ecclesiaDesktop.getSpeechModelStatus();
  return Promise.resolve(Object.fromEntries([...readInstalled()].map((id) => [id, true])));
}

export async function downloadSpeechModel(modelId: SpeechModelId): Promise<{ ok: boolean; error?: string }> {
  if (window.EcclesiaSpeech) {
    return new Promise((resolve) => {
      const listener = (id: SpeechModelId, ok: boolean, error?: string) => {
        if (id !== modelId) return;
        modelListeners.delete(listener);
        resolve({ ok, error });
      };
      modelListeners.add(listener);
      window.EcclesiaSpeech!.downloadModel(modelId);
    });
  }
  if (window.ecclesiaDesktop) {
    const result = await window.ecclesiaDesktop.downloadSpeechModel(modelId);
    if (result.ok) { const installed = readInstalled(); installed.add(modelId); saveInstalled(installed); }
    return result;
  }
  return { ok: false, error: 'Offline Whisper downloads are available in the Android and Windows apps.' };
}

export async function ensureDefaultSpeechModel(): Promise<{ ok: boolean; error?: string }> {
  const status = await getSpeechModelStatus();
  if (status[DEFAULT_MODEL]) return { ok: true };
  return downloadSpeechModel(DEFAULT_MODEL);
}

window.__ecclesiaSpeechModelResult = (raw) => {
  try {
    const payload = JSON.parse(raw) as { modelId: SpeechModelId; ok: boolean; error?: string };
    if (payload.ok) { const installed = readInstalled(); installed.add(payload.modelId); saveInstalled(installed); }
    modelListeners.forEach((listener) => listener(payload.modelId, payload.ok, payload.error));
  } catch { /* ignore malformed native event */ }
};
window.__ecclesiaSpeechResult = (raw) => {
  try {
    const payload = JSON.parse(raw) as { requestId: string; ok: boolean; transcript?: string; error?: string };
    const pending = pendingTranscriptions.get(payload.requestId);
    if (pending) { pendingTranscriptions.delete(payload.requestId); pending.resolve(payload); }
  } catch { /* ignore malformed native event */ }
};

function toWavBase64(audioBuffer: AudioBuffer): string {
  const sampleRate = 16000;
  const ratio = audioBuffer.sampleRate / sampleRate;
  const length = Math.max(1, Math.floor(audioBuffer.length / ratio));
  const mono = new Float32Array(length);
  const channels = Array.from({ length: audioBuffer.numberOfChannels }, (_, i) => audioBuffer.getChannelData(i));
  for (let i = 0; i < length; i++) {
    const sourceIndex = Math.min(audioBuffer.length - 1, Math.floor(i * ratio));
    let sum = 0;
    for (const channel of channels) sum += channel[sourceIndex] || 0;
    mono[i] = Math.max(-1, Math.min(1, sum / channels.length));
  }
  const buffer = new ArrayBuffer(44 + mono.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + mono.length * 2, true); write(8, 'WAVE'); write(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, mono.length * 2, true);
  for (let i = 0; i < mono.length; i++) view.setInt16(44 + i * 2, mono[i] < 0 ? mono[i] * 32768 : mono[i] * 32767, true);
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function transcribeNative(base64: string, modelId: SpeechModelId, language: SpeechLanguage): Promise<{ ok: boolean; transcript?: string; error?: string }> {
  if (window.EcclesiaSpeech) {
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = new Promise<{ ok: boolean; transcript?: string; error?: string }>((resolve) => pendingTranscriptions.set(requestId, { resolve }));
    window.EcclesiaSpeech.transcribeWav(base64, modelId, language, requestId);
    return result;
  }
  if (window.ecclesiaDesktop) return window.ecclesiaDesktop.transcribeWav(base64, modelId, language);
  return Promise.resolve({ ok: false, error: 'Native offline Whisper engine is unavailable.' });
}

export function isWebSpeechSupported(): boolean {
  return typeof window !== 'undefined' && Boolean(window.EcclesiaSpeech || window.ecclesiaDesktop || window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startLiveDictation(opts: {
  language: SpeechLanguage;
  modelId?: SpeechModelId;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): SpeechSessionHandle | null {
  const nativeAvailable = Boolean(window.EcclesiaSpeech || window.ecclesiaDesktop);
  if (nativeAvailable) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      opts.onError('This device does not support local audio recording in the current app runtime.');
      return null;
    }
    let recorder: MediaRecorder | null = null;
    let stream: MediaStream | null = null;
    let stopped = false;
    const chunks: BlobPart[] = [];
    const modelId = opts.modelId || getSelectedSpeechModel();
    // Let Android/WebView choose its native microphone format. Strict constraints such as
    // forcing 16 kHz mono can make some device audio drivers reject the capture request.
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((mediaStream) => {
        stream = mediaStream;
        // Android WebView versions differ in the audio container/codec they support.
        // Select a format the current runtime explicitly reports as supported.
        const preferredMimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
        const supportedMimeType = preferredMimeTypes.find((mimeType) =>
          typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(mimeType)
        );
        recorder = supportedMimeType
          ? new MediaRecorder(mediaStream, { mimeType: supportedMimeType })
          : new MediaRecorder(mediaStream);
        recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = (event: Event) => {
          const detail = (event as any)?.error?.message;
          opts.onError(detail ? `Microphone recording failed: ${detail}` : 'Microphone recording failed. Check microphone permission and try again.');
          stream?.getTracks().forEach((track) => track.stop());
        };
        recorder.onstop = async () => {
          stream?.getTracks().forEach((track) => track.stop());
          try {
            const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
            const audioContext = new AudioContext();
            const decoded = await audioContext.decodeAudioData(await blob.arrayBuffer());
            const wav = toWavBase64(decoded);
            await audioContext.close();
            const result = await transcribeNative(wav, modelId, opts.language);
            if (!result.ok) opts.onError(result.error || 'Whisper transcription failed.');
            else if (result.transcript?.trim()) opts.onTranscript(result.transcript.trim(), true);
          } catch (error) {
            opts.onError(error instanceof Error ? error.message : 'Could not process the recorded audio.');
          } finally { opts.onEnd(); }
        };
        recorder.start(250);
        if (stopped && recorder.state === 'recording') recorder.stop();
      })
      .catch((error) => {
        stream?.getTracks().forEach((track) => track.stop());
        const name = error?.name || 'UnknownError';
        const detail = typeof error?.message === 'string' ? error.message : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          opts.onError('Microphone permission denied. Allow microphone access for Ecclesia Register in Android Settings, then try again.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          opts.onError('No microphone was found. Check that your phone microphone is available.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          opts.onError('Android could not open the microphone (' + name + ')' + (detail ? ': ' + detail : '') + '. This can be a WebView/audio-driver compatibility issue even when permission is allowed.');
        } else {
          opts.onError(`Could not start microphone recording (${name})${detail ? `: ${detail}` : ''}. Check microphone permission and try again.`);
        }
      });
    return { stop: () => { stopped = true; if (recorder?.state === 'recording') recorder.stop(); }, engineUsed: 'whisper_cpp' };
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) { opts.onError('Speech recognition is unavailable in this browser.'); return null; }
  const rec = new SpeechRec();
  rec.continuous = true; rec.interimResults = true;
  rec.lang = opts.language === 'ak-TW' ? 'ak-GH' : opts.language;
  rec.onresult = (event: any) => {
    let finalChunk = ''; let interimChunk = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) finalChunk += result[0].transcript + ' '; else interimChunk += result[0].transcript;
    }
    if (finalChunk) opts.onTranscript(finalChunk, true); else if (interimChunk) opts.onTranscript(interimChunk, false);
  };
  rec.onerror = (event: any) => opts.onError(event?.error === 'not-allowed' ? 'Microphone permission denied.' : `Speech recognition notice: ${event?.error || 'unavailable'}`);
  rec.onend = opts.onEnd;
  rec.start();
  return { stop: () => { try { rec.stop(); } catch { /* ignore */ } }, engineUsed: 'web_speech_api' };
}

import { convertAudioBlobToWav16k } from '../utils/audioWav';

// Modular Speech Recognition Engine inspired by WhisperFlow (github.com/namandhakad712/whisperflow)
// Keeps speech recognition decoupled from Secretary UI so Windows whisper.cpp, Android Vosk/Whisper,
// and Browser Web Speech / MediaRecorder engines can operate behind a single interface.

export type SpeechLanguage = 'en-GH' | 'en-US' | 'ak-TW';

export interface VoiceModelOption {
  id: string;
  name: string;
  sizeLabel: string;
  ramEstimate: string;
  cpuCompatible: boolean;
  languages: string;
  notes: string;
}

export const WHISPER_MODEL_OPTIONS: VoiceModelOption[] = [
  {
    id: 'whisper-tiny-q5',
    name: 'Whisper Tiny (Multilingual)',
    sizeLabel: '75 MB',
    ramEstimate: '~250 MB RAM',
    cpuCompatible: true,
    languages: 'Multilingual (English fast; other languages supported)',
    notes: 'Recommended for low-resource Windows laptops (8 GB RAM, integrated graphics) and budget Android phones.',
  },
  {
    id: 'whisper-base-en',
    name: 'Whisper Base (Multilingual)',
    sizeLabel: '142 MiB',
    ramEstimate: '~450 MB RAM',
    cpuCompatible: true,
    languages: 'Multilingual (English recommended)',
    notes: 'Balanced speed and accuracy for church council minutes and sermon notes.',
  },
  {
    id: 'whisper-small-multi',
    name: 'Whisper Small (Multilingual)',
    sizeLabel: '466 MiB',
    ramEstimate: '~850 MB RAM',
    cpuCompatible: true,
    languages: 'Multilingual (Experimental Akan/Twi phonetic fallback)',
    notes: 'Note: Akan/Twi transcription is experimental and requires manual review with real church speech.',
  },
];


// Android WebView bridge for the native offline Whisper.cpp runtime.
declare global {
  interface Window {
    EcclesiaSpeech?: {
      getModelStatus: () => string;
      downloadModel: (modelId: string) => void;
      redownloadModel?: (modelId: string) => void;
      transcribeWav: (audioBase64: string, modelId: string, language: string, requestId: string) => void;
      startRecording: (requestId: string, modelId: string, language: string) => void;
      stopRecording: (requestId: string) => void;
      pauseRecording: (requestId: string) => void;
      resumeRecording: (requestId: string) => void;
      isOnDeviceRecognitionAvailable?: () => boolean;
      startPlatformRecognition?: (requestId: string, language: string) => void;
      stopPlatformRecognition?: (requestId: string) => void;
      pausePlatformRecognition?: (requestId: string) => void;
      resumePlatformRecognition?: (requestId: string) => void;
    };
    __ecclesiaSpeechModelResult?: (payload: string) => void;
    __ecclesiaSpeechModelProgress?: (payload: string) => void;
    __ecclesiaSpeechResult?: (payload: string) => void;
    __ecclesiaSpeechPartial?: (payload: string) => void;
    __ecclesiaSpeechPartialError?: (payload: string) => void;
    __ecclesiaSpeechCaptureState?: (payload: string) => void;
  }
}

function mapAndroidWhisperLanguage(language: SpeechLanguage): string {
  if (language === 'ak-TW') return 'auto'; // Whisper has no dedicated Akan language code.
  return 'en'; // Whisper expects a language code, not a regional locale such as en-GH.
}

const androidModelIds: Record<string, string> = {
  'whisper-tiny-q5': 'whisper-tiny',
  'whisper-base-en': 'whisper-base',
  'whisper-small-multi': 'whisper-small',
  'whisper-tiny': 'whisper-tiny',
  'whisper-base': 'whisper-base',
  'whisper-small': 'whisper-small',
};
const androidModelWaiters = new Map<string, (result: { ok: boolean; error?: string }) => void>();
const androidModelProgressWaiters = new Map<string, (percent: number) => void>();
const androidTranscriptionWaiters = new Map<string, (result: { ok: boolean; transcript?: string; error?: string }) => void>();
const androidPartialWaiters = new Map<string, (transcript: string) => void>();
const androidPartialErrorWaiters = new Map<string, (message: string) => void>();
const androidCaptureStateWaiters = new Map<string, (result: { ok: boolean; error?: string }) => void>();
let androidRequestCounter = 0;

if (typeof window !== 'undefined') {
  window.__ecclesiaSpeechModelResult = (raw) => {
    try {
      const result = JSON.parse(raw) as { modelId: string; ok: boolean; error?: string };
      const resolve = androidModelWaiters.get(result.modelId);
      if (resolve) { androidModelWaiters.delete(result.modelId); resolve({ ok: result.ok, error: result.error }); }
    } catch { /* ignore malformed native callback */ }
  };
  window.__ecclesiaSpeechModelProgress = (raw) => {
    try {
      const result = JSON.parse(raw) as { modelId: string; percent: number };
      androidModelProgressWaiters.get(result.modelId)?.(Math.max(0, Math.min(100, result.percent)));
    } catch { /* ignore malformed native callback */ }
  };
  window.__ecclesiaSpeechCaptureState = (raw) => {
    try {
      const result = JSON.parse(raw) as { requestId: string; ok: boolean; error?: string };
      const resolve = androidCaptureStateWaiters.get(result.requestId);
      if (resolve) { androidCaptureStateWaiters.delete(result.requestId); resolve(result); }
    } catch { /* ignore malformed native callback */ }
  };
  window.__ecclesiaSpeechPartial = (raw) => {
    try {
      const result = JSON.parse(raw) as { requestId: string; transcript?: string };
      if (result.transcript) androidPartialWaiters.get(result.requestId)?.(result.transcript);
    } catch { /* ignore malformed native callback */ }
  };
  window.__ecclesiaSpeechPartialError = (raw) => {
    try {
      const result = JSON.parse(raw) as { requestId: string; error?: string };
      if (result.error) androidPartialErrorWaiters.get(result.requestId)?.(result.error);
    } catch { /* ignore malformed native callback */ }
  };
  window.__ecclesiaSpeechResult = (raw) => {
    try {
      const result = JSON.parse(raw) as { requestId: string; ok: boolean; transcript?: string; error?: string };
      const resolve = androidTranscriptionWaiters.get(result.requestId);
      if (resolve) { androidTranscriptionWaiters.delete(result.requestId); resolve(result); }
    } catch { /* ignore malformed native callback */ }
  };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function getAndroidSpeechModelStatus(): (Record<string, boolean> & { engineReady?: boolean }) | null {
  if (!window.EcclesiaSpeech) return null;
  try { return JSON.parse(window.EcclesiaSpeech.getModelStatus()); }
  catch { return null; }
}

export async function downloadAndroidSpeechModel(optionId: string, onProgress?: (percent: number) => void, force = false): Promise<{ ok: boolean; error?: string }> {
  const bridge = window.EcclesiaSpeech;
  const modelId = androidModelIds[optionId];
  if (!bridge || !modelId) return { ok: false, error: 'Android speech model download is unavailable.' };
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      androidModelWaiters.delete(modelId);
      androidModelProgressWaiters.delete(modelId);
      clearTimeout(timeout);
      resolve(result);
    };
    const timeout = setTimeout(() => finish({ ok: false, error: 'Model download timed out. Check your connection and try again.' }), 30 * 60 * 1000);
    androidModelWaiters.set(modelId, finish);
    if (onProgress) androidModelProgressWaiters.set(modelId, onProgress);
    try {
      if (force && bridge.redownloadModel) bridge.redownloadModel(modelId);
      else bridge.downloadModel(modelId);
    } catch (error) {
      finish({ ok: false, error: error instanceof Error ? error.message : 'Could not start model download.' });
    }
  });
}

async function ensureAndroidModel(modelId: string): Promise<void> {
  const bridge = window.EcclesiaSpeech;
  if (!bridge) throw new Error('Android offline speech bridge is unavailable.');
  let status: Record<string, boolean> & { engineReady?: boolean };
  try { status = JSON.parse(bridge.getModelStatus()); }
  catch { throw new Error('Could not read Android speech model status.'); }
  if (!status.engineReady) throw new Error('The offline Whisper engine is not available in this Android build.');
  if (status[modelId]) return;
  const result = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
    androidModelWaiters.set(modelId, resolve);
    bridge.downloadModel(modelId);
  });
  if (!result.ok) throw new Error(result.error || 'Could not download the offline speech model.');
}

async function transcribeAndroidWav(wav: Uint8Array, modelId: string, language: SpeechLanguage): Promise<string> {
  const bridge = window.EcclesiaSpeech;
  if (!bridge) throw new Error('Android offline speech bridge is unavailable.');
  const requestId = `${Date.now()}-${++androidRequestCounter}`;
  const result = await new Promise<{ ok: boolean; transcript?: string; error?: string }>((resolve) => {
    androidTranscriptionWaiters.set(requestId, resolve);
    bridge.transcribeWav(toBase64(wav), modelId, language, requestId);
  });
  if (!result.ok) throw new Error(result.error || 'Offline transcription failed.');
  return result.transcript || '';
}

export interface SpeechSessionHandle {
  stop: () => void;
  pause?: () => void;
  resume?: () => void;
  engineUsed: 'web_speech_api' | 'local_whisper_cpp' | 'local_android_streaming' | 'local_audio_recorder';
}

export function isWebSpeechSupported(): boolean {
  return typeof window !== 'undefined' && Boolean(window.EcclesiaSpeech || (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function isDesktopWhisperAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ecclesiaDesktop?.isElectron);
}

export function formatMicrophoneError(err: any): string {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Allow microphone access in Windows privacy settings and retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone input device was detected on this computer.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is currently in use by another application or could not be opened.';
  }
  return err?.message || 'Unable to start audio capture.';
}

export async function startDesktopWhisperCapture(opts: {
  modelId: string;
  language: SpeechLanguage;
  onStateChange?: (state: 'recording' | 'paused' | 'transcribing') => void;
  onTranscript: (text: string, isFinal: boolean, notice?: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): Promise<SpeechSessionHandle | null> {
  const bridge = typeof window !== 'undefined' ? window.ecclesiaDesktop : undefined;
  if (!bridge?.isElectron) {
    opts.onError('Windows offline Whisper engine bridge is unavailable in this browser context.');
    return null;
  }

  // Verify binary & model readiness upfront before opening microphone
  try {
    const status = await bridge.listWhisperModels();
    if (!status.binaryAvailable) {
      opts.onError('Offline whisper-cli binary is not bundled in this build.');
      return null;
    }
    const chosen = status.models.find((m) => m.id === opts.modelId);
    if (!chosen || !chosen.installed) {
      opts.onError(
        `Model "${chosen?.name || opts.modelId}" is not installed yet. Open "Speech Models & Language" to download it first.`
      );
      return null;
    }
  } catch (err: any) {
    opts.onError(err?.message || 'Unable to query local Whisper model status.');
    return null;
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    opts.onError('Microphone audio API is unavailable on this system.');
    return null;
  }
  if (typeof MediaRecorder === 'undefined') {
    opts.onError('MediaRecorder is unavailable for local audio capture.');
    return null;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
  } catch (err: any) {
    opts.onError(formatMicrophoneError(err));
    return null;
  }

  const chunks: Blob[] = [];
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
    ? 'audio/webm'
    : '';
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  let lastPartialAt = 0;
  let partialInFlight = false;
  let partialPromise: Promise<void> = Promise.resolve();

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    // Whisper.cpp is not token-streaming. Re-transcribe the accumulated local
    // recording every few seconds so the secretary sees progressive text.
    if (recorder.state !== 'recording' || partialInFlight || Date.now() - lastPartialAt < 4000 || chunks.length === 0) return;
    lastPartialAt = Date.now();
    partialInFlight = true;
    const snapshot = new Blob([...chunks], { type: recorder.mimeType || 'audio/webm' });
    partialPromise = (async () => {
      try {
        const wavBytes = await convertAudioBlobToWav16k(snapshot);
        const result = await bridge.transcribeLocalAudio({
          audioBytes: wavBytes,
          modelId: opts.modelId,
          language: opts.language,
        });
        if (result.ok && result.transcript?.trim()) {
          opts.onTranscript(result.transcript.trim(), false, result.experimentalLanguageNotice);
        }
      } catch {
        // A partial pass is best-effort; the final full recording is still retained.
      } finally {
        partialInFlight = false;
      }
    })();
  };

  recorder.onerror = (ev: any) => {
    stream.getTracks().forEach((t) => t.stop());
    opts.onError(ev?.error?.message || 'Audio recording error occurred.');
    opts.onEnd();
  };

  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    try {
      await partialPromise;
      const recordedBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      if (recordedBlob.size === 0) {
        opts.onError('No microphone audio was captured. Speak closer to the microphone and retry.');
        opts.onEnd();
        return;
      }

      opts.onStateChange?.('transcribing');
      const wavBytes = await convertAudioBlobToWav16k(recordedBlob);
      const res = await bridge.transcribeLocalAudio({
        audioBytes: wavBytes,
        modelId: opts.modelId,
        language: opts.language,
      });

      if (!res.ok) {
        opts.onError(res.error || 'Offline transcription failed.');
      } else if (!res.transcript || !res.transcript.trim()) {
        opts.onError('No recognizable speech detected in the recording.');
      } else {
        opts.onTranscript(res.transcript.trim(), true, res.experimentalLanguageNotice);
      }
    } catch (err: any) {
      opts.onError(err?.message || 'Failed to decode or transcribe recorded audio.');
    } finally {
      opts.onEnd();
    }
  };

  recorder.start(1000);
  opts.onStateChange?.('recording');

  return {
    stop: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          stream.getTracks().forEach((t) => t.stop());
        }
      } catch {
        stream.getTracks().forEach((t) => t.stop());
      }
    },
    pause: () => {
      if (recorder.state === 'recording') {
        recorder.pause();
        opts.onStateChange?.('paused');
      }
    },
    resume: () => {
      if (recorder.state === 'paused') {
        recorder.resume();
        opts.onStateChange?.('recording');
      }
    },
    engineUsed: 'local_whisper_cpp',
  };
}

function mergeTranscriptWindows(previous: string, next: string): string {
  const left = previous.trim().split(/\s+/).filter(Boolean);
  const right = next.trim().split(/\s+/).filter(Boolean);
  if (left.length === 0) return right.join(' ');
  if (right.length === 0) return left.join(' ');

  const normalize = (word: string) =>
    word.toLocaleLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

  // Android Whisper windows deliberately overlap. Remove the repeated tail/head
  // so the secretary sees one growing transcript instead of a sequence of chunks.
  const maxOverlap = Math.min(16, left.length, right.length);
  let overlap = 0;
  for (let size = maxOverlap; size >= 1; size--) {
    let matches = true;
    for (let i = 0; i < size; i++) {
      if (normalize(left[left.length - size + i]) !== normalize(right[i])) {
        matches = false;
        break;
      }
    }
    if (matches) {
      overlap = size;
      break;
    }
  }
  return [...left, ...right.slice(overlap)].join(' ');
}

export function startLiveDictation(opts: {
  language: SpeechLanguage;
  modelId?: string;
  onStateChange?: (state: 'recording' | 'paused' | 'transcribing') => void;
  onTranscript: (text: string, isFinal: boolean) => void;
  onNotice?: (msg: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): SpeechSessionHandle | null {
  if (window.EcclesiaSpeech) {
    const bridge = window.EcclesiaSpeech;
    const nativeModelId = androidModelIds[opts.modelId || 'whisper-tiny-q5'] || 'whisper-tiny';
    const requestId = `native-${Date.now()}-${++androidRequestCounter}`;
    let stopped = false;
    let startRequested = false;
    let nativeStarted = false;
    let platformStarted = false;
    let ended = false;
    let cumulativePartial = '';
    const finish = () => {
      if (!ended) {
        ended = true;
        androidTranscriptionWaiters.delete(requestId);
        androidPartialWaiters.delete(requestId);
        androidPartialErrorWaiters.delete(requestId);
        androidCaptureStateWaiters.delete(requestId);
        opts.onEnd();
      }
    };

    androidPartialWaiters.set(requestId, (transcript) => {
      if (platformStarted) {
        // Android on-device recognizer returns a full interim hypothesis, not a
        // new audio segment. Replace the interim text instead of overlap-merging it.
        opts.onTranscript(transcript, false);
      } else {
        cumulativePartial = mergeTranscriptWindows(cumulativePartial, transcript);
        opts.onTranscript(cumulativePartial, false);
      }
    });
    androidPartialErrorWaiters.set(requestId, (message) => opts.onNotice?.(message));
    androidTranscriptionWaiters.set(requestId, (result) => {
      androidPartialWaiters.delete(requestId);
      androidPartialErrorWaiters.delete(requestId);
      if (result.ok && result.transcript?.trim()) {
        opts.onTranscript(result.transcript.trim(), true);
        if (result.error) opts.onError(result.error);
      } else opts.onError(result.error || 'No recognizable speech was detected.');
      finish();
    });

    void (async () => {
      try {
        // Prefer the Android OS on-device streaming recognizer for English. It
        // emits interim hypotheses during speech, without waiting for a Whisper
        // audio window or downloading a Whisper model first.
        if (opts.language === 'ak-TW') {
          opts.onNotice?.('Akan/Twi currently uses the multilingual Whisper fallback. Its partial results may be slower; Twi streaming support still requires a validated Akan/Twi model.');
        }
        if (opts.language !== 'ak-TW' &&
            bridge.isOnDeviceRecognitionAvailable?.() &&
            bridge.startPlatformRecognition &&
            bridge.stopPlatformRecognition) {
          startRequested = true;
          const platformStart = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
            androidCaptureStateWaiters.set(requestId, resolve);
            bridge.startPlatformRecognition!(requestId, 'en-US');
          });
          if (platformStart.ok) {
            platformStarted = true;
            nativeStarted = true;
            opts.onStateChange?.('recording');
            opts.onNotice?.('Live on-device English transcription is active. Interim words will appear while you speak.');
            if (stopped) {
              opts.onStateChange?.('transcribing');
              bridge.stopPlatformRecognition(requestId);
            }
            return;
          }
          androidCaptureStateWaiters.delete(requestId);
          opts.onNotice?.(platformStart.error || 'On-device live recognition is unavailable; switching to the offline Whisper engine.');
        }

        await ensureAndroidModel(nativeModelId);
        if (stopped) {
          finish();
          return;
        }
        startRequested = true;
        const started = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
          androidCaptureStateWaiters.set(requestId, resolve);
          bridge.startRecording(requestId, nativeModelId, mapAndroidWhisperLanguage(opts.language));
        });
        if (!started.ok) throw new Error(started.error || 'Android native microphone could not start.');
        nativeStarted = true;
        opts.onStateChange?.('recording');
        if (stopped) {
          opts.onStateChange?.('transcribing');
          bridge.stopRecording(requestId);
        }
      } catch (error) {
        androidCaptureStateWaiters.delete(requestId);
        androidTranscriptionWaiters.delete(requestId);
        androidPartialWaiters.delete(requestId);
        androidPartialErrorWaiters.delete(requestId);
        opts.onError(error instanceof Error ? error.message : 'Could not start native offline dictation.');
        finish();
      }
    })();

    return {
      stop: () => {
        if (stopped || ended) return;
        stopped = true;
        if (nativeStarted) {
          opts.onStateChange?.('transcribing');
          if (platformStarted && bridge.stopPlatformRecognition) bridge.stopPlatformRecognition(requestId);
          else bridge.stopRecording(requestId);
        } else if (!startRequested) {
          // Model verification/download is still running; startup will observe stopped and exit.
        }
      },
      pause: () => {
        if (!stopped && nativeStarted) {
          if (platformStarted && bridge.pausePlatformRecognition) bridge.pausePlatformRecognition(requestId);
          else bridge.pauseRecording(requestId);
        }
      },
      resume: () => {
        if (!stopped && nativeStarted) {
          if (platformStarted && bridge.resumePlatformRecognition) bridge.resumePlatformRecognition(requestId);
          else bridge.resumeRecording(requestId);
        }
      },
      engineUsed: platformStarted ? 'local_android_streaming' : 'local_whisper_cpp',
    };
  }

  const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRec) {
    opts.onError(
      'Browser speech recognition is unavailable. Use the Android app or Windows Desktop offline speech feature.'
    );
    return null;
  }

  const rec = new SpeechRec();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = opts.language === 'ak-TW' ? 'ak-GH' : opts.language;

  rec.onresult = (event: any) => {
    let finalChunk = '';
    let interimChunk = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) finalChunk += result[0].transcript + ' ';
      else interimChunk += result[0].transcript;
    }
    if (finalChunk) opts.onTranscript(finalChunk, true);
    else if (interimChunk) opts.onTranscript(interimChunk, false);
  };
  rec.onerror = (event: any) => {
    opts.onError(event?.error === 'not-allowed' ? 'Microphone permission denied.' : `Speech engine notice: ${event?.error || 'unavailable'}`);
  };
  rec.onend = opts.onEnd;
  rec.start();
  return {
    stop: () => {
      try { rec.stop(); } catch { /* ignore */ }
    },
    engineUsed: 'web_speech_api',
  };
}

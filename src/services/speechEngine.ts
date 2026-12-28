import { convertAudioBlobToWav16k } from '../utils/audioWav';

// Modular Speech Recognition Engine
// Keeps speech recognition decoupled from Secretary UI so Windows whisper.cpp,
// Android native engines, and Browser Web Speech API operate behind a single interface.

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
    name: 'Whisper Tiny (Quantized Q5_1)',
    sizeLabel: '32 MB',
    ramEstimate: '~250 MB RAM',
    cpuCompatible: true,
    languages: 'English (Fast)',
    notes: 'Recommended for low-resource Windows laptops (8 GB RAM, integrated graphics) and budget Android phones.',
  },
  {
    id: 'whisper-base-en',
    name: 'Whisper Base (English)',
    sizeLabel: '148 MB',
    ramEstimate: '~450 MB RAM',
    cpuCompatible: true,
    languages: 'English (Standard & Ghanaian Accent)',
    notes: 'Balanced speed and accuracy for church council minutes and sermon notes.',
  },
  {
    id: 'whisper-small-multi',
    name: 'Whisper Small (Quantized Q5_1 Multilingual)',
    sizeLabel: '190 MB',
    ramEstimate: '~850 MB RAM',
    cpuCompatible: true,
    languages: 'Multilingual (Experimental Akan/Twi phonetic fallback)',
    notes: 'Note: Akan/Twi transcription is experimental and requires manual review with real church speech.',
  },
];

export interface SpeechSessionHandle {
  stop: () => void;
  engineUsed: 'web_speech_api' | 'local_whisper_cpp' | 'local_audio_recorder';
}

export function isWebSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  );
}

export function isDesktopWhisperAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ecclesiaDesktop?.isElectron);
}

export function formatMicrophoneError(err: any): string {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Allow microphone access in your device settings and retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone input device was detected on this computer.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is currently in use by another application or could not be opened.';
  }
  return err?.message || 'Unable to start audio capture.';
}

/**
 * Monitors normalized microphone input amplitude (0..1) using Web Audio AnalyserNode
 * so the secretary workspace can render a real live recording meter.
 */
export function createMicLevelMonitor(
  stream: MediaStream,
  onLevel: (level: number) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  let rafId = 0;
  let stopped = false;

  try {
    const audioCtx: AudioContext = new AudioCtx();
    ctx = audioCtx;
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        const norm = (data[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / data.length);
      onLevel(Math.min(1, rms * 3.2));
      rafId = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    onLevel(0);
  }

  return () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    onLevel(0);
    if (ctx) {
      ctx.close().catch(() => {});
    }
  };
}

export async function startDesktopWhisperCapture(opts: {
  modelId: string;
  language: SpeechLanguage;
  onStateChange?: (state: 'recording' | 'transcribing') => void;
  onAudioLevel?: (level: number) => void;
  onInterimTranscript?: (text: string) => void;
  onTranscript: (text: string, notice?: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): Promise<SpeechSessionHandle | null> {
  const bridge = typeof window !== 'undefined' ? window.ecclesiaDesktop : undefined;
  if (!bridge?.isElectron) {
    opts.onError('Windows offline Whisper engine bridge is unavailable in this browser context.');
    return null;
  }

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

  const stopMeter = opts.onAudioLevel ? createMicLevelMonitor(stream, opts.onAudioLevel) : () => {};
  const chunks: Blob[] = [];
  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/webm')
    ? 'audio/webm'
    : '';
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

  let streamingBusy = false;
  let lastChunkCount = 0;
  let previewTimer: ReturnType<typeof setInterval> | null = null;
  let isStopped = false;

  // Periodic rolling preview pass so speakers see live draft text while dictating on desktop
  if (opts.onInterimTranscript) {
    previewTimer = setInterval(async () => {
      if (isStopped || streamingBusy || chunks.length <= lastChunkCount || chunks.length < 4) return;
      streamingBusy = true;
      lastChunkCount = chunks.length;
      try {
        const snapshotBlob = new Blob([...chunks], { type: recorder.mimeType || 'audio/webm' });
        const wavBytes = await convertAudioBlobToWav16k(snapshotBlob);
        const partial = await bridge.transcribeLocalAudio({
          audioBytes: wavBytes,
          modelId: opts.modelId,
          language: opts.language,
        });
        if (!isStopped && partial.ok && partial.transcript?.trim()) {
          opts.onInterimTranscript?.(partial.transcript.trim());
        }
      } catch {
        // Non-fatal: final transcription runs on Stop
      } finally {
        streamingBusy = false;
      }
    }, 5000);
  }

  const cleanup = () => {
    isStopped = true;
    if (previewTimer) {
      clearInterval(previewTimer);
      previewTimer = null;
    }
    stopMeter();
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.onerror = (ev: any) => {
    cleanup();
    opts.onError(ev?.error?.message || 'Audio recording error occurred.');
    opts.onEnd();
  };

  recorder.onstop = async () => {
    cleanup();
    try {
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
        opts.onTranscript(res.transcript.trim(), res.experimentalLanguageNotice);
      }
    } catch (err: any) {
      opts.onError(err?.message || 'Failed to decode or transcribe recorded audio.');
    } finally {
      opts.onEnd();
    }
  };

  recorder.start(250);
  opts.onStateChange?.('recording');

  return {
    stop: () => {
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          cleanup();
        }
      } catch {
        cleanup();
      }
    },
    engineUsed: 'local_whisper_cpp',
  };
}

export function startLiveDictation(opts: {
  language: SpeechLanguage;
  onAudioLevel?: (level: number) => void;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): SpeechSessionHandle | null {
  const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRec) {
    opts.onError(
      'Live browser speech recognition is unavailable in this browser. Try Chrome/Edge, or use Windows Desktop Whisper.cpp offline dictation.'
    );
    return null;
  }

  let stopMeter = () => {};
  let meterStream: MediaStream | null = null;
  if (opts.onAudioLevel && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        meterStream = s;
        stopMeter = createMicLevelMonitor(s, opts.onAudioLevel!);
      })
      .catch(() => {
        // Non-fatal: SpeechRecognition manages its own microphone access
      });
  }

  const releaseMeter = () => {
    stopMeter();
    meterStream?.getTracks().forEach((t) => t.stop());
    meterStream = null;
  };

  const rec = new SpeechRec();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = opts.language === 'ak-TW' ? 'ak-GH' : opts.language;

  rec.onresult = (event: any) => {
    let finalChunk = '';
    let interimChunk = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      if (res.isFinal) finalChunk += res[0].transcript + ' ';
      else interimChunk += res[0].transcript;
    }
    if (finalChunk) opts.onTranscript(finalChunk, true);
    if (interimChunk) opts.onTranscript(interimChunk, false);
  };

  rec.onerror = (ev: any) => {
    if (ev?.error === 'no-speech') return;
    releaseMeter();
    opts.onError(
      ev?.error === 'not-allowed'
        ? 'Microphone permission denied. Allow microphone access in browser settings and retry.'
        : `Speech engine notice: ${ev?.error || 'unavailable'}`
    );
  };

  rec.onend = () => {
    releaseMeter();
    opts.onEnd();
  };

  try {
    rec.start();
  } catch (err: any) {
    releaseMeter();
    opts.onError(formatMicrophoneError(err));
    return null;
  }

  return {
    stop: () => {
      releaseMeter();
      try {
        rec.stop();
      } catch {
        // ignore
      }
    },
    engineUsed: 'web_speech_api',
  };
}

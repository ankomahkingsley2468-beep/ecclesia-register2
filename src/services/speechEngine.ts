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
  return typeof window !== 'undefined' && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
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
  onStateChange?: (state: 'recording' | 'transcribing') => void;
  onTranscript: (text: string, notice?: string) => void;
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

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.onerror = (ev: any) => {
    stream.getTracks().forEach((t) => t.stop());
    opts.onError(ev?.error?.message || 'Audio recording error occurred.');
    opts.onEnd();
  };

  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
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
          stream.getTracks().forEach((t) => t.stop());
        }
      } catch {
        stream.getTracks().forEach((t) => t.stop());
      }
    },
    engineUsed: 'local_whisper_cpp',
  };
}

export function startLiveDictation(opts: {
  language: SpeechLanguage;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): SpeechSessionHandle | null {
  const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRec) {
    opts.onError(
      'Browser live speech recognition is unavailable here. Use the Windows Desktop Whisper.cpp offline engine or Android companion dictation.'
    );
    return null;
  }

  const rec = new SpeechRec();
  rec.continuous = true;
  rec.interimResults = true;
  // Fall back to en-GH if ak-TW is not supported natively by browser speech engine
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
    else if (interimChunk) opts.onTranscript(interimChunk, false);
  };

  rec.onerror = (ev: any) => {
    opts.onError(ev?.error === 'not-allowed' ? 'Microphone permission denied.' : `Speech engine notice: ${ev?.error || 'unavailable'}`);
  };

  rec.onend = () => {
    opts.onEnd();
  };

  rec.start();
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    },
    engineUsed: 'web_speech_api',
  };
}

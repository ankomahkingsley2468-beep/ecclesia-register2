// Modular Speech Recognition Engine inspired by WhisperFlow (github.com/namandhakad712/whisperflow)
// Speech recognition abstraction. The current Android build uses Web Speech when available;
// no native Whisper/Vosk model runtime is bundled yet.
// Never report a model as installed unless its binary and runtime are actually present.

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
    sizeLabel: '78 MB',
    ramEstimate: '~450 MB RAM',
    cpuCompatible: true,
    languages: 'English (Standard & Ghanaian Accent)',
    notes: 'Balanced speed and accuracy for church council minutes and sermon notes.',
  },
  {
    id: 'whisper-small-multi',
    name: 'Whisper Small (Multilingual)',
    sizeLabel: '244 MB',
    ramEstimate: '~950 MB RAM',
    cpuCompatible: true,
    languages: 'Multilingual (Experimental Akan/Twi phonetic fallback)',
    notes: 'Note: Akan/Twi transcription requires verification with real Akan church speech before production reliance.',
  },
];

export interface SpeechSessionHandle {
  stop: () => void;
  engineUsed: 'web_speech_api' | 'local_audio_recorder';
}

export function isWebSpeechSupported(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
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
      'Live speech recognition is unavailable in this app environment. An offline Whisper/Vosk model engine is not installed in this Android build.'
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

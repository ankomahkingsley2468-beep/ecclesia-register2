// Real Bible Audio Narration Engine
// Strictly exposes genuine voices detected on the user's device/browser (up to 2 curated natural/AI
// narrator profiles when actually present on the system) plus built-in Device TTS fallback.
// Never fabricates unavailable or uninstalled voices.

export interface NarratorVoiceOption {
  id: string;
  label: string;
  kind: 'ai_natural' | 'device_tts';
  available: boolean;
  voiceURI?: string;
  lang?: string;
  note: string;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

function scoreNaturalVoice(v: SpeechSynthesisVoice): number {
  const n = `${v.name} ${v.voiceURI}`.toLowerCase();
  if (!v.lang.toLowerCase().startsWith('en')) return -1;
  let score = 0;
  if (n.includes('natural')) score += 50;
  if (n.includes('neural')) score += 45;
  if (n.includes('enhanced') || n.includes('premium')) score += 35;
  if (n.includes('google uk english') || n.includes('google us english')) score += 30;
  if (n.includes('online')) score += 15;
  if (n.includes('samantha') || n.includes('daniel') || n.includes('aria') || n.includes('libby') || n.includes('guy') || n.includes('jenny')) {
    score += 20;
  }
  if (v.localService) score += 5;
  return score;
}

export function detectAvailableBibleVoices(): NarratorVoiceOption[] {
  if (!isSpeechSynthesisSupported()) {
    return [
      {
        id: 'device_tts_unavailable',
        label: 'Device Text-to-Speech (Unavailable)',
        kind: 'device_tts',
        available: false,
        note: 'This browser or device does not expose a built-in speech synthesis engine.',
      },
    ];
  }

  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = window.speechSynthesis.getVoices() || [];
  } catch {
    voices = [];
  }

  const englishVoices = voices
    .filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'))
    .map((v) => ({ voice: v, score: scoreNaturalVoice(v) }))
    .sort((a, b) => b.score - a.score);

  const options: NarratorVoiceOption[] = [];

  // Expose at most 2 genuine high-quality/natural narrator voices when actually detected on device
  const naturalCandidates = englishVoices.filter((c) => c.score >= 20);
  const pickedUris = new Set<string>();

  if (naturalCandidates[0]) {
    const v1 = naturalCandidates[0].voice;
    pickedUris.add(v1.voiceURI);
    options.push({
      id: `ai_narrator_1`,
      label: `Narrator 1 · ${v1.name}`,
      kind: 'ai_natural',
      available: true,
      voiceURI: v1.voiceURI,
      lang: v1.lang,
      note: v1.localService
        ? `Installed on device (${v1.lang})`
        : `Browser natural voice (${v1.lang}; may need internet)`,
    });
  }

  const secondCandidate = naturalCandidates.find((c) => !pickedUris.has(c.voice.voiceURI));
  if (secondCandidate) {
    const v2 = secondCandidate.voice;
    pickedUris.add(v2.voiceURI);
    options.push({
      id: `ai_narrator_2`,
      label: `Narrator 2 · ${v2.name}`,
      kind: 'ai_natural',
      available: true,
      voiceURI: v2.voiceURI,
      lang: v2.lang,
      note: v2.localService
        ? `Installed on device (${v2.lang})`
        : `Browser natural voice (${v2.lang}; may need internet)`,
    });
  }

  // Always include Device Built-In TTS fallback using the best remaining or default voice
  const fallbackVoice =
    englishVoices.find((c) => !pickedUris.has(c.voice.voiceURI))?.voice ||
    voices.find((v) => v.default) ||
    voices[0];

  options.push({
    id: 'device_tts_default',
    label: fallbackVoice
      ? `Device Built-In TTS · ${fallbackVoice.name}`
      : 'Device Built-In TTS (System Default)',
    kind: 'device_tts',
    available: true,
    voiceURI: fallbackVoice?.voiceURI,
    lang: fallbackVoice?.lang || 'en-US',
    note: 'Built-in operating system speech fallback (works offline on supported devices).',
  });

  return options;
}

export function stopBibleNarration(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function pauseBibleNarration(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.pause();
  } catch {
    // ignore
  }
}

export function resumeBibleNarration(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.resume();
  } catch {
    // ignore
  }
}

export function speakVerseText(opts: {
  text: string;
  voiceURI?: string;
  rate: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}): boolean {
  if (!isSpeechSynthesisSupported()) {
    opts.onError?.('Text-to-speech is not supported in this browser.');
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(opts.text);
    utterance.rate = Math.min(1.75, Math.max(0.65, opts.rate));
    if (opts.voiceURI) {
      const match = window.speechSynthesis.getVoices().find((v) => v.voiceURI === opts.voiceURI);
      if (match) utterance.voice = match;
    }
    utterance.onstart = () => opts.onStart?.();
    utterance.onend = () => opts.onEnd?.();
    utterance.onerror = (ev) => {
      if (ev.error === 'interrupted' || ev.error === 'canceled') return;
      opts.onError?.(`Voice playback notice: ${ev.error || 'audio unavailable'}`);
    };
    window.speechSynthesis.speak(utterance);
    return true;
  } catch (err: any) {
    opts.onError?.(err?.message || 'Unable to start speech playback.');
    return false;
  }
}

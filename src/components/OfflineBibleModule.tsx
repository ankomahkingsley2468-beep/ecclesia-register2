import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/bible-fonts.css';
import { BookOpen, Bookmark, CheckCircle2, Copy, Search, SlidersHorizontal, SplitSquareHorizontal, Upload, Volume2, Square } from 'lucide-react';
import { DEFAULT_BIBLE_TRANSLATIONS, searchBibleVerses, type BibleTranslation } from '../data/bibleData';
import type { BibleBookmark, BibleNote } from '../types/church';
import { resolveBibleNarrator } from '../services/bibleNarrationCoordinator';
import { BIBLE_WALLPAPER_DISCOVERY, googleImagesSearchUrl, clearCustomBibleWallpaper, loadCustomBibleWallpaper, saveCustomBibleWallpaper } from '../services/bibleWallpaperStorage';
import { BIBLE_READING_FONTS, BIBLE_SOLID_THEMES, DEFAULT_BIBLE_APPEARANCE, bibleBackgroundStyle, bibleContrastRatio, normalizeBibleAppearance } from '../services/bibleAppearance';
import { selectBundledBibleFiles } from '../services/bibleTranslationLoader';

type NeuralModelApi = {
  status: () => string;
  install: (allowMobileData: boolean) => void;
  pause: () => void;
  delete: () => void;
  startPlayback: (title: string, totalVerses: number) => void;
  updatePlayback: (verseIndex: number, playing: boolean) => void;
  stopPlayback: () => void;
};

type NeuralModelStateEvent = {
  state?: string;
  downloadedBytes?: number;
  totalBytes?: number;
  message?: string;
};

type KokoroModelApi = { status: () => string; install: (allowMobileData: boolean) => void; pause: () => void; delete: () => void };
type KokoroTtsApi = { speak: (text: string, utteranceId: string, rate: number, voiceId: string) => void; stop: () => void; warmup?: () => void };

interface OfflineBibleModuleProps {
  userId: string;
  churchId: string;
  bookmarks: BibleBookmark[];
  notes: BibleNote[];
  onSaveBookmark: (data: { translation: string; book: string; chapter: number; verse: number; verseText: string; highlightColor: BibleBookmark['highlightColor'] }) => Promise<void>;
  onDeleteBookmark: (id: string) => Promise<void>;
  onSaveBibleNote: (data: { translation: string; book: string; chapter: number; verse: number; noteText: string }) => Promise<void>;
}

export const OfflineBibleModule: React.FC<OfflineBibleModuleProps> = ({
  userId,
  churchId,
  bookmarks,
  notes,
  onSaveBookmark,
  onDeleteBookmark,
  onSaveBibleNote,
}) => {
  const [customTranslations, setCustomTranslations] = useState<BibleTranslation[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ecclesia_imported_bibles') || '[]');
    } catch {
      return [];
    }
  });
  const [bundledTranslations, setBundledTranslations] = useState<BibleTranslation[]>(DEFAULT_BIBLE_TRANSLATIONS);
  const [bibleBundleReady, setBibleBundleReady] = useState(false);
  const translations = useMemo(() => [...bundledTranslations, ...customTranslations], [bundledTranslations, customTranslations]);

  const [translationId, setTranslationId] = useState('KJV');
  const [compareMode, setCompareMode] = useState(true);
  const [compareTranslationId, setCompareTranslationId] = useState('TWI_PUBLIC_SAMPLE');
  const [testamentFilter, setTestamentFilter] = useState<'All' | 'Old Testament' | 'New Testament'>('All');

  const lastPos = (() => {
    try {
      return JSON.parse(localStorage.getItem('ecclesia_bible_last_pos') || 'null');
    } catch {
      return null;
    }
  })();

  const [selectedBookName, setSelectedBookName] = useState<string>(lastPos?.book || 'Psalms');
  const [selectedChapterNum, setSelectedChapterNum] = useState<number>(lastPos?.chapter || 23);
  const [appearance, setAppearance] = useState(() => {
    try { return normalizeBibleAppearance(JSON.parse(localStorage.getItem('ecclesia_bible_appearance_v1') || 'null')); }
    catch { return DEFAULT_BIBLE_APPEARANCE; }
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fontMenuOpen, setFontMenuOpen] = useState(false);
  const fontOption = BIBLE_READING_FONTS.find((font) => font.id === appearance.fontId) || BIBLE_READING_FONTS[0];
  const contrastBackground = appearance.themeId === 'custom' ? appearance.customBackground : appearance.background;
  const themeContrastRatio = bibleContrastRatio(appearance.textColor, contrastBackground);
  // Index saved annotations once per data update instead of scanning the full arrays for every verse.
  const bookmarkIndex = useMemo(() => {
    const index = new Map<string, BibleBookmark>();
    for (const item of bookmarks) index.set(`${item.book}_${item.chapter}_${item.verse}`, item);
    return index;
  }, [bookmarks]);
  const noteIndex = useMemo(() => {
    const index = new Map<string, BibleNote>();
    for (const item of notes) index.set(`${item.book}_${item.chapter}_${item.verse}`, item);
    return index;
  }, [notes]);
  const compareVerseIndex = useMemo(() => {
    const index = new Map<number, (typeof compareChapter extends null ? never : NonNullable<typeof compareChapter>['verses'][number])>();
    for (const item of compareChapter?.verses || []) index.set(item.verse, item);
    return index;
  }, [compareChapter]);
  const updateAppearance = (patch: Partial<typeof DEFAULT_BIBLE_APPEARANCE>) => setAppearance((current) => normalizeBibleAppearance({ ...current, ...patch }));
  useEffect(() => { try { localStorage.setItem('ecclesia_bible_appearance_v1', JSON.stringify(appearance)); } catch { setFeedback('Bible settings could not be saved on this device.'); } }, [appearance]);
  const [searchQuery, setSearchQuery] = useState('');
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');

  // Keep the full Bible corpus bounded: load only the selected reading translation
  // and the selected comparison translation. Starter samples remain as safe fallbacks.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const requiredFiles = selectBundledBibleFiles(
      translationId,
      compareMode,
      compareTranslationId,
    );

    // Release the previous full corpus before requesting another one. Otherwise
    // a translation switch temporarily retains both complete datasets during
    // the next network response/JSON parse on constrained Android WebViews.
    setBundledTranslations(DEFAULT_BIBLE_TRANSLATIONS);
    setBibleBundleReady(false);

    void (async () => {
      try {
        const loaded: BibleTranslation[] = [];
        for (const { id, file } of requiredFiles) {
          const response = await fetch(`${import.meta.env.BASE_URL}bibles/${file}.json`, {
            signal: controller.signal,
          });
          if (!response.ok) throw new Error(`Missing bundled Bible file: ${file}`);
          const translation = await response.json() as BibleTranslation;
          if (translation.id !== id || !Array.isArray(translation.books) ||
              translation.books.length !== 66 ||
              translation.books.some((book) => !Array.isArray(book.chapters) ||
                book.chapters.length === 0 ||
                book.chapters.some((chapter) => !Array.isArray(chapter.verses) || chapter.verses.length === 0))) {
            throw new Error(`The bundled ${id} Bible is incomplete or invalid.`);
          }
          loaded.push(translation);
        }
        if (cancelled) return;
        const loadedIds = new Set(loaded.map((item) => item.id));
        setBundledTranslations([
          ...DEFAULT_BIBLE_TRANSLATIONS.filter((item) => !loadedIds.has(item.id)),
          ...loaded,
        ]);
        setBibleBundleReady(loaded.some((item) => item.id === translationId));
      } catch (error) {
        if (cancelled || controller.signal.aborted) return;
        setBibleBundleReady(false);
        setFeedback(`The selected offline Bible could not be loaded. Starter passages remain available. ${error instanceof Error ? error.message : ''}`);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [translationId, compareTranslationId, compareMode]);
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    loadCustomBibleWallpaper().then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setCustomWallpaperUrl(objectUrl);
    }).catch(() => {
      if (active) setFeedback('Your saved gallery wallpaper could not be loaded. Choose the image again from your gallery.');
    });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, []);
  const handleCustomWallpaper = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) {
      setFeedback('Choose a JPG, PNG or WebP image no larger than 12 MB.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const validDimensions = bitmap.width >= 320 && bitmap.height >= 320 && bitmap.width <= 12000 && bitmap.height <= 12000;
      bitmap.close();
      if (!validDimensions) { setFeedback('This image has unsupported dimensions. Choose a clear image at least 320 × 320 pixels.'); return; }
      await saveCustomBibleWallpaper(file);
      setCustomWallpaperUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return URL.createObjectURL(file);
      });
      updateAppearance({ themeId: 'custom-image' });
      setFeedback('Your gallery wallpaper is saved on this device and applied to the Bible reader.');
    } catch {
      setFeedback('The selected image could not be saved. Please choose another image and try again.');
    }
  };
  const removeCustomWallpaper = async () => {
    try {
      await clearCustomBibleWallpaper();
      setCustomWallpaperUrl((previous) => { if (previous) URL.revokeObjectURL(previous); return null; });
      updateAppearance({ themeId: 'paper' });
      setFeedback('Your custom wallpaper was removed from this device.');
    } catch { setFeedback('Could not remove the saved wallpaper. Please try again.'); }
  };
  type StudyQuestion = { verse: number; clue: string; options: number[] };
  type ChapterProgress = { completed: string[]; attempts: { chapterKey: string; score: number; total: number; completedAt: string }[] };
  const progressStorageKey = `ecclesia_bible_progress_v1:${churchId}:${userId}`;
  const [chapterProgress, setChapterProgress] = useState<ChapterProgress>({ completed: [], attempts: [] });
  const [studyOpen, setStudyOpen] = useState(false);
  const [studyQuestions, setStudyQuestions] = useState<StudyQuestion[]>([]);
  const [studyAnswers, setStudyAnswers] = useState<Record<number, number>>({});
  const [studySubmitted, setStudySubmitted] = useState(false);
  const [isNarrating, setIsNarrating] = useState(false);
  const [narratingVerse, setNarratingVerse] = useState<number | null>(null);
  const [isNarrationPaused, setIsNarrationPaused] = useState(false);
  const [narrationRate, setNarrationRate] = useState(() => {
    try { const saved = Number(localStorage.getItem('ecclesia_bible_narration_rate')); return [0.8, 1, 1.2, 1.5].includes(saved) ? saved : 1; } catch { return 1; }
  });
  useEffect(() => { try { localStorage.setItem('ecclesia_bible_narration_rate', String(narrationRate)); } catch { /* storage may be unavailable */ } }, [narrationRate]);
  const [neuralModelInstalled, setNeuralModelInstalled] = useState(false);
  const [neuralModelBusy, setNeuralModelBusy] = useState(false);
  const [neuralModelProgress, setNeuralModelProgress] = useState({ downloadedBytes: 0, totalBytes: 7988384 });
  const [allowMobileModelData, setAllowMobileModelData] = useState(false);
  const [neuralVoice, setNeuralVoice] = useState<'F2' | 'M2'>(() => {
    try { return localStorage.getItem('ecclesia_neural_voice') === 'F2' ? 'F2' : 'M2'; } catch { return 'M2'; }
  });
  useEffect(() => { try { localStorage.setItem('ecclesia_neural_voice', neuralVoice); } catch { /* storage may be unavailable */ } }, [neuralVoice]);
  const [kokoroInstalled, setKokoroInstalled] = useState(false);
  const [kokoroBusy, setKokoroBusy] = useState(false);
  const [kokoroProgress, setKokoroProgress] = useState({ downloadedBytes: 0, totalBytes: 349886476 });
  const [kokoroVoiceId, setKokoroVoiceId] = useState(() => {
    try {
      const saved = localStorage.getItem('ecclesia_kokoro_voice');
      return ['af_heart', 'af_bella', 'af_nicole', 'am_fenrir', 'bf_emma'].includes(saved || '') ? saved as string : 'af_heart';
    } catch {
      return 'af_heart';
    }
  });

  useEffect(() => {
    try { localStorage.setItem('ecclesia_kokoro_voice', kokoroVoiceId); } catch { /* storage may be unavailable */ }
  }, [kokoroVoiceId]);
  const [selectedNarratorId, setSelectedNarratorId] = useState<'device-default' | 'tiny-voca-en-q8-js-v1' | 'kokoro-five-voices'>(() => {
    try {
      const saved = localStorage.getItem('ecclesia_bible_narrator');
      return saved === 'tiny-voca-en-q8-js-v1' || saved === 'kokoro-five-voices' ? 'tiny-voca-en-q8-js-v1' : 'device-default';
    } catch {
      return 'device-default';
    }
  });
  const neuralWorkerRef = useRef<Worker | null>(null);
  const neuralAudioContextRef = useRef<AudioContext | null>(null);
  const neuralAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const neuralRunIdRef = useRef(0);
  const narrationEngineRef = useRef<'neural' | 'system' | 'kokoro' | null>(null);
  const previewActiveRef = useRef(false);

  // AI models are initialized only after an explicit preview or narration action.

  // Do not initialize the large native Kokoro model when the Bible screen mounts.
  // The model is loaded only after the user explicitly starts a preview or narration.
  useEffect(() => {
    const api = (window as Window & { EcclesiaKokoroModel?: KokoroModelApi }).EcclesiaKokoroModel;
    if (!api) return;
    try {
      const status = JSON.parse(api.status()) as { installed?: boolean };
      setKokoroInstalled(status.installed === true);
    } catch {
      setKokoroInstalled(false);
    }
    const handleState = (event: Event) => {
      const detail = (event as CustomEvent<NeuralModelStateEvent>).detail;
      if (!detail) return;
      if (typeof detail.downloadedBytes === 'number' && typeof detail.totalBytes === 'number') {
        setKokoroProgress({ downloadedBytes: detail.downloadedBytes, totalBytes: detail.totalBytes });
      }
      if (detail.state === 'installing' || detail.state === 'progress') setKokoroBusy(true);
      if (detail.state === 'installed') {
        setKokoroBusy(false);
        setKokoroInstalled(true);
        setFeedback('Five Kokoro AI Bible voices are installed and ready for offline use.');
      } else if (detail.state === 'deleted') {
        setKokoroBusy(false);
        setKokoroInstalled(false);
        setFeedback('Kokoro AI voices removed from this device.');
      } else if (detail.state === 'paused') {
        setKokoroBusy(false);
        setFeedback('Kokoro voice download paused. Select Download to resume.');
      } else if (detail.state === 'error') {
        setKokoroBusy(false);
        setFeedback(detail.message || 'Kokoro voice installation failed.');
      }
    };
    window.addEventListener('ecclesia-kokoro-model-state', handleState);
    return () => window.removeEventListener('ecclesia-kokoro-model-state', handleState);
  }, []);

  useEffect(() => {
    const api = (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel;
    if (!api) return;
    try {
      const status = JSON.parse(api.status()) as { installed?: boolean };
      setNeuralModelInstalled(status.installed === true);
    } catch {
      setNeuralModelInstalled(false);
    }
    const handleModelState = (event: Event) => {
      const detail = (event as CustomEvent<NeuralModelStateEvent>).detail;
      if (!detail) return;
      if (typeof detail.downloadedBytes === 'number' && typeof detail.totalBytes === 'number') {
        setNeuralModelProgress({ downloadedBytes: detail.downloadedBytes, totalBytes: detail.totalBytes });
      }
      if (detail.state === 'installing' || detail.state === 'progress') setNeuralModelBusy(true);
      if (detail.state === 'installed') {
        setNeuralModelBusy(false);
        setNeuralModelInstalled(true);
        setFeedback('Offline English neural narrator installed and checksum verified.');
      } else if (detail.state === 'deleted') {
        setNeuralModelBusy(false);
        setNeuralModelInstalled(false);
        setFeedback('Offline neural narrator model removed from this device.');
      } else if (detail.state === 'paused') {
        setNeuralModelBusy(false);
        setFeedback('Narrator model download paused. You can resume by selecting Download again.');
      } else if (detail.state === 'error') {
        setNeuralModelBusy(false);
        setFeedback(detail.message || 'Narrator model installation failed.');
      }
    };
    window.addEventListener('ecclesia-neural-model-state', handleModelState);
    return () => window.removeEventListener('ecclesia-neural-model-state', handleModelState);
  }, []);

  useEffect(() => () => {
    neuralAudioSourceRef.current?.stop();
    neuralWorkerRef.current?.terminate();
    void neuralAudioContextRef.current?.close();
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(progressStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ChapterProgress;
        if (Array.isArray(parsed.completed) && Array.isArray(parsed.attempts)) setChapterProgress(parsed);
      } else {
        setChapterProgress({ completed: [], attempts: [] });
      }
    } catch {
      setChapterProgress({ completed: [], attempts: [] });
    }
  }, [progressStorageKey]);

  const primaryTrans = translations.find((t) => t.id === translationId) || translations[0];
  const compareTrans = translations.find((t) => t.id === compareTranslationId) || translations[1] || translations[0];

  const visibleBooks = useMemo(
    () => primaryTrans.books.filter((b) => testamentFilter === 'All' || b.testament === testamentFilter),
    [primaryTrans, testamentFilter]
  );

  const activeBook = primaryTrans.books.find((b) => b.name === selectedBookName) || primaryTrans.books[0];
  const activeChapter = activeBook.chapters.find((c) => c.chapter === selectedChapterNum) || activeBook.chapters[0];

  const chapterProgressKey = `${activeBook.name} ${activeChapter.chapter}`;
  const isChapterComplete = chapterProgress.completed.includes(chapterProgressKey);
  const latestAttempt = chapterProgress.attempts.find((attempt) => attempt.chapterKey === chapterProgressKey);

  const openChapterStudy = () => {
    const verses = activeChapter.verses;
    const selected = verses.length <= 10 ? verses : Array.from({ length: 10 }, (_, i) => verses[Math.floor(i * (verses.length - 1) / 9)]);
    const questions = selected.map((verse) => {
      const clue = verse.text.trim().split(/\s+/).slice(0, 5).join(' ');
      const nearby = verses.map((item) => item.verse).filter((number) => number !== verse.verse);
      const distractors = nearby.sort((left, right) => Math.abs(left - verse.verse) - Math.abs(right - verse.verse)).slice(0, 3);
      const options = [verse.verse, ...distractors].sort((left, right) => left - right);
      return { verse: verse.verse, clue, options };
    });
    setStudyQuestions(questions);
    setStudyAnswers({});
    setStudySubmitted(false);
    setStudyOpen(true);
  };

  const submitChapterStudy = () => {
    if (studyQuestions.length === 0 || Object.keys(studyAnswers).length !== studyQuestions.length) return;
    const score = studyQuestions.filter((question, index) => studyAnswers[index] === question.verse).length;
    const attempt = { chapterKey: chapterProgressKey, score, total: studyQuestions.length, completedAt: new Date().toISOString() };
    const next = { ...chapterProgress, attempts: [attempt, ...chapterProgress.attempts.filter((item) => item.chapterKey !== chapterProgressKey)] };
    setChapterProgress(next);
    localStorage.setItem(progressStorageKey, JSON.stringify(next));
    setStudySubmitted(true);
  };

  const markChapterComplete = () => {
    if (isChapterComplete) return;
    const next = { ...chapterProgress, completed: [...chapterProgress.completed, chapterProgressKey] };
    setChapterProgress(next);
    localStorage.setItem(progressStorageKey, JSON.stringify(next));
    setFeedback(`${chapterProgressKey} marked as completed on this device.`);
  };

  useEffect(() => {
    const handleMediaWarning = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      if (message) setFeedback(message);
    };
    window.addEventListener('ecclesia-bible-media-state', handleMediaWarning);
    return () => window.removeEventListener('ecclesia-bible-media-state', handleMediaWarning);
  }, []);

  useEffect(() => {
    const handleKokoroState = (event: Event) => {
      const detail = (event as CustomEvent<{ state?: string; utteranceId?: string; message?: string }>).detail;
      if (!detail) return;
      const index = Number(detail.utteranceId);
      if (detail.state === 'started') {
        if (Number.isInteger(index) && index >= 0) {
          setNarratingVerse(index + 1);
          (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.updatePlayback(index, true);
        }
        setIsNarrating(true);
      } else if (detail.state === 'done') {
        if (previewActiveRef.current) {
          previewActiveRef.current = false; narrationEngineRef.current = null;
          setIsNarrating(false); setIsNarrationPaused(false); setNarratingVerse(null);
          (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
          setFeedback('Voice preview finished.'); return;
        }
        const nextIndex = index + 1;
        if (narrationEngineRef.current === 'kokoro' && !isNarrationPaused && nextIndex < activeChapter.verses.length) {
          const api = (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts;
          api?.speak(activeChapter.verses[nextIndex].text, String(nextIndex), narrationRate, kokoroVoiceId);
        } else if (nextIndex >= activeChapter.verses.length) {
          setIsNarrating(false);
          setIsNarrationPaused(false);
          setNarratingVerse(null);
          (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
          narrationEngineRef.current = null;
          setFeedback('Finished reading this chapter with the Kokoro offline AI narrator.');
        }
      } else if (detail.state === 'error') {
        if (previewActiveRef.current) {
          previewActiveRef.current = false;
          const previewText = activeChapter.verses[0]?.text;
          const previewDeviceVoice = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void } }).EcclesiaTts;
          if (previewDeviceVoice && previewText) {
            narrationEngineRef.current = 'system';
            setIsNarrating(true);
            setIsNarrationPaused(false);
            setNarratingVerse(1);
            setFeedback(`The selected AI voice could not start safely. Previewing with Device Voice instead. ${detail.message || ''}`);
            previewDeviceVoice.speak(previewText, '0', narrationRate);
          } else {
            narrationEngineRef.current = null;
            setIsNarrating(false);
            setNarratingVerse(null);
            setFeedback(detail.message || 'The selected AI voice preview failed. Select Device Voice and try again.');
          }
          return;
        }
        const native = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void } }).EcclesiaTts;
        const fallbackIndex = Number.isInteger(index) && index >= 0 ? index : Math.max(0, (narratingVerse || 1) - 1);
        narrationEngineRef.current = 'system';
        setFeedback(`Kokoro narration failed. Switched to the installed device voice. ${detail.message || ''}`);
        if (native && activeChapter.verses[fallbackIndex]) native.speak(activeChapter.verses[fallbackIndex].text, String(fallbackIndex), narrationRate);
        else { setIsNarrating(false); setNarratingVerse(null); }
      }
    };
    window.addEventListener('ecclesia-kokoro-tts-state', handleKokoroState);
    return () => window.removeEventListener('ecclesia-kokoro-tts-state', handleKokoroState);
  }, [activeChapter, isNarrationPaused, narrationRate, kokoroVoiceId]);

  useEffect(() => {
    const handleNarrationState = (event: Event) => {
      const detail = (event as CustomEvent<{ state?: string; utteranceId?: string; message?: string }>).detail;
      if (!detail) return;
      const nativeTts = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void } }).EcclesiaTts;
      if (detail.state === 'started') {
        const index = Number(detail.utteranceId);
        if (Number.isInteger(index) && index >= 0) setNarratingVerse(index + 1);
        setIsNarrating(true);
      } else if (detail.state === 'done') {
        const index = Number(detail.utteranceId);
        const nextIndex = index + 1;
        if (!isNarrationPaused && nextIndex < activeChapter.verses.length && nativeTts) {
          const nextVerse = activeChapter.verses[nextIndex];
          nativeTts.speak(nextVerse.text, String(nextIndex), narrationRate);
        } else if (nextIndex >= activeChapter.verses.length) {
          setIsNarrating(false);
          setIsNarrationPaused(false);
          setNarratingVerse(null);
        }
      } else if (detail.state === 'stopped' || detail.state === 'error') {
        if (detail.state === 'error' && narrationEngineRef.current === 'neural') {
          (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
        }
        if (!isNarrationPaused) {
          setIsNarrating(false);
          setNarratingVerse(null);
        }
        if (detail.message) setFeedback(detail.message);
      }
    };
    window.addEventListener('ecclesia-tts-state', handleNarrationState);
    return () => window.removeEventListener('ecclesia-tts-state', handleNarrationState);
  }, [activeChapter, isNarrationPaused, narrationRate]);

  const skipNarrationVerse = (direction: -1 | 1) => {
    const current = Math.max(0, (narratingVerse || 1) - 1);
    const target = Math.min(activeChapter.verses.length - 1, Math.max(0, current + direction));
    if (target === current) return;
    if (narrationEngineRef.current === 'neural' && neuralWorkerRef.current) {
      if (neuralAudioSourceRef.current) {
        neuralAudioSourceRef.current.onended = null;
        try { neuralAudioSourceRef.current.stop(); } catch { /* already stopped */ }
        neuralAudioSourceRef.current = null;
      }
      neuralRunIdRef.current += 1;
      neuralWorkerRef.current.postMessage({ type: 'seek', index: target });
      setNarratingVerse(target + 1);
      setIsNarrating(true);
      setIsNarrationPaused(false);
      return;
    }
    if (narrationEngineRef.current === 'kokoro') {
      const kokoro = (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts;
      kokoro?.stop();
      kokoro?.speak(activeChapter.verses[target].text, String(target), narrationRate, kokoroVoiceId);
      setNarratingVerse(target + 1);
      setIsNarrating(true);
      setIsNarrationPaused(false);
      return;
    }
    const nativeTts = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void; stop: () => void } }).EcclesiaTts;
    if (nativeTts) {
      nativeTts.stop();
      nativeTts.speak(activeChapter.verses[target].text, String(target), narrationRate);
      (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.updatePlayback(target, true);
      setNarratingVerse(target + 1);
      setIsNarrating(true);
      setIsNarrationPaused(false);
      return;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(activeChapter.verses.slice(target).map((verse) => verse.text).join(' '));
      utterance.rate = narrationRate;
      utterance.onend = () => { setIsNarrating(false); setIsNarrationPaused(false); setNarratingVerse(null); };
      window.speechSynthesis.speak(utterance);
      setNarratingVerse(target + 1);
      setIsNarrating(true);
      setIsNarrationPaused(false);
    }
  };

  const stopChapterNarration = (stopMediaSession = true) => {
    previewActiveRef.current = false;
    const previousEngine = narrationEngineRef.current;
    // Keep the loaded worker/model warm for the next chapter; explicit unmount or engine change disposes it.
    neuralWorkerRef.current?.postMessage({ type: 'stop' });
    if (neuralAudioSourceRef.current) {
      neuralAudioSourceRef.current.onended = null;
      try { neuralAudioSourceRef.current.stop(); } catch { /* already stopped */ }
      neuralAudioSourceRef.current = null;
    }
    void neuralAudioContextRef.current?.close();
    neuralAudioContextRef.current = null;
    narrationEngineRef.current = null;
    // The Android media service is only needed for neural playback. Starting or
    // stopping it for ordinary device TTS can trigger Android foreground-service
    // restrictions and should never be required to read a chapter.
    if (stopMediaSession && (previousEngine === 'neural' || previousEngine === 'kokoro')) {
      (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
    }
    (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts?.stop();
    const nativeTts = (window as Window & { EcclesiaTts?: { stop: () => void } }).EcclesiaTts;
    nativeTts?.stop();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setIsNarrating(false);
    setIsNarrationPaused(false);
    setNarratingVerse(null);
  };

  const previewNarrator = (engine: 'kokoro' | 'neural') => {
    const sample = 'The Lord is my shepherd; I shall not want. Your word is a lamp to my feet and a light to my path.';
    stopChapterNarration();
    if (engine === 'kokoro') {
      const api = (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts;
      if (!kokoroInstalled || !api) { setFeedback('Install the five-voice AI pack before previewing.'); return; }
      previewActiveRef.current = true; narrationEngineRef.current = 'kokoro';
      setIsNarrating(true); setIsNarrationPaused(false); setNarratingVerse(null);
      try { api.speak(sample, '0', narrationRate, kokoroVoiceId); setFeedback(`Previewing ${kokoroVoiceId}.`); }
      catch (error) { previewActiveRef.current = false; narrationEngineRef.current = null; setIsNarrating(false); setFeedback(error instanceof Error ? error.message : 'Kokoro preview failed.'); }
      return;
    }
    if (!neuralModelInstalled || typeof Worker === 'undefined' || typeof AudioContext === 'undefined') { setFeedback('Install the neural narrator model before previewing.'); return; }
    try {
      const worker = neuralWorkerRef.current ?? new Worker(new URL('../workers/tinyVoca.worker.ts', import.meta.url), { type: 'module' });
      const context = new AudioContext();
      // Prime audio during the Preview button gesture, before asynchronous model work.
      void context.resume().catch(() => { /* preview handler will report a playback error */ });
      neuralWorkerRef.current = worker; neuralAudioContextRef.current = context;
      neuralRunIdRef.current = 0; previewActiveRef.current = true; narrationEngineRef.current = 'neural';
      setIsNarrating(true); setIsNarrationPaused(false); setNarratingVerse(null);
      worker.onmessage = (event: MessageEvent) => {
        const message = event.data as { type?: string; runId?: number; sampleRate?: number; samples?: ArrayBuffer; message?: string };
        if (message.runId !== undefined && message.runId !== neuralRunIdRef.current) return;
        if (message.type === 'ready') { neuralRunIdRef.current += 1; worker.postMessage({ type: 'play', verses: [sample], voice: neuralVoice, speed: narrationRate }); }
        else if (message.type === 'verse-audio' && message.samples && message.sampleRate) {
          const samples = new Float32Array(message.samples); const buffer = context.createBuffer(1, samples.length, message.sampleRate);
          buffer.copyToChannel(samples, 0); const source = context.createBufferSource(); source.buffer = buffer; source.connect(context.destination);
          source.onended = () => { if (neuralAudioSourceRef.current === source) neuralAudioSourceRef.current = null; worker.postMessage({ type: 'next' }); };
          neuralAudioSourceRef.current = source; void context.resume().then(() => { if (neuralAudioSourceRef.current === source) source.start(); }).catch(() => { setFeedback('Android audio output could not start.'); stopChapterNarration(); });
        } else if (message.type === 'complete') {
          previewActiveRef.current = false; narrationEngineRef.current = null; neuralWorkerRef.current?.terminate(); neuralWorkerRef.current = null;
          void context.close(); neuralAudioContextRef.current = null; setIsNarrating(false); setIsNarrationPaused(false); setFeedback('Neural voice preview finished.');
        } else if (message.type === 'error') { previewActiveRef.current = false; stopChapterNarration(); setFeedback(message.message || 'Neural voice preview failed.'); }
      };
      worker.onerror = () => { previewActiveRef.current = false; stopChapterNarration(); setFeedback('Neural voice preview could not start.'); };
      worker.postMessage({ type: 'load', modelUrl: '/models/tiny-voca-js.gguf' });
    } catch (error) { previewActiveRef.current = false; stopChapterNarration(); setFeedback(error instanceof Error ? error.message : 'Neural preview could not start.'); }
  };

  const listenToChapter = () => {
    stopChapterNarration();
    const neuralApi = (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel;
    const nativeTts = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void } }).EcclesiaTts;
    const browserTtsAvailable = 'speechSynthesis' in window;
    const isEnglishText = !/twi|akan/i.test(primaryTrans.language) && primaryTrans.id !== 'TWI_ASANTE';
    if (isEnglishText && selectedNarratorId === 'kokoro-five-voices') {
      const modelApi = (window as Window & { EcclesiaKokoroModel?: KokoroModelApi }).EcclesiaKokoroModel;
      const kokoroApi = (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts;
      if (kokoroInstalled && modelApi && kokoroApi && activeChapter.verses.length > 0) {
        narrationEngineRef.current = 'kokoro';
        setIsNarrating(true);
        setIsNarrationPaused(false);
        setNarratingVerse(1);
        (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.startPlayback(`${activeBook.name} ${activeChapter.chapter}`, activeChapter.verses.length);
        kokoroApi.speak(activeChapter.verses[0].text, '0', narrationRate, kokoroVoiceId);
        setFeedback('Reading with the selected Kokoro AI narrator. This voice works offline.');
        return;
      }
      setFeedback('Download the Kokoro AI voice pack first. The device voice will be used until installation is complete.');
    }
    const narrationResolution = isEnglishText
      ? resolveBibleNarrator({
          requestedId: selectedNarratorId,
          defaultId: 'device-default',
          language: 'en-US',
          narrators: [
            {
              id: 'device-default',
              label: 'Device voice',
              engine: 'device-tts',
              availability: nativeTts || browserTtsAvailable ? 'ready' : 'unsupported',
              languages: ['en-US'],
              voices: [],
            },
            {
              id: 'tiny-voca-en-q8-js-v1',
              label: 'TinyVoca English narrator',
              engine: 'tiny-voca-worker',
              availability: neuralModelInstalled && neuralApi && typeof Worker !== 'undefined' && typeof AudioContext !== 'undefined'
                ? 'ready'
                : 'not-installed',
              languages: ['en-US'],
              voices: [
                { id: 'F2', label: 'F2 · Female', presentation: 'female', language: 'en-US' },
                { id: 'M2', label: 'M2 · Male', presentation: 'male', language: 'en-US' },
              ],
            },
          ],
        })
      : null;
    const useNeuralNarrator = narrationResolution?.selectedId === 'tiny-voca-en-q8-js-v1';
    const fallbackToDeviceNarration = (reason: string) => {
      const startIndex = Math.max(0, (narratingVerse || 1) - 1);
      stopChapterNarration();
      setFeedback(reason);
      if (nativeTts) {
        narrationEngineRef.current = 'system';
        setIsNarrating(true);
        setIsNarrationPaused(false);
        setNarratingVerse(startIndex + 1);
        nativeTts.speak(activeChapter.verses[startIndex]?.text || '', String(startIndex), narrationRate);
        return;
      }
      if ('speechSynthesis' in window) {
        const remainingVerses = activeChapter.verses.slice(startIndex);
        const utterance = new SpeechSynthesisUtterance(remainingVerses.map((verse) => verse.text).join(' '));
        utterance.rate = narrationRate;
        utterance.onend = () => {
          setIsNarrating(false);
          setIsNarrationPaused(false);
          setNarratingVerse(null);
        };
        window.speechSynthesis.speak(utterance);
        setIsNarrating(true);
        setIsNarrationPaused(false);
        setNarratingVerse(startIndex + 1);
        return;
      }
      setFeedback(`${reason} No device speech engine is available on this device.`);
    };
    if (selectedNarratorId === 'tiny-voca-en-q8-js-v1' && !useNeuralNarrator) {
      setFeedback('The selected AI narrator is not ready for this language or device. Using the device voice instead.');
    }
    if (useNeuralNarrator && neuralApi && typeof Worker !== 'undefined' && typeof AudioContext !== 'undefined') {
      try {
        neuralRunIdRef.current = 0;
        const worker = neuralWorkerRef.current ?? new Worker(new URL('../workers/tinyVoca.worker.ts', import.meta.url), { type: 'module' });
        const audioContext = new AudioContext();
        // Resume while the Listen button's user activation is still active.
        // Waiting until the worker finishes loading can be rejected by Android WebView autoplay policy.
        void audioContext.resume().catch(() => { /* handled again when audio is ready */ });
        neuralWorkerRef.current = worker;
        neuralAudioContextRef.current = audioContext;
        narrationEngineRef.current = 'neural';
        setIsNarrating(true);
        setIsNarrationPaused(false);
        setNarratingVerse(null);
        setFeedback('Loading the offline English neural narrator…');
        neuralApi.startPlayback(`${activeBook.name} ${activeChapter.chapter}`, activeChapter.verses.length);
        // A worker can remain alive without ever sending ready (for example, a missing
        // private model file or a WebView worker fetch failure). Never leave Listen stuck.
        let neuralLoadTimedOut = false;
        const neuralLoadWatchdog = window.setTimeout(() => {
          neuralLoadTimedOut = true;
          fallbackToDeviceNarration('The offline AI narrator did not finish loading. Switched to the device voice.');
        }, 30000);
        worker.onmessage = (event: MessageEvent) => {
          const message = event.data as { type?: string; runId?: number; voices?: string[]; verseIndex?: number; sampleRate?: number; samples?: ArrayBuffer; message?: string };
          if (message.runId !== undefined && message.runId !== neuralRunIdRef.current) return;
          if (message.type === 'ready') {
            window.clearTimeout(neuralLoadWatchdog);
            if (neuralLoadTimedOut) return;
            neuralRunIdRef.current += 1;
            worker.postMessage({
              type: 'play',
              verses: activeChapter.verses.map((verse) => verse.text),
              voice: neuralVoice,
              speed: narrationRate,
            });
            return;
          }
          if (message.type === 'verse-audio' && message.samples && typeof message.sampleRate === 'number') {
            const samples = new Float32Array(message.samples);
            if (samples.length === 0) {
              worker.postMessage({ type: 'next' });
              return;
            }
            const context = neuralAudioContextRef.current;
            if (!context) return;
            const audioBuffer = context.createBuffer(1, samples.length, message.sampleRate);
            audioBuffer.copyToChannel(samples, 0);
            const source = context.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(context.destination);
            source.onended = () => {
              if (neuralAudioSourceRef.current === source) neuralAudioSourceRef.current = null;
              if (neuralWorkerRef.current === worker) worker.postMessage({ type: 'next' });
            };
            neuralAudioSourceRef.current = source;
            setNarratingVerse((message.verseIndex ?? 0) + 1);
            (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.updatePlayback(message.verseIndex ?? 0, true);
            // AudioContext was primed synchronously from the Listen gesture above.
            // Still handle a rejected resume so playback never remains silently stuck.
            void context.resume().then(() => source.start()).catch(() => {
              fallbackToDeviceNarration('Android blocked neural audio playback. Switched to the device voice.');
            });
            return;
          }
          if (message.type === 'complete') {
            window.clearTimeout(neuralLoadWatchdog);
            void neuralAudioContextRef.current?.close();
            neuralAudioContextRef.current = null;
            (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
            setIsNarrating(false);
            setIsNarrationPaused(false);
            setNarratingVerse(null);
            setFeedback(previewActiveRef.current ? 'Neural voice preview finished.' : 'Finished reading this chapter with the offline neural narrator.');
            previewActiveRef.current = false; narrationEngineRef.current = null;
            return;
          }
          if (message.type === 'error') {
            window.clearTimeout(neuralLoadWatchdog);
            if (previewActiveRef.current) { previewActiveRef.current = false; stopChapterNarration(); setFeedback(message.message || 'Neural voice preview failed.'); }
            else fallbackToDeviceNarration(`Neural narration failed: ${message.message || 'unknown error'}. Switched to the device voice.`);
          }
        };
        worker.onerror = () => {
          window.clearTimeout(neuralLoadWatchdog);
          fallbackToDeviceNarration('The offline neural narrator could not start. Switched to the device voice.');
        };
        worker.postMessage({ type: 'load', modelUrl: '/models/tiny-voca-js.gguf' });
        return;
      } catch {
        setFeedback('This device could not start the neural narrator. Falling back to the installed device voice.');
      }
    }
    const playbackNativeTts = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void } }).EcclesiaTts;
    if (playbackNativeTts) {
      setIsNarrating(true);
      setIsNarrationPaused(false);
      setNarratingVerse(1);
      playbackNativeTts.speak(activeChapter.verses[0]?.text || '', '0', narrationRate);
      narrationEngineRef.current = 'system';
      setFeedback('Using the voice installed on this device. The AI narrator is optional and English-only.');
      return;
    }
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(activeChapter.verses.map((verse) => verse.text).join(' '));
      utterance.rate = narrationRate;
      utterance.onend = () => {
        (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
        setIsNarrating(false); setIsNarrationPaused(false); setNarratingVerse(null);
      };
      utterance.onerror = () => {
        (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.stopPlayback();
        setIsNarrating(false); setFeedback('This browser could not play the chapter narration.');
      };
      setIsNarrating(true);
      setIsNarrationPaused(false);
      window.speechSynthesis.speak(utterance);
      setFeedback('Using the voice provided by this browser or device.');
      return;
    }
    setFeedback('Speech playback is not available on this device.');
  };

  const pauseChapterNarration = () => {
    setIsNarrationPaused(true);
    if (narrationEngineRef.current === 'kokoro') {
      (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts?.stop();
      (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.updatePlayback(Math.max(0, (narratingVerse || 1) - 1), false);
      setIsNarrating(false);
      return;
    }
    if (narrationEngineRef.current === 'neural' && neuralAudioContextRef.current) {
      void neuralAudioContextRef.current.suspend();
      (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.updatePlayback(Math.max(0, (narratingVerse || 1) - 1), false);
      setIsNarrating(false);
      return;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.pause();
    const nativeTts = (window as Window & { EcclesiaTts?: { stop: () => void } }).EcclesiaTts;
    nativeTts?.stop();
    setIsNarrating(false);
  };

  const resumeChapterNarration = () => {
    if (narrationEngineRef.current === 'kokoro') {
      const index = Math.max(0, (narratingVerse || 1) - 1);
      const verse = activeChapter.verses[index];
      if (verse) {
        (window as Window & { EcclesiaKokoroTts?: KokoroTtsApi }).EcclesiaKokoroTts?.speak(verse.text, String(index), narrationRate, kokoroVoiceId);
        setIsNarrationPaused(false);
        setIsNarrating(true);
      }
      return;
    }
    if (narrationEngineRef.current === 'neural' && neuralAudioContextRef.current) {
      void neuralAudioContextRef.current.resume();
      setIsNarrationPaused(false);
      setIsNarrating(true);
      return;
    }
    if ('speechSynthesis' in window && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.updatePlayback(Math.max(0, (narratingVerse || 1) - 1), true);
      setIsNarrationPaused(false);
      setIsNarrating(true);
      return;
    }
    const nativeTts = (window as Window & { EcclesiaTts?: { speak: (text: string, utteranceId: string, rate: number) => void } }).EcclesiaTts;
    const index = Math.max(0, (narratingVerse || 1) - 1);
    const verse = activeChapter.verses[index];
    if (nativeTts && verse) {
      setIsNarrationPaused(false);
      setIsNarrating(true);
      nativeTts.speak(verse.text, String(index), narrationRate);
    }
  };

  useEffect(() => {
    const handleMediaControl = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'play' && isNarrationPaused) resumeChapterNarration();
      else if (action === 'pause' && isNarrating) pauseChapterNarration();
      else if (action === 'stop') stopChapterNarration(false);
      else if (action === 'next') skipNarrationVerse(1);
      else if (action === 'previous') skipNarrationVerse(-1);
    };
    window.addEventListener('ecclesia-media-control', handleMediaControl);
    return () => window.removeEventListener('ecclesia-media-control', handleMediaControl);
  }, [isNarrationPaused, isNarrating, narratingVerse, activeChapter, narrationRate]);

  const compareChapter = useMemo(() => {
    const compBook = compareTrans.books.find((b) => b.name === activeBook.name);
    return compBook?.chapters.find((c) => c.chapter === activeChapter.chapter);
  }, [compareTrans, activeBook, activeChapter]);

  const searchHits = useMemo(() => searchBibleVerses(primaryTrans, searchQuery), [primaryTrans, searchQuery]);

  const persistPosition = (book: string, chapter: number) => {
    setSelectedBookName(book);
    setSelectedChapterNum(chapter);
    localStorage.setItem('ecclesia_bible_last_pos', JSON.stringify({ book, chapter, translationId }));
  };

  const navigateChapter = (direction: -1 | 1) => {
    stopChapterNarration();
    const books = primaryTrans.books;
    let bookIndex = books.findIndex((book) => book.name === activeBook.name);
    let chapterIndex = activeBook.chapters.findIndex((chapter) => chapter.chapter === activeChapter.chapter);
    chapterIndex += direction;
    if (chapterIndex < 0) {
      bookIndex = Math.max(0, bookIndex - 1);
      chapterIndex = books[bookIndex].chapters.length - 1;
    } else if (chapterIndex >= activeBook.chapters.length) {
      bookIndex = Math.min(books.length - 1, bookIndex + 1);
      chapterIndex = 0;
    }
    const nextBook = books[bookIndex];
    persistPosition(nextBook.name, nextBook.chapters[chapterIndex].chapter);
  };

  const handleImportTranslationJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as BibleTranslation;
      if (!parsed.id || !parsed.name || !Array.isArray(parsed.books)) {
        setFeedback('Invalid Bible translation JSON format.');
        return;
      }
      const next = [...customTranslations.filter((t) => t.id !== parsed.id), parsed];
      setCustomTranslations(next);
      localStorage.setItem('ecclesia_imported_bibles', JSON.stringify(next));
      setTranslationId(parsed.id);
      setFeedback(`Imported authorized offline translation: ${parsed.name}.`);
    } catch {
      setFeedback('Could not parse Bible JSON file.');
    }
  };

  return (
    <div className="space-y-6 rounded-2xl p-3 sm:p-5 transition-colors duration-150" style={{ ...bibleBackgroundStyle(appearance, customWallpaperUrl), color: appearance.textColor, backgroundSize: 'cover', backgroundPosition: 'center', backgroundAttachment: 'scroll' }}>
      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Offline Holy Bible Library</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bibleBundleReady ? 'Complete offline library · 66 books per bundled translation' : 'Offline starter passages · full Bible bundle is not yet available'} · {primaryTrans.licenseNote}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button type="button" onClick={() => setSettingsOpen((open) => !open)} className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-600 px-3 py-2 font-semibold text-cyan-800 dark:text-cyan-200"><SlidersHorizontal className="w-3.5 h-3.5" /> Bible Settings</button>
          <button
            type="button"
            onClick={() => setCompareMode(!compareMode)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-medium ${compareMode ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-transparent' : 'border-slate-300 dark:border-slate-700'}`}
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            Compare English & Twi
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 font-medium">
            <Upload className="w-3.5 h-3.5" />
            Import Authorized Translation
            <input type="file" accept=".json" onChange={handleImportTranslationJson} className="sr-only" />
          </label>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}


      {settingsOpen && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-5" aria-label="Bible settings">
          <div className="flex items-center justify-between gap-3"><div><h3 className="font-bold text-base">Bible Settings</h3><p className="text-xs text-slate-500">Narration, reading appearance and accessibility.</p></div><button type="button" onClick={() => setSettingsOpen(false)} className="rounded-lg border px-3 py-2 text-xs">Close settings</button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-medium">Narrator engine<select value={selectedNarratorId} onChange={(event) => { const next = event.target.value as typeof selectedNarratorId; setSelectedNarratorId(next); try { localStorage.setItem('ecclesia_bible_narrator', next); } catch { /* storage may be unavailable */ } }} className="rounded-lg border bg-transparent p-2.5"><option value="device-default">Device Voice</option><option value="tiny-voca-en-q8-js-v1">AI Human Voice · Two Voices</option></select></label>
            <label className="grid gap-1 text-xs font-medium">Narration speed<select value={narrationRate} onChange={(event) => setNarrationRate(Number(event.target.value))} className="rounded-lg border bg-transparent p-2.5"><option value={0.8}>0.8× slower</option><option value={1}>1× normal</option><option value={1.2}>1.2×</option><option value={1.5}>1.5× faster</option></select></label>
          </div>
          {selectedNarratorId === 'kokoro-five-voices' && <div className="grid gap-2 sm:grid-cols-[1fr_auto] items-end"><label className="grid gap-1 text-xs font-medium">AI human voice<select value={kokoroVoiceId} onChange={(event) => setKokoroVoiceId(event.target.value)} className="rounded-lg border bg-transparent p-2.5"><option value="af_heart">Heart · Female</option><option value="af_bella">Bella · Female</option><option value="af_nicole">Nicole · Female</option><option value="am_fenrir">Fenrir · Male</option><option value="bf_emma">Emma · Female</option></select></label><button type="button" disabled={!kokoroInstalled} onClick={() => previewNarrator('kokoro')} className="rounded-lg border border-violet-400 px-3 py-2.5 text-xs font-semibold disabled:opacity-40">Preview selected voice</button></div>}
          {selectedNarratorId === 'tiny-voca-en-q8-js-v1' && <div className="grid gap-2 sm:grid-cols-[1fr_auto] items-end"><label className="grid gap-1 text-xs font-medium">AI human voice<select value={neuralVoice} onChange={(event) => setNeuralVoice(event.target.value as 'F2' | 'M2')} className="rounded-lg border bg-transparent p-2.5"><option value="F2">Female AI Voice</option><option value="M2">Male AI Voice</option></select></label><button type="button" disabled={!neuralModelInstalled} onClick={() => previewNarrator('neural')} className="rounded-lg border border-cyan-400 px-3 py-2.5 text-xs font-semibold disabled:opacity-40">Preview selected voice</button></div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-cyan-200 dark:border-cyan-900 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2"><strong className="text-xs">AI human voice · 2 voices</strong><span className="text-[11px] text-emerald-600">{neuralModelInstalled ? 'Model verified' : neuralModelBusy ? 'Downloading' : 'Not installed'}</span></div>
              <p className="text-[11px] text-slate-500">Lightweight 7.99 MB download · female and male English voices · offline after installation.</p>
              {neuralModelBusy && <div className="h-1.5 rounded bg-slate-100 overflow-hidden"><div className="h-full bg-cyan-600" style={{ width: `${Math.min(100, neuralModelProgress.downloadedBytes / Math.max(1, neuralModelProgress.totalBytes) * 100)}%` }} /></div>}
              {neuralModelInstalled ? <button type="button" onClick={() => (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.delete()} className="rounded-lg border border-rose-300 px-3 py-2 text-xs text-rose-700">Remove AI voices</button> : neuralModelBusy ? <button type="button" onClick={() => (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.pause()} className="rounded-lg border px-3 py-2 text-xs">Pause download</button> : <button type="button" onClick={() => (window as Window & { EcclesiaNeuralModel?: NeuralModelApi }).EcclesiaNeuralModel?.install(allowMobileModelData)} className="rounded-lg border border-cyan-500 px-3 py-2 text-xs">Download AI voices</button>}
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={allowMobileModelData} onChange={(event) => setAllowMobileModelData(event.target.checked)} /> Allow model downloads over mobile data</label>
          <div className="border-t pt-4 space-y-3"><h4 className="font-semibold text-sm">Background theme</h4><div className="flex flex-wrap gap-2"><button type="button" onClick={() => updateAppearance({ themeId: 'paper' })} className="rounded-lg border px-3 py-2 text-xs">Solid colours</button><button type="button" onClick={() => updateAppearance({ themeId: 'gradient' })} className="rounded-lg border px-3 py-2 text-xs">Gradient</button><button type="button" onClick={() => updateAppearance({ themeId: 'wallpaper' })} className="rounded-lg border px-3 py-2 text-xs">Christian wallpapers</button><button type="button" onClick={() => updateAppearance({ themeId: 'custom' })} className="rounded-lg border px-3 py-2 text-xs">Customize</button></div>
            {(appearance.themeId === 'paper' || BIBLE_SOLID_THEMES.some((theme) => theme.id === appearance.themeId)) && <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">{BIBLE_SOLID_THEMES.map((theme) => <button key={theme.id} type="button" title={theme.label} aria-label={theme.label} onClick={() => updateAppearance({ themeId: theme.id, background: theme.color })} className={`rounded-lg border p-1.5 text-[10px] ${appearance.themeId === theme.id ? 'ring-2 ring-cyan-500' : ''}`}><span className="block h-7 rounded" style={{ background: theme.color }} /><span className="block truncate mt-1">{theme.label}</span></button>)}</div>}
            {appearance.themeId === 'gradient' && <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs">First colour<input type="color" value={appearance.background} onChange={(event) => updateAppearance({ background: event.target.value })} className="h-10 w-full rounded border" /></label><label className="grid gap-1 text-xs">Blend colour<input type="color" value={appearance.gradientEnd} onChange={(event) => updateAppearance({ gradientEnd: event.target.value })} className="h-10 w-full rounded border" /></label><label className="sm:col-span-2 grid gap-1 text-xs">Gradient blend position · {appearance.gradientPosition}%<input type="range" min="0" max="100" value={appearance.gradientPosition} onChange={(event) => updateAppearance({ gradientPosition: Number(event.target.value) })} /></label></div>}
            {appearance.themeId === 'wallpaper' && <div className="rounded-xl border p-3 space-y-3"><h5 className="font-semibold text-sm">Christian wallpaper gallery</h5><p className="text-xs text-slate-500">Choose one of these 20 Christian wallpaper searches to open Google Images. Download a picture you are allowed to use, then choose it from your phone gallery below. Your selected picture is saved on this device for offline use.</p><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{BIBLE_WALLPAPER_DISCOVERY.map((item) => <a key={item.id} href={googleImagesSearchUrl(item.search)} target="_blank" rel="noopener noreferrer" className="rounded-lg border px-2 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800">{item.label}<span className="block text-[10px] text-cyan-700 mt-1">Open Google Images ↗</span></a>)}</div></div>}
            {appearance.themeId === 'custom' && <label className="grid gap-1 text-xs">Custom background colour<input type="color" value={appearance.customBackground} onChange={(event) => updateAppearance({ customBackground: event.target.value })} className="h-10 w-full rounded border" /></label>}
            <div className="rounded-xl border p-3 space-y-2"><label className="block text-sm font-semibold">Choose from my gallery</label><p className="text-xs text-slate-500">Select a picture stored on your phone. The app saves a private copy on this device.</p><input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleCustomWallpaper} className="block w-full text-xs file:mr-3 file:rounded-lg file:border file:px-3 file:py-2" />{customWallpaperUrl && <div className="flex items-center gap-3"><img src={customWallpaperUrl} alt="Selected Bible wallpaper preview" className="h-16 w-16 rounded-lg object-cover" /><div className="min-w-0 flex-1 text-xs">Your gallery picture is saved on this device.<button type="button" onClick={removeCustomWallpaper} className="block mt-2 text-rose-700 underline">Remove custom picture</button></div><button type="button" onClick={() => updateAppearance({ themeId: 'custom-image' })} className="rounded-lg border px-3 py-2 text-xs">Apply</button></div>}</div>
            <label className="grid gap-1 text-xs">Background opacity · {appearance.opacity}%<input type="range" min="0" max="100" step="1" value={appearance.opacity} onChange={(event) => updateAppearance({ opacity: Number(event.target.value) })} /></label>
            <div className="rounded-xl border p-3 text-sm" style={{ ...bibleBackgroundStyle(appearance, customWallpaperUrl), color: appearance.textColor }}><p style={{ fontFamily: fontOption.family, fontSize: appearance.fontSize }}>“Your word is a lamp to my feet and a light to my path.”</p><span className="text-[10px] opacity-70">Theme preview · Psalm 119:105</span></div>
            {themeContrastRatio < 4.5 && <p className="text-xs text-amber-700 dark:text-amber-300">Your text/background colours may be difficult to read. Choose a higher-contrast text colour.</p>}
          </div>
          <div className="border-t pt-4 space-y-3"><h4 className="font-semibold text-sm">Reading typography</h4><div className="grid gap-1 text-xs"><span>Reading font · {BIBLE_READING_FONTS.length} choices</span><div className="relative"><button type="button" aria-expanded={fontMenuOpen} aria-haspopup="listbox" onClick={() => setFontMenuOpen((open) => !open)} className="w-full rounded-lg border bg-white dark:bg-slate-950 p-2.5 text-left flex items-center justify-between"><span style={{ fontFamily: fontOption.family, fontSize: 16 }}>{fontOption.label} · {fontOption.category}</span><span aria-hidden="true">⌄</span></button>{fontMenuOpen && <div role="listbox" aria-label="Reading font" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-300 bg-white dark:bg-slate-950 shadow-xl">{BIBLE_READING_FONTS.map((font) => <button key={font.id} type="button" role="option" aria-selected={appearance.fontId === font.id} onClick={() => { updateAppearance({ fontId: font.id }); setFontMenuOpen(false); }} className={`block w-full border-b border-slate-100 dark:border-slate-800 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 ${appearance.fontId === font.id ? 'bg-cyan-50 dark:bg-cyan-950/40' : ''}`}><span className="block text-base" style={{ fontFamily: font.family }}>{font.label}</span><span className="block text-[10px] text-slate-500">{font.category}</span></button>)}</div>}</div></div><div className="rounded-lg border p-3" style={{ fontFamily: fontOption.family, fontSize: appearance.fontSize, color: appearance.textColor }}>The Lord is my shepherd; I shall not want.</div><label className="grid gap-1 text-xs">Font size · {appearance.fontSize}px<input type="range" min="14" max="32" value={appearance.fontSize} onChange={(event) => updateAppearance({ fontSize: Number(event.target.value) })} /></label><label className="grid gap-1 text-xs">Scripture text colour<input type="color" value={appearance.textColor} onChange={(event) => updateAppearance({ textColor: event.target.value })} className="h-10 w-full rounded border" /></label><p className="text-[11px] text-slate-500">Twenty bundled fonts work offline. Font files are licensed and included with the app.</p></div>
        </section>
      )}

      {/* Navigation & Reader Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        <select value={translationId} onChange={(e) => setTranslationId(e.target.value)} aria-label="Primary Bible translation" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
          {translations.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={testamentFilter} onChange={(e) => setTestamentFilter(e.target.value as any)} aria-label="Testament filter" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
          <option value="All">All Testaments</option>
          <option value="Old Testament">Old Testament</option>
          <option value="New Testament">New Testament</option>
        </select>
        <select
          value={activeBook.name}
          onChange={(e) => {
            const b = primaryTrans.books.find((x) => x.name === e.target.value);
            persistPosition(e.target.value, b?.chapters[0]?.chapter || 1);
          }}
          aria-label="Bible book"
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
        >
          {visibleBooks.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
        </select>
        <select value={activeChapter.chapter} onChange={(e) => persistPosition(activeBook.name, Number(e.target.value))} aria-label="Bible chapter" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
          {activeBook.chapters.map((c) => <option key={c.chapter} value={c.chapter}>Chapter {c.chapter}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {/* Scripture Reader */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 space-y-3" style={{ ...bibleBackgroundStyle(appearance, customWallpaperUrl), color: appearance.textColor }}>
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={openChapterStudy} className="inline-flex items-center gap-2 rounded-lg border border-cyan-600 bg-cyan-50 dark:bg-cyan-950/40 px-3 py-2 text-xs font-semibold text-cyan-800 dark:text-cyan-200" aria-label={latestAttempt ? 'Retake this chapter study' : 'Study this chapter'}>
                <SlidersHorizontal className="w-4 h-4" /> {latestAttempt ? 'Retake' : 'Study'}
                {latestAttempt && <span className="rounded-full bg-cyan-700 px-2 py-0.5 text-white">{latestAttempt.score}/{latestAttempt.total}</span>}
              </button>
              <button type="button" onClick={markChapterComplete} disabled={isChapterComplete} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${isChapterComplete ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200' : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`} aria-label="Mark this chapter complete">
                <CheckCircle2 className="w-4 h-4" /> {isChapterComplete ? 'Completed' : 'Complete'}
              </button>
              {narratingVerse !== null && (isNarrating || isNarrationPaused) && (
                <>
                  <button type="button" onClick={() => skipNarrationVerse(-1)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2 text-xs" aria-label="Previous verse">Previous verse</button>
                  <button type="button" onClick={() => skipNarrationVerse(1)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-2 text-xs" aria-label="Next verse">Next verse</button>
                </>
              )}
              {isNarrating ? (
                <button type="button" onClick={pauseChapterNarration} className="inline-flex items-center gap-2 rounded-lg border border-amber-400 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300" aria-label="Pause Bible narration">
                  Pause
                </button>
              ) : isNarrationPaused ? (
                <button type="button" onClick={resumeChapterNarration} className="inline-flex items-center gap-2 rounded-lg border border-cyan-400 px-3 py-2 text-xs font-semibold text-cyan-700 dark:text-cyan-300" aria-label="Resume Bible narration">
                  Resume
                </button>
              ) : null}
              {isNarrating ? (
                <button type="button" onClick={() => stopChapterNarration()} className="inline-flex items-center gap-2 rounded-lg border border-rose-400 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300" aria-label="Stop Bible narration">
                  <Square className="w-4 h-4" /> Stop
                </button>
              ) : (
                <button type="button" onClick={() => { try { listenToChapter(); } catch (error) { setFeedback(`Narration could not start. ${error instanceof Error ? error.message : 'Please try Device Voice.'}`); stopChapterNarration(); } }} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200" aria-label="Listen to this chapter">
                  <Volume2 className="w-4 h-4" /> Listen
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => navigateChapter(-1)} disabled={primaryTrans.books[0].name === activeBook.name && activeChapter.chapter === 1} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs disabled:opacity-40" aria-label="Previous chapter">Previous chapter</button>
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-amber-600" />
                <h3 className="text-lg font-bold">{activeBook.name} {activeChapter.chapter}</h3>
              </div>
              <button type="button" onClick={() => navigateChapter(1)} disabled={primaryTrans.books[primaryTrans.books.length - 1].name === activeBook.name && activeChapter.chapter === activeBook.chapters[activeBook.chapters.length - 1].chapter} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs disabled:opacity-40" aria-label="Next chapter">Next chapter</button>
            </div>
            {compareMode && (
              <select value={compareTranslationId} onChange={(e) => setCompareTranslationId(e.target.value)} aria-label="Comparison translation" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs">
                {translations.map((t) => <option key={t.id} value={t.id}>{t.language}: {t.id}</option>)}
              </select>
            )}
          </div>

          {studyOpen && (
            <section className="rounded-xl border border-cyan-200 dark:border-cyan-900 bg-cyan-50/70 dark:bg-cyan-950/20 p-4 space-y-3" aria-label="Chapter study">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-sm text-cyan-950 dark:text-cyan-100">Chapter Study · {activeBook.name} {activeChapter.chapter}</h4>
                  <p className="text-xs text-cyan-800 dark:text-cyan-300">Verse recall practice: identify the verse containing each opening phrase.</p>
                </div>
                <button type="button" onClick={() => setStudyOpen(false)} className="text-xs underline">Close</button>
              </div>
              {studyQuestions.map((question, index) => (
                <div key={question.verse} className="rounded-lg bg-white dark:bg-slate-900 p-3 space-y-2">
                  <p className="text-xs font-semibold">Question {index + 1} of {studyQuestions.length}: Which verse begins with “{question.clue}{question.clue.endsWith('…') ? '' : '…'}”?</p>
                  <div className="flex flex-wrap gap-2">
                    {question.options.map((option) => (
                      <button key={option} type="button" disabled={studySubmitted} onClick={() => setStudyAnswers((previous) => ({ ...previous, [index]: option }))} className={`rounded-lg border px-3 py-1.5 text-xs ${studyAnswers[index] === option ? 'border-cyan-700 bg-cyan-100 dark:bg-cyan-900' : 'border-slate-300 dark:border-slate-700'}`}>Verse {option}</button>
                    ))}
                  </div>
                  {studySubmitted && <p className={`text-xs font-medium ${studyAnswers[index] === question.verse ? 'text-emerald-700' : 'text-rose-700'}`}>{studyAnswers[index] === question.verse ? 'Correct' : `Correct answer: verse ${question.verse}`}</p>}
                </div>
              ))}
              {studySubmitted ? (
                <div className="flex flex-wrap items-center gap-3"><p className="font-bold text-sm">Your score: {studyQuestions.filter((question, index) => studyAnswers[index] === question.verse).length}/{studyQuestions.length}</p><button type="button" onClick={openChapterStudy} className="rounded-lg border border-cyan-600 px-4 py-2 text-xs font-semibold text-cyan-800 dark:text-cyan-200">Retake study</button></div>
              ) : (
                <button type="button" disabled={Object.keys(studyAnswers).length !== studyQuestions.length} onClick={submitChapterStudy} className="rounded-lg bg-cyan-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">Submit study answers</button>
              )}
              <p className="text-[11px] text-slate-500">Study scores are saved locally for this signed-in user and church on this device.</p>
            </section>
          )}

          <div className="space-y-4">
            {activeChapter.verses.map((v) => {
              const compVerse = compareVerseIndex.get(v.verse);
              const existingBm = bookmarkIndex.get(`${activeBook.name}_${activeChapter.chapter}_${v.verse}`);
              const existingNote = noteIndex.get(`${activeBook.name}_${activeChapter.chapter}_${v.verse}`);
              const noteKey = `${activeBook.name}_${activeChapter.chapter}_${v.verse}`;
              return (
                <div
                  key={v.verse}
                  className={`p-3.5 rounded-lg border transition-colors ${narratingVerse === v.verse ? 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-400' : existingBm ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800' : 'border-slate-100 dark:border-slate-800'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1" style={{ fontSize: `${appearance.fontSize}px`, lineHeight: 1.65, fontFamily: fontOption.family, color: appearance.textColor }}>
                      <p style={{ color: appearance.textColor }}>
                        <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 mr-2 tabular-nums">{v.verse}</span>
                        {v.text}
                      </p>
                      {compareMode && compVerse && (
                        <p className="text-slate-600 dark:text-slate-300 text-[0.92em] pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="font-mono text-[11px] font-semibold text-slate-500 mr-2">{compareTrans.language}:</span>
                          {compVerse.text}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          existingBm
                            ? onDeleteBookmark(existingBm.id)
                            : onSaveBookmark({
                                translation: primaryTrans.id,
                                book: activeBook.name,
                                chapter: activeChapter.chapter,
                                verse: v.verse,
                                verseText: v.text,
                                highlightColor: 'amber',
                              })
                        }
                        aria-label={`Bookmark ${activeBook.name} ${activeChapter.chapter}:${v.verse}`}
                        className={`p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 ${existingBm ? 'text-amber-600' : 'text-slate-400'}`}
                      >
                        <Bookmark className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${activeBook.name} ${activeChapter.chapter}:${v.verse} - ${v.text}`);
                          setFeedback(`Copied ${activeBook.name} ${activeChapter.chapter}:${v.verse}`);
                        }}
                        aria-label={`Copy ${activeBook.name} ${activeChapter.chapter}:${v.verse}`}
                        className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {existingNote && (
                    <div className="mt-2 text-xs text-slate-600 dark:text-slate-400 italic">Note: {existingNote.noteText}</div>
                  )}
                  <div className="mt-2 flex gap-2">
                    <input
                      value={noteInputs[noteKey] || ''}
                      onChange={(e) => setNoteInputs({ ...noteInputs, [noteKey]: e.target.value })}
                      placeholder="Add personal study note..."
                      className="flex-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!noteInputs[noteKey]?.trim()) return;
                        await onSaveBibleNote({
                          translation: primaryTrans.id,
                          book: activeBook.name,
                          chapter: activeChapter.chapter,
                          verse: v.verse,
                          noteText: noteInputs[noteKey],
                        });
                        setNoteInputs({ ...noteInputs, [noteKey]: '' });
                        setFeedback(`Saved study note for ${activeBook.name} ${activeChapter.chapter}:${v.verse}.`);
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Search & Bookmarks Sidebar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3 text-xs"><summary className="cursor-pointer font-bold text-sm">Search Scripture</summary>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search words or John 3:16..."
                aria-label="Search Bible passages"
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            {searchQuery.trim() && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {searchHits.length === 0 ? (
                  <p className="text-slate-500 py-2">No matching verses found in {primaryTrans.id}.</p>
                ) : (
                  searchHits.map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => persistPosition(h.book, h.chapter)}
                      className="w-full text-left py-2 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="font-semibold text-amber-700 dark:text-amber-400">{h.book} {h.chapter}:{h.verse}</div>
                      <div className="text-slate-600 dark:text-slate-300 line-clamp-2">{h.text}</div>
                    </button>
                  ))
                )}
              </div>
            )}
          </details>

          <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3 text-xs"><summary className="cursor-pointer font-bold text-sm">Saved Bookmarks & Highlights ({bookmarks.length})</summary>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {bookmarks.length === 0 ? (
                <p className="text-slate-500">Tap the bookmark icon beside any verse to save it offline.</p>
              ) : (
                bookmarks.map((b) => (
                  <div key={b.id} className="py-2 flex items-start justify-between gap-2">
                    <button type="button" onClick={() => persistPosition(b.book, b.chapter)} className="text-left">
                      <div className="font-semibold">{b.book} {b.chapter}:{b.verse} ({b.translation})</div>
                      <div className="text-slate-500 line-clamp-2">{b.verseText}</div>
                    </button>
                    <button type="button" onClick={() => onDeleteBookmark(b.id)} className="text-slate-400 hover:text-red-600">Remove</button>
                  </div>
                ))
              )}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
};

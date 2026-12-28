import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Search,
  SplitSquareHorizontal,
  Square,
  Type,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { DEFAULT_BIBLE_TRANSLATIONS, searchBibleVerses, type BibleTranslation } from '../data/bibleData';
import {
  BIBLE_READING_PLANS,
  loadReadingPlanProgress,
  sanitizeImportedTranslation,
  saveReadingPlanProgress,
} from '../data/biblePlans';
import {
  BIBLE_FONT_OPTIONS,
  BIBLE_GRADIENT_PRESETS,
  BIBLE_SOLID_THEMES,
  BIBLE_WALLPAPERS,
  DEFAULT_BIBLE_APPEARANCE,
  ensureGoogleFontLoaded,
  loadBibleAppearance,
  resolveBibleReaderStyle,
  saveBibleAppearance,
  type BibleAppearanceSettings,
} from '../data/bibleThemes';
import {
  detectAvailableBibleVoices,
  pauseBibleNarration,
  resumeBibleNarration,
  speakVerseText,
  stopBibleNarration,
  type NarratorVoiceOption,
} from '../services/bibleSpeech';
import type { BibleBookmark, BibleNote } from '../types/church';

interface OfflineBibleModuleProps {
  bookmarks: BibleBookmark[];
  notes: BibleNote[];
  onSaveBookmark: (data: {
    translation: string;
    book: string;
    chapter: number;
    verse: number;
    verseText: string;
    highlightColor: BibleBookmark['highlightColor'];
  }) => Promise<void>;
  onDeleteBookmark: (id: string) => Promise<void>;
  onSaveBibleNote: (data: {
    translation: string;
    book: string;
    chapter: number;
    verse: number;
    noteText: string;
  }) => Promise<void>;
}

const HIGHLIGHT_STYLES: Record<BibleBookmark['highlightColor'], string> = {
  amber: 'rgba(245, 158, 11, 0.22)',
  emerald: 'rgba(16, 185, 129, 0.22)',
  sky: 'rgba(14, 165, 233, 0.22)',
  none: 'transparent',
};

function loadSafeCustomTranslations(): BibleTranslation[] {
  try {
    const raw = JSON.parse(localStorage.getItem('ecclesia_imported_bibles') || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.map(sanitizeImportedTranslation).filter((t): t is BibleTranslation => Boolean(t));
  } catch {
    return [];
  }
}

function loadSafeLastPosition(): { book: string; chapter: number; translationId: string } {
  try {
    const parsed = JSON.parse(localStorage.getItem('ecclesia_bible_last_pos') || 'null');
    if (parsed && typeof parsed === 'object') {
      return {
        book: typeof parsed.book === 'string' && parsed.book.trim() ? parsed.book : 'Psalms',
        chapter: Number.isFinite(Number(parsed.chapter)) && Number(parsed.chapter) > 0 ? Number(parsed.chapter) : 23,
        translationId: typeof parsed.translationId === 'string' && parsed.translationId.trim() ? parsed.translationId : 'KJV',
      };
    }
  } catch {
    // ignore corrupt stored position
  }
  return { book: 'Psalms', chapter: 23, translationId: 'KJV' };
}

export const OfflineBibleModule: React.FC<OfflineBibleModuleProps> = ({
  bookmarks,
  notes,
  onSaveBookmark,
  onDeleteBookmark,
  onSaveBibleNote,
}) => {
  const [subTab, setSubTab] = useState<'read' | 'appearance' | 'plans' | 'saved'>('read');
  const [customTranslations, setCustomTranslations] = useState<BibleTranslation[]>(loadSafeCustomTranslations);
  const translations = useMemo(() => [...DEFAULT_BIBLE_TRANSLATIONS, ...customTranslations], [customTranslations]);

  const initialPos = useMemo(() => loadSafeLastPosition(), []);
  const [translationId, setTranslationId] = useState<string>(initialPos.translationId);
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [compareTranslationId, setCompareTranslationId] = useState<string>('TWI_PUBLIC_SAMPLE');
  const [testamentFilter, setTestamentFilter] = useState<'All' | 'Old Testament' | 'New Testament'>('All');
  const [selectedBookName, setSelectedBookName] = useState<string>(initialPos.book);
  const [selectedChapterNum, setSelectedChapterNum] = useState<number>(initialPos.chapter);

  // Appearance & Font Preview Popup state
  const [appearance, setAppearance] = useState<BibleAppearanceSettings>(loadBibleAppearance);
  const [showFontModal, setShowFontModal] = useState(false);
  const [fontCategoryFilter, setFontCategoryFilter] = useState<'All' | 'Serif' | 'Sans-Serif' | 'Humanist' | 'Monospace'>('All');
  const [highlightColor, setHighlightColor] = useState<BibleBookmark['highlightColor']>('amber');

  // Reading plan state
  const [planProgress, setPlanProgress] = useState<Record<string, number[]>>(loadReadingPlanProgress);

  // Audio narration state
  const [voices, setVoices] = useState<NarratorVoiceOption[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('device_tts_default');
  const [speechRate, setSpeechRate] = useState<number>(1);
  const [audioStatus, setAudioStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [activeVerseNum, setActiveVerseNum] = useState<number | null>(null);
  const [audioNotice, setAudioNotice] = useState<string>('');
  const playbackAbortRef = useRef<boolean>(false);
  const activeVerseRef = useRef<number>(0);

  // Search & Notes
  const [searchQuery, setSearchQuery] = useState('');
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');

  // Persist appearance & load selected Google Font if online
  useEffect(() => {
    saveBibleAppearance(appearance);
    const chosenFont = BIBLE_FONT_OPTIONS.find((f) => f.id === appearance.fontId);
    if (chosenFont) ensureGoogleFontLoaded(chosenFont);
  }, [appearance]);

  // Preload Google fonts when Font Preview Popup opens
  useEffect(() => {
    if (!showFontModal) return;
    BIBLE_FONT_OPTIONS.forEach((f) => ensureGoogleFontLoaded(f));
  }, [showFontModal]);

  // Detect real available speech synthesis voices
  useEffect(() => {
    const refresh = () => {
      const detected = detectAvailableBibleVoices();
      setVoices(detected);
      if (detected.length > 0 && !detected.some((v) => v.id === selectedVoiceId && v.available)) {
        const firstAvailable = detected.find((v) => v.available) || detected[0];
        setSelectedVoiceId(firstAvailable.id);
      }
    };
    refresh();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
      };
    }
    return undefined;
  }, [selectedVoiceId]);

  // Guarantee speech stops on unmount
  useEffect(() => {
    return () => {
      playbackAbortRef.current = true;
      stopBibleNarration();
    };
  }, []);

  // Safe fallbacks preventing any undefined crash
  const primaryTrans = translations.find((t) => t.id === translationId) || DEFAULT_BIBLE_TRANSLATIONS[0];
  const compareTrans =
    translations.find((t) => t.id === compareTranslationId) ||
    translations.find((t) => t.id !== primaryTrans.id) ||
    primaryTrans;

  const safeBooks = primaryTrans.books.length > 0 ? primaryTrans.books : DEFAULT_BIBLE_TRANSLATIONS[0].books;
  const visibleBooks = useMemo(() => {
    const filtered = safeBooks.filter((b) => testamentFilter === 'All' || b.testament === testamentFilter);
    return filtered.length > 0 ? filtered : safeBooks;
  }, [safeBooks, testamentFilter]);

  const activeBook = safeBooks.find((b) => b.name === selectedBookName) || visibleBooks[0] || safeBooks[0];
  const safeChapters =
    activeBook && Array.isArray(activeBook.chapters) && activeBook.chapters.length > 0
      ? activeBook.chapters
      : DEFAULT_BIBLE_TRANSLATIONS[0].books[1].chapters;
  const activeChapter = safeChapters.find((c) => c.chapter === selectedChapterNum) || safeChapters[0];
  const safeVerses = Array.isArray(activeChapter?.verses) ? activeChapter.verses : [];

  const compareChapter = useMemo(() => {
    if (!activeBook || !activeChapter) return undefined;
    const compBook = compareTrans.books.find((b) => b.name === activeBook.name);
    return compBook?.chapters.find((c) => c.chapter === activeChapter.chapter);
  }, [compareTrans, activeBook, activeChapter]);

  // Flat chapter list for Prev / Next chapter navigation
  const allChapterSlots = useMemo(
    () =>
      safeBooks.flatMap((b) =>
        b.chapters.map((c) => ({ book: b.name, chapter: c.chapter }))
      ),
    [safeBooks]
  );
  const currentSlotIndex = allChapterSlots.findIndex(
    (s) => s.book === activeBook.name && s.chapter === activeChapter.chapter
  );

  const searchHits = useMemo(() => searchBibleVerses(primaryTrans, searchQuery), [primaryTrans, searchQuery]);
  const readerStyle = useMemo(() => resolveBibleReaderStyle(appearance), [appearance]);
  const currentFont = useMemo(
    () => BIBLE_FONT_OPTIONS.find((f) => f.id === appearance.fontId) || BIBLE_FONT_OPTIONS[0],
    [appearance.fontId]
  );

  const stopNarration = () => {
    playbackAbortRef.current = true;
    stopBibleNarration();
    setAudioStatus('idle');
    setActiveVerseNum(null);
  };

  const persistPosition = (book: string, chapter: number, nextTransId?: string) => {
    stopNarration();
    setSelectedBookName(book);
    setSelectedChapterNum(chapter);
    const tid = nextTransId || translationId;
    if (nextTransId) setTranslationId(nextTransId);
    try {
      localStorage.setItem('ecclesia_bible_last_pos', JSON.stringify({ book, chapter, translationId: tid }));
    } catch {
      // ignore storage errors
    }
  };

  const playFromIndex = (index: number) => {
    if (playbackAbortRef.current || index >= safeVerses.length) {
      setAudioStatus('idle');
      setActiveVerseNum(null);
      return;
    }
    const verse = safeVerses[index];
    const selectedVoice = voices.find((v) => v.id === selectedVoiceId);
    if (!selectedVoice || !selectedVoice.available) {
      setAudioNotice('Speech synthesis is unavailable on this browser/device.');
      setAudioStatus('idle');
      return;
    }
    activeVerseRef.current = index;
    setActiveVerseNum(verse.verse);
    setAudioStatus('playing');
    setAudioNotice('');

    const ok = speakVerseText({
      text: `${activeBook.name} chapter ${activeChapter.chapter}, verse ${verse.verse}. ${verse.text}`,
      voiceURI: selectedVoice.voiceURI,
      rate: speechRate,
      onEnd: () => {
        if (!playbackAbortRef.current) {
          playFromIndex(index + 1);
        }
      },
      onError: (reason) => {
        setAudioNotice(reason);
        setAudioStatus('idle');
        setActiveVerseNum(null);
      },
    });
    if (!ok) {
      setAudioStatus('idle');
      setActiveVerseNum(null);
    }
  };

  const handlePlayToggle = () => {
    if (safeVerses.length === 0) {
      setAudioNotice('No verses loaded in this chapter.');
      return;
    }
    if (audioStatus === 'playing') {
      pauseBibleNarration();
      setAudioStatus('paused');
      return;
    }
    if (audioStatus === 'paused') {
      resumeBibleNarration();
      setAudioStatus('playing');
      return;
    }
    playbackAbortRef.current = false;
    playFromIndex(0);
  };

  const handleTogglePlanDay = (planId: string, day: number) => {
    setPlanProgress((prev) => {
      const current = prev[planId] || [];
      const nextDays = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
      const next = { ...prev, [planId]: nextDays };
      saveReadingPlanProgress(next);
      return next;
    });
  };

  const handleImportTranslationJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = sanitizeImportedTranslation(JSON.parse(await file.text()));
      if (!parsed) {
        setFeedback('Invalid Bible translation JSON. Ensure it contains id, name, and valid books/chapters/verses.');
        return;
      }
      const next = [...customTranslations.filter((t) => t.id !== parsed.id), parsed];
      setCustomTranslations(next);
      localStorage.setItem('ecclesia_imported_bibles', JSON.stringify(next));
      persistPosition(parsed.books[0].name, parsed.books[0].chapters[0].chapter, parsed.id);
      setFeedback(`Imported authorized offline translation: ${parsed.name}.`);
    } catch {
      setFeedback('Could not parse Bible JSON file.');
    }
  };

  const updateAppearance = (patch: Partial<BibleAppearanceSettings>) => {
    setAppearance((prev) => ({ ...prev, ...patch }));
  };

  const resetAppearance = () => {
    setAppearance({ ...DEFAULT_BIBLE_APPEARANCE });
    setFeedback('Bible appearance reset to Classic Parchment defaults.');
  };

  const filteredFonts = BIBLE_FONT_OPTIONS.filter(
    (f) => fontCategoryFilter === 'All' || f.category === fontCategoryFilter
  );

  const selectedVoiceObj = voices.find((v) => v.id === selectedVoiceId);
  const availableNaturalCount = voices.filter((v) => v.kind === 'ai_natural' && v.available).length;

  return (
    <div className="space-y-5">
      {/* Header & Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Offline Holy Bible Library</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            100% offline-ready · {primaryTrans.licenseNote}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
          {[
            { id: 'read', label: 'Read', icon: BookOpen },
            { id: 'appearance', label: 'Themes & Fonts', icon: Palette },
            { id: 'plans', label: 'Reading Plans', icon: CheckCircle2 },
            { id: 'saved', label: `Saved (${bookmarks.length + notes.length})`, icon: Bookmark },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as typeof subTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss feedback">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation & Audio Bar */}
      {subTab === 'read' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
            <select
              value={primaryTrans.id}
              onChange={(e) => {
                const nextT = translations.find((t) => t.id === e.target.value) || primaryTrans;
                const keepBook = nextT.books.find((b) => b.name === activeBook.name);
                if (keepBook) {
                  const keepChap = keepBook.chapters.find((c) => c.chapter === activeChapter.chapter) || keepBook.chapters[0];
                  persistPosition(keepBook.name, keepChap.chapter, nextT.id);
                } else {
                  persistPosition(nextT.books[0].name, nextT.books[0].chapters[0].chapter, nextT.id);
                }
              }}
              aria-label="Primary Bible translation"
              className="lg:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              {translations.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <select
              value={testamentFilter}
              onChange={(e) => setTestamentFilter(e.target.value as typeof testamentFilter)}
              aria-label="Testament filter"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="All">All Testaments</option>
              <option value="Old Testament">Old Testament</option>
              <option value="New Testament">New Testament</option>
            </select>

            <select
              value={activeBook.name}
              onChange={(e) => {
                const b = safeBooks.find((x) => x.name === e.target.value);
                persistPosition(e.target.value, b?.chapters[0]?.chapter || 1);
              }}
              aria-label="Bible book"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              {visibleBooks.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>

            <select
              value={activeChapter.chapter}
              onChange={(e) => persistPosition(activeBook.name, Number(e.target.value))}
              aria-label="Bible chapter"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              {safeChapters.map((c) => (
                <option key={c.chapter} value={c.chapter}>
                  Chapter {c.chapter}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCompareMode((v) => !v)}
                className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border font-medium ${
                  compareMode
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-transparent'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                Compare
              </button>
              <button
                type="button"
                onClick={() => setShowFontModal(true)}
                title="Preview & choose reading font"
                aria-label="Preview and choose Bible font"
                className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Type className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Audio Narration Control Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handlePlayToggle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold hover:opacity-90"
              >
                {audioStatus === 'playing' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {audioStatus === 'playing' ? 'Pause' : audioStatus === 'paused' ? 'Resume' : 'Listen'}
              </button>
              {audioStatus !== 'idle' && (
                <button
                  type="button"
                  onClick={stopNarration}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  <Square className="w-3 h-3" /> Stop
                </button>
              )}
              <Volume2 className="w-4 h-4 text-amber-600 shrink-0 ml-1" />
              <select
                value={selectedVoiceId}
                onChange={(e) => {
                  stopNarration();
                  setSelectedVoiceId(e.target.value);
                }}
                aria-label="Bible narrator voice"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 max-w-[260px]"
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id} disabled={!v.available}>
                    {v.label}
                  </option>
                ))}
              </select>
              <select
                value={speechRate}
                onChange={(e) => {
                  const nextRate = Number(e.target.value);
                  setSpeechRate(nextRate);
                  if (audioStatus === 'playing') {
                    playFromIndex(activeVerseRef.current);
                  }
                }}
                aria-label="Narration speed"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {selectedVoiceObj?.note ||
                (availableNaturalCount === 0
                  ? 'Using built-in device TTS fallback (no extra neural voices detected).'
                  : `${availableNaturalCount} device natural voice${availableNaturalCount === 1 ? '' : 's'} detected.`)}
            </div>
          </div>
          {audioNotice && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
              {audioNotice}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Scripture Reader Surface with Custom Theme, Gradient, or Wallpaper + Opacity */}
            <div
              className="lg:col-span-8 rounded-2xl overflow-hidden border shadow-sm transition-colors"
              style={{
                background: readerStyle.background,
                borderColor: readerStyle.borderColor,
              }}
            >
              <div
                className="p-5 sm:p-7 space-y-5"
                style={{
                  backgroundColor: readerStyle.overlayBg,
                  color: readerStyle.textColor,
                }}
              >
                {/* Chapter Header */}
                <div
                  className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b"
                  style={{ borderColor: readerStyle.borderColor }}
                >
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-5 h-5" style={{ color: readerStyle.accentColor }} />
                    <h3 className="text-lg font-bold" style={{ fontFamily: readerStyle.fontFamily }}>
                      {activeBook.name} {activeChapter.chapter}
                    </h3>
                    <span className="text-xs font-mono opacity-75">({primaryTrans.id})</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {compareMode && (
                      <select
                        value={compareTranslationId}
                        onChange={(e) => setCompareTranslationId(e.target.value)}
                        aria-label="Comparison translation"
                        className="rounded border px-2 py-1 text-slate-900 bg-white/95 border-slate-300"
                      >
                        {translations.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.language}: {t.id}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="flex items-center gap-1" aria-label="Highlight color">
                      {(['amber', 'emerald', 'sky'] as const).map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setHighlightColor(col)}
                          title={`Highlight color: ${col}`}
                          aria-label={`Select ${col} highlight`}
                          className={`w-4 h-4 rounded-full border-2 ${
                            highlightColor === col ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                          }`}
                          style={{
                            backgroundColor: col === 'amber' ? '#F59E0B' : col === 'emerald' ? '#10B981' : '#0EA5E9',
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Verses */}
                <div className="space-y-4">
                  {safeVerses.length === 0 ? (
                    <p className="text-sm opacity-75">No verses available in this chapter.</p>
                  ) : (
                    safeVerses.map((v, vIdx) => {
                      const compVerse = compareChapter?.verses.find((cv) => cv.verse === v.verse);
                      const existingBm = bookmarks.find(
                        (b) => b.book === activeBook.name && b.chapter === activeChapter.chapter && b.verse === v.verse
                      );
                      const existingNote = notes.find(
                        (n) => n.book === activeBook.name && n.chapter === activeChapter.chapter && n.verse === v.verse
                      );
                      const noteKey = `${activeBook.name}_${activeChapter.chapter}_${v.verse}`;
                      const isSpeaking = activeVerseNum === v.verse && audioStatus !== 'idle';
                      return (
                        <div
                          key={v.verse}
                          className="p-3.5 rounded-xl border transition-all"
                          style={{
                            borderColor: isSpeaking ? readerStyle.accentColor : readerStyle.borderColor,
                            backgroundColor: isSpeaking
                              ? 'rgba(245, 158, 11, 0.16)'
                              : existingBm
                              ? HIGHLIGHT_STYLES[existingBm.highlightColor || 'amber']
                              : 'transparent',
                          }}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div
                              className="space-y-1.5 flex-1"
                              style={{
                                fontFamily: readerStyle.fontFamily,
                                fontSize: `${readerStyle.fontSize}px`,
                                lineHeight: readerStyle.lineHeight,
                              }}
                            >
                              <p>
                                <span
                                  className="font-mono text-xs font-bold mr-2 tabular-nums"
                                  style={{ color: readerStyle.accentColor }}
                                >
                                  {v.verse}
                                </span>
                                {v.text}
                              </p>
                              {compareMode && compVerse && (
                                <p
                                  className="pt-1.5 border-t"
                                  style={{
                                    borderColor: readerStyle.borderColor,
                                    color: readerStyle.mutedColor,
                                    fontSize: `${Math.max(12, readerStyle.fontSize - 1)}px`,
                                  }}
                                >
                                  <span className="font-mono text-[11px] font-semibold mr-2">
                                    {compareTrans.language}:
                                  </span>
                                  {compVerse.text}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  playbackAbortRef.current = false;
                                  playFromIndex(vIdx);
                                }}
                                aria-label={`Listen from ${activeBook.name} ${activeChapter.chapter}:${v.verse}`}
                                className="p-1.5 rounded hover:bg-black/10"
                                style={{ color: isSpeaking ? readerStyle.accentColor : readerStyle.mutedColor }}
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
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
                                        highlightColor,
                                      })
                                }
                                aria-label={`Bookmark ${activeBook.name} ${activeChapter.chapter}:${v.verse}`}
                                className="p-1.5 rounded hover:bg-black/10"
                                style={{ color: existingBm ? readerStyle.accentColor : readerStyle.mutedColor }}
                              >
                                <Bookmark className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(
                                    `${activeBook.name} ${activeChapter.chapter}:${v.verse} (${primaryTrans.id}) - ${v.text}`
                                  );
                                  setFeedback(`Copied ${activeBook.name} ${activeChapter.chapter}:${v.verse}`);
                                }}
                                aria-label={`Copy ${activeBook.name} ${activeChapter.chapter}:${v.verse}`}
                                className="p-1.5 rounded hover:bg-black/10"
                                style={{ color: readerStyle.mutedColor }}
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {existingNote && (
                            <div className="mt-2 text-xs italic" style={{ color: readerStyle.mutedColor }}>
                              Note: {existingNote.noteText}
                            </div>
                          )}
                          <div className="mt-2 flex gap-2">
                            <input
                              value={noteInputs[noteKey] || ''}
                              onChange={(e) => setNoteInputs({ ...noteInputs, [noteKey]: e.target.value })}
                              placeholder="Add study note..."
                              className="flex-1 rounded border px-2.5 py-1 text-xs bg-white/85 text-slate-900 border-slate-300"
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
                                  noteText: noteInputs[noteKey].trim(),
                                });
                                setNoteInputs({ ...noteInputs, [noteKey]: '' });
                                setFeedback(`Saved study note for ${activeBook.name} ${activeChapter.chapter}:${v.verse}.`);
                              }}
                              className="px-2.5 py-1 rounded border text-xs font-medium bg-white/90 text-slate-900 border-slate-300 hover:bg-white"
                            >
                              Save Note
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Prev / Next Chapter Footer */}
                <div
                  className="flex items-center justify-between pt-3 border-t text-xs"
                  style={{ borderColor: readerStyle.borderColor }}
                >
                  <button
                    type="button"
                    disabled={currentSlotIndex <= 0}
                    onClick={() => {
                      const prev = allChapterSlots[currentSlotIndex - 1];
                      if (prev) persistPosition(prev.book, prev.chapter);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border disabled:opacity-40"
                    style={{ borderColor: readerStyle.borderColor }}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <span className="font-mono text-[11px] opacity-75">
                    {currentFont.label} · {appearance.fontSize}px
                  </span>
                  <button
                    type="button"
                    disabled={currentSlotIndex < 0 || currentSlotIndex >= allChapterSlots.length - 1}
                    onClick={() => {
                      const next = allChapterSlots[currentSlotIndex + 1];
                      if (next) persistPosition(next.book, next.chapter);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border disabled:opacity-40"
                    style={{ borderColor: readerStyle.borderColor }}
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Sidebar: Search, Quick Appearance & Import */}
            <div className="lg:col-span-4 space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h4 className="font-bold text-sm">Search Scripture</h4>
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
                          <div className="font-semibold text-amber-700 dark:text-amber-400">
                            {h.book} {h.chapter}:{h.verse}
                          </div>
                          <div className="text-slate-600 dark:text-slate-300 line-clamp-2">{h.text}</div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm">Quick Reading Controls</h4>
                  <button
                    type="button"
                    onClick={() => setSubTab('appearance')}
                    className="text-amber-700 dark:text-amber-400 font-semibold"
                  >
                    All Themes →
                  </button>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-slate-500">
                    <span>Text Size</span>
                    <span className="tabular-nums font-mono">{appearance.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={32}
                    value={appearance.fontSize}
                    onChange={(e) => updateAppearance({ fontSize: Number(e.target.value) })}
                    aria-label="Bible text size"
                    className="w-full accent-amber-600"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {BIBLE_SOLID_THEMES.slice(0, 8).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      title={t.name}
                      aria-label={`Apply theme ${t.name}`}
                      onClick={() => updateAppearance({ backgroundMode: 'solid', solidThemeId: t.id, useCustomTextColor: false })}
                      className={`w-6 h-6 rounded-full border-2 ${
                        appearance.backgroundMode === 'solid' && appearance.solidThemeId === t.id
                          ? 'border-amber-600 scale-110'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      style={{ backgroundColor: t.bg }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowFontModal(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Type className="w-3.5 h-3.5" /> Font: {currentFont.label}
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                <h4 className="font-bold text-sm">Licensed Translations</h4>
                <p className="text-slate-500">
                  NIV and complete 66-book Akan/Twi editions require publisher licensing. Import your authorized JSON bundle for 100% offline use.
                </p>
                <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 font-medium">
                  <Upload className="w-3.5 h-3.5" />
                  Import Authorized JSON
                  <input type="file" accept=".json" onChange={handleImportTranslationJson} className="sr-only" />
                </label>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Themes, Wallpapers & Typography Studio */}
      {subTab === 'appearance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-7 space-y-5">
            {/* Solid Color Themes (14) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Solid Color Themes ({BIBLE_SOLID_THEMES.length})</h3>
                <button
                  type="button"
                  onClick={resetAppearance}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-amber-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {BIBLE_SOLID_THEMES.map((t) => {
                  const selected = appearance.backgroundMode === 'solid' && appearance.solidThemeId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateAppearance({ backgroundMode: 'solid', solidThemeId: t.id, useCustomTextColor: false })}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected ? 'ring-2 ring-amber-500 border-amber-500' : 'border-slate-200 dark:border-slate-700'
                      }`}
                      style={{ backgroundColor: t.bg, color: t.text }}
                    >
                      <div className="font-semibold truncate">{t.name}</div>
                      <div className="text-[11px] opacity-75 mt-0.5" style={{ fontFamily: readerStyle.fontFamily }}>
                        Aa Bb · Ps 23
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gradient Controls */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold">Gradients & Custom Blend</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {BIBLE_GRADIENT_PRESETS.map((g) => {
                  const selected = appearance.backgroundMode === 'gradient' && appearance.gradientPresetId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => updateAppearance({ backgroundMode: 'gradient', gradientPresetId: g.id, useCustomTextColor: false })}
                      className={`p-3 rounded-xl border text-left ${
                        selected ? 'ring-2 ring-amber-500 border-amber-500' : 'border-slate-200 dark:border-slate-700'
                      }`}
                      style={{
                        background: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`,
                        color: g.text,
                      }}
                    >
                      <div className="font-semibold truncate">{g.name}</div>
                      <div className="text-[11px] opacity-75 mt-0.5">Gradient</div>
                    </button>
                  );
                })}
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block font-medium mb-1">Start Color</label>
                  <input
                    type="color"
                    value={appearance.customGradientFrom}
                    onChange={(e) =>
                      updateAppearance({
                        backgroundMode: 'gradient',
                        gradientPresetId: 'custom',
                        customGradientFrom: e.target.value,
                      })
                    }
                    className="w-full h-9 rounded border border-slate-300 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">End Color</label>
                  <input
                    type="color"
                    value={appearance.customGradientTo}
                    onChange={(e) =>
                      updateAppearance({
                        backgroundMode: 'gradient',
                        gradientPresetId: 'custom',
                        customGradientTo: e.target.value,
                      })
                    }
                    className="w-full h-9 rounded border border-slate-300 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium">Angle</span>
                    <span className="font-mono tabular-nums">{appearance.customGradientAngle}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={appearance.customGradientAngle}
                    onChange={(e) =>
                      updateAppearance({
                        backgroundMode: 'gradient',
                        gradientPresetId: 'custom',
                        customGradientAngle: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-600"
                  />
                </div>
              </div>
            </div>

            {/* Christian Wallpapers + Background Opacity */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <h3 className="text-sm font-bold">Christian Wallpapers (Offline-Safe)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {BIBLE_WALLPAPERS.map((w) => {
                  const selected = appearance.backgroundMode === 'wallpaper' && appearance.wallpaperId === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => updateAppearance({ backgroundMode: 'wallpaper', wallpaperId: w.id, useCustomTextColor: false })}
                      className={`rounded-xl overflow-hidden border text-left ${
                        selected ? 'ring-2 ring-amber-500 border-amber-500' : 'border-slate-200 dark:border-slate-700'
                      }`}
                      style={{ background: w.cssBackground }}
                    >
                      <div className="p-3" style={{ backgroundColor: `rgba(${w.overlayColor}, 0.68)`, color: w.text }}>
                        <div className="font-semibold">{w.name}</div>
                        <div className="text-[11px] opacity-85 line-clamp-2 mt-0.5">{w.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="pt-2 space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium">Background Readability Veil / Opacity</span>
                  <span className="font-mono tabular-nums">{Math.round(appearance.backgroundOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={appearance.backgroundOpacity}
                  onChange={(e) => updateAppearance({ backgroundOpacity: Number(e.target.value) })}
                  aria-label="Wallpaper overlay opacity"
                  className="w-full accent-amber-600"
                />
              </div>
            </div>
          </div>

          {/* Live Preview & Typography Controls */}
          <div className="lg:col-span-5 space-y-5">
            <div
              className="rounded-2xl overflow-hidden border shadow-sm"
              style={{ background: readerStyle.background, borderColor: readerStyle.borderColor }}
            >
              <div
                className="p-6 space-y-3"
                style={{ backgroundColor: readerStyle.overlayBg, color: readerStyle.textColor }}
              >
                <div className="text-xs font-mono uppercase tracking-wider" style={{ color: readerStyle.accentColor }}>
                  Live Reader Preview
                </div>
                <div
                  style={{
                    fontFamily: readerStyle.fontFamily,
                    fontSize: `${readerStyle.fontSize}px`,
                    lineHeight: readerStyle.lineHeight,
                  }}
                >
                  <p>
                    <span className="font-mono text-xs font-bold mr-2" style={{ color: readerStyle.accentColor }}>
                      1
                    </span>
                    The LORD is my shepherd; I shall not want.
                  </p>
                  <p className="mt-2">
                    <span className="font-mono text-xs font-bold mr-2" style={{ color: readerStyle.accentColor }}>
                      2
                    </span>
                    He maketh me to lie down in green pastures: he leadeth me beside the still waters.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Typography & Text Color</h3>
                <button
                  type="button"
                  onClick={() => setShowFontModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold"
                >
                  Browse {BIBLE_FONT_OPTIONS.length} Fonts
                </button>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium">Selected Font</span>
                  <span className="font-semibold">{currentFont.label}</span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium">Text Size</span>
                  <span className="font-mono tabular-nums">{appearance.fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={32}
                  value={appearance.fontSize}
                  onChange={(e) => updateAppearance({ fontSize: Number(e.target.value) })}
                  className="w-full accent-amber-600"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium">Line Spacing</span>
                  <span className="font-mono tabular-nums">{appearance.lineHeight.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.3}
                  max={2.3}
                  step={0.05}
                  value={appearance.lineHeight}
                  onChange={(e) => updateAppearance({ lineHeight: Number(e.target.value) })}
                  className="w-full accent-amber-600"
                />
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={appearance.useCustomTextColor}
                    onChange={(e) => updateAppearance({ useCustomTextColor: e.target.checked })}
                  />
                  Override theme with custom text color
                </label>
                {appearance.useCustomTextColor && (
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={appearance.customTextColor}
                      onChange={(e) => updateAppearance({ customTextColor: e.target.value })}
                      className="w-12 h-9 rounded border border-slate-300 cursor-pointer"
                    />
                    <span className="font-mono text-slate-500">{appearance.customTextColor}</span>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                All theme, font, wallpaper, opacity, size, and color settings save automatically on this device.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Reading Plans */}
      {subTab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
          {BIBLE_READING_PLANS.map((plan) => {
            const doneDays = planProgress[plan.id] || [];
            const pct = Math.round((doneDays.length / plan.days.length) * 100);
            return (
              <div
                key={plan.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">{plan.name}</h3>
                    <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">{pct}%</span>
                  </div>
                  <p className="text-slate-500 mt-1">{plan.description}</p>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 mt-3 overflow-hidden">
                    <div className="h-full bg-amber-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <div className="space-y-2">
                  {plan.days.map((d) => {
                    const checked = doneDays.includes(d.day);
                    return (
                      <div
                        key={d.day}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleTogglePlanDay(plan.id, d.day)}
                            />
                            <span className={checked ? 'line-through opacity-60' : ''}>
                              Day {d.day}: {d.title}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              persistPosition(d.book, d.chapter, 'KJV');
                              setSubTab('read');
                            }}
                            className="text-amber-700 dark:text-amber-400 font-medium shrink-0"
                          >
                            {d.book} {d.chapter}
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500 pl-5">{d.reflection}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Saved Bookmarks & Study Notes */}
      {subTab === 'saved' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">Saved Bookmarks & Highlights ({bookmarks.length})</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
              {bookmarks.length === 0 ? (
                <p className="text-slate-500 py-3">Bookmark any verse while reading to save it here.</p>
              ) : (
                bookmarks.map((b) => (
                  <div key={b.id} className="py-2.5 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        persistPosition(b.book, b.chapter);
                        setSubTab('read');
                      }}
                      className="text-left"
                    >
                      <div className="font-semibold">
                        {b.book} {b.chapter}:{b.verse} ({b.translation})
                      </div>
                      <div className="text-slate-500 line-clamp-2 mt-0.5">{b.verseText}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBookmark(b.id)}
                      className="text-slate-400 hover:text-red-600 shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">Personal Study Notes ({notes.length})</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
              {notes.length === 0 ? (
                <p className="text-slate-500 py-3">Add study notes directly beneath any scripture verse.</p>
              ) : (
                notes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      persistPosition(n.book, n.chapter);
                      setSubTab('read');
                    }}
                    className="w-full text-left py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="font-semibold">
                      {n.book} {n.chapter}:{n.verse} ({n.translation})
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{n.noteText}</div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Font Preview Popup Modal */}
      {showFontModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Bible Font Preview Picker"
        >
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">Choose Reading Font ({BIBLE_FONT_OPTIONS.length} Fonts)</h3>
                <p className="text-xs text-slate-500">Preview scripture typography live before selecting.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowFontModal(false)}
                aria-label="Close font picker"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5 text-xs">
              {(['All', 'Serif', 'Sans-Serif', 'Humanist', 'Monospace'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFontCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-md font-medium ${
                    fontCategoryFilter === cat
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {filteredFonts.map((f) => {
                const selected = appearance.fontId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      updateAppearance({ fontId: f.id });
                      ensureGoogleFontLoaded(f);
                      setShowFontModal(false);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      selected
                        ? 'border-amber-500 ring-2 ring-amber-500 bg-amber-50/40 dark:bg-amber-950/20'
                        : 'border-slate-200 dark:border-slate-700 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{f.label}</span>
                      <span className="text-[11px] text-slate-500">{f.category}</span>
                    </div>
                    <p
                      className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed"
                      style={{ fontFamily: f.family }}
                    >
                      In the beginning God created the heaven and the earth.
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

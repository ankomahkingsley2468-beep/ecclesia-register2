import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cpu, Download, FileText, Mic, MicOff, Pause, Play, Pin, Plus, Printer, Search, ShieldCheck, Trash2 } from 'lucide-react';
import type { Church, MeetingMinute, SecretaryNote, SyncQueueItem } from '../types/church';
import type { WhisperModelInfo } from '../types/electron';
import { exportToDocx, exportToPdf, printSecretaryNote } from '../utils/exportService';
import {
  isDesktopWhisperAvailable,
  isWebSpeechSupported,
  startDesktopWhisperCapture,
  startLiveDictation,
  WHISPER_MODEL_OPTIONS,
  getAndroidSpeechModelStatus,
  downloadAndroidSpeechModel,
  type SpeechLanguage,
  type SpeechSessionHandle,
} from '../services/speechEngine';

interface SecretaryWorkspaceModuleProps {
  church: Church;
  notes: SecretaryNote[];
  noteConflicts: SyncQueueItem[];
  onResolveNoteConflict: (noteId: string, resolution: 'device' | 'server' | 'combine') => Promise<void>;
  minutes: MeetingMinute[];
  canApproveMinutes: boolean;
  onSaveNote: (note: Partial<SecretaryNote>) => Promise<SecretaryNote | void>;
  onDeleteNote: (id: string) => Promise<void>;
  onSaveMinute: (minute: Partial<MeetingMinute>) => Promise<MeetingMinute | void>;
  onApproveMinute: (id: string) => Promise<void>;
}

export const SecretaryWorkspaceModule: React.FC<SecretaryWorkspaceModuleProps> = ({
  church,
  notes,
  noteConflicts,
  onResolveNoteConflict,
  minutes,
  canApproveMinutes,
  onSaveNote,
  onDeleteNote,
  onSaveMinute,
  onApproveMinute,
}) => {
  const isDesktop = isDesktopWhisperAvailable();
  const isAndroidNative = typeof window !== 'undefined' && Boolean(window.EcclesiaSpeech);
  const [tab, setTab] = useState<'notepad' | 'minutes' | 'models'>('notepad');
  const [search, setSearch] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('All');
  const noteContentRef = useRef<HTMLTextAreaElement | null>(null);
  const [activeNote, setActiveNote] = useState<Partial<SecretaryNote>>(
    notes[0] || { folder: 'General', title: '', content: '', pinned: false }
  );
  const [activeMinute, setActiveMinute] = useState<Partial<MeetingMinute>>(
    minutes[0] || {
      title: '',
      date: new Date().toISOString().slice(0, 10),
      venue: church.location,
      chairperson: church.pastorName,
      attendees: [],
      agenda: '',
      discussions: '',
      decisions: '',
      actionPoints: [],
      approvalStatus: 'draft',
    }
  );
  const [attendeeInput, setAttendeeInput] = useState('');
  const [speechLang, setSpeechLang] = useState<SpeechLanguage>('en-GH');
  const [selectedModelId, setSelectedModelId] = useState('whisper-tiny-q5');
  const [desktopModels, setDesktopModels] = useState<WhisperModelInfo[]>([]);
  const [desktopModelsDir, setDesktopModelsDir] = useState('');
  const [desktopBinaryReady, setDesktopBinaryReady] = useState(false);
  const [androidModelStatus, setAndroidModelStatus] = useState<Record<string, boolean> & { engineReady?: boolean }>({});
  const [downloadingModelId, setDownloadingModelId] = useState<string | null>(null);
  const [downloadPercent, setDownloadPercent] = useState<number>(0);
  const [installedModels, setInstalledModels] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('ecclesia_whisper_models') || '[]');
    } catch {
      return [];
    }
  });
  const [dictatingTarget, setDictatingTarget] = useState<'note' | 'minute_discussions' | null>(null);
  const [capturePhase, setCapturePhase] = useState<'idle' | 'recording' | 'paused' | 'transcribing'>('idle');
  const [dictationPaused, setDictationPaused] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [speechNotice, setSpeechNotice] = useState('');
  const [feedback, setFeedback] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [savingMinute, setSavingMinute] = useState(false);
  const [resolvingConflictId, setResolvingConflictId] = useState<string | null>(null);
  const [conflictActionError, setConflictActionError] = useState('');
  const sessionRef = useRef<SpeechSessionHandle | null>(null);

  const refreshDesktopModels = useCallback(async () => {
    const bridge = typeof window !== 'undefined' ? window.ecclesiaDesktop : undefined;
    if (!bridge?.isElectron) return;
    try {
      const res = await bridge.listWhisperModels();
      setDesktopModels(res.models || []);
      setDesktopModelsDir(res.modelsDir || '');
      setDesktopBinaryReady(Boolean(res.binaryAvailable));
      const installedIds = (res.models || []).filter((m) => m.installed).map((m) => m.id);
      setInstalledModels(installedIds);
      if (installedIds.length > 0 && !installedIds.includes(selectedModelId)) {
        setSelectedModelId(installedIds[0]);
      }
    } catch {
      // ignore initial IPC query error
    }
  }, [selectedModelId]);

  useEffect(() => {
    if (!isDesktop || !window.ecclesiaDesktop) return;
    refreshDesktopModels();
    const unsubscribe = window.ecclesiaDesktop.onWhisperDownloadProgress((p) => {
      setDownloadingModelId(p.modelId);
      setDownloadPercent(p.percent);
    });
    return () => {
      unsubscribe();
    };
  }, [isDesktop, refreshDesktopModels]);

  useEffect(() => {
    if (!isAndroidNative) return;
    const status = getAndroidSpeechModelStatus();
    if (status) setAndroidModelStatus(status);
  }, [isAndroidNative]);

  useEffect(() => () => sessionRef.current?.stop(), []);

  const folders = useMemo(() => {
    const set = new Set<string>(['All', 'General', 'Leadership Meetings', 'Sermon Notes', 'Administrative']);
    notes.forEach((n) => set.add(n.folder));
    return Array.from(set);
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (selectedFolder !== 'All' && n.folder !== selectedFolder) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    });
  }, [notes, selectedFolder, search]);

  const appendDictatedText = (target: 'note' | 'minute_discussions', text: string) => {
    if (target === 'note') {
      setActiveNote((prev) => ({
        ...prev,
        content: `${prev.content || ''}${prev.content ? ' ' : ''}${text}`.trim(),
      }));
    } else {
      setActiveMinute((prev) => ({
        ...prev,
        discussions: `${prev.discussions || ''}${prev.discussions ? ' ' : ''}${text}`.trim(),
      }));
    }
  };

  const toggleDictationPause = () => {
    const session = sessionRef.current;
    if (!session || capturePhase === 'transcribing') return;
    if (dictationPaused) {
      if (!session.resume) return;
      session.resume();
      setDictationPaused(false);
      setCapturePhase('recording');
    } else {
      if (!session.pause) return;
      session.pause();
      setDictationPaused(true);
      setCapturePhase('paused');
    }
  };

  const toggleDictation = async (target: 'note' | 'minute_discussions') => {
    if (capturePhase === 'transcribing') {
      return;
    }

    if (dictatingTarget) {
      setDictationPaused(false);
      sessionRef.current?.stop();
      if (isAndroidNative) {
        setCapturePhase('transcribing');
      } else if (!isDesktop) {
        sessionRef.current = null;
        setDictatingTarget(null);
        setCapturePhase('idle');
        setInterimText('');
      }
      return;
    }

    setSpeechNotice('');
    setFeedback('');
    setDictationPaused(false);

    if (isDesktop) {
      setDictatingTarget(target);
      setCapturePhase('recording');
      const handle = await startDesktopWhisperCapture({
        modelId: selectedModelId,
        language: speechLang,
        onStateChange: (phase) => setCapturePhase(phase),
        onTranscript: (text, isFinal, notice) => {
          if (isFinal) {
            setInterimText('');
            appendDictatedText(target, text);
            setFeedback('Transcribed locally offline via Whisper.cpp.');
          } else {
            setInterimText(text);
          }
          if (notice) setSpeechNotice(notice);
        },
        onError: (msg) => {
          setSpeechNotice(msg);
        },
        onEnd: () => {
          sessionRef.current = null;
          setDictatingTarget(null);
          setCapturePhase('idle');
          setInterimText('');
          setDictationPaused(false);
        },
      });
      if (!handle) {
        setDictatingTarget(null);
        setCapturePhase('idle');
        setDictationPaused(false);
      } else {
        sessionRef.current = handle;
      }
      return;
    }

    if (!isWebSpeechSupported()) {
      setSpeechNotice(
        'Browser speech recognition API is unavailable in this environment. On Windows Desktop and Android native builds, Whisper.cpp processes local microphone audio offline.'
      );
      return;
    }

    setDictatingTarget(target);
    setCapturePhase('recording');
    sessionRef.current = startLiveDictation({
      language: speechLang,
      modelId: selectedModelId,
      onStateChange: (phase) => setCapturePhase(phase),
      onTranscript: (text, isFinal) => {
        if (isFinal) {
          setInterimText('');
          appendDictatedText(target, text);
        } else {
          setInterimText(text);
        }
      },
      onNotice: (msg) => setFeedback(msg),
      onError: (msg) => {
        setSpeechNotice(msg);
        sessionRef.current = null;
        setDictatingTarget(null);
        setCapturePhase('idle');
      },
      onEnd: () => {
        sessionRef.current = null;
        setDictatingTarget(null);
        setCapturePhase('idle');
        setInterimText('');
        if (isAndroidNative) {
          const status = getAndroidSpeechModelStatus();
          if (status) setAndroidModelStatus(status);
        }
      },
    });
  };

  const handleSaveActiveNote = async () => {
    if (savingNote) return;
    if (!activeNote.title?.trim()) {
      setSpeechNotice('Enter a note title before saving.');
      setFeedback('');
      return;
    }
    setSavingNote(true);
    setSpeechNotice('');
    setFeedback('Saving note on this device…');
    try {
      const savedNote = await onSaveNote(activeNote);
      if (savedNote) setActiveNote(savedNote);
      setFeedback(savedNote?.syncStatus === 'pending'
        ? `Saved "${activeNote.title}" on this device. Sync will retry when a connection is available.`
        : `Saved note "${activeNote.title}".`);
    } catch (error: any) {
      setSpeechNotice(error?.message || 'The note could not be saved. Please try again.');
      setFeedback('');
    } finally {
      setSavingNote(false);
    }
  };

  const handleSaveActiveMinute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingMinute) return;
    if (!activeMinute.title?.trim()) {
      setSpeechNotice('Enter a meeting title before saving.');
      setFeedback('');
      return;
    }
    setSavingMinute(true);
    setSpeechNotice('');
    setFeedback('Saving meeting minutes on this device…');
    try {
      const savedMinute = await onSaveMinute(activeMinute);
      if (savedMinute) setActiveMinute(savedMinute);
      setFeedback(savedMinute?.syncStatus === 'pending'
        ? `Saved "${activeMinute.title}" on this device. Sync will retry when a connection is available.`
        : `Saved meeting minutes "${activeMinute.title}".`);
    } catch (error: any) {
      setSpeechNotice(error?.message || 'The meeting minutes could not be saved. Please try again.');
      setFeedback('');
    } finally {
      setSavingMinute(false);
    }
  };

  const getNoteExportOptions = () => ({
    title: activeNote.title || 'Secretary Note',
    periodLabel: activeNote.folder || 'General',
    church,
    columns: ['Note Content'],
    rows: [[activeNote.content || '']],
    fileNameBase: 'secretary-note',
  });

  const handleExportPdf = async () => {
    setSpeechNotice('');
    setFeedback('Preparing PDF…');
    try {
      await exportToPdf(getNoteExportOptions());
      setFeedback('PDF document saved successfully.');
    } catch (error: any) {
      setFeedback('');
      setSpeechNotice(error?.message || 'Could not create or save the PDF document.');
    }
  };

  const handleExportDocx = async () => {
    setSpeechNotice('');
    setFeedback('Preparing Word document…');
    try {
      await exportToDocx(getNoteExportOptions());
      setFeedback('Editable Word document saved successfully.');
    } catch (error: any) {
      setFeedback('');
      setSpeechNotice(error?.message || 'Could not create or save the Word document.');
    }
  };

  const handlePrintNote = () => {
    setSpeechNotice('');
    try {
      printSecretaryNote({
        title: activeNote.title || 'Secretary Note',
        church,
        folder: activeNote.folder || 'General',
        content: activeNote.content || '',
      });
      setFeedback('Print workflow opened.');
    } catch (error: any) {
      setFeedback('');
      setSpeechNotice(error?.message || 'Could not open the print workflow.');
    }
  };

  const insertFormat = (prefix: string) => {
    const textarea = noteContentRef.current;
    const current = activeNote.content || '';
    const start = textarea?.selectionStart ?? current.length;
    const end = textarea?.selectionEnd ?? current.length;
    const nextContent = current.slice(0, start) + prefix + current.slice(end);
    setActiveNote((prev) => ({ ...prev, content: nextContent }));
    requestAnimationFrame(() => {
      if (!textarea) return;
      textarea.focus();
      const cursor = start + prefix.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  };

  const handleInstallModel = async (id: string, forceAndroidRedownload = false) => {
    setSpeechNotice('');
    setFeedback('');
    const bridge = typeof window !== 'undefined' ? window.ecclesiaDesktop : undefined;
    if (isAndroidNative) {
      setDownloadingModelId(id);
      setDownloadPercent(0);
      try {
        const result = await downloadAndroidSpeechModel(id, (percent) => setDownloadPercent(percent), forceAndroidRedownload);
        if (!result.ok) setSpeechNotice(result.error || `Failed to download ${id}.`);
        else {
          setSelectedModelId(id);
          setFeedback(`Downloaded and SHA-256 verified Android Whisper model "${id}".`);
        }
      } catch (err: any) {
        setSpeechNotice(err?.message || 'Unexpected Android model download error.');
      } finally {
        setDownloadingModelId(null);
        setDownloadPercent(0);
        const status = getAndroidSpeechModelStatus();
        if (status) setAndroidModelStatus(status);
      }
      return;
    }
    if (!bridge?.isElectron) {
      setSpeechNotice(
        'Native Whisper model downloads are available in the installed Android or Windows Desktop app. Browser preview does not include the native offline engine.'
      );
      return;
    }

    setDownloadingModelId(id);
    setDownloadPercent(0);
    try {
      const res = await bridge.downloadWhisperModel(id);
      if (!res.ok) {
        setSpeechNotice(res.error || `Failed to download ${id}.`);
      } else {
        setSelectedModelId(id);
        setFeedback(`Downloaded and SHA-256 verified Whisper model "${id}" into application data storage.`);
      }
    } catch (err: any) {
      setSpeechNotice(err?.message || 'Unexpected download error.');
    } finally {
      setDownloadingModelId(null);
      setDownloadPercent(0);
      await refreshDesktopModels();
    }
  };

  const handleVerifyModel = async (id: string) => {
    const bridge = typeof window !== 'undefined' ? window.ecclesiaDesktop : undefined;
    if (!bridge?.isElectron) return;
    setSpeechNotice('');
    const res = await bridge.verifyWhisperModel(id);
    if (res.ok) {
      setFeedback(`Model "${id}" passed SHA-256 integrity verification (${res.sha256?.slice(0, 12)}...).`);
    } else {
      setSpeechNotice(res.error || 'Integrity check failed.');
    }
    await refreshDesktopModels();
  };

  const handleRemoveModel = async (id: string) => {
    const bridge = typeof window !== 'undefined' ? window.ecclesiaDesktop : undefined;
    if (!bridge?.isElectron) return;
    setSpeechNotice('');
    const res = await bridge.removeWhisperModel(id);
    if (res.ok) {
      setFeedback(`Removed local Whisper model "${id}" from disk.`);
    } else {
      setSpeechNotice(res.error || 'Could not remove model.');
    }
    await refreshDesktopModels();
  };

  return (
    <div className="space-y-6">

      {noteConflicts.length > 0 && (
        <section className="rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4 space-y-3" role="alert">
          <div>
            <h3 className="font-bold text-amber-950 dark:text-amber-100">Secretary note needs your review</h3>
            <p className="text-xs text-amber-900 dark:text-amber-200">Both copies are preserved. Choose which version to keep, or combine their text. Sync will remain paused for this note until you choose.</p>
          </div>
          {conflictActionError && <p className="text-xs text-red-700 dark:text-red-300">{conflictActionError}</p>}
          {noteConflicts.map((item) => {
            const serverNote = notes.find((note) => note.id === item.entityId);
            const offlineNote = (item.payload || {}) as Partial<SecretaryNote>;
            const busy = resolvingConflictId === item.entityId;
            const resolve = async (choice: 'device' | 'server' | 'combine') => {
              setResolvingConflictId(item.entityId);
              setConflictActionError('');
              try {
                await onResolveNoteConflict(item.entityId, choice);
                if (choice === 'server' && serverNote) {
                  setActiveNote(serverNote);
                } else if (serverNote) {
                  const phoneContent = offlineNote.content || '';
                  const serverContent = serverNote.content || '';
                  const resolvedContent = choice === 'combine' && serverContent && phoneContent && !phoneContent.includes(serverContent)
                    ? `${serverContent}\\n\\n--- Offline edits ---\\n${phoneContent}`
                    : (phoneContent || serverContent);
                  const rebasedActiveNote = {
                    ...serverNote,
                    ...offlineNote,
                    content: resolvedContent,
                    version: serverNote.version + 1,
                    baseVersion: serverNote.version,
                    history: [...(serverNote.history || []), ...(offlineNote.history || [])],
                    syncStatus: 'pending' as const,
                  };
                  setActiveNote(rebasedActiveNote);
                }
              } catch (error: any) {
                setConflictActionError(error?.message || 'Could not resolve this note yet. Your copies remain saved.');
              } finally {
                setResolvingConflictId(null);
              }
            };
            return (
              <div key={item.id} className="rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 p-3 space-y-3">
                <div className="font-semibold text-sm">{offlineNote.title || serverNote?.title || 'Secretary note'}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="min-w-0"><div className="font-semibold mb-1">Your phone's offline copy</div><p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300 max-h-32 overflow-auto">{offlineNote.content || '(No text)'}</p></div>
                  <div className="min-w-0"><div className="font-semibold mb-1">Server's latest copy {serverNote ? '(v' + serverNote.version + ')' : ''}</div><p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300 max-h-32 overflow-auto">{serverNote?.content || '(Server copy not available in the current workspace. Refresh before resolving.)'}</p></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !serverNote} onClick={() => resolve('device')} className="px-3 py-2 rounded-lg bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 text-xs font-semibold disabled:opacity-50">{busy ? 'Saving…' : 'Keep my phone version'}</button>
                  <button type="button" disabled={busy || !serverNote} onClick={() => resolve('server')} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-50">Keep server version</button>
                  <button type="button" disabled={busy || !serverNote} onClick={() => resolve('combine')} className="px-3 py-2 rounded-lg border border-amber-500 text-amber-900 dark:text-amber-200 text-xs font-semibold disabled:opacity-50">Combine both</button>
                </div>
              </div>
            );
          })}
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Church Secretary, Digital Notepad & WhisperFlow Speech</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Offline-capable secretarial notepad, formal meeting minutes, and local speech-to-text dictation.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
          <button type="button" onClick={() => setTab('notepad')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'notepad' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
            Digital Notepad
          </button>
          <button type="button" onClick={() => setTab('minutes')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'minutes' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
            Meeting Minutes
          </button>
          <button type="button" onClick={() => setTab('models')} className={`px-3 py-1.5 rounded-md font-medium ${tab === 'models' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}>
            Speech Models & Language
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {speechNotice && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
          {speechNotice}
        </div>
      )}

      {tab === 'notepad' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Notes ({filteredNotes.length})</span>
              <button
                type="button"
                onClick={() => setActiveNote({ folder: 'General', title: '', content: '', pinned: false })}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> New Note
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes..." className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
            </div>
            <select value={selectedFolder} onChange={(e) => setSelectedFolder(e.target.value)} aria-label="Filter folder" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs">
              {folders.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
              {filteredNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setActiveNote(n)}
                  className={`w-full text-left py-2.5 px-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800/50 ${activeNote.id === n.id ? 'bg-slate-100 dark:bg-slate-800' : ''}`}
                >
                  <div className="font-semibold flex items-center justify-between">
                    <span className="truncate">{n.title}</span>
                    {n.pinned && <Pin className="w-3 h-3 text-amber-600 shrink-0" />}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{n.folder} · {n.updatedAt.slice(0, 10)}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={activeNote.title || ''}
                onChange={(e) => setActiveNote({ ...activeNote, title: e.target.value })}
                placeholder="Note title..."
                aria-label="Note title"
                className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-semibold"
              />
              <select value={activeNote.folder || 'General'} onChange={(e) => setActiveNote({ ...activeNote, folder: e.target.value })} aria-label="Note folder" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="General">General</option>
                <option value="Leadership Meetings">Leadership Meetings</option>
                <option value="Sermon Notes">Sermon Notes</option>
                <option value="Administrative">Administrative</option>
              </select>
            </div>

            {/* Formatting & Voice Dictation Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-y border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => insertFormat('## ')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold">Heading</button>
                <button type="button" onClick={() => insertFormat('- ')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">Bullet</button>
                <button type="button" onClick={() => insertFormat(`[${new Date().toLocaleDateString()}] `)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">Insert Date</button>
                <button type="button" onClick={() => setActiveNote({ ...activeNote, pinned: !activeNote.pinned })} className={`inline-flex items-center gap-1 px-2 py-1 rounded border ${activeNote.pinned ? 'border-amber-500 text-amber-700 dark:text-amber-400' : 'border-slate-300 dark:border-slate-700'}`}>
                  <Pin className="w-3 h-3" /> {activeNote.pinned ? 'Pinned' : 'Pin'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <select value={speechLang} onChange={(e) => setSpeechLang(e.target.value as SpeechLanguage)} aria-label="Dictation language" className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1">
                  <option value="en-GH">English (Ghana)</option>
                  <option value="en-US">English (International)</option>
                  <option value="ak-TW">Akan / Twi (Experimental)</option>
                </select>
                {dictatingTarget === 'note' && (isDesktop || isAndroidNative) && capturePhase !== 'transcribing' && (
                  <button type="button" onClick={toggleDictationPause} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold">
                    {dictationPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {dictationPaused ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={capturePhase === 'transcribing'}
                  onClick={() => toggleDictation('note')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold disabled:opacity-50 ${dictatingTarget === 'note' ? 'bg-red-600 text-white' : 'bg-amber-600 text-white'}`}
                >
                  {dictatingTarget === 'note' ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {dictatingTarget === 'note'
                    ? capturePhase === 'transcribing'
                      ? 'Transcribing Offline...'
                      : isDesktop
                      ? 'Stop & Transcribe'
                      : 'Stop Dictation'
                    : 'Voice Dictate'}
                </button>
              </div>
            </div>

            {dictatingTarget === 'note' && interimText && <div aria-live="polite" className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-300"><strong>Live transcript:</strong> {interimText}</div>}

            <textarea
              rows={11}
              ref={noteContentRef}
              value={activeNote.content || ''}
              onChange={(e) => setActiveNote({ ...activeNote, content: e.target.value })}
              placeholder="Write or dictate meeting notes, sermon outlines, or administrative reminders..."
              aria-label="Note content"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={handleExportDocx}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                >
                  <FileText className="w-3.5 h-3.5" /> Word
                </button>
                <button type="button" onClick={handlePrintNote} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                {activeNote.id && (
                  <button type="button" onClick={() => onDeleteNote(activeNote.id!)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-red-300 text-red-700">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
              <button type="button" onClick={handleSaveActiveNote} disabled={savingNote} aria-busy={savingNote} className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold disabled:opacity-60 disabled:cursor-wait">
                <Check className="w-3.5 h-3.5" /> {savingNote ? 'Saving…' : 'Save Note'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'minutes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold">Meeting Minutes ({minutes.length})</span>
              <button
                type="button"
                onClick={() =>
                  setActiveMinute({
                    title: '',
                    date: new Date().toISOString().slice(0, 10),
                    venue: church.location,
                    chairperson: church.pastorName,
                    attendees: [],
                    agenda: '',
                    discussions: '',
                    decisions: '',
                    actionPoints: [],
                    approvalStatus: 'draft',
                  })
                }
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold"
              >
                + New Minutes
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {minutes.map((m) => (
                <button key={m.id} type="button" onClick={() => setActiveMinute(m)} className="w-full text-left py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded">
                  <div className="font-semibold">{m.title}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">{m.date} · {m.approvalStatus.replace('_', ' ')}</div>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveActiveMinute} className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Official Meeting Minutes Record</h3>
              <span className="font-medium text-amber-700 dark:text-amber-400">
                Status: {(activeMinute.approvalStatus || 'draft').replace('_', ' ')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required value={activeMinute.title || ''} onChange={(e) => setActiveMinute({ ...activeMinute, title: e.target.value })} placeholder="Meeting Title *" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input type="date" required value={activeMinute.date || ''} onChange={(e) => setActiveMinute({ ...activeMinute, date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input value={activeMinute.venue || ''} onChange={(e) => setActiveMinute({ ...activeMinute, venue: e.target.value })} placeholder="Venue" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input value={activeMinute.chairperson || ''} onChange={(e) => setActiveMinute({ ...activeMinute, chairperson: e.target.value })} placeholder="Meeting Chairperson" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>

            <div>
              <label className="block font-medium mb-1">Attendance List (comma separated or add below)</label>
              <div className="flex gap-2">
                <input value={attendeeInput} onChange={(e) => setAttendeeInput(e.target.value)} placeholder="Add attendee name..." className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5" />
                <button
                  type="button"
                  onClick={() => {
                    if (!attendeeInput.trim()) return;
                    setActiveMinute({ ...activeMinute, attendees: [...(activeMinute.attendees || []), attendeeInput.trim()] });
                    setAttendeeInput('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Add
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{(activeMinute.attendees || []).join(' · ') || 'No attendees added yet'}</p>
            </div>

            <textarea rows={2} value={activeMinute.agenda || ''} onChange={(e) => setActiveMinute({ ...activeMinute, agenda: e.target.value })} placeholder="Agenda items..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5" />
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="font-medium">Discussions</label>
                {dictatingTarget === 'minute_discussions' && (isDesktop || isAndroidNative) && capturePhase !== 'transcribing' && (
                  <button type="button" onClick={toggleDictationPause} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold">
                    {dictationPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    {dictationPaused ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={capturePhase === 'transcribing'}
                  onClick={() => toggleDictation('minute_discussions')}
                  className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold disabled:opacity-50"
                >
                  <Mic className="w-3.5 h-3.5" />
                  {dictatingTarget === 'minute_discussions'
                    ? capturePhase === 'transcribing'
                      ? 'Transcribing Offline...'
                      : isDesktop
                      ? 'Stop & Transcribe'
                      : 'Stop Dictating'
                    : 'Dictate Discussions'}
                </button>
              </div>
              {dictatingTarget === 'minute_discussions' && interimText && <div aria-live="polite" className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-300"><strong>Live transcript:</strong> {interimText}</div>}
              <textarea rows={3} value={activeMinute.discussions || ''} onChange={(e) => setActiveMinute({ ...activeMinute, discussions: e.target.value })} placeholder="Key discussions..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5" />
            </div>
            <textarea rows={2} value={activeMinute.decisions || ''} onChange={(e) => setActiveMinute({ ...activeMinute, decisions: e.target.value })} placeholder="Decisions & Resolutions..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5" />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    exportToPdf({
                      title: `Minutes: ${activeMinute.title || 'Church Meeting'}`,
                      periodLabel: activeMinute.date || '',
                      church,
                      columns: ['Section', 'Record'],
                      rows: [
                        ['Venue & Chair', `${activeMinute.venue || ''} · Chair: ${activeMinute.chairperson || ''}`],
                        ['Attendees', (activeMinute.attendees || []).join(', ')],
                        ['Agenda', activeMinute.agenda || ''],
                        ['Discussions', activeMinute.discussions || ''],
                        ['Decisions', activeMinute.decisions || ''],
                      ],
                      fileNameBase: 'meeting-minutes',
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToDocx({
                      title: `Minutes: ${activeMinute.title || 'Church Meeting'}`,
                      periodLabel: activeMinute.date || '',
                      church,
                      columns: ['Section', 'Record'],
                      rows: [
                        ['Venue & Chair', `${activeMinute.venue || ''} · Chair: ${activeMinute.chairperson || ''}`],
                        ['Attendees', (activeMinute.attendees || []).join(', ')],
                        ['Agenda', activeMinute.agenda || ''],
                        ['Discussions', activeMinute.discussions || ''],
                        ['Decisions', activeMinute.decisions || ''],
                      ],
                      fileNameBase: 'meeting-minutes',
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                >
                  <FileText className="w-3.5 h-3.5" /> Word
                </button>
              </div>
              <div className="flex gap-2">
                {canApproveMinutes && activeMinute.id && activeMinute.approvalStatus !== 'approved' && (
                  <button type="button" onClick={() => onApproveMinute(activeMinute.id!)} className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold">
                    Approve Minutes
                  </button>
                )}
                <button type="submit" disabled={savingMinute} aria-busy={savingMinute} className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold disabled:opacity-60 disabled:cursor-wait">
                  {savingMinute ? 'Saving…' : 'Save Minutes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {tab === 'models' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Cpu className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold">WhisperFlow Local Speech-to-Text Engine & Offline Models</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Powered by native <code className="font-mono">whisper.cpp</code> on Android and Windows Desktop. Verified model weights are stored locally and run offline after download.
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                  Language Note: Akan/Twi transcription uses experimental multilingual fallback and should be reviewed carefully.
                </p>
                {isDesktop && desktopModelsDir && (
                  <p className="text-[11px] font-mono text-slate-500 mt-1">
                    Model storage: {desktopModelsDir}
                  </p>
                )}
              </div>
            </div>
            {(isDesktop || isAndroidNative) && (
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${(isAndroidNative ? androidModelStatus.engineReady : desktopBinaryReady) ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'}`}>
                {isAndroidNative ? (androidModelStatus.engineReady ? 'Android Whisper Engine Ready' : 'Android Whisper Engine Unavailable') : (desktopBinaryReady ? 'whisper-cli Engine Ready' : 'whisper-cli Binary Missing')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {WHISPER_MODEL_OPTIONS.map((m) => {
              const liveDesktop = desktopModels.find((d) => d.id === m.id);
              const androidId = ({ 'whisper-tiny-q5': 'whisper-tiny', 'whisper-base-en': 'whisper-base', 'whisper-small-multi': 'whisper-small' } as Record<string, string>)[m.id];
              const installed = isDesktop
                ? Boolean(liveDesktop?.installed)
                : isAndroidNative
                ? Boolean(androidModelStatus[androidId])
                : installedModels.includes(m.id);
              const verified = Boolean(liveDesktop?.verified);
              const isDownloadingThis = downloadingModelId === m.id;
              return (
                <div key={m.id} className={`p-4 rounded-xl border ${selectedModelId === m.id ? 'border-amber-500 bg-amber-50/20 dark:bg-amber-950/10' : 'border-slate-200 dark:border-slate-800'} space-y-2`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm">{m.name}</div>
                    {verified && <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                  <div className="text-slate-500 tabular-nums">
                    {liveDesktop?.sizeLabel || m.sizeLabel} · {m.ramEstimate} · CPU-ready
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{m.languages}</div>
                  <p className="text-slate-500">{m.notes}</p>
                  {isDownloadingThis && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-amber-600 transition-all" style={{ width: `${downloadPercent}%` }} />
                      </div>
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                        Downloading weights... {downloadPercent}%
                      </div>
                    </div>
                  )}
                  <div className="pt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setSelectedModelId(m.id)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-medium">
                      {selectedModelId === m.id ? 'Selected' : 'Select'}
                    </button>
                    {(!installed || isAndroidNative) ? (
                      <button
                        type="button"
                        disabled={Boolean(downloadingModelId)}
                        onClick={() => handleInstallModel(m.id, isAndroidNative && installed)}
                        className="px-3 py-1.5 rounded font-semibold bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 disabled:opacity-40"
                      >
                        {isDownloadingThis
                          ? `Downloading ${downloadPercent}%`
                          : installed && isAndroidNative
                          ? `Download again (${m.sizeLabel})`
                          : `Download (${liveDesktop?.sizeLabel || m.sizeLabel})`}
                      </button>
                    ) : (
                      <>
                        {isDesktop && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleVerifyModel(m.id)}
                              className="px-3 py-1.5 rounded font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            >
                              {verified ? 'Verified' : 'Verify'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveModel(m.id)}
                              className="px-3 py-1.5 rounded border border-red-300 text-red-700 font-medium"
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

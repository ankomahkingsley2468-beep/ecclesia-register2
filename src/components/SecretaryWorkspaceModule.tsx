import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cpu, Download, FileText, Mic, MicOff, Pin, Plus, Printer, Search, Trash2 } from 'lucide-react';
import type { Church, MeetingMinute, SecretaryNote } from '../types/church';
import { exportToDocx, exportToPdf } from '../utils/exportService';
import {
  isWebSpeechSupported,
  startLiveDictation,
  WHISPER_MODEL_OPTIONS,
  downloadSpeechModel,
  ensureDefaultSpeechModel,
  getSelectedSpeechModel,
  getSpeechModelStatus,
  setSelectedSpeechModel,
  type SpeechModelId,
  type SpeechLanguage,
  type SpeechSessionHandle,
} from '../services/speechEngine';

interface SecretaryWorkspaceModuleProps {
  church: Church;
  notes: SecretaryNote[];
  minutes: MeetingMinute[];
  canApproveMinutes: boolean;
  onSaveNote: (note: Partial<SecretaryNote>) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onSaveMinute: (minute: Partial<MeetingMinute>) => Promise<void>;
  onApproveMinute: (id: string) => Promise<void>;
}

export const SecretaryWorkspaceModule: React.FC<SecretaryWorkspaceModuleProps> = ({
  church,
  notes,
  minutes,
  canApproveMinutes,
  onSaveNote,
  onDeleteNote,
  onSaveMinute,
  onApproveMinute,
}) => {
  const [tab, setTab] = useState<'notepad' | 'minutes' | 'models'>('notepad');
  const [search, setSearch] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('All');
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
  const [selectedModelId, setSelectedModelId] = useState<SpeechModelId>(getSelectedSpeechModel());
  const [modelStatus, setModelStatus] = useState<Record<string, boolean>>({});
  const [downloadingModel, setDownloadingModel] = useState<SpeechModelId | null>(null);
  const [modelError, setModelError] = useState('');
  const [dictatingTarget, setDictatingTarget] = useState<'note' | 'minute_discussions' | null>(null);
  const [interimText, setInterimText] = useState('');
  const [speechNotice, setSpeechNotice] = useState('');
  const [feedback, setFeedback] = useState('');
  const sessionRef = useRef<SpeechSessionHandle | null>(null);

  useEffect(() => {
    let active = true;
    getSpeechModelStatus().then((status) => { if (active) setModelStatus(status); });
    // First launch automatically downloads the lightweight Tiny model; later models remain optional.
    setDownloadingModel('whisper-tiny');
    ensureDefaultSpeechModel().then((result) => {
      if (!active) return;
      setDownloadingModel(null);
      if (!result.ok) setModelError(result.error || 'The default Tiny model could not be downloaded. Open Speech Models to retry.');
      return getSpeechModelStatus().then((status) => { if (active) setModelStatus(status); });
    });
    return () => { active = false; sessionRef.current?.stop(); };
  }, []);

  const handleDownloadModel = async (modelId: SpeechModelId) => {
    setDownloadingModel(modelId); setModelError('');
    const result = await downloadSpeechModel(modelId);
    const status = await getSpeechModelStatus();
    setModelStatus(status);
    setDownloadingModel(null);
    if (!result.ok) setModelError(result.error || 'Model download failed. Check your connection and try again.');
    else { setSelectedModelId(modelId); setSelectedSpeechModel(modelId); }
  };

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

  const toggleDictation = (target: 'note' | 'minute_discussions') => {
    if (dictatingTarget) {
      sessionRef.current?.stop();
      sessionRef.current = null;
      setDictatingTarget(null);
      setInterimText('');
      return;
    }

    setSpeechNotice('');
    if (!isWebSpeechSupported()) {
      setSpeechNotice(
        'Browser speech recognition API is unavailable in this environment. On Windows/Android native builds, Whisper.cpp processes local microphone audio offline.'
      );
      return;
    }

    setDictatingTarget(target);
    sessionRef.current = startLiveDictation({
      language: speechLang,
      modelId: selectedModelId,
      onTranscript: (text, isFinal) => {
        if (isFinal) {
          setInterimText('');
          if (target === 'note') {
            setActiveNote((prev) => ({ ...prev, content: `${prev.content || ''}${prev.content ? ' ' : ''}${text}`.trim() }));
          } else {
            setActiveMinute((prev) => ({ ...prev, discussions: `${prev.discussions || ''}${prev.discussions ? ' ' : ''}${text}`.trim() }));
          }
        } else {
          setInterimText(text);
        }
      },
      onError: (msg) => {
        setSpeechNotice(msg);
        setDictatingTarget(null);
      },
      onEnd: () => {
        setDictatingTarget(null);
        setInterimText('');
      },
    });
  };

  const handleSaveActiveNote = async () => {
    if (!activeNote.title?.trim()) return;
    await onSaveNote(activeNote);
    setFeedback(`Saved note "${activeNote.title}" locally & synced.`);
  };

  const handleSaveActiveMinute = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveMinute(activeMinute);
    setFeedback(`Saved meeting minutes "${activeMinute.title}".`);
  };

  const insertFormat = (prefix: string) => {
    setActiveNote((prev) => ({
      ...prev,
      content: `${prev.content || ''}${prev.content ? '\n' : ''}${prefix}`,
    }));
  };

  return (
    <div className="space-y-6">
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
                <button
                  type="button"
                  onClick={() => toggleDictation('note')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold ${dictatingTarget === 'note' ? 'bg-red-600 text-white' : 'bg-amber-600 text-white'}`}
                >
                  {dictatingTarget === 'note' ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {dictatingTarget === 'note' ? 'Stop Dictation' : 'Voice Dictate'}
                </button>
              </div>
            </div>

            {interimText && <div className="text-xs italic text-amber-700 dark:text-amber-400">Listening: {interimText}</div>}

            <textarea
              rows={11}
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
                  onClick={() =>
                    exportToPdf({
                      title: activeNote.title || 'Secretary Note',
                      periodLabel: activeNote.folder || 'General',
                      church,
                      columns: ['Note Content'],
                      rows: [[activeNote.content || '']],
                      fileNameBase: 'secretary-note',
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
                      title: activeNote.title || 'Secretary Note',
                      periodLabel: activeNote.folder || 'General',
                      church,
                      columns: ['Note Content'],
                      rows: [[activeNote.content || '']],
                      fileNameBase: 'secretary-note',
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700"
                >
                  <FileText className="w-3.5 h-3.5" /> Word
                </button>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                {activeNote.id && (
                  <button type="button" onClick={() => onDeleteNote(activeNote.id!)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-red-300 text-red-700">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
              <button type="button" onClick={handleSaveActiveNote} className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                <Check className="w-3.5 h-3.5" /> Save Note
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
                <button type="button" onClick={() => toggleDictation('minute_discussions')} className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                  <Mic className="w-3.5 h-3.5" /> {dictatingTarget === 'minute_discussions' ? 'Stop Dictating' : 'Dictate Discussions'}
                </button>
              </div>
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
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                  Save Minutes
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {tab === 'models' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Cpu className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold">WhisperFlow Local Speech-to-Text Engine & Offline Models</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Offline transcription runs locally with whisper.cpp. Tiny downloads automatically on first use; Base and Small are optional upgrades. Once a model is installed, transcription works without internet.
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                Language Note: Akan/Twi transcription is marked experimental until validated with recorded Akan church speech samples.
              </p>
            </div>
          </div>

          {modelError && <p className="text-xs text-red-600">{modelError}</p>}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {WHISPER_MODEL_OPTIONS.map((m) => {
              return (
                <div key={m.id} className={`p-4 rounded-xl border ${selectedModelId === m.id ? 'border-amber-500 bg-amber-50/20 dark:bg-amber-950/10' : 'border-slate-200 dark:border-slate-800'} space-y-2`}>
                  <div className="font-bold text-sm">{m.name}</div>
                  <div className="text-slate-500 tabular-nums">{m.sizeLabel} · {m.ramEstimate} · CPU-ready</div>
                  <div className="text-slate-600 dark:text-slate-300">{m.languages}</div>
                  <p className="text-slate-500">{m.notes}</p>
                  <div className="pt-2 flex gap-2">
                    {modelStatus[m.id] ? (
                      <button type="button" onClick={() => { setSelectedModelId(m.id); setSelectedSpeechModel(m.id); }} className="px-3 py-1.5 rounded border border-emerald-300 text-emerald-800 dark:text-emerald-300 font-medium">
                        {selectedModelId === m.id ? 'Selected · Installed' : 'Use this model'}
                      </button>
                    ) : (
                      <button type="button" disabled={downloadingModel !== null} onClick={() => handleDownloadModel(m.id)} className="px-3 py-1.5 rounded border border-amber-300 text-amber-800 dark:text-amber-300 font-medium disabled:opacity-50">
                        {downloadingModel === m.id ? 'Downloading…' : 'Download model'}
                      </button>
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

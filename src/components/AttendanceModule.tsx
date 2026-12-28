import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  CheckSquare,
  Download,
  Edit3,
  RotateCcw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type { AttendanceRecord, Church, ChurchEvent, Department, Member, ServiceType } from '../types/church';
import { findDecreasingAttendanceMembers, isDuplicateAttendance, parseAndVerifyMemberQrPayload } from '../utils/churchLogic';
import { apiRequest } from '../services/apiClient';
import { exportToCsv, exportToPdf } from '../utils/exportService';
import { QrScannerPanel } from './QrCodeBlock';

interface AttendanceModuleProps {
  church: Church;
  members: Member[];
  departments: Department[];
  events: ChurchEvent[];
  attendance: AttendanceRecord[];
  isOffline?: boolean;
  defaultDepartmentId?: string;
  onRefresh?: () => Promise<void>;
  onRecordAttendance: (data: {
    id?: string;
    memberId: string;
    date: string;
    serviceType: ServiceType;
    departmentId?: string;
    eventId?: string;
    arrivalTime: string;
    method: 'QR' | 'Manual' | 'Search';
    attendanceStatus?: 'present' | 'late' | 'excused' | 'absent' | 'reversed';
    isCorrection?: boolean;
    correctionNote?: string;
    baseVersion?: number;
  }) => Promise<void>;
}

type AttStatus = 'present' | 'late' | 'excused' | 'absent';

export const AttendanceModule: React.FC<AttendanceModuleProps> = ({
  church,
  members,
  departments,
  events,
  attendance,
  isOffline = false,
  defaultDepartmentId = '',
  onRefresh,
  onRecordAttendance,
}) => {
  const [tab, setTab] = useState<'register' | 'analytics'>('register');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [serviceType, setServiceType] = useState<ServiceType>('Sunday Service');
  const [departmentId, setDepartmentId] = useState(defaultDepartmentId);
  const [eventId, setEventId] = useState('');
  const [search, setSearch] = useState('');
  const [batchStatus, setBatchStatus] = useState<AttStatus>('present');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [allowCorrection, setAllowCorrection] = useState(false);
  const [correctionNote, setCorrectionNote] = useState('');
  const [correctingRecord, setCorrectingRecord] = useState<AttendanceRecord | null>(null);
  const [correctStatus, setCorrectStatus] = useState<AttStatus | 'reversed'>('reversed');
  const [correctReason, setCorrectReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [analytics, setAnalytics] = useState<{
    totalRecords: number;
    totalActiveMembers: number;
    byStatus: Record<string, number>;
    byService: { serviceType: string; count: number }[];
    recentSessions: { date: string; count: number; ratePercent: number }[];
  } | null>(null);

  const activeMembers = useMemo(() => members.filter((m) => m.membershipStatus === 'Active'), [members]);

  const markedForSelected = useMemo(
    () =>
      attendance.filter(
        (a) =>
          a.date === date &&
          a.serviceType === serviceType &&
          (a.departmentId || '') === (departmentId || '') &&
          (a.eventId || '') === (eventId || '')
      ),
    [attendance, date, serviceType, departmentId, eventId]
  );

  const activeMarkedForSelected = useMemo(
    () => markedForSelected.filter((a) => (a.attendanceStatus || 'present') !== 'reversed'),
    [markedForSelected]
  );

  const markedIds = useMemo(() => new Set(activeMarkedForSelected.map((a) => a.memberId)), [activeMarkedForSelected]);
  const absentToday = useMemo(() => activeMembers.filter((m) => !markedIds.has(m.id)), [activeMembers, markedIds]);
  const decreasingAttendance = useMemo(() => findDecreasingAttendanceMembers(members, attendance, 14), [members, attendance]);

  const searchableMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeMembers.filter((m) => {
      if (departmentId && m.departmentId && m.departmentId !== departmentId) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.membershipNumber.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
      );
    });
  }, [activeMembers, departmentId, search]);

  const loadAnalytics = useCallback(async () => {
    if (isOffline) return;
    try {
      const qs = departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : '';
      const res = await apiRequest<any>(`/api/attendance/analytics${qs}`);
      setAnalytics(res);
    } catch {
      // keep existing UI usable offline
    }
  }, [departmentId, isOffline]);

  useEffect(() => {
    if (defaultDepartmentId) setDepartmentId(defaultDepartmentId);
  }, [defaultDepartmentId]);

  useEffect(() => {
    if (tab === 'analytics') loadAnalytics();
  }, [tab, loadAnalytics]);

  const toggleSelect = (memberId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  };

  const selectAllUnmarked = () => {
    setSelectedIds(new Set(searchableMembers.filter((m) => !markedIds.has(m.id)).map((m) => m.id)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleConfirmBatch = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || confirming) return;
    setConfirming(true);
    setFeedback(null);
    const arrivalTime = new Date().toTimeString().slice(0, 5);

    try {
      if (allowCorrection && !correctionNote.trim()) {
        setFeedback({ ok: false, msg: 'Enter a correction reason before updating existing attendance records.' });
        setConfirming(false);
        return;
      }
      if (isOffline) {
        let saved = 0;
        for (const memberId of ids) {
          const existingRec = activeMarkedForSelected.find((r) => r.memberId === memberId);
          if (existingRec && !allowCorrection) continue;
          await onRecordAttendance({
            id: existingRec?.id,
            memberId,
            date,
            serviceType,
            departmentId: departmentId || undefined,
            eventId: eventId || undefined,
            arrivalTime,
            method: 'Manual',
            attendanceStatus: batchStatus,
            isCorrection: Boolean(existingRec && allowCorrection),
            correctionNote: existingRec && allowCorrection ? correctionNote.trim() : undefined,
            baseVersion: existingRec?.version,
          });
          saved += 1;
        }
        setSelectedIds(new Set());
        setFeedback({
          ok: true,
          msg: `Queued ${saved} ${batchStatus.toUpperCase()} attendance record(s) offline. They will sync automatically when connected.`,
        });
      } else {
        const res = await apiRequest<{
          savedCount: number;
          correctedCount?: number;
          skippedDuplicates: string[];
        }>('/api/attendance/batch', {
          method: 'POST',
          body: JSON.stringify({
            memberIds: ids,
            date,
            serviceType,
            departmentId: departmentId || undefined,
            eventId: eventId || undefined,
            arrivalTime,
            attendanceStatus: batchStatus,
            allowCorrection,
            correctionNote: allowCorrection ? correctionNote.trim() : undefined,
          }),
        });
        setSelectedIds(new Set());
        if (onRefresh) await onRefresh();
        const parts: string[] = [];
        if (res.savedCount > 0) parts.push(`${res.savedCount} recorded`);
        if (res.correctedCount && res.correctedCount > 0) parts.push(`${res.correctedCount} corrected`);
        if (res.skippedDuplicates.length > 0) parts.push(`${res.skippedDuplicates.length} duplicate skipped`);
        setFeedback({
          ok: true,
          msg: `Confirmed as ${batchStatus.toUpperCase()} for ${serviceType} (${date}): ${parts.join(', ') || 'no changes'}.`,
        });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || 'Failed to confirm attendance batch.' });
    } finally {
      setConfirming(false);
    }
  };

  const markMember = async (member: Member, method: 'QR' | 'Manual' | 'Search') => {
    const isDup = isDuplicateAttendance(attendance, {
      churchId: church.id,
      memberId: member.id,
      date,
      serviceType,
      departmentId,
      eventId,
      isCorrection: allowCorrection,
    });
    if (isDup) {
      setFeedback({ ok: false, msg: `Duplicate blocked: ${member.fullName} is already marked present for ${serviceType} on ${date}.` });
      return;
    }
    const existingRec = activeMarkedForSelected.find((r) => r.memberId === member.id);
    if (allowCorrection && existingRec && !correctionNote.trim()) {
      setFeedback({ ok: false, msg: 'Enter a correction reason before updating an existing attendance record.' });
      return;
    }
    try {
      await onRecordAttendance({
        id: allowCorrection && existingRec ? existingRec.id : undefined,
        memberId: member.id,
        date,
        serviceType,
        departmentId: departmentId || undefined,
        eventId: eventId || undefined,
        arrivalTime: new Date().toTimeString().slice(0, 5),
        method,
        attendanceStatus: batchStatus,
        isCorrection: allowCorrection,
        correctionNote: allowCorrection ? correctionNote.trim() : undefined,
        baseVersion: allowCorrection && existingRec ? existingRec.version : undefined,
      });
      setFeedback({
        ok: true,
        msg: `Recorded ${method} attendance (${batchStatus.toUpperCase()}) for ${member.fullName} (${member.membershipNumber}).`,
      });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || 'Failed to record attendance.' });
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingRecord || !correctReason.trim()) return;
    try {
      if (isOffline) {
        await onRecordAttendance({
          id: correctingRecord.id,
          memberId: correctingRecord.memberId,
          date: correctingRecord.date,
          serviceType: correctingRecord.serviceType,
          departmentId: correctingRecord.departmentId || undefined,
          eventId: correctingRecord.eventId || undefined,
          arrivalTime: correctingRecord.arrivalTime,
          method: correctingRecord.method,
          attendanceStatus: correctStatus,
          isCorrection: true,
          correctionNote: correctReason.trim(),
          baseVersion: correctingRecord.version,
        });
        setFeedback({
          ok: true,
          msg: `Queued offline correction for ${correctingRecord.memberName} → ${correctStatus.toUpperCase()}. Audit history will sync when online.`,
        });
      } else {
        await apiRequest(`/api/attendance/${correctingRecord.id}/correct`, {
          method: 'PATCH',
          body: JSON.stringify({
            attendanceStatus: correctStatus,
            correctionNote: correctReason.trim(),
            baseVersion: correctingRecord.version,
          }),
        });
        setFeedback({
          ok: true,
          msg: `Corrected attendance for ${correctingRecord.memberName} → ${correctStatus.toUpperCase()} (audit recorded).`,
        });
        if (onRefresh) await onRefresh();
      }
      setCorrectingRecord(null);
      setCorrectReason('');
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || 'Could not save attendance correction.' });
    }
  };

  const handleQrDecoded = async (payload: string) => {
    const verified = parseAndVerifyMemberQrPayload(payload, church.id, members);
    if (!verified.valid || !verified.member) {
      setFeedback({ ok: false, msg: verified.error || 'QR verification failed.' });
      return;
    }
    await markMember(verified.member, 'QR');
  };

  const exportAttendanceReport = (fmt: 'csv' | 'pdf') => {
    const opts = {
      title: `Attendance Register — ${serviceType}`,
      periodLabel: `${date}${departmentId ? ` · ${departments.find((d) => d.id === departmentId)?.name || ''}` : ''}`,
      church,
      columns: ['Member', 'ID', 'Status', 'Method', 'Time', 'Recorded By', 'Correction Note'],
      rows: markedForSelected.map((a) => [
        a.memberName,
        a.membershipNumber,
        (a.attendanceStatus || 'present').toUpperCase(),
        a.method,
        a.arrivalTime,
        a.recordedBy,
        a.correctionNote || '',
      ]),
      fileNameBase: `attendance-${date}`,
    };
    if (fmt === 'csv') exportToCsv(opts);
    else exportToPdf(opts);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Attendance Management & QR Check-In</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {activeMarkedForSelected.length} marked · {absentToday.length} unmarked for {serviceType} ({date})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('register')}
              className={`px-3 py-1.5 rounded-md font-semibold ${tab === 'register' ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Check-In Register
            </button>
            <button
              type="button"
              onClick={() => setTab('analytics')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-semibold ${tab === 'analytics' ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> Analytics
            </button>
          </div>
          <button type="button" onClick={() => exportAttendanceReport('csv')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" onClick={() => exportAttendanceReport('pdf')} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Session Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        <div>
          <label className="block font-medium mb-1">Service Date</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
        </div>
        <div>
          <label className="block font-medium mb-1">Service / Gathering Type</label>
          <select value={serviceType} onChange={(e) => setServiceType(e.target.value as ServiceType)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value="Sunday Service">Sunday Service</option>
            <option value="Midweek Service">Midweek Service</option>
            <option value="Special Programme">Special Programme</option>
            <option value="Departmental Meeting">Departmental Meeting</option>
            <option value="Event">Event</option>
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Department (optional)</label>
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value="">All Congregation</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Event (optional)</label>
          <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value="">None</option>
            {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
          </select>
        </div>
      </div>

      {feedback && (
        <div className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${feedback.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'}`} role="status">
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {tab === 'analytics' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500">Present Entries</div>
              <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {analytics?.byStatus?.present ?? attendance.filter((a) => (a.attendanceStatus || 'present') === 'present').length}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500">Late Arrivals</div>
              <div className="text-2xl font-bold tabular-nums text-amber-600 mt-1">
                {analytics?.byStatus?.late ?? attendance.filter((a) => a.attendanceStatus === 'late').length}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500">Excused Absences</div>
              <div className="text-2xl font-bold tabular-nums text-sky-600 mt-1">
                {analytics?.byStatus?.excused ?? attendance.filter((a) => a.attendanceStatus === 'excused').length}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500">Active Members</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{analytics?.totalActiveMembers ?? activeMembers.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="text-sm font-bold">Recent Session Turnout</h3>
              {(analytics?.recentSessions || []).length === 0 ? (
                <p className="text-slate-500">No attendance sessions summarized yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {analytics!.recentSessions.map((s) => (
                    <div key={s.date} className="space-y-1">
                      <div className="flex justify-between tabular-nums">
                        <span className="font-mono font-medium">{s.date}</span>
                        <span>{s.count} members ({s.ratePercent}%)</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-amber-500" style={{ width: `${s.ratePercent}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <h3 className="text-sm font-bold">Attendance by Programme</h3>
              {(analytics?.byService || []).length === 0 ? (
                <p className="text-slate-500">No programme breakdown recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {analytics!.byService.map((row) => (
                    <div key={row.serviceType} className="py-2.5 flex justify-between">
                      <span className="font-medium">{row.serviceType}</span>
                      <span className="tabular-nums font-bold">{row.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <QrScannerPanel onScanSuccess={handleQrDecoded} />

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Select Members & Confirm Attendance</h3>
                  <p className="text-[11px] text-slate-500">Checking boxes only stages your selection. Click CHECK / CONFIRM to save.</p>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <input type="checkbox" checked={allowCorrection} onChange={(e) => setAllowCorrection(e.target.checked)} />
                  Correction Mode
                </label>
              </div>
              {allowCorrection && (
                <input
                  type="text"
                  value={correctionNote}
                  onChange={(e) => setCorrectionNote(e.target.value)}
                  placeholder="Reason for duplicate/correction entry..."
                  className="w-full rounded-lg border border-amber-300 bg-amber-50/40 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              )}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search member by name, ID, or phone..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <select
                  value={batchStatus}
                  onChange={(e) => setBatchStatus(e.target.value as AttStatus)}
                  aria-label="Attendance status to assign"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2"
                >
                  <option value="present">Status: Present</option>
                  <option value="late">Status: Late</option>
                  <option value="excused">Status: Excused</option>
                  <option value="absent">Status: Absent</option>
                </select>
                <button type="button" onClick={selectAllUnmarked} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
                  Select All
                </button>
                {selectedIds.size > 0 && (
                  <button type="button" onClick={clearSelection} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500">
                    Clear ({selectedIds.size})
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {searchableMembers.map((m) => {
                  const present = markedIds.has(m.id);
                  const checked = selectedIds.has(m.id);
                  const initials = m.fullName
                    .split(/\s+/)
                    .map((w) => w[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2);
                  return (
                    <label
                      key={m.id}
                      className={`py-2.5 px-2 flex items-center justify-between gap-3 text-xs rounded-lg cursor-pointer transition-colors ${checked ? 'bg-amber-50 dark:bg-amber-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={present && !allowCorrection}
                          onChange={() => toggleSelect(m.id)}
                          className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                        />
                        {m.photoUrl ? (
                          <img src={m.photoUrl} alt={m.fullName} className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px] flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{m.fullName}</div>
                          <div className="text-slate-500 tabular-nums truncate">{m.membershipNumber} · {m.departmentName || 'General'}</div>
                        </div>
                      </div>
                      {present ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 font-semibold shrink-0">
                          <UserCheck className="w-3 h-3" /> Recorded
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">{checked ? 'Selected' : 'Unmarked'}</span>
                      )}
                    </label>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>{selectedIds.size}</strong> member(s) staged for confirmation
                </span>
                <button
                  type="button"
                  disabled={selectedIds.size === 0 || confirming}
                  onClick={handleConfirmBatch}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-90 disabled:opacity-40"
                >
                  <CheckSquare className="w-4 h-4" />
                  {confirming ? 'Saving...' : `CHECK / CONFIRM ATTENDANCE (${selectedIds.size})`}
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <h3 className="text-sm font-semibold">Checked-In Register ({markedForSelected.length})</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto text-xs">
                {markedForSelected.length === 0 ? (
                  <p className="text-slate-500 py-4">No attendance recorded for this service yet.</p>
                ) : (
                  markedForSelected.map((a) => {
                    const st = a.attendanceStatus || 'present';
                    const isRev = st === 'reversed';
                    return (
                      <div key={a.id} className={`py-2.5 flex items-start justify-between gap-2 ${isRev ? 'opacity-60 line-through' : ''}`}>
                        <div className="min-w-0">
                          <div className="font-medium flex items-center gap-1.5 flex-wrap">
                            <span>{a.memberName}</span>
                            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {st}
                            </span>
                          </div>
                          <div className="text-slate-500 tabular-nums">{a.membershipNumber} · {a.method} · {a.arrivalTime}</div>
                          {a.correctionNote && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                              Correction: {a.correctionNote}{a.correctedBy ? ` (${a.correctedBy})` : ''}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectingRecord(a);
                            setCorrectStatus(isRev ? 'present' : 'reversed');
                            setCorrectReason('');
                          }}
                          title="Correct or reverse attendance record"
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {isRev ? <RotateCcw className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
                          {isOffline ? 'Queue Fix' : 'Correct'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <h3 className="text-sm font-semibold">Follow-Up Alert: Absent Past 14 Days ({decreasingAttendance.length})</h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto text-xs">
                {decreasingAttendance.length === 0 ? (
                  <p className="text-emerald-700 dark:text-emerald-400 py-2">All active members attended within the last 14 days.</p>
                ) : (
                  decreasingAttendance.map((m) => (
                    <div key={m.id} className="py-2 flex items-center justify-between">
                      <div>
                        <div className="font-medium">{m.fullName}</div>
                        <div className="text-slate-500">{m.departmentName || 'General'} · {m.community}</div>
                      </div>
                      <span className="tabular-nums text-slate-500">{m.phone}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Correction Modal */}
      {correctingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Correct Attendance Record">
          <form onSubmit={handleSaveCorrection} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Correct Attendance Entry</h3>
              <button type="button" onClick={() => setCorrectingRecord(null)} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Member: <strong>{correctingRecord.memberName}</strong> ({correctingRecord.date} · {correctingRecord.serviceType})
            </p>
            <div>
              <label className="block font-medium mb-1">Updated Status</label>
              <select value={correctStatus} onChange={(e) => setCorrectStatus(e.target.value as any)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="present">Present</option>
                <option value="late">Late Arrival</option>
                <option value="excused">Approved Excuse</option>
                <option value="absent">Absent</option>
                <option value="reversed">Reverse / Undo Check-In</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Audit Reason for Correction *</label>
              <input
                required
                value={correctReason}
                onChange={(e) => setCorrectReason(e.target.value)}
                placeholder="e.g., Selected by mistake or arrived late after roll call"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCorrectingRecord(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">Save Audit Correction</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

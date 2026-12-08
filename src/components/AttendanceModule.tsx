import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, UserCheck } from 'lucide-react';
import type { AttendanceRecord, Church, ChurchEvent, Department, Member, ServiceType } from '../types/church';
import { findDecreasingAttendanceMembers, isDuplicateAttendance, parseAndVerifyMemberQrPayload } from '../utils/churchLogic';
import { QrScannerPanel } from './QrCodeBlock';

interface AttendanceModuleProps {
  church: Church;
  members: Member[];
  departments: Department[];
  events: ChurchEvent[];
  attendance: AttendanceRecord[];
  onRecordAttendance: (data: {
    memberId: string;
    date: string;
    serviceType: ServiceType;
    departmentId?: string;
    eventId?: string;
    arrivalTime: string;
    method: 'QR' | 'Manual' | 'Search';
    isCorrection?: boolean;
    correctionNote?: string;
  }) => Promise<void>;
}

export const AttendanceModule: React.FC<AttendanceModuleProps> = ({
  church,
  members,
  departments,
  events,
  attendance,
  onRecordAttendance,
}) => {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [serviceType, setServiceType] = useState<ServiceType>('Sunday Service');
  const [departmentId, setDepartmentId] = useState('');
  const [eventId, setEventId] = useState('');
  const [search, setSearch] = useState('');
  const [allowCorrection, setAllowCorrection] = useState(false);
  const [correctionNote, setCorrectionNote] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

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

  const markedIds = useMemo(() => new Set(markedForSelected.map((a) => a.memberId)), [markedForSelected]);
  const absentToday = useMemo(() => activeMembers.filter((m) => !markedIds.has(m.id)), [activeMembers, markedIds]);
  const decreasingAttendance = useMemo(() => findDecreasingAttendanceMembers(members, attendance, 14), [members, attendance]);

  const searchableMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeMembers.filter(
      (m) =>
        !q ||
        m.fullName.toLowerCase().includes(q) ||
        m.membershipNumber.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
    );
  }, [activeMembers, search]);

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
    try {
      await onRecordAttendance({
        memberId: member.id,
        date,
        serviceType,
        departmentId: departmentId || undefined,
        eventId: eventId || undefined,
        arrivalTime: new Date().toTimeString().slice(0, 5),
        method,
        isCorrection: allowCorrection,
        correctionNote: allowCorrection ? correctionNote : undefined,
      });
      setFeedback({ ok: true, msg: `Recorded ${method} attendance for ${member.fullName} (${member.membershipNumber}).` });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || 'Failed to record attendance.' });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Attendance Management & QR Check-In</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {markedForSelected.length} present · {absentToday.length} absent for {serviceType} ({date})
          </p>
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
        <div className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${feedback.ok ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'}`}>
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <QrScannerPanel onScanSuccess={handleQrDecoded} />

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Manual & Search Check-In</h3>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                <input type="checkbox" checked={allowCorrection} onChange={(e) => setAllowCorrection(e.target.checked)} />
                Authorized Correction Mode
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
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member by name, number, or phone..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {searchableMembers.map((m) => {
                const present = markedIds.has(m.id);
                return (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{m.fullName}</div>
                      <div className="text-slate-500 tabular-nums">{m.membershipNumber} · {m.departmentName || 'General'}</div>
                    </div>
                    <button
                      type="button"
                      disabled={present && !allowCorrection}
                      onClick={() => markMember(m, search ? 'Search' : 'Manual')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium ${present ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300' : 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 hover:opacity-90'}`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {present ? 'Present' : 'Mark Present'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Checked-In Register ({markedForSelected.length})</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto text-xs">
              {markedForSelected.length === 0 ? (
                <p className="text-slate-500 py-4">No attendance recorded for this service yet.</p>
              ) : (
                markedForSelected.map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between">
                    <div>
                      <div className="font-medium">{a.memberName}</div>
                      <div className="text-slate-500 tabular-nums">{a.membershipNumber} · {a.method}</div>
                    </div>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">{a.arrivalTime}</span>
                  </div>
                ))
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
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  Check,
  CreditCard,
  Download,
  FileSpreadsheet,
  History,
  Printer,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Church,
  Department,
  Member,
  MemberProfileUpdateRequest,
  ReferralRecord,
} from '../types/church';
import { findDuplicateMember, parseMemberCsvImport, type CsvImportCandidate } from '../utils/churchLogic';
import { ChurchLogoMark } from './ChurchLogoMark';
import { QrCodeBlock } from './QrCodeBlock';

interface MemberManagementModuleProps {
  church: Church;
  members: Member[];
  departments: Department[];
  referrals: ReferralRecord[];
  profileRequests: MemberProfileUpdateRequest[];
  canEdit: boolean;
  onAddMember: (data: Partial<Member>) => Promise<void>;
  onUpdateMember: (id: string, data: Partial<Member>) => Promise<void>;
  onBulkImport: (rows: CsvImportCandidate[]) => Promise<{ imported: number; skippedDuplicates: number }>;
  onReviewReferral: (id: string, decision: 'approved' | 'rejected') => Promise<void>;
  onReviewProfileRequest: (id: string, decision: 'approved' | 'rejected') => Promise<void>;
}

export const MemberManagementModule: React.FC<MemberManagementModuleProps> = ({
  church,
  members,
  departments,
  referrals,
  profileRequests,
  canEdit,
  onAddMember,
  onUpdateMember,
  onBulkImport,
  onReviewReferral,
  onReviewProfileRequest,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [editingMember, setEditingMember] = useState<Partial<Member> | null>(null);
  const [isNewModal, setIsNewModal] = useState(false);
  const [cardMember, setCardMember] = useState<Member | null>(null);
  const [historyMember, setHistoryMember] = useState<Member | null>(null);
  const [importPreview, setImportPreview] = useState<CsvImportCandidate[] | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (deptFilter !== 'all' && m.departmentId !== deptFilter) return false;
      if (genderFilter !== 'all' && m.gender !== genderFilter) return false;
      if (statusFilter !== 'all' && m.membershipStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.membershipNumber.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.community.toLowerCase().includes(q) ||
        (m.departmentName || '').toLowerCase().includes(q)
      );
    });
  }, [members, search, deptFilter, genderFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const pendingReferrals = referrals.filter((r) => r.approvalStatus === 'pending');
  const pendingProfileReqs = profileRequests.filter((p) => p.status === 'pending');

  const openAddModal = () => {
    setError('');
    setIsNewModal(true);
    setEditingMember({
      fullName: '',
      gender: 'Female',
      dateOfBirth: '',
      phone: '',
      email: '',
      residentialAddress: '',
      community: '',
      region: church.region,
      emergencyContact: '',
      occupation: '',
      maritalStatus: 'Single',
      dateJoined: new Date().toISOString().slice(0, 10),
      baptismStatus: 'Not Baptized',
      baptismDate: '',
      departmentId: departments[0]?.id || '',
      departmentName: departments[0]?.name || '',
      membershipCategory: 'Full Member',
      assignedLeader: church.pastorName,
      membershipStatus: 'Active',
      previousChurch: '',
      photoUrl: '',
    });
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setError('');

    if (isNewModal) {
      const dup = findDuplicateMember(members, {
        fullName: editingMember.fullName || '',
        phone: editingMember.phone || '',
        dateOfBirth: editingMember.dateOfBirth,
      });
      if (dup) {
        setError(`Possible duplicate detected: ${dup.fullName} (${dup.membershipNumber}, ${dup.phone}).`);
        return;
      }
    }

    try {
      const chosenDept = departments.find((d) => d.id === editingMember.departmentId);
      const payload = {
        ...editingMember,
        departmentName: chosenDept?.name || editingMember.departmentName || '',
      };
      if (isNewModal) {
        await onAddMember(payload);
        setFeedback(`Registered ${payload.fullName} successfully.`);
      } else if (editingMember.id) {
        await onUpdateMember(editingMember.id, payload);
        setFeedback(`Updated ${payload.fullName} successfully.`);
      }
      setEditingMember(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to save member record.');
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingMember) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setEditingMember({ ...editingMember, photoUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf);
        const csv = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
        setImportPreview(parseMemberCsvImport(csv, members));
      } else {
        const text = await file.text();
        setImportPreview(parseMemberCsvImport(text, members));
      }
    } catch {
      setError('Could not read import spreadsheet. Use CSV or XLSX format.');
    }
  };

  const downloadCsvTemplate = () => {
    const csv = 'Full Name,Phone,Gender,Community,Residential Address,Department\nKwabena Boateng,+233 24 555 0101,Male,Madina,House 9 Madina Estate,Youth Ministry\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'member-import-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCardPdf = async (member: Member) => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [86, 54] });
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 86, 14, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8.5);
    doc.text(church.name, 4, 7);
    doc.setFontSize(6);
    doc.setTextColor(251, 191, 36);
    doc.text(`MEMBERSHIP CARD · ${church.churchCode}`, 4, 11.5);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    doc.text(member.fullName, 4, 22);
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(`No: ${member.membershipNumber}`, 4, 27);
    doc.text(`Dept: ${member.departmentName || 'General'}`, 4, 31.5);
    doc.text(`Status: ${member.membershipStatus}`, 4, 36);
    doc.setFontSize(5.5);
    doc.text(`Tel: ${church.contactNumber}`, 4, 48);

    const qrUrl = await QRCode.toDataURL(member.qrPayload, { width: 160, margin: 0 });
    doc.addImage(qrUrl, 'PNG', 58, 18, 23, 23);
    doc.save(`${member.membershipNumber}-card.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Church Membership Register</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {members.length} total records · {members.filter((m) => m.membershipStatus === 'Active').length} active · {members.filter((m) => m.membershipStatus === 'Archived').length} archived
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV Template
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              Import CSV/Excel
              <input type="file" accept=".csv,.xlsx,.xls" onChange={handleImportFile} className="sr-only" />
            </label>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Register Member
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss notice"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {canEdit && (pendingReferrals.length > 0 || pendingProfileReqs.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {pendingReferrals.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Pending Invitation Registrations ({pendingReferrals.length})
              </h3>
              <div className="space-y-2">
                {pendingReferrals.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{r.applicantName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {r.applicantPhone} · {r.applicantCommunity} · Invited by {r.invitingMemberName}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button type="button" onClick={() => onReviewReferral(r.id, 'approved')} className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-medium">
                        Approve
                      </button>
                      <button type="button" onClick={() => onReviewReferral(r.id, 'rejected')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pendingProfileReqs.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Member Profile Update Requests ({pendingProfileReqs.length})
              </h3>
              <div className="space-y-2">
                {pendingProfileReqs.map((pr) => (
                  <div key={pr.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{pr.memberName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Requested: {Object.entries(pr.requestedChanges).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button type="button" onClick={() => onReviewProfileRequest(pr.id, 'approved')} className="px-2.5 py-1 rounded bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-medium">
                        Approve
                      </button>
                      <button type="button" onClick={() => onReviewProfileRequest(pr.id, 'rejected')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs">
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search and Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search name, membership no., phone, community..."
            aria-label="Search members"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
        </div>
        <select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(1); }} aria-label="Filter by department" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
          <option value="all">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={genderFilter} onChange={(e) => { setGenderFilter(e.target.value); setPage(1); }} aria-label="Filter by gender" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
          <option value="all">All Genders</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} aria-label="Filter by status" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
          <option value="all">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Archived">Archived</option>
          <option value="Transferred">Transferred</option>
        </select>
      </div>

      {/* Members Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">Member</th>
              <th className="py-3 px-4">Membership No.</th>
              <th className="py-3 px-4">Department</th>
              <th className="py-3 px-4">Community / Phone</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  No members match your current filters.
                </td>
              </tr>
            ) : (
              paged.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {m.photoUrl ? (
                        <img src={m.photoUrl} alt={m.fullName} referrerPolicy="no-referrer" className="w-8 h-8 rounded-full object-cover border border-slate-200" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center font-semibold">
                          {m.fullName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{m.fullName}</div>
                        <div className="text-slate-500 dark:text-slate-400">{m.gender} · {m.membershipCategory}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">{m.membershipNumber}</td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{m.departmentName || 'Unassigned'}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    <div>{m.community}</div>
                    <div className="tabular-nums">{m.phone}</div>
                  </td>
                  <td className="py-3 px-4">
                    <span className={m.membershipStatus === 'Active' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                      {m.membershipStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button type="button" onClick={() => setCardMember(m)} className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline font-medium">
                      <CreditCard className="w-3.5 h-3.5" />
                      ID Card
                    </button>
                    <button type="button" onClick={() => setHistoryMember(m)} className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:underline">
                      <History className="w-3.5 h-3.5" />
                      History
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => { setError(''); setIsNewModal(false); setEditingMember({ ...m }); }}
                        className="text-slate-900 dark:text-slate-100 font-semibold hover:underline"
                      >
                        Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="tabular-nums">Page {page} of {totalPages} ({filtered.length} records)</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40">
            Previous
          </button>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40">
            Next
          </button>
        </div>
      </div>

      {/* Add / Edit Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label={isNewModal ? 'Register Member' : 'Edit Member'}>
          <form onSubmit={handleSaveMember} className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isNewModal ? 'Register New Church Member' : `Edit Member · ${editingMember.membershipNumber}`}
              </h3>
              <button type="button" onClick={() => setEditingMember(null)} aria-label="Close member form"><X className="w-4 h-4" /></button>
            </div>
            {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">{error}</div>}

            <div className="flex items-center gap-4">
              {editingMember.photoUrl ? (
                <img src={editingMember.photoUrl} alt="Member preview" referrerPolicy="no-referrer" className="w-16 h-16 rounded-full object-cover border border-slate-300" />
              ) : (
                <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-500">No Photo</div>
              )}
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Member Photograph
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="sr-only" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="mem-full-name" className="block font-medium mb-1">Full Name *</label>
                <input id="mem-full-name" required value={editingMember.fullName || ''} onChange={(e) => setEditingMember({ ...editingMember, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="mem-phone" className="block font-medium mb-1">Phone Number *</label>
                <input id="mem-phone" required value={editingMember.phone || ''} onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="mem-gender" className="block font-medium mb-1">Gender *</label>
                <select id="mem-gender" value={editingMember.gender || 'Female'} onChange={(e) => setEditingMember({ ...editingMember, gender: e.target.value as any })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="mem-dob" className="block font-medium mb-1">Date of Birth</label>
                <input id="mem-dob" type="date" value={editingMember.dateOfBirth || ''} onChange={(e) => setEditingMember({ ...editingMember, dateOfBirth: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="mem-community" className="block font-medium mb-1">Community / Town *</label>
                <input id="mem-community" required value={editingMember.community || ''} onChange={(e) => setEditingMember({ ...editingMember, community: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="mem-address" className="block font-medium mb-1">Residential Address *</label>
                <input id="mem-address" required value={editingMember.residentialAddress || ''} onChange={(e) => setEditingMember({ ...editingMember, residentialAddress: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="mem-dept" className="block font-medium mb-1">Department / Ministry</label>
                <select id="mem-dept" value={editingMember.departmentId || ''} onChange={(e) => setEditingMember({ ...editingMember, departmentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Unassigned</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="mem-cat" className="block font-medium mb-1">Membership Category</label>
                <select id="mem-cat" value={editingMember.membershipCategory || 'Full Member'} onChange={(e) => setEditingMember({ ...editingMember, membershipCategory: e.target.value as any })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Full Member">Full Member</option>
                  <option value="Youth">Youth</option>
                  <option value="Child">Child</option>
                  <option value="New Convert">New Convert</option>
                  <option value="Visitor">Visitor</option>
                  <option value="Elder/Deacon">Elder/Deacon</option>
                </select>
              </div>
              <div>
                <label htmlFor="mem-baptism" className="block font-medium mb-1">Baptism Status</label>
                <select id="mem-baptism" value={editingMember.baptismStatus || 'Not Baptized'} onChange={(e) => setEditingMember({ ...editingMember, baptismStatus: e.target.value as any })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Baptized">Baptized</option>
                  <option value="Not Baptized">Not Baptized</option>
                  <option value="Scheduled">Scheduled</option>
                </select>
              </div>
              <div>
                <label htmlFor="mem-status" className="block font-medium mb-1">Membership Status</label>
                <select id="mem-status" value={editingMember.membershipStatus || 'Active'} onChange={(e) => setEditingMember({ ...editingMember, membershipStatus: e.target.value as any })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Archived">Archived</option>
                  <option value="Transferred">Transferred</option>
                </select>
              </div>
              <div>
                <label htmlFor="mem-occupation" className="block font-medium mb-1">Occupation</label>
                <input id="mem-occupation" value={editingMember.occupation || ''} onChange={(e) => setEditingMember({ ...editingMember, occupation: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="mem-emergency" className="block font-medium mb-1">Emergency Contact</label>
                <input id="mem-emergency" value={editingMember.emergencyContact || ''} onChange={(e) => setEditingMember({ ...editingMember, emergencyContact: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setEditingMember(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold">
                <Check className="w-3.5 h-3.5" />
                Save Member
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Digital Membership Card Modal */}
      {cardMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Digital Membership Card">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Official Membership Card</h3>
              <button type="button" onClick={() => setCardMember(null)} aria-label="Close card"><X className="w-4 h-4" /></button>
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white text-slate-900">
              <div className="bg-slate-900 text-white p-4 flex items-center gap-3">
                <ChurchLogoMark logoUrl={church.logoUrl} churchName={church.name} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{church.name}</div>
                  <div className="text-[11px] text-amber-300 font-mono">{church.churchCode} · {church.contactNumber}</div>
                </div>
              </div>
              <div className="p-4 flex items-center justify-between gap-4">
                <div className="space-y-1.5">
                  {cardMember.photoUrl && (
                    <img src={cardMember.photoUrl} alt={cardMember.fullName} referrerPolicy="no-referrer" className="w-14 h-14 rounded-lg object-cover border border-slate-200" />
                  )}
                  <div className="text-base font-bold">{cardMember.fullName}</div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums">{cardMember.membershipNumber}</div>
                  <div className="text-xs text-slate-600">{cardMember.departmentName || 'Congregation Member'}</div>
                  <div className="text-[11px] text-emerald-700 font-medium">{cardMember.membershipStatus}</div>
                </div>
                <QrCodeBlock value={cardMember.qrPayload} size={116} label={`${cardMember.fullName} QR`} />
              </div>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
                <Printer className="w-3.5 h-3.5" />
                Print Card
              </button>
              <button type="button" onClick={() => downloadCardPdf(cardMember)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold">
                <Download className="w-3.5 h-3.5" />
                Download PDF Card
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History Modal */}
      {historyMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Member History">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{historyMember.fullName} · Membership Trail</h3>
              <button type="button" onClick={() => setHistoryMember(null)} aria-label="Close history"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
              {(historyMember.history || []).length === 0 ? (
                <p className="text-slate-500">No department transfers or status changes logged yet.</p>
              ) : (
                historyMember.history.map((h, i) => (
                  <div key={i} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{h.action} · <span className="tabular-nums text-slate-500">{h.date}</span></div>
                    <div className="text-slate-600 dark:text-slate-400 mt-0.5">{h.details} (by {h.actor})</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Preview Modal */}
      {importPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Bulk Import Preview">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Bulk Member Import Preview ({importPreview.length} rows)</h3>
              <button type="button" onClick={() => setImportPreview(null)} aria-label="Close import"><X className="w-4 h-4" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                    <th className="p-2">Name</th>
                    <th className="p-2">Phone</th>
                    <th className="p-2">Community</th>
                    <th className="p-2">Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.map((r, idx) => (
                    <tr key={idx} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="p-2 font-medium">{r.fullName}</td>
                      <td className="p-2 tabular-nums">{r.phone}</td>
                      <td className="p-2">{r.community}</td>
                      <td className="p-2">
                        {r.isDuplicate ? (
                          <span className="text-amber-700 dark:text-amber-400 font-medium">Duplicate (will skip)</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400 font-medium">Ready to import</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setImportPreview(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const res = await onBulkImport(importPreview.filter((x) => !x.isDuplicate));
                  setFeedback(`Imported ${res.imported} members (${res.skippedDuplicates} duplicates skipped).`);
                  setImportPreview(null);
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold"
              >
                Confirm Import ({importPreview.filter((x) => !x.isDuplicate).length} new)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

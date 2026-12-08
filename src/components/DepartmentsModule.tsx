import React, { useMemo, useState } from 'react';
import { Check, ClipboardList, Lock, Plus, Send, Shield, X } from 'lucide-react';
import type {
  Department,
  DepartmentActivity,
  DepartmentReport,
  DepartmentType,
  Member,
  ReferralRecord,
  UserAccount,
} from '../types/church';

interface DepartmentsModuleProps {
  currentUser: UserAccount;
  departments: Department[];
  members: Member[];
  activities: DepartmentActivity[];
  reports: DepartmentReport[];
  referrals: ReferralRecord[];
  onCreateDepartment: (data: Partial<Department>) => Promise<void>;
  onUpdateDepartment: (id: string, data: Partial<Department>) => Promise<void>;
  onCreateActivity: (data: Partial<DepartmentActivity>) => Promise<void>;
  onSubmitReport: (data: Partial<DepartmentReport>) => Promise<void>;
  onReviewReport: (id: string, status: 'approved' | 'correction_requested' | 'rejected', comments: string) => Promise<void>;
}

const DEPT_UI_BLUEPRINTS: Record<DepartmentType, { heading: string; primaryTool: string; privacyNotice?: string; activityTypes: string[] }> = {
  youth: { heading: 'Youth Ministry Hub', primaryTool: 'Youth Programmes & Campus Mentorship', activityTypes: ['Youth Programme', 'Mentorship', 'Bible Quiz', 'Campus Outreach'] },
  children: { heading: "Children's Ministry & Class Care", primaryTool: 'Class Allocation & Authorized Guardian Contacts', privacyNotice: 'Enhanced child privacy controls active: guardian records restricted to authorized leadership.', activityTypes: ['Sunday School Class', 'Teacher Roster', 'Children Event'] },
  choir: { heading: 'Choir & Music Ministry', primaryTool: 'Rehearsal Schedules & Service Performances', activityTypes: ['Choir Rehearsal', 'Service Ministration', 'Voice Part Training'] },
  ushering: { heading: 'Ushering & Protocol Desk', primaryTool: 'Service Duty Roster & Seating Assignments', activityTypes: ['Sunday Duty Roster', 'Midweek Protocol', 'Special Event Seating'] },
  evangelism: { heading: 'Evangelism & Outreach Center', primaryTool: 'Outreach Campaigns, Referrals & Follow-Up', activityTypes: ['Street Outreach', 'New Convert Follow-Up', 'House Fellowship'] },
  women: { heading: "Women's Fellowship Workspace", primaryTool: 'Fellowship Meetings & Sisterhood Activities', activityTypes: ['Fellowship Meeting', 'Visitation', 'Annual Conference Prep'] },
  men: { heading: "Men's Ministry Workspace", primaryTool: 'Brotherhood Meetings & Stewardship', activityTypes: ['Men Breakfast', 'Mentorship', 'Facility Project'] },
  prayer: { heading: 'Intercessory Prayer Watch', primaryTool: 'Prayer Schedules & Confidential Requests', privacyNotice: 'Confidential prayer requests are isolated to Prayer Ministry leadership.', activityTypes: ['Prayer Watch', 'All-Night Prayer', 'Confidential Prayer Care'] },
  welfare: { heading: 'Welfare & Benevolence Desk', primaryTool: 'Authorized Assistance Cases & Visitation', privacyNotice: 'Strict privacy: individual welfare assistance cases are restricted.', activityTypes: ['Assistance Case', 'Hospital Visitation', 'Bereavement Care'] },
  media: { heading: 'Media & Technical Booth', primaryTool: 'Service Schedules, Equipment & Incident Logs', activityTypes: ['Service Tech Roster', 'Equipment Check', 'Technical Incident'] },
  finance: { heading: 'Finance & Stewardship Team', primaryTool: 'Counting Schedule & Treasury Support', activityTypes: ['Counting Duty', 'Audit Prep'] },
  custom: { heading: 'Custom Ministry Workspace', primaryTool: 'Configurable Department Activities & Reports', activityTypes: ['Ministry Meeting', 'Outreach', 'Training'] },
};

export const DepartmentsModule: React.FC<DepartmentsModuleProps> = ({
  currentUser,
  departments,
  members,
  activities,
  reports,
  referrals,
  onCreateDepartment,
  onUpdateDepartment,
  onCreateActivity,
  onSubmitReport,
  onReviewReport,
}) => {
  const isDeptLeaderOnly = currentUser.role === 'DEPARTMENT_LEADER';
  const canReviewReports = currentUser.role === 'PASTOR' || currentUser.role === 'CHURCH_ADMIN';
  const canManageDepts = currentUser.role === 'CHURCH_ADMIN';

  const initialDeptId = isDeptLeaderOnly
    ? currentUser.assignedDepartmentId || departments[0]?.id || ''
    : departments[0]?.id || '';

  const [selectedDeptId, setSelectedDeptId] = useState(initialDeptId);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newDeptForm, setNewDeptForm] = useState({
    name: '',
    type: 'custom' as DepartmentType,
    description: '',
    meetingSchedule: '',
    leaderMemberId: '',
    restrictedPrivacy: false,
  });

  const [activityForm, setActivityForm] = useState({
    title: '',
    activityType: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
    privacyLevel: 'department' as 'department' | 'restricted',
  });

  const [reportForm, setReportForm] = useState({
    periodType: 'Monthly' as DepartmentReport['periodType'],
    periodLabel: 'December 2026',
    summary: '',
    attendanceCount: '0',
    activitiesCompleted: '',
    challenges: '',
    needs: '',
  });

  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === selectedDeptId) || departments[0],
    [departments, selectedDeptId]
  );

  const blueprint = selectedDept ? DEPT_UI_BLUEPRINTS[selectedDept.type] || DEPT_UI_BLUEPRINTS.custom : DEPT_UI_BLUEPRINTS.custom;
  const deptMembers = useMemo(
    () => (selectedDept ? members.filter((m) => m.departmentId === selectedDept.id && m.membershipStatus !== 'Archived') : []),
    [members, selectedDept]
  );
  const deptActivities = useMemo(
    () => (selectedDept ? activities.filter((a) => a.departmentId === selectedDept.id) : []),
    [activities, selectedDept]
  );
  const deptReports = useMemo(
    () => (isDeptLeaderOnly && selectedDept ? reports.filter((r) => r.departmentId === selectedDept.id) : reports),
    [reports, isDeptLeaderOnly, selectedDept]
  );

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    const leader = members.find((m) => m.id === newDeptForm.leaderMemberId);
    await onCreateDepartment({
      name: newDeptForm.name,
      type: newDeptForm.type,
      description: newDeptForm.description,
      meetingSchedule: newDeptForm.meetingSchedule,
      leaderMemberId: leader?.id || '',
      leaderName: leader?.fullName || '',
      permissions: {
        canRecordAttendance: true,
        canPublishAnnouncements: true,
        canSubmitReports: true,
        restrictedPrivacy: newDeptForm.restrictedPrivacy,
      },
    });
    setFeedback(`Created department "${newDeptForm.name}" with tailored dashboard.`);
    setShowCreateModal(false);
    setNewDeptForm({ name: '', type: 'custom', description: '', meetingSchedule: '', leaderMemberId: '', restrictedPrivacy: false });
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDept) return;
    await onCreateActivity({
      departmentId: selectedDept.id,
      title: activityForm.title,
      activityType: activityForm.activityType || blueprint.activityTypes[0],
      date: activityForm.date,
      notes: activityForm.notes,
      privacyLevel: blueprint.privacyNotice ? 'restricted' : activityForm.privacyLevel,
    });
    setFeedback(`Logged ${selectedDept.name} activity: ${activityForm.title}.`);
    setActivityForm({ ...activityForm, title: '', notes: '' });
  };

  const handleSubmitDeptReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDept) return;
    await onSubmitReport({
      departmentId: selectedDept.id,
      periodType: reportForm.periodType,
      periodLabel: reportForm.periodLabel,
      summary: reportForm.summary,
      attendanceCount: Number(reportForm.attendanceCount || 0),
      activitiesCompleted: reportForm.activitiesCompleted,
      challenges: reportForm.challenges,
      needs: reportForm.needs,
    });
    setFeedback(`Submitted ${reportForm.periodType} report for ${selectedDept.name} to Pastor for review.`);
    setReportForm({ ...reportForm, summary: '', activitiesCompleted: '', challenges: '', needs: '' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isDeptLeaderOnly && selectedDept ? `${selectedDept.name} · ${blueprint.heading}` : 'Departments, Ministries & Central Reporting'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Role-tailored departmental workspaces connected to the Pastor's central leadership report review.
          </p>
        </div>
        {canManageDepts && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Department
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {!isDeptLeaderOnly && (
        <div className="flex flex-wrap gap-2">
          {departments.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setSelectedDeptId(d.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${selectedDept?.id === d.id ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-transparent' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-amber-500'}`}
            >
              {d.name}
            </button>
          ))}
        </div>
      )}

      {selectedDept && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Tailored Department Workspace */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-amber-700 dark:text-amber-400">{blueprint.primaryTool}</div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">{selectedDept.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Leader: {selectedDept.leaderName || 'Unassigned'} · Schedule: {selectedDept.meetingSchedule || 'TBD'} · {deptMembers.length} members
                  </p>
                </div>
                {canManageDepts && (
                  <select
                    aria-label="Assign department leader"
                    value={selectedDept.leaderMemberId || ''}
                    onChange={(e) => {
                      const m = members.find((x) => x.id === e.target.value);
                      onUpdateDepartment(selectedDept.id, { leaderMemberId: m?.id || '', leaderName: m?.fullName || '' });
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Assign Leader...</option>
                    {members.filter((m) => m.membershipStatus === 'Active').map((m) => (
                      <option key={m.id} value={m.id}>{m.fullName}</option>
                    ))}
                  </select>
                )}
              </div>

              {blueprint.privacyNotice && (
                <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{blueprint.privacyNotice}</span>
                </div>
              )}

              {selectedDept.type === 'evangelism' && (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs">
                  <span className="font-semibold">Invitation Referral Growth:</span> {referrals.length} total referrals tracked · {referrals.filter((r) => r.approvalStatus === 'approved').length} joined congregation.
                </div>
              )}

              {/* Log Department Activity */}
              <form onSubmit={handleLogActivity} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Record {selectedDept.name} Activity / Schedule</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input required value={activityForm.title} onChange={(e) => setActivityForm({ ...activityForm, title: e.target.value })} placeholder="Activity / Rehearsal / Case title" className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                  <input type="date" required value={activityForm.date} onChange={(e) => setActivityForm({ ...activityForm, date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select value={activityForm.activityType || blueprint.activityTypes[0]} onChange={(e) => setActivityForm({ ...activityForm, activityType: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    {blueprint.activityTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <input value={activityForm.notes} onChange={(e) => setActivityForm({ ...activityForm, notes: e.target.value })} placeholder="Details, assignments, or notes" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold">
                  Save Activity
                </button>
              </form>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold">Recent Activities ({deptActivities.length})</div>
                {deptActivities.length === 0 ? (
                  <p className="text-xs text-slate-500">No activities logged yet for this department.</p>
                ) : (
                  deptActivities.slice(0, 6).map((a) => (
                    <div key={a.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs flex justify-between gap-2">
                      <div>
                        <div className="font-semibold">{a.title} <span className="font-normal text-slate-500">· {a.activityType}</span></div>
                        <div className="text-slate-500">{a.notes}</div>
                      </div>
                      <span className="tabular-nums text-slate-500 shrink-0">{a.date}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Department Members */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <h4 className="text-xs font-bold">Assigned Members ({deptMembers.length})</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {deptMembers.map((m) => (
                  <div key={m.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between">
                    <span className="font-medium">{m.fullName}</span>
                    <span className="tabular-nums text-slate-500">{m.phone}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Submit Report & Central Pastoral Review */}
          <div className="lg:col-span-5 space-y-4">
            <form onSubmit={handleSubmitDeptReport} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Send className="w-4 h-4 text-amber-600" />
                Submit Report to Pastor ({selectedDept.name})
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Period</label>
                  <select value={reportForm.periodType} onChange={(e) => setReportForm({ ...reportForm, periodType: e.target.value as any })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="Weekly">Weekly</option>
                    <option value="Monthly">Monthly</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Annually">Annually</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Period Label *</label>
                  <input required value={reportForm.periodLabel} onChange={(e) => setReportForm({ ...reportForm, periodLabel: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Attendance Count</label>
                <input type="number" min="0" value={reportForm.attendanceCount} onChange={(e) => setReportForm({ ...reportForm, attendanceCount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Executive Summary *</label>
                <textarea required rows={2} value={reportForm.summary} onChange={(e) => setReportForm({ ...reportForm, summary: e.target.value })} placeholder="Key departmental highlights..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Challenges / Support Needed</label>
                <input value={reportForm.needs} onChange={(e) => setReportForm({ ...reportForm, needs: e.target.value })} placeholder="Equipment, budget, or pastoral support" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <button type="submit" className="w-full py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                Submit Report to Pastor
              </button>
            </form>

            {/* Central Leadership Report Queue */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2 font-bold text-sm">
                <ClipboardList className="w-4 h-4 text-amber-600" />
                Central Leadership Report Queue ({deptReports.length})
              </div>
              <div className="space-y-3 max-h-96 overflow-y-auto text-xs">
                {deptReports.map((r) => (
                  <div key={r.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">{r.departmentName} · {r.periodType}</span>
                      <span className={r.status === 'approved' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : r.status === 'rejected' ? 'text-red-600 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                        {r.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-slate-500">{r.periodLabel} · Attendance: <span className="tabular-nums">{r.attendanceCount}</span> · By {r.submittedByName}</div>
                    <p className="text-slate-700 dark:text-slate-300">{r.summary}</p>
                    {r.reviewerComments && <p className="text-slate-500 italic">Pastor Note: {r.reviewerComments}</p>}

                    {canReviewReports && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <input
                          value={reviewComments[r.id] || ''}
                          onChange={(e) => setReviewComments({ ...reviewComments, [r.id]: e.target.value })}
                          placeholder="Pastoral review comments..."
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={() => onReviewReport(r.id, 'approved', reviewComments[r.id] || 'Approved')} className="px-2.5 py-1 rounded bg-emerald-700 text-white font-medium">
                            Approve
                          </button>
                          <button type="button" onClick={() => onReviewReport(r.id, 'correction_requested', reviewComments[r.id] || 'Please update details')} className="px-2.5 py-1 rounded border border-amber-500 text-amber-700 dark:text-amber-400 font-medium">
                            Request Correction
                          </button>
                          <button type="button" onClick={() => onReviewReport(r.id, 'rejected', reviewComments[r.id] || 'Returned')} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700">
                            Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Custom Department Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Create Department">
          <form onSubmit={handleCreateDept} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Create Department / Ministry</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-medium mb-1">Department Name *</label>
              <input required value={newDeptForm.name} onChange={(e) => setNewDeptForm({ ...newDeptForm, name: e.target.value })} placeholder="e.g. Hospitality & Sanctuary Care" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium mb-1">Dashboard Template Type</label>
              <select value={newDeptForm.type} onChange={(e) => setNewDeptForm({ ...newDeptForm, type: e.target.value as DepartmentType })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="custom">Custom Configurable Dashboard</option>
                <option value="youth">Youth Ministry</option>
                <option value="children">Children's Ministry</option>
                <option value="choir">Choir / Music</option>
                <option value="ushering">Ushering</option>
                <option value="evangelism">Evangelism</option>
                <option value="women">Women's Ministry</option>
                <option value="men">Men's Ministry</option>
                <option value="prayer">Prayer Ministry</option>
                <option value="welfare">Welfare</option>
                <option value="media">Media & Technical</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Assign Department Leader</label>
              <select value={newDeptForm.leaderMemberId} onChange={(e) => setNewDeptForm({ ...newDeptForm, leaderMemberId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="">Select later...</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.fullName}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Meeting Schedule</label>
              <input value={newDeptForm.meetingSchedule} onChange={(e) => setNewDeptForm({ ...newDeptForm, meetingSchedule: e.target.value })} placeholder="e.g. Saturdays 5:00 PM" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={newDeptForm.restrictedPrivacy} onChange={(e) => setNewDeptForm({ ...newDeptForm, restrictedPrivacy: e.target.checked })} />
              <Shield className="w-3.5 h-3.5 text-amber-600" />
              Enable restricted privacy controls
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg border border-slate-300">Cancel</button>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                <Check className="w-3.5 h-3.5" />
                Create Department
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

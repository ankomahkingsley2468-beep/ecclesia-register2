import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  Wrench,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type {
  Department,
  DepartmentMembershipRecord,
  LeadershipAppointment,
  LeadershipPosition,
  Member,
  UserAccount,
  WorkspaceTemplate,
  WorkspaceToolKey,
} from '../types/church';

const ALL_TOOL_OPTIONS: { key: WorkspaceToolKey; label: string }[] = [
  { key: 'notes', label: 'Digital Notepad' },
  { key: 'minutes', label: 'Meeting Minutes' },
  { key: 'reports', label: 'Department Reports' },
  { key: 'documents', label: 'Document Records' },
  { key: 'budgets', label: 'Department Budgets' },
  { key: 'finance_summary', label: 'Financial Summary' },
  { key: 'events', label: 'Events & Programmes' },
  { key: 'volunteers', label: 'Volunteer Scheduling' },
  { key: 'attendance', label: 'Attendance Register' },
  { key: 'tasks', label: 'Assigned Tasks' },
  { key: 'directory', label: 'Member Directory' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'prayer', label: 'Prayer Coordination' },
  { key: 'sermons', label: 'Sermons & Media' },
];

const ALL_PERM_OPTIONS: { key: string; label: string }[] = [
  { key: 'dept.notes.manage', label: 'Manage Dept Notes' },
  { key: 'dept.minutes.manage', label: 'Manage Meeting Minutes' },
  { key: 'dept.reports.draft', label: 'Prepare Dept Reports' },
  { key: 'dept.finance.view', label: 'View Dept Finance Summary' },
  { key: 'dept.budgets.manage', label: 'Manage Dept Budgets' },
  { key: 'dept.events.manage', label: 'Create Dept Events' },
  { key: 'dept.events.view', label: 'View Dept Events' },
  { key: 'dept.attendance.record', label: 'Record Dept Attendance' },
  { key: 'dept.tasks.manage', label: 'Manage Dept Tasks' },
  { key: 'dept.members.view', label: 'View Dept Directory' },
  { key: 'dept.announcements.manage', label: 'Publish Dept Notices' },
  { key: 'dept.prayer.coordinate', label: 'Coordinate Prayer' },
  { key: 'dept.sermons.manage', label: 'Manage Media/Sermons' },
];

interface LeadershipBuilderModuleProps {
  currentUser: UserAccount;
  departments: Department[];
  members: Member[];
  onRefreshWorkspace?: () => Promise<void>;
}

export const LeadershipBuilderModule: React.FC<LeadershipBuilderModuleProps> = ({
  currentUser,
  departments,
  members,
  onRefreshWorkspace,
}) => {
  const isAdmin = ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(currentUser.role);
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    currentUser.assignedDepartmentId || departments[0]?.id || ''
  );
  const [templates, setTemplates] = useState<WorkspaceTemplate[]>([]);
  const [positions, setPositions] = useState<LeadershipPosition[]>([]);
  const [appointments, setAppointments] = useState<LeadershipAppointment[]>([]);
  const [memberships, setMemberships] = useState<DepartmentMembershipRecord[]>([]);
  const [delegatablePerms, setDelegatablePerms] = useState<string[] | null>(null);
  const [delegatableTools, setDelegatableTools] = useState<string[] | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Position form
  const [posTitle, setPosTitle] = useState('');
  const [posDesc, setPosDesc] = useState('');
  const [posResp, setPosResp] = useState('');
  const [posTemplateId, setPosTemplateId] = useState('tpl_secretary');
  const [selectedTools, setSelectedTools] = useState<WorkspaceToolKey[]>(['notes', 'minutes', 'reports', 'documents']);
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['dept.notes.manage', 'dept.minutes.manage', 'dept.reports.draft']);

  // Appointment form
  const [aptPositionId, setAptPositionId] = useState('');
  const [aptMemberId, setAptMemberId] = useState('');
  const [aptEndsAt, setAptEndsAt] = useState('');
  const [aptNotes, setAptNotes] = useState('');

  // Department head & membership forms
  const [headMemberId, setHeadMemberId] = useState('');
  const [addMemberId, setAddMemberId] = useState('');

  const loadData = useCallback(async () => {
    try {
      const qs = selectedDeptId ? `?departmentId=${encodeURIComponent(selectedDeptId)}` : '';
      const res = await apiRequest<{
        templates: WorkspaceTemplate[];
        delegatablePermissions?: string[];
        delegatableTools?: string[];
        positions: LeadershipPosition[];
        appointments: LeadershipAppointment[];
        memberships: DepartmentMembershipRecord[];
      }>(`/api/leadership/overview${qs}`);
      setTemplates(res.templates || []);
      setPositions(res.positions || []);
      setAppointments(res.appointments || []);
      setMemberships(res.memberships || []);
      if (Array.isArray(res.delegatablePermissions)) setDelegatablePerms(res.delegatablePermissions);
      if (Array.isArray(res.delegatableTools)) setDelegatableTools(res.delegatableTools);
    } catch (err: any) {
      setError(err?.message || 'Could not load leadership structure.');
    }
  }, [selectedDeptId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canDelegateTool = (key: string) =>
    isAdmin || delegatableTools === null || delegatableTools.includes(key);
  const canDelegatePerm = (key: string) =>
    isAdmin || delegatablePerms === null || delegatablePerms.includes(key);

  const applyTemplate = (tplId: string) => {
    setPosTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (tpl) {
      setSelectedTools((tpl.defaultTools as WorkspaceToolKey[]).filter((t) => canDelegateTool(t)));
      setSelectedPerms(tpl.defaultPermissions.filter((p) => canDelegatePerm(p)));
    }
  };

  const toggleTool = (key: WorkspaceToolKey) => {
    if (!canDelegateTool(key)) return;
    setSelectedTools((prev) => (prev.includes(key) ? prev.filter((t) => t !== key) : [...prev, key]));
  };

  const togglePerm = (key: string) => {
    if (!canDelegatePerm(key)) return;
    setSelectedPerms((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  };

  const handleCreatePosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeptId || !posTitle.trim()) return;
    setError('');
    setFeedback('');
    try {
      await apiRequest('/api/leadership/positions', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: selectedDeptId,
          title: posTitle.trim(),
          description: posDesc.trim(),
          responsibilities: posResp.trim(),
          workspaceTemplateId: posTemplateId,
          enabledTools: selectedTools,
          permissions: selectedPerms,
          isCustom: true,
        }),
      });
      setPosTitle('');
      setPosDesc('');
      setPosResp('');
      setFeedback('Leadership position created dynamically with configured workspace tools.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not create position.');
    }
  };

  const handleAppoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeptId || !aptPositionId || !aptMemberId) return;
    setError('');
    setFeedback('');
    try {
      await apiRequest('/api/leadership/appointments', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: selectedDeptId,
          positionId: aptPositionId,
          memberId: aptMemberId,
          endsAt: aptEndsAt,
          notes: aptNotes,
        }),
      });
      setAptMemberId('');
      setAptEndsAt('');
      setAptNotes('');
      setFeedback('Member appointed! Their authorized workspace is now active automatically.');
      await loadData();
      if (onRefreshWorkspace) await onRefreshWorkspace();
    } catch (err: any) {
      setError(err?.message || 'Could not complete appointment.');
    }
  };

  const handleRevoke = async (id: string) => {
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/leadership/appointments/${id}/revoke`, { method: 'PATCH' });
      setFeedback('Appointment revoked. Workspace access removed immediately; audit history retained.');
      await loadData();
      if (onRefreshWorkspace) await onRefreshWorkspace();
    } catch (err: any) {
      setError(err?.message || 'Could not revoke appointment.');
    }
  };

  const handleDeletePosition = async (id: string) => {
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/leadership/positions/${id}`, { method: 'DELETE' });
      setFeedback('Position removed.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not remove position.');
    }
  };

  const handleAppointDeptHead = async () => {
    if (!selectedDeptId || !headMemberId) return;
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/departments/${selectedDeptId}/leader`, {
        method: 'POST',
        body: JSON.stringify({ memberId: headMemberId }),
      });
      setHeadMemberId('');
      setFeedback('Department Leader appointed and leadership dashboard activated.');
      await loadData();
      if (onRefreshWorkspace) await onRefreshWorkspace();
    } catch (err: any) {
      setError(err?.message || 'Could not appoint department leader.');
    }
  };

  const handleAddMembership = async () => {
    if (!selectedDeptId || !addMemberId) return;
    setError('');
    setFeedback('');
    try {
      await apiRequest(`/api/departments/${selectedDeptId}/memberships`, {
        method: 'POST',
        body: JSON.stringify({ memberId: addMemberId, roleLabel: 'Member' }),
      });
      setAddMemberId('');
      setFeedback('Member added to department without duplicating their central profile.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not add member to department.');
    }
  };

  const activeDept = departments.find((d) => d.id === selectedDeptId);
  const deptMemberships = memberships.filter((m) => m.departmentId === selectedDeptId);
  const activeMembers = members.filter((m) => m.membershipStatus === 'Active');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Shield className="w-5 h-5 text-amber-600" />
            Leadership Management & Dynamic Workspaces
          </h2>
          <p className="text-xs text-slate-500">
            Create standard or custom departmental roles, assign workspace templates and tools, and appoint registered members with department-scoped permissions.
          </p>
        </div>
        <select
          value={selectedDeptId}
          onChange={(e) => setSelectedDeptId(e.target.value)}
          aria-label="Select department"
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2" role="status">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300" role="alert">
          {error}
        </div>
      )}

      {/* Central Dept Head & Membership Bar */}
      {activeDept && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {isAdmin && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <div className="font-bold">Department Head: {activeDept.leaderName || 'Unassigned'}</div>
              <div className="flex gap-2">
                <select value={headMemberId} onChange={(e) => setHeadMemberId(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">Select member as Department Leader...</option>
                  {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.fullName} ({m.membershipNumber})</option>)}
                </select>
                <button type="button" onClick={handleAppointDeptHead} disabled={!headMemberId} className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold disabled:opacity-40">
                  Appoint Head
                </button>
              </div>
            </div>
          )}

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="font-bold flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-600" />
              Department Roster ({deptMemberships.length} linked members)
            </div>
            <div className="flex gap-2">
              <select value={addMemberId} onChange={(e) => setAddMemberId(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="">Add registered member to {activeDept.name}...</option>
                {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.fullName} ({m.membershipNumber})</option>)}
              </select>
              <button type="button" onClick={handleAddMembership} disabled={!addMemberId} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40">
                Link Member
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Leadership Position */}
        <form onSubmit={handleCreatePosition} className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs h-fit">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Wrench className="w-4 h-4 text-amber-600" />
            1. Create Leadership Position
          </h3>
          <input
            required
            value={posTitle}
            onChange={(e) => setPosTitle(e.target.value)}
            placeholder="Position Title (e.g., Secretary, Financial Secretary, Media Coordinator) *"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
          <input
            value={posDesc}
            onChange={(e) => setPosDesc(e.target.value)}
            placeholder="Short description"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
          <textarea
            rows={2}
            value={posResp}
            onChange={(e) => setPosResp(e.target.value)}
            placeholder="Key responsibilities..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5"
          />
          <div>
            <label className="block font-semibold mb-1">Workspace Template</label>
            <select value={posTemplateId} onChange={(e) => applyTemplate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="">Custom (pick tools manually)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </div>
          {!isAdmin && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-900 dark:text-amber-200">
              Delegation ceiling active: you can only assign tools and permissions within your own department authority. Financial governance permissions require church admin or pastor approval.
            </div>
          )}
          <div>
            <div className="font-semibold mb-1.5">Enabled Workspace Tools ({selectedTools.length})</div>
            <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800">
              {ALL_TOOL_OPTIONS.map((opt) => {
                const allowed = canDelegateTool(opt.key);
                return (
                  <label
                    key={opt.key}
                    className={`inline-flex items-center gap-1.5 text-[11px] ${allowed ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'}`}
                    title={allowed ? opt.label : 'Exceeds your delegation authority'}
                  >
                    <input
                      type="checkbox"
                      disabled={!allowed}
                      checked={allowed && selectedTools.includes(opt.key)}
                      onChange={() => toggleTool(opt.key)}
                    />
                    <span>{opt.label}{!allowed ? ' (Admin)' : ''}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div>
            <div className="font-semibold mb-1.5">Department-Scoped Permissions ({selectedPerms.length})</div>
            <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-800">
              {ALL_PERM_OPTIONS.map((opt) => {
                const allowed = canDelegatePerm(opt.key);
                return (
                  <label
                    key={opt.key}
                    className={`inline-flex items-center gap-1.5 text-[11px] ${allowed ? 'cursor-pointer' : 'opacity-45 cursor-not-allowed'}`}
                    title={allowed ? opt.label : 'Exceeds your delegation authority'}
                  >
                    <input
                      type="checkbox"
                      disabled={!allowed}
                      checked={allowed && selectedPerms.includes(opt.key)}
                      onChange={() => togglePerm(opt.key)}
                    />
                    <span>{opt.label}{!allowed ? ' (Admin)' : ''}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-bold">
            <Plus className="w-4 h-4" /> Save Position Configuration
          </button>
        </form>

        <div className="lg:col-span-7 space-y-6">
          {/* Appoint Member */}
          <form onSubmit={handleAppoint} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-emerald-600" />
              2. Appoint Registered Member to Position
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select required value={aptPositionId} onChange={(e) => setAptPositionId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="">Select position...</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>{p.title} ({p.enabledTools.length} tools)</option>
                ))}
              </select>
              <select required value={aptMemberId} onChange={(e) => setAptMemberId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                <option value="">Select member...</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName} ({m.membershipNumber})</option>
                ))}
              </select>
              <input type="date" value={aptEndsAt} onChange={(e) => setAptEndsAt(e.target.value)} placeholder="Optional end date" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <input value={aptNotes} onChange={(e) => setAptNotes(e.target.value)} placeholder="Appointment note (optional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
            </div>
            <button type="submit" disabled={!aptPositionId || !aptMemberId} className="px-5 py-2 rounded-lg bg-emerald-700 text-white font-semibold disabled:opacity-40">
              Activate Appointment & Grant Workspace
            </button>
          </form>

          {/* Positions List */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Configured Positions ({positions.length})</h3>
            {positions.length === 0 ? (
              <p className="text-slate-500">No positions created for this department yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {positions.map((p) => (
                  <div key={p.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900 dark:text-slate-100">{p.title}</div>
                      {p.description && <div className="text-slate-600 dark:text-slate-400">{p.description}</div>}
                      <div className="flex flex-wrap gap-1">
                        {p.enabledTools.map((t) => (
                          <span key={t} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">{t}</span>
                        ))}
                      </div>
                    </div>
                    <button type="button" onClick={() => handleDeletePosition(p.id)} aria-label={`Delete ${p.title}`} className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Appointments List */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Leadership Appointments & Audit History ({appointments.length})</h3>
            {appointments.length === 0 ? (
              <p className="text-slate-500">No leadership appointments recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {appointments.map((a) => (
                  <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold">
                        {a.memberName} · <span className="text-amber-700 dark:text-amber-400">{a.positionTitle}</span>
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        {a.departmentName} · Status: <strong>{a.status}</strong> · From {a.startsAt}{a.endsAt ? ` to ${a.endsAt}` : ''}
                      </div>
                    </div>
                    {a.status === 'active' && (
                      <button type="button" onClick={() => handleRevoke(a.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 text-red-700 font-semibold">
                        <UserMinus className="w-3 h-3" /> Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

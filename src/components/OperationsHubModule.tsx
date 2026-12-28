import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckSquare,
  FileText,
  Home,
  Package,
  Plus,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type {
  Church,
  ChurchAsset,
  ChurchBranch,
  ChurchTask,
  Department,
  DepartmentBudget,
  Household,
  Member,
  MemberDocument,
  UserAccount,
  VisitorRecord,
} from '../types/church';

type OpsTab = 'households' | 'visitors' | 'tasks' | 'budgets' | 'assets' | 'branches' | 'documents';

interface OperationsHubModuleProps {
  currentUser: UserAccount;
  church: Church | null;
  departments: Department[];
  members: Member[];
}

export const OperationsHubModule: React.FC<OperationsHubModuleProps> = ({
  currentUser,
  church,
  departments,
  members,
}) => {
  const isLeadership = ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(currentUser.role);
  const canFinance = isLeadership || ['FINANCE_OFFICER', 'DEPARTMENT_TREASURER'].includes(currentUser.role);
  const canSecretarial = isLeadership || currentUser.role === 'SECRETARY';
  const canAssignTasks =
    isLeadership ||
    ['SECRETARY', 'DEPARTMENT_LEADER', 'DEPARTMENT_ORGANIZER', 'DEPARTMENT_ASSISTANT'].includes(currentUser.role);

  const [tab, setTab] = useState<OpsTab>('households');
  const [branches, setBranches] = useState<ChurchBranch[]>([]);
  const [tasks, setTasks] = useState<ChurchTask[]>([]);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [visitors, setVisitors] = useState<VisitorRecord[]>([]);
  const [budgets, setBudgets] = useState<DepartmentBudget[]>([]);
  const [assets, setAssets] = useState<ChurchAsset[]>([]);
  const [memberDocuments, setMemberDocuments] = useState<MemberDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Form states
  const [hhForm, setHhForm] = useState({ familyName: '', address: '', phone: '', notes: '' });
  const [hhLink, setHhLink] = useState({ householdId: '', memberId: '', relationship: 'Spouse' });
  const [visForm, setVisForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    visitDate: new Date().toISOString().slice(0, 10),
    invitedBy: '',
    followUpOwner: '',
    notes: '',
  });
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    departmentId: '',
    assignedMemberId: '',
    dueDate: new Date().toISOString().slice(0, 10),
    priority: 'normal',
  });
  const [budgetForm, setBudgetForm] = useState({
    departmentId: '',
    fiscalPeriod: `${new Date().getFullYear()}`,
    category: '',
    allocatedAmount: '',
    spentAmount: '0',
    notes: '',
  });
  const [assetForm, setAssetForm] = useState({
    name: '',
    assetTag: '',
    category: 'Equipment',
    location: '',
    condition: 'Good',
    quantity: '1',
    estimatedValue: '',
    notes: '',
  });
  const [branchForm, setBranchForm] = useState({ name: '', code: '', location: '', pastorName: '', phone: '' });
  const [docForm, setDocForm] = useState({ memberId: '', title: '', docType: 'Certificate', fileRef: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        branches: ChurchBranch[];
        tasks: ChurchTask[];
        households: Household[];
        visitors: VisitorRecord[];
        budgets: DepartmentBudget[];
        assets: ChurchAsset[];
        memberDocuments: MemberDocument[];
      }>('/api/operations/overview');
      setBranches(res.branches || []);
      setTasks(res.tasks || []);
      setHouseholds(res.households || []);
      setVisitors(res.visitors || []);
      setBudgets(res.budgets || []);
      setAssets(res.assets || []);
      setMemberDocuments(res.memberDocuments || []);
    } catch (err: any) {
      setError(err?.message || 'Could not load operations data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showSuccess = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const tabs: { id: OpsTab; label: string; icon: any; count: number; show?: boolean }[] = [
    { id: 'households', label: 'Households', icon: Home, count: households.length, show: true },
    { id: 'visitors', label: 'Visitors', icon: UserPlus, count: visitors.length, show: true },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: tasks.length, show: true },
    { id: 'budgets', label: 'Budgets', icon: Wallet, count: budgets.length, show: canFinance },
    { id: 'assets', label: 'Assets', icon: Package, count: assets.length, show: true },
    { id: 'branches', label: 'Branches', icon: Building2, count: branches.length, show: true },
    { id: 'documents', label: 'Member Docs', icon: FileText, count: memberDocuments.length, show: true },
  ];

  const currency = church?.currency || 'GHS';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Church Operations Hub</h2>
          <p className="text-xs text-slate-500">
            Manage households, visitor follow-up, assigned tasks, budgets, assets, branches, and member records.
          </p>
        </div>
        {feedback && (
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {feedback}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.filter((t) => t.show !== false).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-amber-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
              <span className="ml-0.5 text-[10px] opacity-75 tabular-nums">({t.count})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">Loading operations records...</div>
      ) : (
        <>
          {/* HOUSEHOLDS */}
          {tab === 'households' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {canSecretarial && (
                <div className="lg:col-span-4 space-y-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setError('');
                      try {
                        await apiRequest('/api/operations/households', {
                          method: 'POST',
                          body: JSON.stringify(hhForm),
                        });
                        setHhForm({ familyName: '', address: '', phone: '', notes: '' });
                        showSuccess('Household created.');
                        await loadData();
                      } catch (err: any) {
                        setError(err?.message || 'Failed to create household.');
                      }
                    }}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> New Household</h3>
                    <input required placeholder="Family Name *" value={hhForm.familyName} onChange={(e) => setHhForm({ ...hhForm, familyName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                    <input placeholder="Address / Landmark" value={hhForm.address} onChange={(e) => setHhForm({ ...hhForm, address: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                    <input placeholder="Contact Phone" value={hhForm.phone} onChange={(e) => setHhForm({ ...hhForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                    <textarea rows={2} placeholder="Notes" value={hhForm.notes} onChange={(e) => setHhForm({ ...hhForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                    <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Add Household</button>
                  </form>

                  {households.length > 0 && members.length > 0 && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!hhLink.householdId || !hhLink.memberId) return;
                        setError('');
                        try {
                          await apiRequest(`/api/operations/households/${hhLink.householdId}/members`, {
                            method: 'POST',
                            body: JSON.stringify({ memberId: hhLink.memberId, relationship: hhLink.relationship }),
                          });
                          setHhLink({ householdId: '', memberId: '', relationship: 'Spouse' });
                          showSuccess('Member linked to household.');
                          await loadData();
                        } catch (err: any) {
                          setError(err?.message || 'Failed to link member.');
                        }
                      }}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                    >
                      <h3 className="text-sm font-bold">Link Member to Family</h3>
                      <select required value={hhLink.householdId} onChange={(e) => setHhLink({ ...hhLink, householdId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                        <option value="">Select Household...</option>
                        {households.map((h) => <option key={h.id} value={h.id}>{h.familyName}</option>)}
                      </select>
                      <select required value={hhLink.memberId} onChange={(e) => setHhLink({ ...hhLink, memberId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                        <option value="">Select Member...</option>
                        {members.map((m) => <option key={m.id} value={m.id}>{m.fullName} ({m.membershipNumber})</option>)}
                      </select>
                      <input placeholder="Relationship (Head, Spouse, Child)" value={hhLink.relationship} onChange={(e) => setHhLink({ ...hhLink, relationship: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                      <button type="submit" className="w-full py-2 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold">Link Member</button>
                    </form>
                  )}
                </div>
              )}

              <div className={canSecretarial ? 'lg:col-span-8 space-y-3' : 'lg:col-span-12 space-y-3'}>
                {households.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                    No households recorded yet.
                  </div>
                ) : households.map((h) => (
                  <div key={h.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold">{h.familyName}</h4>
                      <span className="text-[11px] text-slate-500">{h.phone || 'No phone'} · {h.address || 'No address'}</span>
                    </div>
                    {h.notes && <p className="text-xs text-slate-500">{h.notes}</p>}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(h.members || []).length === 0 ? (
                        <span className="text-[11px] text-slate-400">No members linked yet</span>
                      ) : (h.members || []).map((hm) => (
                        <span key={hm.id} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px]">
                          <strong>{hm.memberName}</strong> · {hm.relationship}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* VISITORS */}
          {tab === 'visitors' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError('');
                  try {
                    await apiRequest('/api/operations/visitors', { method: 'POST', body: JSON.stringify(visForm) });
                    setVisForm({ fullName: '', phone: '', email: '', visitDate: new Date().toISOString().slice(0, 10), invitedBy: '', followUpOwner: '', notes: '' });
                    showSuccess('Visitor logged.');
                    await loadData();
                  } catch (err: any) {
                    setError(err?.message || 'Failed to add visitor.');
                  }
                }}
                className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit"
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> Record First-Time Visitor</h3>
                <input required placeholder="Full Name *" value={visForm.fullName} onChange={(e) => setVisForm({ ...visForm, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <input placeholder="Phone" value={visForm.phone} onChange={(e) => setVisForm({ ...visForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <input type="email" placeholder="Email (optional)" value={visForm.email} onChange={(e) => setVisForm({ ...visForm, email: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <input type="date" value={visForm.visitDate} onChange={(e) => setVisForm({ ...visForm, visitDate: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <input placeholder="Invited By" value={visForm.invitedBy} onChange={(e) => setVisForm({ ...visForm, invitedBy: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <input placeholder="Follow-Up Owner" value={visForm.followUpOwner} onChange={(e) => setVisForm({ ...visForm, followUpOwner: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <textarea rows={2} placeholder="Prayer or follow-up notes" value={visForm.notes} onChange={(e) => setVisForm({ ...visForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Save Visitor</button>
              </form>

              <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Visitor</th>
                      <th className="p-3">Visit Date</th>
                      <th className="p-3">Owner</th>
                      <th className="p-3">Follow-Up Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {visitors.length === 0 ? (
                      <tr><td colSpan={4} className="p-6 text-center text-slate-500">No visitors logged yet.</td></tr>
                    ) : visitors.map((v) => (
                      <tr key={v.id}>
                        <td className="p-3">
                          <div className="font-bold">{v.fullName}</div>
                          <div className="text-[11px] text-slate-500">{v.phone || v.email || '—'}</div>
                        </td>
                        <td className="p-3 tabular-nums">{v.visitDate}</td>
                        <td className="p-3">{v.followUpOwner || v.invitedBy || 'Unassigned'}</td>
                        <td className="p-3">
                          <select
                            value={v.followUpStatus}
                            onChange={async (e) => {
                              try {
                                await apiRequest(`/api/operations/visitors/${v.id}/status`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ followUpStatus: e.target.value }),
                                });
                                showSuccess('Visitor status updated.');
                                await loadData();
                              } catch (err: any) {
                                setError(err?.message || 'Failed to update status.');
                              }
                            }}
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            <option value="new">New</option>
                            <option value="contacted">Contacted</option>
                            <option value="returning">Returning</option>
                            <option value="integrated">Integrated</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TASKS */}
          {tab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {canAssignTasks && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    try {
                      await apiRequest('/api/operations/tasks', { method: 'POST', body: JSON.stringify(taskForm) });
                      setTaskForm({ title: '', description: '', departmentId: '', assignedMemberId: '', dueDate: new Date().toISOString().slice(0, 10), priority: 'normal' });
                      showSuccess('Task assigned.');
                      await loadData();
                    } catch (err: any) {
                      setError(err?.message || 'Failed to create task.');
                    }
                  }}
                  className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit"
                >
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> Assign Task</h3>
                  <input required placeholder="Task Title *" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <textarea rows={2} placeholder="Details" value={taskForm.description} onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <select value={taskForm.departmentId} onChange={(e) => setTaskForm({ ...taskForm, departmentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                    <option value="">General Church</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <select value={taskForm.assignedMemberId} onChange={(e) => setTaskForm({ ...taskForm, assignedMemberId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                    <option value="">Unassigned / Team</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{m.fullName}</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                    <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                  <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Assign Task</button>
                </form>
              )}

              <div className={canAssignTasks ? 'lg:col-span-8 space-y-3' : 'lg:col-span-12 space-y-3'}>
                {tasks.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                    No tasks assigned.
                  </div>
                ) : tasks.map((t) => (
                  <div key={t.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm">{t.title}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-semibold ${t.priority === 'high' ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                          {t.priority}
                        </span>
                      </div>
                      {t.description && <p className="text-xs text-slate-500">{t.description}</p>}
                      <p className="text-[11px] text-slate-500">
                        {t.departmentName || 'General Church'} · Assigned: {t.assignedMemberName || 'Team'} · Due: {t.dueDate || '—'}
                      </p>
                    </div>
                    <select
                      value={t.status}
                      onChange={async (e) => {
                        try {
                          await apiRequest(`/api/operations/tasks/${t.id}/status`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: e.target.value }),
                          });
                          await loadData();
                        } catch (err: any) {
                          setError(err?.message || 'Could not update task.');
                        }
                      }}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="done">Done</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* BUDGETS */}
          {tab === 'budgets' && canFinance && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError('');
                  try {
                    await apiRequest('/api/operations/budgets', {
                      method: 'POST',
                      body: JSON.stringify({
                        ...budgetForm,
                        allocatedAmount: Number(budgetForm.allocatedAmount || 0),
                        spentAmount: Number(budgetForm.spentAmount || 0),
                        currency,
                      }),
                    });
                    setBudgetForm({ departmentId: '', fiscalPeriod: `${new Date().getFullYear()}`, category: '', allocatedAmount: '', spentAmount: '0', notes: '' });
                    showSuccess('Budget line added.');
                    await loadData();
                  } catch (err: any) {
                    setError(err?.message || 'Failed to add budget.');
                  }
                }}
                className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit"
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> Add Budget Allocation</h3>
                <select value={budgetForm.departmentId} onChange={(e) => setBudgetForm({ ...budgetForm, departmentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                  <option value="">General Church</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <input required placeholder="Fiscal Period (e.g. 2026 Q1)" value={budgetForm.fiscalPeriod} onChange={(e) => setBudgetForm({ ...budgetForm, fiscalPeriod: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <input required placeholder="Category (e.g. Outreach, Audio)" value={budgetForm.category} onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <input required type="number" min="0" step="0.01" placeholder={`Allocated (${currency})`} value={budgetForm.allocatedAmount} onChange={(e) => setBudgetForm({ ...budgetForm, allocatedAmount: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <input type="number" min="0" step="0.01" placeholder={`Spent (${currency})`} value={budgetForm.spentAmount} onChange={(e) => setBudgetForm({ ...budgetForm, spentAmount: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                </div>
                <textarea rows={2} placeholder="Notes" value={budgetForm.notes} onChange={(e) => setBudgetForm({ ...budgetForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Save Budget</button>
              </form>

              <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Department / Category</th>
                      <th className="p-3">Period</th>
                      <th className="p-3 text-right">Allocated</th>
                      <th className="p-3 text-right">Spent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {budgets.length === 0 ? (
                      <tr><td colSpan={4} className="p-6 text-center text-slate-500">No budget allocations yet.</td></tr>
                    ) : budgets.map((b) => (
                      <tr key={b.id}>
                        <td className="p-3">
                          <div className="font-bold">{b.category}</div>
                          <div className="text-[11px] text-slate-500">{b.departmentName}</div>
                        </td>
                        <td className="p-3">{b.fiscalPeriod}</td>
                        <td className="p-3 text-right tabular-nums font-semibold">{b.currency} {b.allocatedAmount.toLocaleString()}</td>
                        <td className="p-3 text-right tabular-nums">{b.currency} {b.spentAmount.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ASSETS */}
          {tab === 'assets' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {(canSecretarial || canFinance) && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    try {
                      await apiRequest('/api/operations/assets', {
                        method: 'POST',
                        body: JSON.stringify({
                          ...assetForm,
                          quantity: Number(assetForm.quantity || 1),
                          estimatedValue: Number(assetForm.estimatedValue || 0),
                        }),
                      });
                      setAssetForm({ name: '', assetTag: '', category: 'Equipment', location: '', condition: 'Good', quantity: '1', estimatedValue: '', notes: '' });
                      showSuccess('Asset registered.');
                      await loadData();
                    } catch (err: any) {
                      setError(err?.message || 'Failed to add asset.');
                    }
                  }}
                  className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit"
                >
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> Register Church Asset</h3>
                  <input required placeholder="Asset Name *" value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="Asset Tag" value={assetForm.assetTag} onChange={(e) => setAssetForm({ ...assetForm, assetTag: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                    <input placeholder="Category" value={assetForm.category} onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  </div>
                  <input placeholder="Location" value={assetForm.location} onChange={(e) => setAssetForm({ ...assetForm, location: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <div className="grid grid-cols-3 gap-2">
                    <select value={assetForm.condition} onChange={(e) => setAssetForm({ ...assetForm, condition: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs">
                      <option>Excellent</option>
                      <option>Good</option>
                      <option>Fair</option>
                      <option>Needs Repair</option>
                      <option>Retired</option>
                    </select>
                    <input type="number" min="1" placeholder="Qty" value={assetForm.quantity} onChange={(e) => setAssetForm({ ...assetForm, quantity: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-xs" />
                    <input type="number" min="0" placeholder="Value" value={assetForm.estimatedValue} onChange={(e) => setAssetForm({ ...assetForm, estimatedValue: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-2 text-xs" />
                  </div>
                  <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Add Asset</button>
                </form>
              )}

              <div className={(canSecretarial || canFinance) ? 'lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto' : 'lg:col-span-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto'}>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Asset</th>
                      <th className="p-3">Location</th>
                      <th className="p-3">Condition</th>
                      <th className="p-3 text-right">Qty / Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {assets.length === 0 ? (
                      <tr><td colSpan={4} className="p-6 text-center text-slate-500">No assets recorded yet.</td></tr>
                    ) : assets.map((a) => (
                      <tr key={a.id}>
                        <td className="p-3">
                          <div className="font-bold">{a.name}</div>
                          <div className="text-[11px] text-slate-500">{a.category}{a.assetTag ? ` · ${a.assetTag}` : ''}</div>
                        </td>
                        <td className="p-3">{a.location || '—'}</td>
                        <td className="p-3">{a.condition}</td>
                        <td className="p-3 text-right tabular-nums">{a.quantity} · {currency} {a.estimatedValue.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BRANCHES */}
          {tab === 'branches' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {isLeadership && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    try {
                      await apiRequest('/api/operations/branches', { method: 'POST', body: JSON.stringify(branchForm) });
                      setBranchForm({ name: '', code: '', location: '', pastorName: '', phone: '' });
                      showSuccess('Branch created.');
                      await loadData();
                    } catch (err: any) {
                      setError(err?.message || 'Failed to add branch.');
                    }
                  }}
                  className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit"
                >
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> Add Branch / Campus</h3>
                  <input required placeholder="Branch Name *" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <input placeholder="Short Code (e.g. TEMA)" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <input placeholder="Location" value={branchForm.location} onChange={(e) => setBranchForm({ ...branchForm, location: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <input placeholder="Resident Pastor" value={branchForm.pastorName} onChange={(e) => setBranchForm({ ...branchForm, pastorName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <input placeholder="Contact Phone" value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Add Branch</button>
                </form>
              )}

              <div className={isLeadership ? 'lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4' : 'lg:col-span-12 grid grid-cols-1 sm:grid-cols-3 gap-4'}>
                {branches.length === 0 ? (
                  <div className="col-span-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                    No additional branches recorded yet.
                  </div>
                ) : branches.map((b) => (
                  <div key={b.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-sm">{b.name}</h4>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{b.code}</span>
                    </div>
                    <p className="text-xs text-slate-500">{b.location || 'Location pending'}</p>
                    <p className="text-[11px] text-slate-500">Pastor: {b.pastorName || '—'} · {b.phone || '—'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MEMBER DOCUMENTS */}
          {tab === 'documents' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {canSecretarial && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    try {
                      await apiRequest('/api/operations/member-documents', { method: 'POST', body: JSON.stringify(docForm) });
                      setDocForm({ memberId: '', title: '', docType: 'Certificate', fileRef: '' });
                      showSuccess('Member document recorded.');
                      await loadData();
                    } catch (err: any) {
                      setError(err?.message || 'Failed to record document.');
                    }
                  }}
                  className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 h-fit"
                >
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Plus className="w-4 h-4 text-amber-600" /> Record Member Document</h3>
                  <select required value={docForm.memberId} onChange={(e) => setDocForm({ ...docForm, memberId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                    <option value="">Select Member...</option>
                    {members.map((m) => <option key={m.id} value={m.id}>{m.fullName} ({m.membershipNumber})</option>)}
                  </select>
                  <input required placeholder="Document Title *" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <select value={docForm.docType} onChange={(e) => setDocForm({ ...docForm, docType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs">
                    <option>Certificate</option>
                    <option>Baptism Record</option>
                    <option>Marriage Record</option>
                    <option>Transfer Letter</option>
                    <option>ID / Consent</option>
                    <option>Other</option>
                  </select>
                  <input placeholder="File Ref / Filing Cabinet / URL" value={docForm.fileRef} onChange={(e) => setDocForm({ ...docForm, fileRef: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs" />
                  <button type="submit" className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">Save Document Record</button>
                </form>
              )}

              <div className={canSecretarial ? 'lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto' : 'lg:col-span-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto'}>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Member</th>
                      <th className="p-3">Title &amp; Type</th>
                      <th className="p-3">Reference</th>
                      <th className="p-3">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {memberDocuments.length === 0 ? (
                      <tr><td colSpan={4} className="p-6 text-center text-slate-500">No member documents recorded yet.</td></tr>
                    ) : memberDocuments.map((d) => (
                      <tr key={d.id}>
                        <td className="p-3 font-semibold">{d.memberName}</td>
                        <td className="p-3">
                          <div className="font-bold">{d.title}</div>
                          <div className="text-[11px] text-slate-500">{d.docType}</div>
                        </td>
                        <td className="p-3 font-mono text-[11px]">{d.fileRef || '—'}</td>
                        <td className="p-3">{d.uploadedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  Download,
  HardDriveUpload,
  RefreshCw,
  Share2,
  Shield,
  Smartphone,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  AppRelease,
  AuditLog,
  Church,
  ChurchInvitation,
  Department,
  SyncQueueItem,
  UserAccount,
  UserRole,
} from '../types/church';
import { ChurchLogoMark, ChurchLogoModal } from './ChurchLogoMark';
import { QrCodeBlock } from './QrCodeBlock';
import { resolveApiUrl } from '../services/apiClient';

interface SyncDashboardProps {
  isOffline: boolean;
  onToggleOffline: (offline: boolean) => void;
  lastSyncedAt: string | null;
  pendingQueue: SyncQueueItem[];
  onRetrySync: () => Promise<void>;
}

export const SyncDashboardPanel: React.FC<SyncDashboardProps> = ({
  isOffline,
  onToggleOffline,
  lastSyncedAt,
  pendingQueue,
  onRetrySync,
}) => {
  const isDesktop = typeof window !== 'undefined' && Boolean(window.ecclesiaDesktop?.isElectron);
  const [syncing, setSyncing] = useState(false);
  const [desktopStatus, setDesktopStatus] = useState<any>(null);
  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteHealth, setRemoteHealth] = useState<string>('');
  const [remoteEmail, setRemoteEmail] = useState('');
  const [remotePassword, setRemotePassword] = useState('');
  const [desktopFeedback, setDesktopFeedback] = useState('');
  const [desktopError, setDesktopError] = useState('');
  const [remoteSyncBusy, setRemoteSyncBusy] = useState(false);

  React.useEffect(() => {
    if (!isDesktop || !window.ecclesiaDesktop) return;
    window.ecclesiaDesktop
      .getBackendStatus()
      .then((s) => {
        setDesktopStatus(s);
        setRemoteUrl(s.remoteServerUrl || '');
      })
      .catch(() => {});
  }, [isDesktop]);

  const errors = pendingQueue.filter((q) => q.status === 'error');

  const getDesktopHeaders = (): Record<string, string> => {
    const token = typeof window !== 'undefined' ? window.localStorage.getItem('ecclesia_auth_token') : '';
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const handleSaveRemoteConfig = async () => {
    setDesktopError('');
    setDesktopFeedback('');
    try {
      const resp = await fetch('/api/desktop/remote-config', {
        method: 'PUT',
        headers: getDesktopHeaders(),
        body: JSON.stringify({ remoteServerUrl: remoteUrl }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setDesktopError(data.error || 'Could not update online server URL.');
        return;
      }
      setDesktopFeedback(
        data.config?.remoteServerUrl
          ? `Saved Online Central Server URL: ${data.config.remoteServerUrl}`
          : 'Cleared Online Central Server URL (standalone offline mode).'
      );
      if (window.ecclesiaDesktop) {
        setDesktopStatus(await window.ecclesiaDesktop.getBackendStatus());
      }
    } catch (err: any) {
      setDesktopError(err?.message || 'Failed to save remote configuration.');
    }
  };

  const handleTestRemoteHealth = async () => {
    setDesktopError('');
    setRemoteHealth('Checking...');
    try {
      const resp = await fetch('/api/desktop/remote-health', { headers: getDesktopHeaders() });
      const data = await resp.json().catch(() => ({}));
      if (!data.configured) {
        setRemoteHealth('No online central server URL saved yet.');
      } else if (data.reachable) {
        setRemoteHealth(`Online server reachable (HTTP ${data.status}).`);
      } else {
        setRemoteHealth(`Unreachable: ${data.error || 'connection failed'}`);
      }
    } catch (err: any) {
      setRemoteHealth(`Unreachable: ${err?.message || 'request failed'}`);
    }
  };

  const handlePushToRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    setDesktopError('');
    setDesktopFeedback('');
    setRemoteSyncBusy(true);
    try {
      const resp = await fetch('/api/desktop/remote-sync', {
        method: 'POST',
        headers: getDesktopHeaders(),
        body: JSON.stringify({
          remoteServerUrl: remoteUrl,
          email: remoteEmail,
          password: remotePassword,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setDesktopError(data.error || 'Remote push failed.');
        return;
      }
      setRemotePassword('');
      const syncedCount = Array.isArray(data.syncedIds) ? data.syncedIds.length : 0;
      const issueCount = Array.isArray(data.issues) ? data.issues.length : 0;
      if (issueCount > 0) {
        setDesktopError(
          `Synced ${syncedCount} item(s), but ${issueCount} item(s) had conflicts/errors (newer server records were preserved): ${data.issues[0]?.message || ''}`
        );
      } else {
        setDesktopFeedback(`Pushed ${syncedCount} queued item(s) cleanly to online central server.`);
      }
      await onRetrySync();
    } catch (err: any) {
      setDesktopError(err?.message || 'Remote sync failed.');
    } finally {
      setRemoteSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Offline-First Synchronization Engine</h2>
          <p className="text-xs text-slate-500">
            {isDesktop
              ? 'Windows Desktop persists records in local SQLite storage across restarts and pushes queued changes safely when connected to a central server.'
              : 'Local IndexedDB records survive restarts and failed sync attempts; changes synchronize securely when connected.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleOffline(!isOffline)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold ${isOffline ? 'border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30' : 'border-emerald-600 text-emerald-700 dark:text-emerald-400'}`}
          >
            {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {isOffline ? 'Offline Mode Active (Switch Online)' : 'Connected (Simulate Offline)'}
          </button>
          <button
            type="button"
            disabled={isOffline || syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                await onRetrySync();
              } finally {
                setSyncing(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Synchronizing...' : 'Synchronize Now'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Connectivity</div>
          <div className="text-lg font-bold mt-1">{isOffline ? 'Offline' : 'Connected'}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Pending Uploads</div>
          <div className="text-lg font-bold tabular-nums mt-1">{pendingQueue.length}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Sync Errors</div>
          <div className="text-lg font-bold tabular-nums mt-1 text-red-600">{errors.length}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Last Successful Sync</div>
          <div className="text-xs font-mono tabular-nums mt-2">{lastSyncedAt ? lastSyncedAt.slice(0, 19).replace('T', ' ') : 'Not synced yet'}</div>
        </div>
      </div>

      {isDesktop && desktopStatus && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Windows Embedded Local SQLite Backend</h3>
              <p className="text-slate-500 font-mono mt-0.5">{desktopStatus.dbFilePath}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!window.ecclesiaDesktop) return;
                const next = await window.ecclesiaDesktop.restartBackend();
                setDesktopStatus(next);
                setDesktopFeedback(`Embedded desktop backend restarted on ${next.baseUrl}.`);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
            >
              Restart Local Engine (Restarts: {desktopStatus.restartCount || 0})
            </button>
          </div>

          {desktopFeedback && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-emerald-800 dark:text-emerald-300">
              {desktopFeedback}
            </div>
          )}
          {desktopError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-red-700 dark:text-red-300">
              {desktopError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-2">
              <label className="block font-semibold">Configurable Online Central Server URL (Church Admin)</label>
              <div className="flex gap-2">
                <input
                  value={remoteUrl}
                  onChange={(e) => setRemoteUrl(e.target.value)}
                  placeholder="https://your-church-server.example.com"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
                />
                <button type="button" onClick={handleSaveRemoteConfig} className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                  Save
                </button>
                <button type="button" onClick={handleTestRemoteHealth} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold">
                  Test
                </button>
              </div>
              {remoteHealth && <p className="text-slate-600 dark:text-slate-400">{remoteHealth}</p>}
            </div>

            <form onSubmit={handlePushToRemote} className="space-y-2">
              <label className="block font-semibold">Push Queued Offline Records to Online Central Server</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="email"
                  required
                  value={remoteEmail}
                  onChange={(e) => setRemoteEmail(e.target.value)}
                  placeholder="Online server account email"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="password"
                  required
                  value={remotePassword}
                  onChange={(e) => setRemotePassword(e.target.value)}
                  placeholder="Online server password"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                disabled={remoteSyncBusy || !remoteUrl.trim()}
                className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold disabled:opacity-40"
              >
                {remoteSyncBusy ? 'Pushing Queue...' : `Push ${pendingQueue.length} Queued Item(s) to Central Server`}
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
        <h3 className="text-sm font-bold">Queued Offline Changes ({pendingQueue.length})</h3>
        {pendingQueue.length === 0 ? (
          <p className="text-emerald-700 dark:text-emerald-400">All local records are synchronized with the central church database.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingQueue.map((q) => (
              <div key={q.id} className="py-2 flex items-center justify-between">
                <span><strong>{q.entityType}</strong> · {q.operation} · ID {q.entityId}</span>
                <span className={q.status === 'error' ? 'text-red-600' : 'text-amber-600'}>{q.status}{q.errorMessage ? `: ${q.errorMessage}` : ''}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

interface UserManagementPanelProps {
  users: UserAccount[];
  departments: Department[];
  invitations: ChurchInvitation[];
  onInviteUser: (data: any) => Promise<void>;
  onUpdatePermissions: (userId: string, data: any) => Promise<void>;
  onToggleInvitation: (id: string, action: { status?: string; regenerate?: boolean }) => Promise<void>;
}

export const UserManagementPanel: React.FC<UserManagementPanelProps> = ({
  users,
  departments,
  invitations,
  onInviteUser,
  onUpdatePermissions,
  onToggleInvitation,
}) => {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'PASTOR' as UserRole,
    assignedDepartmentId: '',
  });
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const dept = departments.find((d) => d.id === form.assignedDepartmentId);
      await onInviteUser({
        ...form,
        assignedDepartmentType: dept?.type || null,
      });
      setFeedback(`Created ${form.role} account for ${form.fullName}.`);
      setForm({ fullName: '', email: '', phone: '', password: '', role: 'PASTOR', assignedDepartmentId: '' });
    } catch (err: any) {
      setError(err?.message || 'Failed to create account.');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold">User Accounts, Permissions & Invitation Links</h2>
      {feedback && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-300">{feedback}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleInvite} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs h-fit">
          <div className="flex items-center gap-2 font-bold text-sm"><UserPlus className="w-4 h-4 text-amber-600" /> Invite Staff / Leader / Member</div>
          <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Full Name *" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email Address *" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Phone Number" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Temporary Password (min 6 chars) *" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value="PASTOR">Pastor / Church Leadership</option>
            <option value="FINANCE_OFFICER">Finance Officer</option>
            <option value="SECRETARY">Church Secretary</option>
            <option value="DEPARTMENT_LEADER">Department Leader</option>
            <option value="MEMBER">Church Member</option>
            <option value="CHURCH_ADMIN">Co-Administrator</option>
          </select>
          {form.role === 'DEPARTMENT_LEADER' && (
            <select value={form.assignedDepartmentId} onChange={(e) => setForm({ ...form, assignedDepartmentId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
              <option value="">Assign Department...</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
          <button type="submit" className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">Create User Account</button>
        </form>

        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Church Accounts & Role Permissions ({users.length})</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">{u.fullName} <span className="font-normal text-slate-500">· {u.role}</span></div>
                    <div className="text-slate-500">{u.email} · Status: {u.status}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={u.permissions.viewFinanceSummary}
                        onChange={(e) => onUpdatePermissions(u.id, { permissions: { ...u.permissions, viewFinanceSummary: e.target.checked } })}
                      />
                      Finance Summary
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={u.permissions.editTransactions}
                        onChange={(e) => onUpdatePermissions(u.id, { permissions: { ...u.permissions, editTransactions: e.target.checked } })}
                      />
                      Edit Tx
                    </label>
                    <button
                      type="button"
                      onClick={() => onUpdatePermissions(u.id, { status: u.status === 'active' ? 'disabled' : 'active' })}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                    >
                      {u.status === 'active' ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Member Invitation Links Control ({invitations.length})</h3>
            {invitations.map((inv) => (
              <div key={inv.id} className="py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="font-semibold">{inv.invitingMemberName} · <span className="font-mono">{inv.token}</span></div>
                  <div className="text-slate-500 tabular-nums">Status: {inv.status} · Used {inv.usageCount} times</div>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => onToggleInvitation(inv.id, { regenerate: true })} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700">Regenerate</button>
                  <button type="button" onClick={() => onToggleInvitation(inv.id, { status: inv.status === 'active' ? 'disabled' : 'active' })} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700">
                    {inv.status === 'active' ? 'Revoke/Disable' : 'Reactivate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface BackupRestorePanelProps {
  onExportBackup: () => Promise<{ checksum: string; backup: any }>;
  onRestoreBackup: (payload: { checksum: string; backup: any; confirmOlderOverwrite?: boolean }) => Promise<any>;
}

export const BackupRestorePanel: React.FC<BackupRestorePanelProps> = ({ onExportBackup, onRestoreBackup }) => {
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [pendingOlder, setPendingOlder] = useState<any>(null);

  const handleDownload = async () => {
    setError('');
    const data = await onExportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ecclesia-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`Verified backup exported (SHA-256: ${data.checksum.slice(0, 16)}...).`);
  };

  const handleUploadRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = JSON.parse(await file.text());
      const res = await onRestoreBackup(parsed);
      setStatus(`Verified & restored safely. Safety backup created: ${res.safetyBackupCreated}`);
    } catch (err: any) {
      if (err?.message?.includes('older')) {
        const parsed = JSON.parse(await file.text());
        setPendingOlder(parsed);
      } else {
        setError(err?.message || 'Backup verification failed.');
      }
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold">Database Backup & Safe Recovery</h2>
      {status && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-300">{status}</div>}
      {error && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm"><Database className="w-4 h-4 text-amber-600" /> Export Verified Church Backup</div>
          <p className="text-slate-600 dark:text-slate-400">Generates a SHA-256 verified archive of members, attendance, finances, categories, departments, secretary notes, and minutes.</p>
          <button type="button" onClick={handleDownload} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
            <Download className="w-3.5 h-3.5" /> Download Backup File
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm"><HardDriveUpload className="w-4 h-4 text-amber-600" /> Restore & Verify Backup</div>
          <p className="text-slate-600 dark:text-slate-400">Automatically saves a server-side safety snapshot before restoring and prevents accidental overwrite by older backups.</p>
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer font-semibold">
            <HardDriveUpload className="w-3.5 h-3.5" /> Select Backup JSON
            <input type="file" accept=".json" onChange={handleUploadRestore} className="sr-only" />
          </label>
          {pendingOlder && (
            <div className="p-3 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 space-y-2">
              <p>This backup is older than current records. Proceed anyway?</p>
              <button
                type="button"
                onClick={async () => {
                  const res = await onRestoreBackup({ ...pendingOlder, confirmOlderOverwrite: true });
                  setPendingOlder(null);
                  setStatus(`Confirmed restore complete. Safety backup: ${res.safetyBackupCreated}`);
                }}
                className="px-3 py-1 rounded bg-amber-600 text-white font-semibold"
              >
                Confirm Restore (Safety Backup First)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ChurchSettingsPanelProps {
  church: Church;
  releases: AppRelease[];
  onSaveSettings: (data: Partial<Church>) => Promise<void>;
  onOpenDownloadPage: () => void;
}

export const ChurchSettingsPanel: React.FC<ChurchSettingsPanelProps> = ({
  church,
  releases,
  onSaveSettings,
  onOpenDownloadPage,
}) => {
  const [form, setForm] = useState({ ...church });
  const [showLogoModal, setShowLogoModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [feedback, setFeedback] = useState('');

  const androidLatest = releases.find((r) => r.platform === 'android');
  const websiteUrl = getApiBaseUrl() || window.location.origin;
  const openEcclesiaUrl = `${websiteUrl}/open`;
  const appDownloadUrl = `${websiteUrl}/download/android`;

  const copyShareUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback(`${label} link copied.`);
    } catch {
      setFeedback(`Could not copy the ${label.toLowerCase()} link. Select and copy its address manually.`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Church Settings, Logo & App Distribution</h2>
          <p className="text-xs text-slate-500">Click the church logo below to upload, crop, or rotate your official church emblem.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowShareModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
        >
          <Smartphone className="w-4 h-4" />
          SHARE MEMBER APP DOWNLOAD LINK
        </button>
      </div>

      {feedback && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-300">{feedback}</div>}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex items-center gap-5 pb-5 border-b border-slate-200 dark:border-slate-800">
          <ChurchLogoMark logoUrl={church.logoUrl} churchName={church.name} size="lg" clickable onClick={() => setShowLogoModal(true)} />
          <div>
            <h3 className="text-base font-bold">{church.name}</h3>
            <p className="text-xs text-slate-500 font-mono">{church.churchCode} · Click emblem to customize logo</p>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSaveSettings(form);
            setFeedback('Updated church settings and saved across synchronized interfaces.');
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">Church Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div>
            <label className="block font-medium mb-1">Official Contact Number</label>
            <input value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div>
            <label className="block font-medium mb-1">Physical Location</label>
            <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div>
            <label className="block font-medium mb-1">Region / District</label>
            <input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Welcoming Introduction (shown on Church Invitation links)</label>
            <textarea rows={2} value={form.welcomeIntro} onChange={(e) => setForm({ ...form, welcomeIntro: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5" />
          </div>
          <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <h4 className="font-bold text-slate-900 dark:text-slate-100 mb-1">Fathers of Faith Moving Background Feature</h4>
            <p className="text-slate-500 mb-2">Enable or disable the animated Christian heritage background slideshow of great men of faith on the sign-in and landing screen.</p>
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={localStorage.getItem('ecclesia_faith_bg_enabled') !== 'false'}
                  onChange={(e) => {
                    localStorage.setItem('ecclesia_faith_bg_enabled', String(e.target.checked));
                    setFeedback(e.target.checked ? 'Enabled Fathers of Faith moving background feature.' : 'Disabled Fathers of Faith moving background feature.');
                  }}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 w-4 h-4"
                />
                <span className="font-medium text-slate-700 dark:text-slate-300">Enable Moving Background Slideshow</span>
              </label>
            </div>
          </div>
          <div className="sm:col-span-2 flex items-center justify-between pt-3">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form.requireApprovalForInvites} onChange={(e) => setForm({ ...form, requireApprovalForInvites: e.target.checked })} />
              Require administrator approval for new member invitations
            </label>
            <button type="submit" className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">Save Settings</button>
          </div>
        </form>
      </div>

      <ChurchLogoModal
        isOpen={showLogoModal}
        currentLogoUrl={church.logoUrl}
        churchName={church.name}
        onSave={async (logoUrl) => {
          await onSaveSettings({ logoUrl });
          setFeedback('Church logo updated across all dashboards, cards, reports, and invitations.');
        }}
        onClose={() => setShowLogoModal(false)}
      />

      {showShareModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Share Ecclesia links">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Share Ecclesia Register</h3>
              <button type="button" onClick={() => setShowShareModal(false)} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Choose the correct link for what you want the recipient to do. The download link checks the latest approved Android release when the recipient opens it.
            </p>

            <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <h4 className="font-bold">1. Website</h4>
              <p className="text-slate-500">Browse the Ecclesia Register website.</p>
              <input readOnly value={websiteUrl} aria-label="Website link" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono" />
              <button type="button" onClick={() => void copyShareUrl(websiteUrl, 'Website')} className="px-3 py-2 rounded-lg bg-slate-900 text-white font-semibold"><Copy className="inline w-3.5 h-3.5 mr-1" />Copy Website Link</button>
            </section>

            <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <h4 className="font-bold">2. Open Ecclesia / Sign in</h4>
              <p className="text-slate-500">Recipients sign in with their registered account. Ecclesia opens the interface assigned to their server-verified role.</p>
              <input readOnly value={openEcclesiaUrl} aria-label="Open Ecclesia sign-in link" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono" />
              <button type="button" onClick={() => void copyShareUrl(openEcclesiaUrl, 'Open Ecclesia')} className="px-3 py-2 rounded-lg bg-slate-900 text-white font-semibold"><Copy className="inline w-3.5 h-3.5 mr-1" />Copy Open Link</button>
            </section>

            <section className="rounded-lg border border-amber-300 dark:border-amber-800 p-3 space-y-2">
              <h4 className="font-bold">3. Download Android App</h4>
              <p className="text-slate-500">Directly downloads the latest verified signed APK. The server selects the current approved release when clicked.</p>
              <div className="flex justify-center">
                <QrCodeBlock value={appDownloadUrl} size={140} downloadFileName="member-app-latest-download-qr.png" />
              </div>
              <input readOnly value={appDownloadUrl} aria-label="Latest Android download link" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono" />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyShareUrl(appDownloadUrl, 'Android download')} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white font-semibold"><Copy className="w-3.5 h-3.5" />Copy Download Link</button>
                <button type="button" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Download the latest Ecclesia Register Android app: ${appDownloadUrl}`)}`, '_blank', 'noopener,noreferrer')} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold"><Share2 className="w-3.5 h-3.5" />WhatsApp</button>
              </div>
            </section>
            <button type="button" onClick={() => { setShowShareModal(false); onOpenDownloadPage(); }} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold">Open Download Information Page</button>
          </div>
        </div>
      )}
    </div>
  );
};

interface SuperAdminConsoleProps {
  churches: Church[];
  churchStats: { churchId: string; churchName: string; churchCode: string; region: string; memberCount: number; userCount: number }[];
  releases: AppRelease[];
  users: any[];
  auditLogs: AuditLog[];
  onPublishRelease: (data: any) => Promise<void>;
  onToggleUserStatus: (userId: string, status: 'active' | 'disabled') => Promise<void>;
}

export const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({
  churchStats,
  releases,
  users,
  auditLogs,
  onPublishRelease,
  onToggleUserStatus,
}) => {
  const [relForm, setRelForm] = useState({
    platform: 'android' as 'android' | 'windows',
    version: '1.0.1',
    minSupportedVersion: '1.0.0',
    fileName: 'ChurchManagement-v1.0.1.apk',
    releaseNotes: '',
  });
  const [feedback, setFeedback] = useState('');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold">Platform Super Administrator Console</h2>
        <p className="text-xs text-slate-500">
          Monitors registered churches, subscription-free access, release packages, and platform audit logs—strictly separated from private church finances.
        </p>
      </div>

      {feedback && <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-300">{feedback}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Registered Churches</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{churchStats.length}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Verified App Releases</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{releases.length}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Access Policy</div>
          <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 mt-2">Zero-Budget · Subscription-Free</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold">Registered Congregations</h3>
          {churchStats.map((c) => (
            <div key={c.churchId} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between">
              <div>
                <div className="font-semibold">{c.churchName} <span className="font-mono text-slate-500">({c.churchCode})</span></div>
                <div className="text-slate-500">{c.region}</div>
              </div>
              <div className="tabular-nums text-right">
                <div>{c.memberCount} members</div>
                <div className="text-slate-500">{c.userCount} accounts</div>
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onPublishRelease(relForm);
            setFeedback(`Published verified ${relForm.platform} release v${relForm.version}.`);
          }}
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2 font-bold text-sm"><Shield className="w-4 h-4 text-amber-600" /> Publish Application Release</div>
          <select value={relForm.platform} onChange={(e) => setRelForm({ ...relForm, platform: e.target.value as any, fileName: e.target.value === 'android' ? `ChurchManagement-v${relForm.version}.apk` : `ChurchManagement-Setup-${relForm.version}.exe` })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value="android">Android APK</option>
            <option value="windows">Windows EXE Installer</option>
          </select>
          <input required value={relForm.version} onChange={(e) => setRelForm({ ...relForm, version: e.target.value })} placeholder="Semantic Version (e.g. 1.0.1)" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <input required value={relForm.fileName} onChange={(e) => setRelForm({ ...relForm, fileName: e.target.value })} placeholder="Package Filename" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
          <textarea rows={2} required value={relForm.releaseNotes} onChange={(e) => setRelForm({ ...relForm, releaseNotes: e.target.value })} placeholder="Release changelog & upgrade notes..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2" />
          <button type="submit" className="w-full py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">Publish Verified Release</button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <h3 className="text-sm font-bold">Account Security Controls</h3>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {users.filter((u) => u.role !== 'SUPER_ADMIN').map((u) => (
              <div key={u.id} className="py-2 flex items-center justify-between">
                <div>
                  <div className="font-semibold">{u.full_name} ({u.role})</div>
                  <div className="text-slate-500">{u.email} · {u.status}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleUserStatus(u.id, u.status === 'active' ? 'disabled' : 'active')}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
                >
                  {u.status === 'active' ? 'Disable' : 'Restore'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
          <h3 className="text-sm font-bold">Platform Audit & Error Logs</h3>
          <div className="max-h-56 overflow-y-auto space-y-1.5">
            {auditLogs.map((a) => (
              <div key={a.id} className="text-slate-600 dark:text-slate-400">
                <span className="font-mono tabular-nums text-slate-500">{a.createdAt.slice(0, 16).replace('T', ' ')}</span> · <strong>{a.action}</strong> ({a.actorName})
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

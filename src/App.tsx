import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Briefcase,
  Calendar,
  CreditCard,
  Database,
  FileText,
  Layers,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Shield,
  Sun,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  Announcement,
  AnnouncementDelivery,
  AppRelease,
  AttendanceRecord,
  AuditLog,
  BibleBookmark,
  BibleNote,
  Church,
  ChurchEvent,
  ChurchInvitation,
  Department,
  DepartmentActivity,
  DepartmentReport,
  FcmStatusInfo,
  FinancialCategory,
  FinancialTransaction,
  MeetingMinute,
  Member,
  MemberProfileUpdateRequest,
  ReferralRecord,
  SecretaryNote,
  SyncQueueItem,
  UserAccount,
} from './types/church';
import { ApiHttpError, apiRequest, getAuthToken, setAuthToken } from './services/apiClient';
import {
  enqueueSyncMutation,
  getSyncQueue,
  loadMeta,
  loadWorkspaceCache,
  markSyncItemError,
  removeSyncQueueItems,
  saveMeta,
  saveWorkspaceCache,
} from './services/offlineDb';
import { calculateFinanceSummary, encodeMemberQrPayload, isValidFcmPayloadForChurch } from './utils/churchLogic';
import {
  clearSavedWebFcmToken,
  getSavedWebFcmToken,
  registerFcmServiceWorker,
  requestWebFcmToken,
  subscribeForegroundFcmMessages,
  syncServiceWorkerActiveChurch,
} from './services/firebaseClient';
import { AuthOnboardingView } from './components/AuthOnboardingView';
import { PublicInviteView } from './components/PublicInviteView';
import { PublicDownloadView } from './components/PublicDownloadView';
import { ChurchLogoMark } from './components/ChurchLogoMark';
import { ErrorBoundary } from './components/ErrorBoundary';

const MemberManagementModule = lazy(() =>
  import('./components/MemberManagementModule').then((m) => ({ default: m.MemberManagementModule }))
);
const AttendanceModule = lazy(() =>
  import('./components/AttendanceModule').then((m) => ({ default: m.AttendanceModule }))
);
const FinanceModule = lazy(() =>
  import('./components/FinanceModule').then((m) => ({ default: m.FinanceModule }))
);
const DepartmentsModule = lazy(() =>
  import('./components/DepartmentsModule').then((m) => ({ default: m.DepartmentsModule }))
);
const EventsAnnouncementsModule = lazy(() =>
  import('./components/EventsAnnouncementsModule').then((m) => ({ default: m.EventsAnnouncementsModule }))
);
const AnalyticsReportsModule = lazy(() =>
  import('./components/AnalyticsReportsModule').then((m) => ({ default: m.AnalyticsReportsModule }))
);
const SecretaryWorkspaceModule = lazy(() =>
  import('./components/SecretaryWorkspaceModule').then((m) => ({ default: m.SecretaryWorkspaceModule }))
);
const OfflineBibleModule = lazy(() =>
  import('./components/OfflineBibleModule').then((m) => ({ default: m.OfflineBibleModule }))
);
const MemberPortalModule = lazy(() =>
  import('./components/MemberPortalModule').then((m) => ({ default: m.MemberPortalModule }))
);
const MinistryHubModule = lazy(() =>
  import('./components/MinistryHubModule').then((m) => ({ default: m.MinistryHubModule }))
);
const BackupRestorePanel = lazy(() =>
  import('./components/AdminSystemModules').then((m) => ({ default: m.BackupRestorePanel }))
);
const ChurchSettingsPanel = lazy(() =>
  import('./components/AdminSystemModules').then((m) => ({ default: m.ChurchSettingsPanel }))
);
const SuperAdminConsole = lazy(() =>
  import('./components/AdminSystemModules').then((m) => ({ default: m.SuperAdminConsole }))
);
const SyncDashboardPanel = lazy(() =>
  import('./components/AdminSystemModules').then((m) => ({ default: m.SyncDashboardPanel }))
);
const UserManagementPanel = lazy(() =>
  import('./components/AdminSystemModules').then((m) => ({ default: m.UserManagementPanel }))
);
const LeadershipBuilderModule = lazy(() =>
  import('./components/LeadershipBuilderModule').then((m) => ({ default: m.LeadershipBuilderModule }))
);
const AppointedWorkspaceView = lazy(() =>
  import('./components/AppointedWorkspaceView').then((m) => ({ default: m.AppointedWorkspaceView }))
);
const OperationsHubModule = lazy(() =>
  import('./components/OperationsHubModule').then((m) => ({ default: m.OperationsHubModule }))
);

const ModuleLoadingFallback: React.FC<{ label?: string }> = ({ label = 'Loading module...' }) => (
  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
    <div className="inline-block w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mb-2" />
    <div>{label}</div>
  </div>
);

type NavSection =
  | 'dashboard'
  | 'members'
  | 'attendance'
  | 'finance'
  | 'departments'
  | 'leadership'
  | 'workspaces'
  | 'operations'
  | 'ministry'
  | 'events'
  | 'announcements'
  | 'reports'
  | 'analytics'
  | 'secretary'
  | 'bible'
  | 'users'
  | 'sync'
  | 'backup'
  | 'settings';

interface WorkspaceState {
  mode: string;
  church: Church | null;
  churches?: Church[];
  churchStats?: any[];
  members: Member[];
  departments: Department[];
  attendance: AttendanceRecord[];
  categories: FinancialCategory[];
  transactions: FinancialTransaction[];
  events: ChurchEvent[];
  announcements: Announcement[];
  announcementDeliveries: AnnouncementDelivery[];
  fcmStatus?: FcmStatusInfo;
  invitations: ChurchInvitation[];
  referrals: ReferralRecord[];
  secretaryNotes: SecretaryNote[];
  meetingMinutes: MeetingMinute[];
  departmentActivities: DepartmentActivity[];
  departmentReports: DepartmentReport[];
  profileRequests: MemberProfileUpdateRequest[];
  users: UserAccount[];
  auditLogs: AuditLog[];
  bibleBookmarks: BibleBookmark[];
  bibleNotes: BibleNote[];
  releases: AppRelease[];
}

const EMPTY_WORKSPACE: WorkspaceState = {
  mode: '',
  church: null,
  members: [],
  departments: [],
  attendance: [],
  categories: [],
  transactions: [],
  events: [],
  announcements: [],
  announcementDeliveries: [],
  invitations: [],
  referrals: [],
  secretaryNotes: [],
  meetingMinutes: [],
  departmentActivities: [],
  departmentReports: [],
  profileRequests: [],
  users: [],
  auditLogs: [],
  bibleBookmarks: [],
  bibleNotes: [],
  releases: [],
};

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>(EMPTY_WORKSPACE);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [workspaceDeptFilter, setWorkspaceDeptFilter] = useState<string>('');
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  // Public route states
  const [publicInviteToken, setPublicInviteToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('invite')) return params.get('invite');
    const match = window.location.pathname.match(/^\/invite\/([^/]+)/);
    return match ? match[1] : null;
  });
  const [showDownloadPage, setShowDownloadPage] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('download') === '1' || window.location.pathname === '/download';
  });

  // Offline-first state
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(() => localStorage.getItem('ecclesia_sim_offline') === 'true');
  const [browserOnline, setBrowserOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const isOffline = simulatedOffline || !browserOnline;
  const [pendingQueue, setPendingQueue] = useState<SyncQueueItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string>('');
  const sessionBootstrapRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    registerFcmServiceWorker();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshQueueState = useCallback(async (churchId?: string | null) => {
    const q = await getSyncQueue(churchId || undefined);
    setPendingQueue(q);
    if (churchId) {
      const ts = await loadMeta<string>(`last_sync_${churchId}`);
      if (ts) setLastSyncedAt(ts);
    }
  }, []);

  const loadWorkspace = useCallback(
    async (user: UserAccount) => {
      setLoadingWorkspace(true);
      const cacheKey = `${user.id}_${user.churchId || 'platform'}`;
      try {
        if (!isOffline) {
          const data = await apiRequest<WorkspaceState>('/api/workspace');
          // Merge any unsynced offline records from IndexedDB so nothing disappears before sync completes
          const queue = await getSyncQueue(user.churchId || undefined);
          const merged = { ...EMPTY_WORKSPACE, ...data };
          for (const item of queue) {
            const p: any = item.payload || {};
            if (item.entityType === 'member') {
              const existingIdx = merged.members.findIndex((m) => m.id === (p.id || item.entityId));
              if (existingIdx >= 0) {
                merged.members[existingIdx] = { ...merged.members[existingIdx], ...p, syncStatus: 'pending' };
              } else if (item.operation !== 'delete') {
                merged.members = [...merged.members, { ...p, syncStatus: 'pending' }];
              }
            } else if (item.entityType === 'attendance' && !merged.attendance.some((a) => a.id === p.id)) {
              merged.attendance = [p, ...merged.attendance];
            } else if (item.entityType === 'transaction' && !merged.transactions.some((t) => t.id === p.id)) {
              merged.transactions = [p, ...merged.transactions];
            } else if (item.entityType === 'secretary_note') {
              if (item.operation === 'delete') {
                merged.secretaryNotes = merged.secretaryNotes.filter((n) => n.id !== item.entityId);
              } else {
                const idx = merged.secretaryNotes.findIndex((n) => n.id === p.id);
                if (idx >= 0) merged.secretaryNotes[idx] = { ...merged.secretaryNotes[idx], ...p, syncStatus: 'pending' };
                else merged.secretaryNotes = [{ ...p, syncStatus: 'pending' }, ...merged.secretaryNotes];
              }
            } else if (item.entityType === 'meeting_minute') {
              const idx = merged.meetingMinutes.findIndex((m) => m.id === p.id);
              if (idx >= 0) merged.meetingMinutes[idx] = { ...merged.meetingMinutes[idx], ...p, syncStatus: 'pending' };
              else merged.meetingMinutes = [{ ...p, syncStatus: 'pending' }, ...merged.meetingMinutes];
            } else if (item.entityType === 'announcement' && !merged.announcements.some((a) => a.id === p.id)) {
              merged.announcements = [p, ...merged.announcements];
            } else if (item.entityType === 'announcement_read') {
              const targetAnnId = p.announcementId || item.entityId;
              merged.announcementDeliveries = merged.announcementDeliveries.map((d) =>
                d.announcementId === targetAnnId &&
                ((d.recipientUserId && d.recipientUserId === user.id) ||
                  (user.memberId && d.recipientMemberId === user.memberId))
                  ? { ...d, deliveryStatus: 'read', readAt: d.readAt || p.readAt || new Date().toISOString() }
                  : d
              );
            } else if (item.entityType === 'bible_bookmark') {
              if (item.operation === 'delete') {
                merged.bibleBookmarks = merged.bibleBookmarks.filter((b) => b.id !== item.entityId);
              } else if (!merged.bibleBookmarks.some((b) => b.id === p.id)) {
                merged.bibleBookmarks = [p, ...merged.bibleBookmarks];
              }
            } else if (item.entityType === 'bible_note') {
              const existingNoteIdx = merged.bibleNotes.findIndex((n) => n.id === p.id);
              if (existingNoteIdx >= 0) {
                merged.bibleNotes[existingNoteIdx] = p;
              } else {
                merged.bibleNotes = [p, ...merged.bibleNotes];
              }
            }
          }
          setWorkspace(merged);
          await saveWorkspaceCache(cacheKey, merged);
          const now = new Date().toISOString();
          if (user.churchId) await saveMeta(`last_sync_${user.churchId}`, now);
          setLastSyncedAt(now);
          setPendingQueue(queue);

          // Notify via free browser Notification API when new unread announcements arrive (if opted in)
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              const seenKey = `ecclesia_seen_ann_${user.id}`;
              const seenRaw = localStorage.getItem(seenKey);
              const seenIds = new Set<string>(seenRaw ? JSON.parse(seenRaw) : []);
              const unreadForMe = merged.announcements.filter((a) => {
                const del = merged.announcementDeliveries.find(
                  (d) =>
                    d.announcementId === a.id &&
                    ((d.recipientUserId && d.recipientUserId === user.id) ||
                      (user.memberId && d.recipientMemberId === user.memberId))
                );
                return del && del.deliveryStatus !== 'read' && !seenIds.has(a.id);
              });
              if (unreadForMe.length > 0 && seenRaw !== null) {
                const latest = unreadForMe[0];
                const titleText = `${merged.church?.name || 'Church Notice'}: ${latest.title}`;
                const notifOpts = {
                  body: latest.body.slice(0, 140),
                  data: { churchId: merged.church?.id || '', announcementId: latest.id },
                };
                if ('serviceWorker' in navigator) {
                  navigator.serviceWorker
                    .getRegistration('/firebase-messaging-sw.js')
                    .then((reg) => {
                      if (reg) return reg.showNotification(titleText, notifOpts);
                      new Notification(titleText, notifOpts);
                    })
                    .catch(() => {
                      try {
                        new Notification(titleText, notifOpts);
                      } catch {
                        // ignore
                      }
                    });
                } else {
                  new Notification(titleText, notifOpts);
                }
              }
              localStorage.setItem(seenKey, JSON.stringify(merged.announcements.map((a) => a.id)));
            } catch {
              // Ignore browser Notification runtime quirks
            }
          }
        } else {
          const cached = await loadWorkspaceCache<WorkspaceState>(cacheKey);
          if (cached) setWorkspace(cached);
          await refreshQueueState(user.churchId);
        }
      } catch {
        const cached = await loadWorkspaceCache<WorkspaceState>(cacheKey);
        if (cached) setWorkspace(cached);
        await refreshQueueState(user.churchId);
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [isOffline, refreshQueueState]
  );

  // Restore authenticated online or cached offline session across browser reloads
  useEffect(() => {
    if (sessionBootstrapRef.current || currentUser) return;
    sessionBootstrapRef.current = true;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      apiRequest<{ token: string; user: UserAccount; church: Church | null }>('/api/auth/demo-role', {
        method: 'POST',
        body: JSON.stringify({ userId: 'usr_admin' }),
      })
        .then((res) => {
          setAuthToken(res.token);
          setCurrentUser(res.user);
          saveMeta('last_offline_user', res.user);
          loadWorkspace(res.user);
        })
        .catch(() => {});
      return;
    }

    const restoreOfflineProfile = async () => {
      const u = await loadMeta<UserAccount>('last_offline_user');
      if (u) {
        setCurrentUser(u);
        await syncServiceWorkerActiveChurch(u.churchId || null);
        await loadWorkspace(u);
      }
    };

    const existingToken = getAuthToken();
    if (existingToken && !isOffline) {
      apiRequest<{ user: UserAccount; church: Church | null }>('/api/auth/me')
        .then(async (res) => {
          setCurrentUser(res.user);
          await saveMeta('last_offline_user', res.user);
          await syncServiceWorkerActiveChurch(res.user.churchId || null);
          if (res.church) {
            setWorkspace((prev) => ({ ...prev, church: res.church }));
          }
          await loadWorkspace(res.user);
        })
        .catch(async (err) => {
          if (err instanceof ApiHttpError && (err.status === 401 || err.status === 403)) {
            setAuthToken(null);
            await saveMeta('last_offline_user', null);
            return;
          }
          await restoreOfflineProfile();
        });
      return;
    }

    if (isOffline || existingToken) {
      restoreOfflineProfile().catch(() => {});
    }
  }, [currentUser, isOffline, loadWorkspace]);

  const handleAuthenticated = async (token: string, user: UserAccount, church: Church | null) => {
    setAuthToken(token);
    setCurrentUser(user);
    setSyncNotice('');
    await saveMeta('last_offline_user', user);
    await syncServiceWorkerActiveChurch(user.churchId || null);
    const urlSection = new URLSearchParams(window.location.search).get('section');
    setActiveNav(
      urlSection === 'announcements'
        ? 'announcements'
        : user.role === 'SECRETARY' || user.role === 'DEPARTMENT_SECRETARY'
        ? 'secretary'
        : user.role === 'FINANCE_OFFICER' || user.role === 'DEPARTMENT_TREASURER'
        ? 'finance'
        : ['DEPARTMENT_LEADER', 'DEPARTMENT_ASSISTANT', 'DEPARTMENT_ORGANIZER'].includes(user.role)
        ? 'departments'
        : 'dashboard'
    );
    if (church) {
      setWorkspace((prev) => ({ ...prev, church }));
    }
    await loadWorkspace(user);
  };

  const handleLogout = async () => {
    try {
      if (!isOffline && getAuthToken()) {
        const savedToken = getSavedWebFcmToken();
        if (savedToken) {
          await apiRequest('/api/notifications/fcm-token', {
            method: 'DELETE',
            body: JSON.stringify({ fcmToken: savedToken }),
          }).catch(() => {});
        }
        await apiRequest('/api/auth/logout', { method: 'POST' });
      }
    } catch {
      // ignore logout errors on expired sessions
    }
    clearSavedWebFcmToken();
    setAuthToken(null);
    setCurrentUser(null);
    setSyncNotice('');
    setWorkspace(EMPTY_WORKSPACE);
    await saveMeta('last_offline_user', null);
    await syncServiceWorkerActiveChurch(null);
  };

  const syncNow = useCallback(async (forceOnline = false) => {
    if (!currentUser?.churchId || (isOffline && !forceOnline)) return;
    const queue = await getSyncQueue(currentUser.churchId);
    if (!getAuthToken()) {
      if (queue.length > 0) {
        setSyncNotice(`Sign out and sign back in while online to upload ${queue.length} queued offline change(s).`);
      }
      return;
    }
    setSyncNotice('');
    if (queue.length > 0) {
      const res = await apiRequest<{ results: { id: string; status: string; message?: string }[]; syncedAt: string }>('/api/sync/push', {
        method: 'POST',
        body: JSON.stringify({ items: queue }),
      });
      const doneIds = res.results.filter((r) => r.status === 'synced').map((r) => r.id);
      await removeSyncQueueItems(doneIds);
      const issues = res.results.filter((x) => x.status === 'error' || x.status === 'conflict');
      for (const r of issues) {
        await markSyncItemError(r.id, r.message || (r.status === 'conflict' ? 'Sync conflict detected' : 'Sync error'));
      }
      if (issues.length > 0) {
        setSyncNotice(issues[0].message || `${issues.length} offline item(s) require attention before sync can complete.`);
      }
    }
    await loadWorkspace(currentUser);
  }, [currentUser, isOffline, loadWorkspace]);

  const handleToggleOffline = async (offline: boolean) => {
    setSimulatedOffline(offline);
    localStorage.setItem('ecclesia_sim_offline', String(offline));
    if (!offline && currentUser) {
      try {
        await syncNow(true);
      } catch (err: any) {
        setSyncNotice(err?.message || 'Could not complete background sync.');
      }
    }
  };

  // Automatic background sync when network returns, window regains focus, or periodic poll runs
  useEffect(() => {
    if (!currentUser?.churchId || isOffline || !getAuthToken()) return;
    const onFocus = () => {
      syncNow().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      syncNow().catch(() => {});
    }, 30000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [currentUser?.churchId, isOffline, syncNow]);

  useEffect(() => {
    if (browserOnline && !simulatedOffline && currentUser?.churchId && getAuthToken()) {
      syncNow().catch(() => {});
    }
  }, [browserOnline, simulatedOffline, currentUser?.churchId, syncNow]);

  // Keep active church ID synced to Service Worker and listen for foreground/background FCM church alerts
  useEffect(() => {
    if (!currentUser?.churchId) return;
    const activeChurchId = currentUser.churchId;
    syncServiceWorkerActiveChurch(activeChurchId);

    let unsubscribeFcm: (() => void) | null = null;
    subscribeForegroundFcmMessages(activeChurchId, (payload) => {
      if (!isValidFcmPayloadForChurch(payload.data?.churchId, activeChurchId)) return;
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const title = payload.notification?.title || payload.data?.title || 'Church Announcement';
        const body = payload.notification?.body || payload.data?.body || '';
        try {
          new Notification(title, { body, tag: payload.data?.announcementId || undefined });
        } catch {
          // ignore
        }
      }
      if (!isOffline && getAuthToken()) {
        loadWorkspace(currentUser).catch(() => {});
      }
    }).then((unsub) => {
      unsubscribeFcm = unsub;
    });

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'FCM_BACKGROUND_ANNOUNCEMENT') {
        if (!isValidFcmPayloadForChurch(event.data?.data?.churchId, activeChurchId)) return;
        if (!isOffline && getAuthToken()) {
          loadWorkspace(currentUser).catch(() => {});
        }
      } else if (event.data?.type === 'OPEN_ANNOUNCEMENT') {
        if (!isValidFcmPayloadForChurch(event.data?.data?.churchId, activeChurchId)) return;
        setActiveNav('announcements');
        window.dispatchEvent(new CustomEvent('ecclesia:open-announcements', { detail: event.data?.data }));
        if (!isOffline && getAuthToken()) {
          loadWorkspace(currentUser).catch(() => {});
        }
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      unsubscribeFcm?.();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [currentUser, isOffline, loadWorkspace]);

  const persistOfflineState = async (nextWs: WorkspaceState, queueItem?: SyncQueueItem) => {
    setWorkspace(nextWs);
    if (currentUser) {
      await saveWorkspaceCache(`${currentUser.id}_${currentUser.churchId || 'platform'}`, nextWs);
    }
    if (queueItem) {
      await enqueueSyncMutation(queueItem);
      await refreshQueueState(currentUser?.churchId);
    }
  };

  // ── ACTION HANDLERS (ONLINE + OFFLINE-FIRST) ────────────────────────────────
  const handleAddMember = async (data: Partial<Member>) => {
    if (!workspace.church || !currentUser) return;
    const id = `mem_${crypto.randomUUID()}`;
    const num = `${workspace.church.name.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 3)}-${new Date().getFullYear()}-${String(workspace.members.length + 1).padStart(4, '0')}`;
    const now = new Date().toISOString();
    const newMember: Member = {
      id,
      churchId: workspace.church.id,
      membershipNumber: num,
      fullName: data.fullName || '',
      photoUrl: data.photoUrl || '',
      gender: data.gender || 'Female',
      dateOfBirth: data.dateOfBirth || '',
      phone: data.phone || '',
      email: data.email || '',
      residentialAddress: data.residentialAddress || '',
      community: data.community || '',
      region: data.region || workspace.church.region,
      emergencyContact: data.emergencyContact || '',
      occupation: data.occupation || '',
      maritalStatus: data.maritalStatus || 'Single',
      dateJoined: data.dateJoined || now.slice(0, 10),
      baptismStatus: data.baptismStatus || 'Not Baptized',
      baptismDate: data.baptismDate || '',
      departmentId: data.departmentId || '',
      departmentName: data.departmentName || '',
      membershipCategory: data.membershipCategory || 'Full Member',
      assignedLeader: data.assignedLeader || workspace.church.pastorName,
      membershipStatus: data.membershipStatus || 'Active',
      previousChurch: data.previousChurch || '',
      qrPayload: encodeMemberQrPayload(workspace.church.id, id, num),
      history: [{ date: now.slice(0, 10), action: 'Registered', details: 'Added to register', actor: currentUser.fullName }],
      version: 1,
      createdAt: now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
    };

    if (isOffline) {
      await persistOfflineState(
        { ...workspace, members: [...workspace.members, newMember] },
        { id: `sq_${crypto.randomUUID()}`, churchId: workspace.church.id, entityType: 'member', entityId: id, operation: 'upsert', payload: newMember, version: 1, queuedAt: now, status: 'pending' }
      );
      return;
    }
    await apiRequest('/api/members', { method: 'POST', body: JSON.stringify(newMember) });
    await loadWorkspace(currentUser);
  };

  const handleUpdateMember = async (id: string, data: Partial<Member>) => {
    if (!currentUser) return;
    if (isOffline && workspace.church) {
      const now = new Date().toISOString();
      const existing = workspace.members.find((m) => m.id === id);
      if (!existing) return;
      const baseVersion = existing.version || 1;
      const updatedMember: Member = {
        ...existing,
        ...data,
        version: baseVersion + 1,
        updatedAt: now,
        syncStatus: 'pending',
        history: [
          ...(existing.history || []),
          { date: now.slice(0, 10), action: 'Updated Offline', details: 'Queued offline member update', actor: currentUser.fullName },
        ],
      };
      const updated = workspace.members.map((m) => (m.id === id ? updatedMember : m));
      await persistOfflineState(
        { ...workspace, members: updated },
        {
          id: `sq_${crypto.randomUUID()}`,
          churchId: workspace.church.id,
          entityType: 'member',
          entityId: id,
          operation: 'update',
          payload: { ...updatedMember, baseVersion },
          version: updatedMember.version,
          queuedAt: now,
          status: 'pending',
        }
      );
      return;
    }
    await apiRequest(`/api/members/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    await loadWorkspace(currentUser);
  };

  const handleRecordAttendance = async (data: any) => {
    if (!workspace.church || !currentUser) return;
    const member = workspace.members.find((m) => m.id === data.memberId);
    if (!member) return;
    const now = new Date().toISOString();
    const isCorrection = Boolean(data.isCorrection);
    const attendanceStatus = data.attendanceStatus || 'present';
    const recordId = data.id || `att_${crypto.randomUUID()}`;
    const existingLocal = workspace.attendance.find((a) => a.id === recordId);
    const record: AttendanceRecord & { baseVersion?: number } = {
      id: recordId,
      churchId: workspace.church.id,
      memberId: member.id,
      memberName: member.fullName,
      membershipNumber: member.membershipNumber,
      date: data.date,
      serviceType: data.serviceType,
      departmentId: data.departmentId || '',
      eventId: data.eventId || '',
      arrivalTime: data.arrivalTime,
      method: data.method,
      recordedBy: existingLocal?.recordedBy || currentUser.fullName,
      attendanceStatus,
      isCorrection,
      correctionNote: data.correctionNote || '',
      correctedBy: isCorrection ? currentUser.fullName : existingLocal?.correctedBy || '',
      correctedAt: isCorrection ? now : existingLocal?.correctedAt || '',
      version: existingLocal ? existingLocal.version + (isCorrection ? 1 : 0) : 1,
      createdAt: existingLocal?.createdAt || now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
      ...(data.baseVersion !== undefined ? { baseVersion: data.baseVersion } : {}),
    };

    if (isOffline) {
      const nextAttendance = existingLocal
        ? workspace.attendance.map((a) => (a.id === record.id ? record : a))
        : [record, ...workspace.attendance];
      await persistOfflineState(
        { ...workspace, attendance: nextAttendance },
        {
          id: `sq_${crypto.randomUUID()}`,
          churchId: workspace.church.id,
          entityType: 'attendance',
          entityId: record.id,
          operation: isCorrection ? 'correct' : 'upsert',
          payload: record,
          version: record.version,
          queuedAt: now,
          status: 'pending',
        }
      );
      return;
    }
    await apiRequest('/api/attendance', { method: 'POST', body: JSON.stringify(record) });
    await loadWorkspace(currentUser);
  };

  const handleRecordTransaction = async (data: Partial<FinancialTransaction>) => {
    if (!workspace.church || !currentUser) return;
    const now = new Date().toISOString();
    const tx: FinancialTransaction = {
      id: `tx_${crypto.randomUUID()}`,
      churchId: workspace.church.id,
      kind: data.kind || 'income',
      categoryId: data.categoryId || '',
      categoryName: data.categoryName || '',
      amount: Number(data.amount || 0),
      currency: workspace.church.currency,
      date: data.date || now.slice(0, 10),
      paymentMethod: data.paymentMethod || 'Cash',
      transactionReference: data.transactionReference || '',
      paymentStatus: data.paymentStatus || 'Recorded',
      description: data.description || '',
      recordingOfficerId: currentUser.id,
      recordingOfficerName: currentUser.fullName,
      version: 1,
      createdAt: now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
    };

    if (isOffline) {
      await persistOfflineState(
        { ...workspace, transactions: [tx, ...workspace.transactions] },
        { id: `sq_${crypto.randomUUID()}`, churchId: workspace.church.id, entityType: 'transaction', entityId: tx.id, operation: 'upsert', payload: tx, version: 1, queuedAt: now, status: 'pending' }
      );
      return;
    }
    await apiRequest('/api/finance/transactions', { method: 'POST', body: JSON.stringify(tx) });
    await loadWorkspace(currentUser);
  };

  const handleSaveNote = async (note: Partial<SecretaryNote>) => {
    if (!workspace.church || !currentUser) return;
    const now = new Date().toISOString();
    const id = note.id || `note_${crypto.randomUUID()}`;
    const baseVersion = note.id ? note.version || 1 : undefined;
    const fullNote: SecretaryNote & { baseVersion?: number } = {
      id,
      churchId: workspace.church.id,
      authorUserId: currentUser.id,
      folder: note.folder || 'General',
      title: note.title || 'Untitled Note',
      content: note.content || '',
      pinned: Boolean(note.pinned),
      linkedMeetingId: note.linkedMeetingId || '',
      history: [{ timestamp: now, summary: 'Saved' }],
      version: (note.version || 0) + 1,
      createdAt: note.createdAt || now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
      ...(baseVersion !== undefined ? { baseVersion } : {}),
    };

    if (isOffline) {
      const nextNotes = workspace.secretaryNotes.some((n) => n.id === id)
        ? workspace.secretaryNotes.map((n) => (n.id === id ? fullNote : n))
        : [fullNote, ...workspace.secretaryNotes];
      await persistOfflineState(
        { ...workspace, secretaryNotes: nextNotes },
        { id: `sq_${crypto.randomUUID()}`, churchId: workspace.church.id, entityType: 'secretary_note', entityId: id, operation: 'upsert', payload: fullNote, version: fullNote.version, queuedAt: now, status: 'pending' }
      );
      return;
    }
    await apiRequest('/api/secretary/notes', { method: 'POST', body: JSON.stringify(fullNote) });
    await loadWorkspace(currentUser);
  };

  const handleCreateAnnouncement = async (data: Partial<Announcement>) => {
    if (!workspace.church || !currentUser) return;
    const now = new Date().toISOString();
    const id = `ann_${crypto.randomUUID()}`;
    const dept = workspace.departments.find((d) => d.id === data.targetDepartmentId);
    const newAnn: Announcement = {
      id,
      churchId: workspace.church.id,
      title: data.title || '',
      body: data.body || '',
      priority: data.priority === 'emergency' ? 'emergency' : 'normal',
      targetType: data.targetType || 'all',
      targetDepartmentId: data.targetDepartmentId || '',
      targetDepartmentName: dept?.name || '',
      targetGroup: data.targetGroup || '',
      targetMemberIds: data.targetMemberIds || [],
      channels: ['in_app'],
      deliveryStatus: isOffline ? 'pending_sync' : 'published_in_app',
      scheduledFor: data.scheduledFor || '',
      publishedAt: now,
      authorName: currentUser.fullName,
      version: 1,
      createdAt: now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
    };

    if (isOffline) {
      await persistOfflineState(
        { ...workspace, announcements: [newAnn, ...workspace.announcements] },
        {
          id: `sq_${crypto.randomUUID()}`,
          churchId: workspace.church.id,
          entityType: 'announcement',
          entityId: id,
          operation: 'upsert',
          payload: newAnn,
          version: 1,
          queuedAt: now,
          status: 'pending',
        }
      );
      return;
    }

    await apiRequest('/api/announcements', { method: 'POST', body: JSON.stringify(newAnn) });
    await loadWorkspace(currentUser);
  };

  const handleMarkAnnouncementRead = async (announcementId: string) => {
    if (!workspace.church || !currentUser) return;
    const now = new Date().toISOString();

    const updatedDeliveries = workspace.announcementDeliveries.map((d) => {
      const matchesRecipient =
        (d.recipientUserId && d.recipientUserId === currentUser.id) ||
        (Boolean(currentUser.memberId) && d.recipientMemberId === currentUser.memberId);
      if (d.announcementId === announcementId && matchesRecipient) {
        return {
          ...d,
          deliveryStatus: 'read' as const,
          deliveredAt: d.deliveredAt || now,
          readAt: d.readAt || now,
          updatedAt: now,
        };
      }
      return d;
    });

    if (isOffline) {
      await persistOfflineState(
        { ...workspace, announcementDeliveries: updatedDeliveries },
        {
          id: `sq_${crypto.randomUUID()}`,
          churchId: workspace.church.id,
          entityType: 'announcement_read',
          entityId: announcementId,
          operation: 'upsert',
          payload: { announcementId, readAt: now, deliveredAt: now },
          version: 1,
          queuedAt: now,
          status: 'pending',
        }
      );
      return;
    }

    await apiRequest(`/api/announcements/${announcementId}/read`, { method: 'POST' });
    await loadWorkspace(currentUser);
  };

  const handleEnableBrowserNotifications = async (): Promise<string> => {
    if (!currentUser?.churchId) return 'Sign in to a church workspace first.';
    await syncServiceWorkerActiveChurch(currentUser.churchId);
    const result = await requestWebFcmToken();
    if (!result.permissionGranted) {
      return result.reason;
    }
    if (!result.token || !result.isRealFcmToken) {
      return result.reason;
    }
    const res = await apiRequest<{ ok: boolean; fcmConfigured: boolean }>('/api/notifications/fcm-token', {
      method: 'POST',
      body: JSON.stringify({
        fcmToken: result.token,
        platform: 'web',
        deviceLabel: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 60) : 'Web Browser',
      }),
    });
    return res.fcmConfigured
      ? result.reason
      : 'Web FCM token saved! Add FCM_SERVICE_ACCOUNT on the server to push live background alerts; automatic sync is active now.';
  };

  // ── PUBLIC ROUTE RENDERING ──────────────────────────────────────────────────
  if (publicInviteToken) {
    return (
      <PublicInviteView
        token={publicInviteToken}
        onExitToApp={() => {
          setPublicInviteToken(null);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  if (showDownloadPage) {
    return (
      <PublicDownloadView
        onBack={() => {
          setShowDownloadPage(false);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  if (!currentUser) {
    return (
      <AuthOnboardingView
        onAuthenticated={handleAuthenticated}
        onOpenDownloadPage={() => setShowDownloadPage(true)}
      />
    );
  }

  // ── ROLE-BASED NAVIGATION ITEMS ─────────────────────────────────────────────
  const church = workspace.church;
  const isAdminTier = currentUser.role === 'CHURCH_ADMIN' || currentUser.role === 'ADMINISTRATOR';
  const isLeadershipTier = isAdminTier || currentUser.role === 'PASTOR';
  const isDeptStaff = [
    'DEPARTMENT_LEADER',
    'DEPARTMENT_ASSISTANT',
    'DEPARTMENT_SECRETARY',
    'DEPARTMENT_ORGANIZER',
    'DEPARTMENT_TREASURER',
  ].includes(currentUser.role);
  const canViewFinance =
    isAdminTier ||
    currentUser.role === 'FINANCE_OFFICER' ||
    currentUser.role === 'DEPARTMENT_TREASURER' ||
    (currentUser.role === 'PASTOR' && currentUser.permissions.viewFinanceSummary);

  const authorizedWorkspaces = currentUser.accessProfile?.authorizedWorkspaces || [];
  const hasAppointedWorkspaces = authorizedWorkspaces.length > 0;

  const navItems: { id: NavSection; label: string; icon: any }[] = (() => {
    if (currentUser.role === 'SUPER_ADMIN') {
      return [{ id: 'dashboard', label: 'Platform Console', icon: Shield }];
    }
    if (currentUser.role === 'MEMBER') {
      const memberItems: { id: NavSection; label: string; icon: any }[] = [
        { id: 'dashboard', label: 'Member App', icon: Users },
      ];
      if (hasAppointedWorkspaces) {
        memberItems.push({ id: 'workspaces', label: 'My Workspaces', icon: Briefcase });
      }
      memberItems.push({ id: 'ministry', label: 'Ministry Hub', icon: HeartHandshake });
      memberItems.push({ id: 'bible', label: 'Offline Bible', icon: BookOpen });
      return memberItems;
    }
    const items: { id: NavSection; label: string; icon: any }[] = [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ];
    if (hasAppointedWorkspaces) {
      items.push({ id: 'workspaces', label: 'My Workspaces', icon: Briefcase });
    }
    if (isLeadershipTier) {
      items.push({ id: 'members', label: 'Members', icon: Users });
    }
    if (isLeadershipTier || currentUser.role === 'SECRETARY' || isDeptStaff) {
      items.push({ id: 'attendance', label: 'Attendance', icon: UserCheck });
    }
    if (canViewFinance) {
      items.push({ id: 'finance', label: 'Finance', icon: CreditCard });
    }
    if (isLeadershipTier || isDeptStaff) {
      items.push({ id: 'departments', label: 'Departments', icon: Activity });
    }
    if (isLeadershipTier || currentUser.role === 'DEPARTMENT_LEADER') {
      items.push({ id: 'leadership', label: 'Leadership Builder', icon: Shield });
    }
    items.push({ id: 'operations', label: 'Operations Hub', icon: Layers });
    items.push({ id: 'ministry', label: 'Ministry Hub', icon: HeartHandshake });
    if (isLeadershipTier || currentUser.role === 'SECRETARY' || isDeptStaff) {
      items.push({ id: 'events', label: 'Events', icon: Calendar });
      items.push({ id: 'announcements', label: 'Announcements', icon: Megaphone });
    }
    if (isLeadershipTier || currentUser.role === 'SECRETARY' || currentUser.role === 'DEPARTMENT_SECRETARY') {
      items.push({ id: 'secretary', label: 'Secretary & Voice', icon: FileText });
    }
    if (isLeadershipTier || currentUser.role === 'FINANCE_OFFICER' || currentUser.role === 'DEPARTMENT_TREASURER') {
      items.push({ id: 'reports', label: 'Reports', icon: FileText });
      items.push({ id: 'analytics', label: 'Analytics', icon: BarChart3 });
    }
    items.push({ id: 'bible', label: 'Offline Bible', icon: BookOpen });
    if (isAdminTier) {
      items.push({ id: 'users', label: 'User Management', icon: Shield });
      items.push({ id: 'backup', label: 'Backup', icon: Database });
      items.push({ id: 'settings', label: 'Settings', icon: Settings });
    }
    items.push({ id: 'sync', label: 'Sync Status', icon: RefreshCw });
    return items;
  })();

  const today = new Date().toISOString().slice(0, 10);
  const todaysAttendance = workspace.attendance.filter((a) => a.date === today).length;
  const finSummary = calculateFinanceSummary(workspace.transactions);
  const myMemberProfile = workspace.members.find((m) => m.id === currentUser.memberId);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform lg:static lg:translate-x-0 no-print ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <ChurchLogoMark logoUrl={church?.logoUrl} churchName={church?.name || 'Ecclesia Register'} size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{church?.name || 'Ecclesia Platform'}</div>
              <div className="text-[11px] font-mono text-slate-500 truncate">{church?.churchCode || 'SUPER ADMIN'}</div>
            </div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" className="lg:hidden p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main workspace navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { setActiveNav(item.id); setSidebarOpen(false); }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${active ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'sync' && pendingQueue.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums">{pendingQueue.length}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-2 py-1.5 text-xs">
            <div className="font-semibold truncate">{currentUser.fullName}</div>
            <div className="text-[11px] text-slate-500 truncate">{currentUser.role.replace('_', ' ')}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="h-14 px-4 lg:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Open menu" className="lg:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold truncate">
              {navItems.find((n) => n.id === activeNav)?.label || 'Dashboard'}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleOffline(!simulatedOffline)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${isOffline ? 'border-amber-500 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'}`}
            >
              {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5 text-emerald-600" />}
              <span>{isOffline ? `Offline (${pendingQueue.length} queued)` : 'Online'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {syncNotice && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2" role="status">
              <span>{syncNotice}</span>
              <button type="button" onClick={() => setSyncNotice('')} aria-label="Dismiss sync notice">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {loadingWorkspace && !workspace.church && currentUser.role !== 'SUPER_ADMIN' ? (
            <ModuleLoadingFallback label="Loading church workspace..." />
          ) : currentUser.role === 'SUPER_ADMIN' ? (
            <ErrorBoundary title="Platform Console">
              <Suspense fallback={<ModuleLoadingFallback label="Loading platform console..." />}>
                <SuperAdminConsole
                  churches={workspace.churches || []}
                  churchStats={workspace.churchStats || []}
                  releases={workspace.releases}
                  users={workspace.users}
                  auditLogs={workspace.auditLogs}
                  onPublishRelease={async (data) => {
                    await apiRequest('/api/super-admin/releases', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onToggleUserStatus={async (id, status) => {
                    await apiRequest(`/api/super-admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
                    await loadWorkspace(currentUser);
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          ) : currentUser.role === 'MEMBER' && church ? (
            activeNav === 'workspaces' && currentUser.accessProfile && hasAppointedWorkspaces ? (
              <ErrorBoundary title="My Appointed Workspaces">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Appointed Workspaces..." />}>
                  <AppointedWorkspaceView
                    accessProfile={currentUser.accessProfile}
                    onNavigateTool={(target, deptId) => {
                      if (deptId) {
                        setWorkspaceDeptFilter(deptId);
                      }
                      setActiveNav(target);
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : activeNav === 'operations' && hasAppointedWorkspaces ? (
              <ErrorBoundary title="Operations Hub">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Operations Hub..." />}>
                  <OperationsHubModule
                    currentUser={currentUser}
                    church={church}
                    departments={workspace.departments}
                    members={workspace.members}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : activeNav === 'attendance' && hasAppointedWorkspaces ? (
              <ErrorBoundary title="Attendance">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Attendance..." />}>
                  <AttendanceModule
                    church={church}
                    members={workspace.members}
                    departments={workspace.departments}
                    events={workspace.events}
                    attendance={workspace.attendance}
                    isOffline={isOffline}
                    defaultDepartmentId={workspaceDeptFilter}
                    onRefresh={() => loadWorkspace(currentUser)}
                    onRecordAttendance={handleRecordAttendance}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : activeNav === 'departments' && hasAppointedWorkspaces ? (
              <ErrorBoundary title="Departments">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Departments..." />}>
                  <DepartmentsModule
                    currentUser={currentUser}
                    departments={workspace.departments}
                    members={workspace.members}
                    activities={workspace.departmentActivities}
                    reports={workspace.departmentReports}
                    referrals={workspace.referrals}
                    onCreateDepartment={async (data) => {
                      await apiRequest('/api/departments', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onUpdateDepartment={async (id, data) => {
                      await apiRequest(`/api/departments/${id}`, { method: 'PUT', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onCreateActivity={async (data) => {
                      await apiRequest('/api/departments/activities', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onSubmitReport={async (data) => {
                      await apiRequest('/api/departments/reports', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onReviewReport={async (id, status, comments) => {
                      await apiRequest(`/api/departments/reports/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status, comments }) });
                      await loadWorkspace(currentUser);
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (activeNav === 'events' || activeNav === 'announcements') && hasAppointedWorkspaces ? (
              <ErrorBoundary title="Events & Announcements">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Events..." />}>
                  <EventsAnnouncementsModule
                    church={church}
                    events={workspace.events}
                    announcements={workspace.announcements}
                    announcementDeliveries={workspace.announcementDeliveries}
                    departments={workspace.departments}
                    members={workspace.members}
                    fcmStatus={workspace.fcmStatus}
                    canCreate={false}
                    isOffline={isOffline}
                    onCreateEvent={async (data) => {
                      await apiRequest('/api/events', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onCreateAnnouncement={handleCreateAnnouncement}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : activeNav === 'secretary' && hasAppointedWorkspaces ? (
              <ErrorBoundary title="Secretary Workspace">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Notes & Minutes..." />}>
                  <SecretaryWorkspaceModule
                    church={church}
                    notes={workspace.secretaryNotes}
                    minutes={workspace.meetingMinutes}
                    canApproveMinutes={false}
                    onSaveNote={handleSaveNote}
                    onDeleteNote={async (id) => {
                      try {
                        await apiRequest(`/api/secretary/notes/${id}`, { method: 'DELETE' });
                      } catch (err: any) {
                        if (err?.status !== 404) throw err;
                      }
                      await loadWorkspace(currentUser);
                    }}
                    onSaveMinute={async (data) => {
                      await apiRequest('/api/secretary/minutes', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onApproveMinute={async (id) => {
                      await apiRequest(`/api/secretary/minutes/${id}/approve`, { method: 'PATCH' });
                      await loadWorkspace(currentUser);
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : activeNav === 'ministry' ? (
              <ErrorBoundary title="Ministry Hub">
                <Suspense fallback={<ModuleLoadingFallback label="Loading Ministry Hub..." />}>
                  <MinistryHubModule currentUser={currentUser} />
                </Suspense>
              </ErrorBoundary>
            ) : activeNav === 'bible' ? (
              <ErrorBoundary title="Bible Reader">
                <Suspense fallback={<ModuleLoadingFallback label="Opening Offline Bible..." />}>
                  <OfflineBibleModule
                    bookmarks={workspace.bibleBookmarks}
                    notes={workspace.bibleNotes}
                    onSaveBookmark={async (data) => {
                      await apiRequest('/api/bible/bookmarks', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                    onDeleteBookmark={async (id) => {
                      await apiRequest(`/api/bible/bookmarks/${id}`, { method: 'DELETE' });
                      await loadWorkspace(currentUser);
                    }}
                    onSaveBibleNote={async (data) => {
                      await apiRequest('/api/bible/notes', { method: 'POST', body: JSON.stringify(data) });
                      await loadWorkspace(currentUser);
                    }}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
            <ErrorBoundary title="Member Portal">
              <Suspense fallback={<ModuleLoadingFallback label="Loading Member App..." />}>
            <MemberPortalModule
              church={church}
              currentUser={currentUser}
              memberProfile={myMemberProfile}
              departments={workspace.departments}
              announcements={workspace.announcements}
              announcementDeliveries={workspace.announcementDeliveries}
              fcmStatus={workspace.fcmStatus}
              isOffline={isOffline}
              lastSyncedAt={lastSyncedAt}
              events={workspace.events}
              attendance={workspace.attendance}
              invitations={workspace.invitations}
              referrals={workspace.referrals}
              profileRequests={workspace.profileRequests}
              bibleBookmarks={workspace.bibleBookmarks}
              bibleNotes={workspace.bibleNotes}
              onCreateInvitation={async () => {
                await apiRequest('/api/invitations', { method: 'POST', body: JSON.stringify({}) });
                await loadWorkspace(currentUser);
              }}
              onSubmitProfileRequest={async (changes) => {
                await apiRequest('/api/members/profile-request', { method: 'POST', body: JSON.stringify({ changes }) });
                await loadWorkspace(currentUser);
              }}
              onToggleEventRsvp={async (eventId) => {
                await apiRequest(`/api/events/${eventId}/rsvp`, { method: 'POST' });
                await loadWorkspace(currentUser);
              }}
              onMarkAnnouncementRead={handleMarkAnnouncementRead}
              onEnableBrowserNotifications={handleEnableBrowserNotifications}
              onOpenPublicInvitePreview={(token) => setPublicInviteToken(token)}
              onSaveBibleBookmark={async (data) => {
                await apiRequest('/api/bible/bookmarks', { method: 'POST', body: JSON.stringify(data) });
                await loadWorkspace(currentUser);
              }}
              onDeleteBibleBookmark={async (id) => {
                await apiRequest(`/api/bible/bookmarks/${id}`, { method: 'DELETE' });
                await loadWorkspace(currentUser);
              }}
              onSaveBibleNote={async (data) => {
                await apiRequest('/api/bible/notes', { method: 'POST', body: JSON.stringify(data) });
                await loadWorkspace(currentUser);
              }}
            />
              </Suspense>
            </ErrorBoundary>
            )
          ) : church ? (
            <ErrorBoundary title="Workspace Module">
            <Suspense fallback={<ModuleLoadingFallback />}>
              {activeNav === 'dashboard' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <ChurchLogoMark logoUrl={church.logoUrl} churchName={church.name} size="lg" />
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {church.churchCode} · {church.location}, {church.region}
                        </p>
                        <h1 className="text-2xl font-bold">{church.name}</h1>
                        <p className="text-xs text-slate-500">Senior Pastor: {church.pastorName}</p>
                      </div>
                    </div>
                  </div>

                  {/* Primary KPI Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <div className="text-xs text-slate-500">Total Registered Members</div>
                      <div className="text-2xl font-bold tabular-nums mt-1">{workspace.members.length}</div>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <div className="text-xs text-slate-500">Today's Attendance</div>
                      <div className="text-2xl font-bold tabular-nums mt-1">{todaysAttendance}</div>
                    </div>
                    {canViewFinance ? (
                      <>
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <div className="text-xs text-slate-500">Church Income</div>
                          <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                            {church.currency} {finSummary.totalIncome.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <div className="text-xs text-slate-500">Church Expenditure</div>
                          <div className="text-2xl font-bold tabular-nums mt-1">
                            {church.currency} {finSummary.totalExpenditure.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <div className="text-xs text-slate-500">Active Departments</div>
                          <div className="text-2xl font-bold tabular-nums mt-1">{workspace.departments.length}</div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                          <div className="text-xs text-slate-500">Sync Status</div>
                          <div className="text-sm font-bold mt-2">{isOffline ? `Offline (${pendingQueue.length} pending)` : 'Synchronized'}</div>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold">Upcoming Events</h3>
                        <button type="button" onClick={() => setActiveNav('events')} className="text-xs font-semibold text-amber-700 dark:text-amber-400">View Calendar</button>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {workspace.events.slice(0, 4).map((ev) => (
                          <div key={ev.id} className="py-2.5 flex justify-between gap-2">
                            <div>
                              <div className="font-semibold">{ev.title}</div>
                              <div className="text-slate-500">{ev.location}</div>
                            </div>
                            <span className="tabular-nums text-slate-500">{ev.date}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold">Recent Announcements</h3>
                        <button type="button" onClick={() => setActiveNav('announcements')} className="text-xs font-semibold text-amber-700 dark:text-amber-400">Open Center</button>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {workspace.announcements.slice(0, 4).map((a) => (
                          <div key={a.id} className="py-2.5">
                            <div className="font-semibold">{a.title}</div>
                            <div className="text-slate-500 line-clamp-1">{a.body}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeNav === 'members' && (
                <MemberManagementModule
                  church={church}
                  members={workspace.members}
                  departments={workspace.departments}
                  referrals={workspace.referrals}
                  profileRequests={workspace.profileRequests}
                  canEdit={isLeadershipTier}
                  onAddMember={handleAddMember}
                  onUpdateMember={handleUpdateMember}
                  onBulkImport={async (rows) => {
                    const res = await apiRequest<{ imported: number; skippedDuplicates: number }>('/api/members/import', {
                      method: 'POST',
                      body: JSON.stringify({ records: rows }),
                    });
                    await loadWorkspace(currentUser);
                    return res;
                  }}
                  onReviewReferral={async (id, decision) => {
                    await apiRequest(`/api/referrals/${id}/review`, { method: 'POST', body: JSON.stringify({ decision }) });
                    await loadWorkspace(currentUser);
                  }}
                  onReviewProfileRequest={async (id, decision) => {
                    await apiRequest(`/api/members/profile-request/${id}/review`, { method: 'POST', body: JSON.stringify({ decision }) });
                    await loadWorkspace(currentUser);
                  }}
                />
              )}

              {activeNav === 'attendance' && (
                <AttendanceModule
                  church={church}
                  members={workspace.members}
                  departments={workspace.departments}
                  events={workspace.events}
                  attendance={workspace.attendance}
                  isOffline={isOffline}
                  defaultDepartmentId={workspaceDeptFilter || currentUser.assignedDepartmentId || ''}
                  onRefresh={() => loadWorkspace(currentUser)}
                  onRecordAttendance={handleRecordAttendance}
                />
              )}

              {activeNav === 'finance' && canViewFinance && (
                <FinanceModule
                  church={church}
                  categories={workspace.categories}
                  transactions={workspace.transactions}
                  auditLogs={workspace.auditLogs}
                  canRecord={isAdminTier || currentUser.role === 'FINANCE_OFFICER' || currentUser.role === 'DEPARTMENT_TREASURER'}
                  canEditTransactions={isAdminTier || (currentUser.role === 'FINANCE_OFFICER' && currentUser.permissions.editTransactions)}
                  canManageCategories={isAdminTier || (currentUser.role === 'FINANCE_OFFICER' && currentUser.permissions.manageCategories)}
                  onCreateCategory={async (data) => {
                    await apiRequest('/api/finance/categories', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onUpdateCategory={async (id, data) => {
                    await apiRequest(`/api/finance/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onRecordTransaction={handleRecordTransaction}
                  onCorrectTransaction={async (id, data) => {
                    await apiRequest(`/api/finance/transactions/${id}`, { method: 'PUT', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                />
              )}

              {activeNav === 'departments' && (
                <DepartmentsModule
                  currentUser={currentUser}
                  departments={workspace.departments}
                  members={workspace.members}
                  activities={workspace.departmentActivities}
                  reports={workspace.departmentReports}
                  referrals={workspace.referrals}
                  onCreateDepartment={async (data) => {
                    await apiRequest('/api/departments', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onUpdateDepartment={async (id, data) => {
                    await apiRequest(`/api/departments/${id}`, { method: 'PUT', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onCreateActivity={async (data) => {
                    await apiRequest('/api/departments/activities', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onSubmitReport={async (data) => {
                    await apiRequest('/api/departments/reports', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onReviewReport={async (id, status, comments) => {
                    await apiRequest(`/api/departments/reports/${id}/review`, { method: 'PATCH', body: JSON.stringify({ status, comments }) });
                    await loadWorkspace(currentUser);
                  }}
                />
              )}

              {activeNav === 'leadership' && (isLeadershipTier || currentUser.role === 'DEPARTMENT_LEADER') && (
                <ErrorBoundary title="Leadership Builder">
                  <LeadershipBuilderModule
                    currentUser={currentUser}
                    departments={workspace.departments}
                    members={workspace.members}
                    onRefreshWorkspace={async () => {
                      await loadWorkspace(currentUser);
                      try {
                        const me = await apiRequest<{ user: UserAccount }>('/api/auth/me');
                        if (me.user) setCurrentUser(me.user);
                      } catch {}
                    }}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'workspaces' && currentUser.accessProfile && (
                <ErrorBoundary title="My Appointed Workspaces">
                  <AppointedWorkspaceView
                    accessProfile={currentUser.accessProfile}
                    onNavigateTool={(target, deptId) => {
                      if (deptId) setWorkspaceDeptFilter(deptId);
                      setActiveNav(target);
                    }}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'operations' && (
                <ErrorBoundary title="Operations Hub">
                  <OperationsHubModule
                    currentUser={currentUser}
                    church={church}
                    departments={workspace.departments}
                    members={workspace.members}
                  />
                </ErrorBoundary>
              )}

              {activeNav === 'ministry' && (
                <ErrorBoundary title="Ministry Hub">
                  <MinistryHubModule currentUser={currentUser} />
                </ErrorBoundary>
              )}

              {(activeNav === 'events' || activeNav === 'announcements') && (
                <EventsAnnouncementsModule
                  church={church}
                  events={workspace.events}
                  announcements={workspace.announcements}
                  announcementDeliveries={workspace.announcementDeliveries}
                  departments={workspace.departments}
                  members={workspace.members}
                  fcmStatus={workspace.fcmStatus}
                  canCreate={true}
                  isOffline={isOffline}
                  onCreateEvent={async (data) => {
                    await apiRequest('/api/events', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onCreateAnnouncement={handleCreateAnnouncement}
                />
              )}

              {(activeNav === 'reports' || activeNav === 'analytics') && (
                <AnalyticsReportsModule
                  church={church}
                  members={workspace.members}
                  attendance={workspace.attendance}
                  transactions={workspace.transactions}
                  departments={workspace.departments}
                  referrals={workspace.referrals}
                  canViewFinance={canViewFinance}
                />
              )}

              {activeNav === 'secretary' && (
                <SecretaryWorkspaceModule
                  church={church}
                  notes={workspace.secretaryNotes}
                  minutes={workspace.meetingMinutes}
                  canApproveMinutes={isLeadershipTier}
                  onSaveNote={handleSaveNote}
                  onDeleteNote={async (id) => {
                    if (isOffline && workspace.church) {
                      const now = new Date().toISOString();
                      await persistOfflineState(
                        { ...workspace, secretaryNotes: workspace.secretaryNotes.filter((n) => n.id !== id) },
                        {
                          id: `sq_${crypto.randomUUID()}`,
                          churchId: workspace.church.id,
                          entityType: 'secretary_note',
                          entityId: id,
                          operation: 'delete',
                          payload: { id },
                          version: 1,
                          queuedAt: now,
                          status: 'pending',
                        }
                      );
                      return;
                    }
                    try {
                      await apiRequest(`/api/secretary/notes/${id}`, { method: 'DELETE' });
                    } catch (err) {
                      if (!(err instanceof ApiHttpError && err.status === 404)) {
                        throw err;
                      }
                    }
                    await loadWorkspace(currentUser);
                  }}
                  onSaveMinute={async (min) => {
                    if (isOffline && workspace.church) {
                      const now = new Date().toISOString();
                      const id = min.id || `min_${crypto.randomUUID()}`;
                      const baseVersion = min.id ? min.version || 1 : undefined;
                      const fullMin: MeetingMinute & { baseVersion?: number } = {
                        id,
                        churchId: workspace.church.id,
                        title: min.title || 'Church Meeting',
                        date: min.date || now.slice(0, 10),
                        venue: min.venue || workspace.church.location,
                        chairperson: min.chairperson || workspace.church.pastorName,
                        secretaryName: min.secretaryName || currentUser.fullName,
                        attendees: min.attendees || [],
                        agenda: min.agenda || '',
                        discussions: min.discussions || '',
                        decisions: min.decisions || '',
                        actionPoints: min.actionPoints || [],
                        approvalStatus: min.approvalStatus || 'draft',
                        approvedBy: min.approvedBy,
                        version: (min.version || 0) + 1,
                        createdAt: min.createdAt || now,
                        updatedAt: now,
                        syncStatus: 'pending',
                        ...(baseVersion !== undefined ? { baseVersion } : {}),
                      };
                      const nextMins = workspace.meetingMinutes.some((m) => m.id === id)
                        ? workspace.meetingMinutes.map((m) => (m.id === id ? fullMin : m))
                        : [fullMin, ...workspace.meetingMinutes];
                      await persistOfflineState(
                        { ...workspace, meetingMinutes: nextMins },
                        {
                          id: `sq_${crypto.randomUUID()}`,
                          churchId: workspace.church.id,
                          entityType: 'meeting_minute',
                          entityId: id,
                          operation: min.id ? 'update' : 'upsert',
                          payload: fullMin,
                          version: fullMin.version,
                          queuedAt: now,
                          status: 'pending',
                        }
                      );
                      return;
                    }
                    await apiRequest('/api/secretary/minutes', { method: 'POST', body: JSON.stringify(min) });
                    await loadWorkspace(currentUser);
                  }}
                  onApproveMinute={async (id) => {
                    await apiRequest(`/api/secretary/minutes/${id}/approve`, { method: 'PATCH' });
                    await loadWorkspace(currentUser);
                  }}
                />
              )}

              {activeNav === 'bible' && (
                <ErrorBoundary title="Bible Reader">
                <OfflineBibleModule
                  bookmarks={workspace.bibleBookmarks}
                  notes={workspace.bibleNotes}
                  onSaveBookmark={async (data) => {
                    if (isOffline && workspace.church) {
                      const now = new Date().toISOString();
                      const bm: BibleBookmark = {
                        id: `bm_${crypto.randomUUID()}`,
                        userId: currentUser.id,
                        churchId: workspace.church.id,
                        translation: data.translation,
                        book: data.book,
                        chapter: data.chapter,
                        verse: data.verse,
                        verseText: data.verseText,
                        highlightColor: data.highlightColor,
                        createdAt: now,
                      };
                      await persistOfflineState(
                        { ...workspace, bibleBookmarks: [bm, ...workspace.bibleBookmarks] },
                        {
                          id: `sq_${crypto.randomUUID()}`,
                          churchId: workspace.church.id,
                          entityType: 'bible_bookmark',
                          entityId: bm.id,
                          operation: 'upsert',
                          payload: bm,
                          version: 1,
                          queuedAt: now,
                          status: 'pending',
                        }
                      );
                      return;
                    }
                    await apiRequest('/api/bible/bookmarks', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onDeleteBookmark={async (id) => {
                    if (isOffline && workspace.church) {
                      const now = new Date().toISOString();
                      await persistOfflineState(
                        { ...workspace, bibleBookmarks: workspace.bibleBookmarks.filter((b) => b.id !== id) },
                        {
                          id: `sq_${crypto.randomUUID()}`,
                          churchId: workspace.church.id,
                          entityType: 'bible_bookmark',
                          entityId: id,
                          operation: 'delete',
                          payload: { id },
                          version: 1,
                          queuedAt: now,
                          status: 'pending',
                        }
                      );
                      return;
                    }
                    await apiRequest(`/api/bible/bookmarks/${id}`, { method: 'DELETE' });
                    await loadWorkspace(currentUser);
                  }}
                  onSaveBibleNote={async (data) => {
                    if (isOffline && workspace.church) {
                      const now = new Date().toISOString();
                      const note: BibleNote = {
                        id: `bn_${crypto.randomUUID()}`,
                        userId: currentUser.id,
                        churchId: workspace.church.id,
                        translation: data.translation,
                        book: data.book,
                        chapter: data.chapter,
                        verse: data.verse,
                        noteText: data.noteText,
                        createdAt: now,
                        updatedAt: now,
                      };
                      await persistOfflineState(
                        { ...workspace, bibleNotes: [note, ...workspace.bibleNotes] },
                        {
                          id: `sq_${crypto.randomUUID()}`,
                          churchId: workspace.church.id,
                          entityType: 'bible_note',
                          entityId: note.id,
                          operation: 'upsert',
                          payload: note,
                          version: 1,
                          queuedAt: now,
                          status: 'pending',
                        }
                      );
                      return;
                    }
                    await apiRequest('/api/bible/notes', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                />
                </ErrorBoundary>
              )}

              {activeNav === 'users' && isAdminTier && (
                <UserManagementPanel
                  users={workspace.users}
                  departments={workspace.departments}
                  invitations={workspace.invitations}
                  onInviteUser={async (data) => {
                    await apiRequest('/api/users/invite', { method: 'POST', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onUpdatePermissions={async (id, data) => {
                    await apiRequest(`/api/users/${id}/permissions`, { method: 'PATCH', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onToggleInvitation={async (id, action) => {
                    await apiRequest(`/api/invitations/${id}`, { method: 'PATCH', body: JSON.stringify(action) });
                    await loadWorkspace(currentUser);
                  }}
                />
              )}

              {activeNav === 'sync' && (
                <SyncDashboardPanel
                  isOffline={isOffline}
                  onToggleOffline={handleToggleOffline}
                  lastSyncedAt={lastSyncedAt}
                  pendingQueue={pendingQueue}
                  onRetrySync={syncNow}
                />
              )}

              {activeNav === 'backup' && isAdminTier && (
                <BackupRestorePanel
                  onExportBackup={() => apiRequest('/api/backup/export')}
                  onRestoreBackup={(payload) => apiRequest('/api/backup/restore', { method: 'POST', body: JSON.stringify(payload) })}
                />
              )}

              {activeNav === 'settings' && isAdminTier && (
                <ChurchSettingsPanel
                  church={church}
                  releases={workspace.releases}
                  onSaveSettings={async (data) => {
                    await apiRequest('/api/church/settings', { method: 'PUT', body: JSON.stringify(data) });
                    await loadWorkspace(currentUser);
                  }}
                  onOpenDownloadPage={() => setShowDownloadPage(true)}
                />
              )}
            </Suspense>
            </ErrorBoundary>
          ) : null}
        </main>
      </div>
    </div>
  );
}

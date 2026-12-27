import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CreditCard,
  Database,
  FileText,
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
import { ApiHttpError, apiRequest, getAuthToken, resolveApiUrl, setAuthToken } from './services/apiClient';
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
import { getNativeSession, saveNativeSession, clearNativeSession, getNativeAnnouncements } from './services/nativeBridge';
import { PublicInviteView } from './components/PublicInviteView';
import { PublicDownloadView } from './components/PublicDownloadView';
import { ChurchLogoMark } from './components/ChurchLogoMark';
import { MemberManagementModule } from './components/MemberManagementModule';
import { AttendanceModule } from './components/AttendanceModule';
import { FinanceModule } from './components/FinanceModule';
import { DepartmentsModule } from './components/DepartmentsModule';
import { EventsAnnouncementsModule } from './components/EventsAnnouncementsModule';
import { AnalyticsReportsModule } from './components/AnalyticsReportsModule';
import { SecretaryWorkspaceModule } from './components/SecretaryWorkspaceModule';
import { BibleReaderErrorBoundary } from './components/BibleReaderErrorBoundary';

import { MemberPortalModule } from './components/MemberPortalModule';
import {
  BackupRestorePanel,
  ChurchSettingsPanel,
  SuperAdminConsole,
  SyncDashboardPanel,
  UserManagementPanel,
} from './components/AdminSystemModules';

const OfflineBibleModule = React.lazy(() => import('./components/OfflineBibleModule').then(({ OfflineBibleModule: Component }) => ({ default: Component })));

type NavSection =
  | 'dashboard'
  | 'members'
  | 'attendance'
  | 'finance'
  | 'departments'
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
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try { return localStorage.getItem('ecclesia_theme_mode') === 'dark'; } catch { return false; }
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>(EMPTY_WORKSPACE);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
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

  // Permanent public URLs are version-independent. /open renders the normal
  // authentication screen; /download/android forwards directly to the API's
  // current verified-release redirect (never to a version-specific asset).
  useEffect(() => {
    if (window.location.pathname === '/download/android') {
      window.location.replace(resolveApiUrl('/api/public/download/android'));
    } else if (window.location.pathname === '/download/windows') {
      window.location.replace(resolveApiUrl('/api/public/download/windows'));
    }
  }, []);

  // Offline-first state
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(() => localStorage.getItem('ecclesia_sim_offline') === 'true');
  const [browserOnline, setBrowserOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const isOffline = simulatedOffline || !browserOnline;
  const [pendingQueue, setPendingQueue] = useState<SyncQueueItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string>('');
  const [secretaryConflictNotice, setSecretaryConflictNotice] = useState<string>('');
  const [authNotice, setAuthNotice] = useState<string>('');
  const sessionBootstrapRef = useRef(false);
  const syncInFlightRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    try { localStorage.setItem('ecclesia_theme_mode', darkMode ? 'dark' : 'light'); } catch { /* storage may be unavailable */ }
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
      // Paint the last known workspace from IndexedDB before waiting for the network.
      // The subsequent online snapshot still wins, with queued offline edits merged below.
      try {
        const cachedSnapshot = await loadWorkspaceCache<WorkspaceState>(cacheKey);
        if (cachedSnapshot) {
          setWorkspace((current) => current.church ? current : { ...EMPTY_WORKSPACE, ...cachedSnapshot });
        }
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
              // For an unresolved version conflict, keep the server snapshot visible for comparison.
              // The offline payload remains untouched in the durable queue until the user chooses.
              if (item.status === 'error' && /server secretary note v\d+ is newer than your offline edit/i.test(item.errorMessage || '')) {
                continue;
              }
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
          const nativeAnnouncements = getNativeAnnouncements(user.churchId || '');
          if (cached || nativeAnnouncements.length > 0) {
            const base = cached || EMPTY_WORKSPACE;
            const mergedAnnouncements = [...base.announcements];
            for (const announcement of nativeAnnouncements) {
              const index = mergedAnnouncements.findIndex((item) => item.id === announcement.id);
              if (index >= 0) mergedAnnouncements[index] = { ...mergedAnnouncements[index], ...announcement };
              else mergedAnnouncements.unshift(announcement);
            }
            setWorkspace({ ...base, announcements: mergedAnnouncements });
          }
          await refreshQueueState(user.churchId);
        }
      } catch (error) {
        if (error instanceof ApiHttpError && error.status === 401) {
          // Do not leave a cached workspace looking like an authenticated online session.
          // The cache and sync queue remain intact for use after the user signs in again.
          setAuthNotice('Your session has expired. Sign in again to reconnect to your church workspace. Your locally saved records have been preserved.');
          setAuthToken(null);
          clearNativeSession();
          setCurrentUser(null);
        }
        const cached = await loadWorkspaceCache<WorkspaceState>(cacheKey);
        const nativeAnnouncements = getNativeAnnouncements(user.churchId || '');
        if (cached || nativeAnnouncements.length > 0) {
          const base = cached || EMPTY_WORKSPACE;
          const mergedAnnouncements = [...base.announcements];
          for (const announcement of nativeAnnouncements) {
            const index = mergedAnnouncements.findIndex((item) => item.id === announcement.id);
            if (index >= 0) mergedAnnouncements[index] = { ...mergedAnnouncements[index], ...announcement };
            else mergedAnnouncements.unshift(announcement);
          }
          setWorkspace({ ...base, announcements: mergedAnnouncements });
        }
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
    const nativeSession = getNativeSession();
    if (nativeSession?.token && nativeSession.user) {
      setAuthToken(nativeSession.token);
      setCurrentUser(nativeSession.user);
      loadWorkspace(nativeSession.user);
      return;
    }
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
      // Warm the authenticated shell from the last saved local profile/cache while
      // the server validates the session. A 401 still clears the optimistic profile.
      void (async () => {
        setLoadingWorkspace(true);
        const cachedUser = await loadMeta<UserAccount>('last_offline_user');
        if (!cachedUser) { setLoadingWorkspace(false); return; }
        const cachedWorkspace = await loadWorkspaceCache<WorkspaceState>(`${cachedUser.id}_${cachedUser.churchId || 'platform'}`);
        if (cachedWorkspace) {
          setWorkspace((current) => current.church ? current : { ...EMPTY_WORKSPACE, ...cachedWorkspace });
          setCurrentUser(cachedUser);
        }
        setLoadingWorkspace(false);
      })();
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
            setCurrentUser(null);
            setWorkspace(EMPTY_WORKSPACE);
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
    setAuthNotice('');
    setAuthToken(token);
    saveNativeSession(token, user, church?.name || '');
    setCurrentUser(user);
    setSyncNotice('');
    await saveMeta('last_offline_user', user);
    await syncServiceWorkerActiveChurch(user.churchId || null);
    const urlSection = new URLSearchParams(window.location.search).get('section');
    setActiveNav(
      urlSection === 'announcements'
        ? 'announcements'
        : user.role === 'SECRETARY'
        ? 'secretary'
        : user.role === 'FINANCE_OFFICER'
        ? 'finance'
        : user.role === 'DEPARTMENT_LEADER'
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
    clearNativeSession();
    setAuthToken(null);
    setCurrentUser(null);
    setSyncNotice('');
    setWorkspace(EMPTY_WORKSPACE);
    await saveMeta('last_offline_user', null);
    await syncServiceWorkerActiveChurch(null);
  };

  const syncNow = useCallback(async (forceOnline = false, refreshWhenEmpty = false) => {
    if (!currentUser?.churchId || (isOffline && !forceOnline) || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    try {
      const queue = (await getSyncQueue(currentUser.churchId)).filter((item) => !(
        item.entityType === 'secretary_note' && item.status === 'error' &&
        /server secretary note v\\d+ is newer than your offline edit/i.test(item.errorMessage || '')
      ));
      if (!getAuthToken()) {
        if (queue.length > 0) {
          setSyncNotice(`Sign out and sign back in while online to upload ${queue.length} queued offline change(s).`);
        }
        return;
      }
      if (queue.length === 0) {
        if (refreshWhenEmpty) await loadWorkspace(currentUser);
        return;
      }
      setSyncNotice('');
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
      const secretaryIssues = issues.filter((result) => queue.some((item) => item.id === result.id && item.entityType === 'secretary_note'));
      const otherIssues = issues.filter((result) => !secretaryIssues.some((secretaryIssue) => secretaryIssue.id === result.id));
      if (secretaryIssues.length > 0) {
        setSecretaryConflictNotice(secretaryIssues[0].message || 'A Secretary note has a newer server version. Review both copies before resolving the conflict.');
      }
      if (otherIssues.length > 0) {
        setSyncNotice(otherIssues[0].message || `${otherIssues.length} offline item(s) require attention before sync can complete.`);
      }
      await loadWorkspace(currentUser);
    } finally {
      syncInFlightRef.current = false;
    }
  }, [currentUser, isOffline, loadWorkspace]);

  const handleToggleOffline = async (offline: boolean) => {
    setSimulatedOffline(offline);
    localStorage.setItem('ecclesia_sim_offline', String(offline));
    if (!offline && currentUser) {
      try {
        await syncNow(true, true);
      } catch (err: any) {
        setSyncNotice(err?.message || 'Could not complete background sync.');
      }
    }
  };

  // Automatic background sync when network returns, window regains focus, or periodic poll runs
  useEffect(() => {
    if (!currentUser?.churchId || isOffline || !getAuthToken()) return;
    const onFocus = () => {
      syncNow(false, true).catch(() => {});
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
      syncNow(false, true).catch(() => {});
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
    const record: AttendanceRecord = {
      id: `att_${crypto.randomUUID()}`,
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
      recordedBy: currentUser.fullName,
      isCorrection: data.isCorrection,
      correctionNote: data.correctionNote,
      version: 1,
      createdAt: now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
    };

    if (isOffline) {
      await persistOfflineState(
        { ...workspace, attendance: [record, ...workspace.attendance] },
        { id: `sq_${crypto.randomUUID()}`, churchId: workspace.church.id, entityType: 'attendance', entityId: record.id, operation: 'upsert', payload: record, version: 1, queuedAt: now, status: 'pending' }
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

  const handleSaveNote = async (note: Partial<SecretaryNote>): Promise<SecretaryNote | void> => {
    if (!workspace.church || !currentUser) throw new Error('Your church workspace is not ready. Please try again.');
    if (!note.title?.trim()) throw new Error('Enter a note title before saving.');
    const now = new Date().toISOString();
    const id = note.id || `note_${crypto.randomUUID()}`;
    const baseVersion = note.id ? note.version || 1 : undefined;
    const fullNote: SecretaryNote & { baseVersion?: number } = {
      id,
      churchId: workspace.church.id,
      authorUserId: currentUser.id,
      folder: note.folder || 'General',
      title: note.title.trim(),
      content: note.content || '',
      pinned: Boolean(note.pinned),
      linkedMeetingId: note.linkedMeetingId || '',
      history: [...(note.history || []), { timestamp: now, summary: 'Saved' }],
      version: (note.version || 0) + 1,
      createdAt: note.createdAt || now,
      updatedAt: now,
      syncStatus: isOffline ? 'pending' : 'synced',
      ...(baseVersion !== undefined ? { baseVersion } : {}),
    };

    const nextNotes = workspace.secretaryNotes.some((n) => n.id === id)
      ? workspace.secretaryNotes.map((n) => (n.id === id ? fullNote : n))
      : [fullNote, ...workspace.secretaryNotes];
    const nextWorkspace = { ...workspace, secretaryNotes: nextNotes };

    // Persist locally first so the note is safe even if the network is slow or unavailable.
    setWorkspace(nextWorkspace);
    await saveWorkspaceCache(`${currentUser.id}_${currentUser.churchId || 'platform'}`, nextWorkspace);

    const queueItem = {
      id: `sq_${crypto.randomUUID()}`,
      churchId: workspace.church.id,
      entityType: 'secretary_note' as const,
      entityId: id,
      operation: 'upsert' as const,
      payload: fullNote,
      version: fullNote.version,
      queuedAt: now,
      status: 'pending' as const,
    };

    await enqueueSyncMutation(queueItem);
    await refreshQueueState(currentUser.churchId);
    if (!isOffline) {
      // The durable local queue is the source of truth; sync runs in the background.
      void syncNow().catch(() => {});
    }
    return fullNote;
  };

  const handleResolveSecretaryNoteConflict = async (
    noteId: string,
    resolution: 'device' | 'server' | 'combine'
  ): Promise<void> => {
    if (!currentUser?.churchId || !workspace.church) throw new Error('Your church workspace is not ready.');
    if (isOffline) throw new Error('Connect to the internet before resolving this conflict so the latest server copy can be checked. Your offline copy is still saved.');
    const queue = await getSyncQueue(currentUser.churchId);
    const matching = queue.filter((item) => item.entityType === 'secretary_note' && item.entityId === noteId);
    if (matching.length === 0) throw new Error('The offline note changes could not be found. They have not been deleted.');
    const serverNote = workspace.secretaryNotes.find((note) => note.id === noteId);
    if (!serverNote) throw new Error('The latest server copy is not loaded yet. Refresh the workspace and review again.');
    const latest = [...matching].sort((a, b) => a.queuedAt.localeCompare(b.queuedAt))[matching.length - 1];
    const offlineNote = (latest.payload || {}) as Partial<SecretaryNote>;

    if (resolution === 'server') {
      await saveMeta(`secretary_conflict_archive_${noteId}`, {
        serverNote,
        offlineNote: (matching[matching.length - 1].payload || {}) as Partial<SecretaryNote>,
        archivedAt: new Date().toISOString(),
      });
      await removeSyncQueueItems(matching.map((item) => item.id));
      const nextWorkspace = { ...workspace, secretaryNotes: workspace.secretaryNotes.map((note) => note.id === noteId ? serverNote : note) };
      setWorkspace(nextWorkspace);
      await saveWorkspaceCache(`${currentUser.id}_${currentUser.churchId || 'platform'}`, nextWorkspace);
      await refreshQueueState(currentUser.churchId);
      setSecretaryConflictNotice('Kept the server copy. Your offline version was safely archived on this device for recovery.');
      return;
    }

    let content = offlineNote.content || '';
    if (resolution === 'combine' && serverNote.content && content && serverNote.content !== content) {
      if (!content.includes(serverNote.content)) content = `${serverNote.content}\n\n--- Offline edits ---\n${content}`;
    } else if (resolution === 'combine' && !content) {
      content = serverNote.content || '';
    }
    const rebasedNote: SecretaryNote & { baseVersion: number } = {
      ...serverNote,
      ...offlineNote,
      id: noteId,
      churchId: workspace.church.id,
      authorUserId: offlineNote.authorUserId || currentUser.id,
      content,
      history: [...(serverNote.history || []), ...(offlineNote.history || [])].filter((entry, index, all) =>
        all.findIndex((candidate) => candidate.timestamp === entry.timestamp && candidate.summary === entry.summary) === index
      ),
      version: serverNote.version + 1,
      baseVersion: serverNote.version,
      updatedAt: new Date().toISOString(),
      syncStatus: 'pending',
    };
    await removeSyncQueueItems(matching.map((item) => item.id));
    await enqueueSyncMutation({
      ...latest,
      id: latest.id,
      payload: rebasedNote,
      version: rebasedNote.version,
      status: 'pending',
      errorMessage: undefined,
      queuedAt: new Date().toISOString(),
    });
    const nextWorkspace = {
      ...workspace,
      secretaryNotes: workspace.secretaryNotes.map((note) => note.id === noteId ? rebasedNote : note),
    };
    setWorkspace(nextWorkspace);
    await saveWorkspaceCache(`${currentUser.id}_${currentUser.churchId || 'platform'}`, nextWorkspace);
    await refreshQueueState(currentUser.churchId);
    void syncNow().catch((error) => setSyncNotice(error?.message || 'Could not synchronize the resolved note yet.'));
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
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4">
        {authNotice && <div role="alert" className="mx-auto mb-4 max-w-xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{authNotice}</div>}
        <AuthOnboardingView
          onAuthenticated={handleAuthenticated}
          onOpenDownloadPage={() => setShowDownloadPage(true)}
        />
      </div>
    );
  }

  // ── ROLE-BASED NAVIGATION ITEMS ─────────────────────────────────────────────
  const church = workspace.church;
  const canViewFinance =
    currentUser.role === 'CHURCH_ADMIN' ||
    currentUser.role === 'FINANCE_OFFICER' ||
    (currentUser.role === 'PASTOR' && currentUser.permissions.viewFinanceSummary);

  const navItems: { id: NavSection; label: string; icon: any }[] = (() => {
    if (currentUser.role === 'SUPER_ADMIN') {
      return [{ id: 'dashboard', label: 'Platform Console', icon: Shield }];
    }
    if (currentUser.role === 'MEMBER') {
      return [{ id: 'dashboard', label: 'Member App', icon: Users }];
    }
    const items: { id: NavSection; label: string; icon: any }[] = [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ];
    if (['CHURCH_ADMIN', 'PASTOR'].includes(currentUser.role)) {
      items.push({ id: 'members', label: 'Members', icon: Users });
    }
    if (['CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'].includes(currentUser.role)) {
      items.push({ id: 'attendance', label: 'Attendance', icon: UserCheck });
    }
    if (canViewFinance) {
      items.push({ id: 'finance', label: 'Finance', icon: CreditCard });
    }
    if (['CHURCH_ADMIN', 'PASTOR', 'DEPARTMENT_LEADER'].includes(currentUser.role)) {
      items.push({ id: 'departments', label: 'Departments', icon: Activity });
    }
    if (['CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'].includes(currentUser.role)) {
      items.push({ id: 'events', label: 'Events', icon: Calendar });
      items.push({ id: 'announcements', label: 'Announcements', icon: Megaphone });
    }
    if (['SECRETARY', 'CHURCH_ADMIN', 'PASTOR'].includes(currentUser.role)) {
      items.push({ id: 'secretary', label: 'Secretary & Voice', icon: FileText });
    }
    if (['CHURCH_ADMIN', 'PASTOR', 'FINANCE_OFFICER'].includes(currentUser.role)) {
      items.push({ id: 'reports', label: 'Reports', icon: FileText });
      items.push({ id: 'analytics', label: 'Analytics', icon: BarChart3 });
    }
    items.push({ id: 'bible', label: 'Offline Bible', icon: BookOpen });
    if (currentUser.role === 'CHURCH_ADMIN') {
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
          {activeNav === 'secretary' && secretaryConflictNotice && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2" role="alert">
              <span>{secretaryConflictNotice}</span>
              <button type="button" onClick={() => setSecretaryConflictNotice('')} aria-label="Dismiss Secretary note conflict notice">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {syncNotice && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2" role="status">
              <span>{syncNotice}</span>
              <button type="button" onClick={() => setSyncNotice('')} aria-label="Dismiss sync notice">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {loadingWorkspace && !workspace.church && currentUser.role !== 'SUPER_ADMIN' ? (
            <div className="text-sm text-slate-500">Loading church workspace...</div>
          ) : currentUser.role === 'SUPER_ADMIN' ? (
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
          ) : currentUser.role === 'MEMBER' && church ? (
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
          ) : church ? (
            <>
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
                  canEdit={currentUser.role === 'CHURCH_ADMIN' || currentUser.role === 'PASTOR'}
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
                  onRecordAttendance={handleRecordAttendance}
                />
              )}

              {activeNav === 'finance' && canViewFinance && (
                <FinanceModule
                  church={church}
                  categories={workspace.categories}
                  transactions={workspace.transactions}
                  auditLogs={workspace.auditLogs}
                  canRecord={currentUser.role === 'CHURCH_ADMIN' || currentUser.role === 'FINANCE_OFFICER'}
                  canEditTransactions={currentUser.role === 'CHURCH_ADMIN' || (currentUser.role === 'FINANCE_OFFICER' && currentUser.permissions.editTransactions)}
                  canManageCategories={currentUser.role === 'CHURCH_ADMIN' || (currentUser.role === 'FINANCE_OFFICER' && currentUser.permissions.manageCategories)}
                  onCreateCategory={async (data) => {
                    const result = await apiRequest<{ category: WorkspaceState['categories'][number] }>('/api/finance/categories', { method: 'POST', body: JSON.stringify(data) });
                    setWorkspace((prev) => ({
                      ...prev,
                      categories: [...prev.categories.filter((category) => category.id !== result.category.id), result.category],
                    }));
                    // The category is already committed by the server. A refresh failure must not
                    // turn a successful create into a misleading duplicate-category error.
                    void loadWorkspace(currentUser).catch(() => undefined);
                  }}
                  onUpdateCategory={async (id, data) => {
                    await apiRequest(`/api/finance/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
                    setWorkspace((prev) => ({
                      ...prev,
                      categories: prev.categories.map((category) => category.id === id ? { ...category, ...data } : category),
                    }));
                    void loadWorkspace(currentUser).catch(() => undefined);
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
                  noteConflicts={pendingQueue.filter((item) => item.entityType === 'secretary_note' && item.status === 'error' && /server secretary note v\d+ is newer than your offline edit/i.test(item.errorMessage || ''))}
                  onResolveNoteConflict={handleResolveSecretaryNoteConflict}
                  minutes={workspace.meetingMinutes}
                  canApproveMinutes={currentUser.role === 'PASTOR' || currentUser.role === 'CHURCH_ADMIN'}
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
                    await apiRequest(`/api/secretary/notes/${id}`, { method: 'DELETE' });
                    await loadWorkspace(currentUser);
                  }}
                  onSaveMinute={async (min) => {
                    if (!workspace.church || !currentUser) throw new Error('Your church workspace is not ready. Please try again.');
                    if (!min.title?.trim()) throw new Error('Enter a meeting title before saving.');
                    const now = new Date().toISOString();
                    const id = min.id || `min_${crypto.randomUUID()}`;
                    const baseVersion = min.id ? min.version || 1 : undefined;
                    const fullMin: MeetingMinute & { baseVersion?: number } = {
                      id,
                      churchId: workspace.church.id,
                      title: min.title.trim(),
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
                    const nextWorkspace = { ...workspace, meetingMinutes: nextMins };

                    // Commit to the local cache first; cloud sync must never block a local save.
                    setWorkspace(nextWorkspace);
                    await saveWorkspaceCache(`${currentUser.id}_${currentUser.churchId || 'platform'}`, nextWorkspace);

                    const queueItem = {
                      id: `sq_${crypto.randomUUID()}`,
                      churchId: workspace.church.id,
                      entityType: 'meeting_minute' as const,
                      entityId: id,
                      operation: 'upsert' as const,
                      payload: fullMin,
                      version: fullMin.version,
                      queuedAt: now,
                      status: 'pending' as const,
                    };
                    await enqueueSyncMutation(queueItem);
                    await refreshQueueState(currentUser.churchId);
                    if (!isOffline) {
                      // Queue first, then let the normal sync worker upload without blocking the editor.
                      void syncNow().catch(() => {});
                    }
                    return fullMin;
                  }}
                  onApproveMinute={async (id) => {
                    await apiRequest(`/api/secretary/minutes/${id}/approve`, { method: 'PATCH' });
                    await loadWorkspace(currentUser);
                  }}
                />
              )}

              {activeNav === 'bible' && (
                <BibleReaderErrorBoundary>
                  <React.Suspense fallback={<div role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Opening the offline Bible reader…</div>}>
                    <OfflineBibleModule
                  userId={currentUser.id}
                  churchId={workspace.church?.id || currentUser.churchId || 'platform'}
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
                  </React.Suspense>
                </BibleReaderErrorBoundary>
              )}

              {activeNav === 'users' && currentUser.role === 'CHURCH_ADMIN' && (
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
                  onRetrySync={() => syncNow(false, true)}
                />
              )}

              {activeNav === 'backup' && currentUser.role === 'CHURCH_ADMIN' && (
                <BackupRestorePanel
                  onExportBackup={() => apiRequest('/api/backup/export')}
                  onRestoreBackup={(payload) => apiRequest('/api/backup/restore', { method: 'POST', body: JSON.stringify(payload) })}
                />
              )}

              {activeNav === 'settings' && currentUser.role === 'CHURCH_ADMIN' && (
                <ChurchSettingsPanel
                  church={church}
                  releases={workspace.releases}
                  onSaveSettings={async (data) => {
                    try {
                      const result = await apiRequest<{ church: Church }>('/api/church/settings', { method: 'PUT', body: JSON.stringify(data) });
                      // Apply the authoritative server response immediately.
                      setWorkspace((prev) => ({ ...prev, church: result.church }));
                      void loadWorkspace(currentUser).catch(() => undefined);
                    } catch (error) {
                      if (error instanceof ApiHttpError && error.status === 401) {
                        // A rejected session cannot be refreshed safely without credentials.
                        // Preserve the offline cache and queued records while returning to sign-in.
                        setAuthNotice('Your session expired. Sign in again to save the church logo. Your locally saved records have been preserved.');
                        setAuthToken(null);
                        clearNativeSession();
                        setCurrentUser(null);
                        setWorkspace(EMPTY_WORKSPACE);
                        throw new Error('Your session has expired. Please sign in again, then reopen Church Settings and save the logo.');
                      }
                      throw error;
                    }
                  }}
                  onOpenDownloadPage={() => setShowDownloadPage(true)}
                />
              )}
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  Calendar,
  Check,
  CheckCheck,
  Copy,
  CreditCard,
  Home,
  MessageSquare,
  Share2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  Announcement,
  AnnouncementDelivery,
  AttendanceRecord,
  BibleBookmark,
  BibleNote,
  Church,
  ChurchEvent,
  ChurchInvitation,
  Department,
  FcmStatusInfo,
  Member,
  MemberProfileUpdateRequest,
  ReferralRecord,
  UserAccount,
} from '../types/church';
import { filterAnnouncementsForRecipient } from '../utils/churchLogic';
import { ChurchLogoMark } from './ChurchLogoMark';
import { QrCodeBlock } from './QrCodeBlock';
import { OfflineBibleModule } from './OfflineBibleModule';

interface MemberPortalModuleProps {
  church: Church;
  currentUser: UserAccount;
  memberProfile: Member | undefined;
  departments: Department[];
  announcements: Announcement[];
  announcementDeliveries: AnnouncementDelivery[];
  fcmStatus?: FcmStatusInfo;
  isOffline: boolean;
  lastSyncedAt: string | null;
  events: ChurchEvent[];
  attendance: AttendanceRecord[];
  invitations: ChurchInvitation[];
  referrals: ReferralRecord[];
  profileRequests: MemberProfileUpdateRequest[];
  bibleBookmarks: BibleBookmark[];
  bibleNotes: BibleNote[];
  onCreateInvitation: () => Promise<void>;
  onSubmitProfileRequest: (changes: Record<string, string>) => Promise<void>;
  onToggleEventRsvp: (eventId: string) => Promise<void>;
  onMarkAnnouncementRead: (announcementId: string) => Promise<void>;
  onEnableBrowserNotifications: () => Promise<string>;
  onOpenPublicInvitePreview: (token: string) => void;
  onSaveBibleBookmark: (data: any) => Promise<void>;
  onDeleteBibleBookmark: (id: string) => Promise<void>;
  onSaveBibleNote: (data: any) => Promise<void>;
}

export const MemberPortalModule: React.FC<MemberPortalModuleProps> = ({
  church,
  currentUser,
  memberProfile,
  departments,
  announcements,
  announcementDeliveries,
  fcmStatus,
  isOffline,
  lastSyncedAt,
  events,
  attendance,
  invitations,
  referrals,
  profileRequests,
  bibleBookmarks,
  bibleNotes,
  onCreateInvitation,
  onSubmitProfileRequest,
  onToggleEventRsvp,
  onMarkAnnouncementRead,
  onEnableBrowserNotifications,
  onOpenPublicInvitePreview,
  onSaveBibleBookmark,
  onDeleteBibleBookmark,
  onSaveBibleNote,
}) => {
  const [tab, setTab] = useState<'home' | 'profile' | 'card' | 'invite' | 'bible' | 'announcements' | 'events' | 'attendance' | 'department'>(() => {
    if (typeof window !== 'undefined') {
      const sec = new URLSearchParams(window.location.search).get('section');
      if (sec === 'announcements') return 'announcements';
    }
    return 'home';
  });

  useEffect(() => {
    const handler = () => setTab('announcements');
    window.addEventListener('ecclesia:open-announcements', handler);
    return () => window.removeEventListener('ecclesia:open-announcements', handler);
  }, []);
  const [editChanges, setEditChanges] = useState({
    phone: memberProfile?.phone || '',
    residentialAddress: memberProfile?.residentialAddress || '',
    community: memberProfile?.community || '',
    occupation: memberProfile?.occupation || '',
    emergencyContact: memberProfile?.emergencyContact || '',
  });
  const [feedback, setFeedback] = useState('');

  const deptMemberships = useMemo(
    () => currentUser.accessProfile?.departmentMemberships || [],
    [currentUser.accessProfile]
  );

  const memberDeptIds = useMemo(() => {
    const ids = new Set<string>();
    if (memberProfile?.departmentId) ids.add(memberProfile.departmentId);
    if (currentUser.assignedDepartmentId) ids.add(currentUser.assignedDepartmentId);
    for (const dm of deptMemberships) {
      if (dm.status === 'active' && dm.departmentId) ids.add(dm.departmentId);
    }
    return ids;
  }, [memberProfile?.departmentId, currentUser.assignedDepartmentId, deptMemberships]);

  const myDepartments = useMemo(
    () => departments.filter((d) => memberDeptIds.has(d.id)),
    [departments, memberDeptIds]
  );

  const myDept = myDepartments[0];

  const visibleAnnouncements = useMemo(
    () => filterAnnouncementsForRecipient(announcements, currentUser, memberProfile),
    [announcements, currentUser, memberProfile]
  );

  const myDeliveryByAnnId = useMemo(() => {
    const map = new Map<string, AnnouncementDelivery>();
    for (const d of announcementDeliveries) {
      const matchesUser = d.recipientUserId && d.recipientUserId === currentUser.id;
      const matchesMember = Boolean(memberProfile?.id) && d.recipientMemberId === memberProfile?.id;
      if (matchesUser || matchesMember) {
        map.set(d.announcementId, d);
      }
    }
    return map;
  }, [announcementDeliveries, currentUser.id, memberProfile?.id]);

  const unreadAnnouncements = useMemo(
    () =>
      visibleAnnouncements.filter((a) => {
        const delivery = myDeliveryByAnnId.get(a.id);
        return delivery?.deliveryStatus !== 'read';
      }),
    [visibleAnnouncements, myDeliveryByAnnId]
  );

  const activeInvitation = invitations.find((i) => i.status === 'active') || invitations[0];
  const inviteUrl = activeInvitation && typeof window !== 'undefined'
    ? `${window.location.origin}/?invite=${encodeURIComponent(activeInvitation.token)}`
    : '';

  const copyInviteLink = () => {
    if (!inviteUrl) return;
    navigator.clipboard?.writeText(inviteUrl);
    setFeedback('Copied your personal church invitation link.');
  };

  const shareInviteWhatsApp = () => {
    if (!inviteUrl) return;
    const msg = encodeURIComponent(`You are warmly invited to join ${church.name} (${church.location}). Register here: ${inviteUrl}`);
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  const shareInviteSms = () => {
    if (!inviteUrl) return;
    const msg = encodeURIComponent(`Join me at ${church.name}! Register via my invitation link: ${inviteUrl}`);
    window.location.href = `sms:?body=${msg}`;
  };

  const navItems = useMemo(() => {
    const base: { id: 'home' | 'profile' | 'card' | 'invite' | 'bible' | 'announcements' | 'events' | 'attendance' | 'department'; label: string; icon: any }[] = [
      { id: 'home', label: 'Home', icon: Home },
      { id: 'profile', label: 'My Profile', icon: User },
      { id: 'card', label: 'My Membership Card', icon: CreditCard },
      { id: 'invite', label: 'Invite Someone', icon: UserPlus },
      { id: 'bible', label: 'Offline Bible', icon: BookOpen },
      { id: 'announcements', label: 'Announcements', icon: Bell },
      { id: 'events', label: 'Events', icon: Calendar },
      { id: 'attendance', label: 'Attendance History', icon: Check },
    ];
    if (myDepartments.length > 0) {
      base.push({ id: 'department', label: myDepartments.length === 1 ? `${myDepartments[0].name}` : 'My Departments', icon: Users });
    }
    return base;
  }, [myDepartments]);

  return (
    <div className="space-y-6">
      {/* Member Sub-Navigation */}
      <nav aria-label="Member navigation" className="flex flex-wrap gap-1.5 bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800">
        {navItems.map((item) => {
          const Icon = item.icon;
          const badgeCount = item.id === 'announcements' ? unreadAnnouncements.length : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${tab === item.id ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {badgeCount > 0 && (
                <span className="font-mono text-[11px] tabular-nums font-bold">({badgeCount})</span>
              )}
            </button>
          );
        })}
      </nav>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {tab === 'home' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <ChurchLogoMark logoUrl={church.logoUrl} churchName={church.name} size="lg" />
              <div>
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">{church.name} · {church.churchCode}</p>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Welcome, {currentUser.fullName}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Membership No: <span className="font-mono">{memberProfile?.membershipNumber || 'Assigned on approval'}</span> · {myDept?.name || 'Congregation Member'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setTab('invite')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold">
                <UserPlus className="w-3.5 h-3.5" /> Invite Someone to Church
              </button>
              <button type="button" onClick={() => setTab('bible')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
                <BookOpen className="w-3.5 h-3.5" /> Read Offline Bible
              </button>
            </div>
          </div>

          {unreadAnnouncements.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <BellRing className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {unreadAnnouncements.length} Unread Church Announcement{unreadAnnouncements.length === 1 ? '' : 's'}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Latest: {unreadAnnouncements[0].title}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('announcements')}
                className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold shrink-0"
              >
                Open Announcements
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">My Attendance Records</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{attendance.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">Unread Announcements</div>
              <div className="text-2xl font-bold tabular-nums mt-1 text-amber-700 dark:text-amber-400">{unreadAnnouncements.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">Upcoming Church Events</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{events.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">People I Invited</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{referrals.length}</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'profile' && memberProfile && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold">My Membership Profile</h3>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div><span className="text-slate-500 block">Full Name</span><strong>{memberProfile.fullName}</strong></div>
              <div><span className="text-slate-500 block">Membership No.</span><strong className="font-mono">{memberProfile.membershipNumber}</strong></div>
              <div><span className="text-slate-500 block">Phone</span><strong className="tabular-nums">{memberProfile.phone}</strong></div>
              <div><span className="text-slate-500 block">Community</span><strong>{memberProfile.community}</strong></div>
              <div><span className="text-slate-500 block">Department</span><strong>{memberProfile.departmentName || 'General'}</strong></div>
              <div><span className="text-slate-500 block">Baptism Status</span><strong>{memberProfile.baptismStatus}</strong></div>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onSubmitProfileRequest(editChanges);
              setFeedback('Submitted profile update request for administrator approval.');
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs"
          >
            <h3 className="text-base font-bold">Request Profile Update (Approval Required)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Phone Number</label>
                <input value={editChanges.phone} onChange={(e) => setEditChanges({ ...editChanges, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Community / Town</label>
                <input value={editChanges.community} onChange={(e) => setEditChanges({ ...editChanges, community: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Residential Address</label>
                <input value={editChanges.residentialAddress} onChange={(e) => setEditChanges({ ...editChanges, residentialAddress: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Occupation</label>
                <input value={editChanges.occupation} onChange={(e) => setEditChanges({ ...editChanges, occupation: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Emergency Contact</label>
                <input value={editChanges.emergencyContact} onChange={(e) => setEditChanges({ ...editChanges, emergencyContact: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
              Submit Update Request
            </button>
            {profileRequests.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                Latest request status: <strong className="text-slate-800 dark:text-slate-200">{profileRequests[0].status}</strong>
              </div>
            )}
          </form>
        </div>
      )}

      {tab === 'card' && memberProfile && (
        <div className="max-w-md mx-auto rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white text-slate-900">
          <div className="bg-slate-900 text-white p-5 flex items-center gap-3">
            <ChurchLogoMark logoUrl={church.logoUrl} churchName={church.name} size="md" />
            <div>
              <div className="font-bold text-base">{church.name}</div>
              <div className="text-xs text-amber-300 font-mono">{church.churchCode} · {church.contactNumber}</div>
            </div>
          </div>
          <div className="p-6 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-lg font-bold">{memberProfile.fullName}</div>
              <div className="text-xs font-mono text-slate-600 tabular-nums">{memberProfile.membershipNumber}</div>
              <div className="text-xs text-slate-600">{memberProfile.departmentName || 'General Congregation'}</div>
              <div className="text-xs text-emerald-700 font-semibold">{memberProfile.membershipStatus}</div>
            </div>
            <QrCodeBlock value={memberProfile.qrPayload} size={136} downloadFileName={`${memberProfile.membershipNumber}-qr.png`} />
          </div>
        </div>
      )}

      {tab === 'invite' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Invite Someone to {church.name}</h3>
                <p className="text-xs text-slate-500">Share your secure, non-guessable church invitation link or QR code.</p>
              </div>
              <button type="button" onClick={onCreateInvitation} className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold">
                + New Invite Link
              </button>
            </div>

            {activeInvitation ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <QrCodeBlock value={inviteUrl} size={130} downloadFileName="church-invite-qr.png" />
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="text-xs font-semibold">Your Personal Invitation Link</div>
                    <input readOnly value={inviteUrl} aria-label="Personal invitation URL" className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono" />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={copyInviteLink} className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-slate-900 text-white text-xs font-medium">
                        <Copy className="w-3 h-3" /> Copy Link
                      </button>
                      <button type="button" onClick={shareInviteWhatsApp} className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-700 text-white text-xs font-medium">
                        <Share2 className="w-3 h-3" /> WhatsApp
                      </button>
                      <button type="button" onClick={shareInviteSms} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium">
                        <MessageSquare className="w-3 h-3" /> SMS
                      </button>
                      <button type="button" onClick={() => onOpenPublicInvitePreview(activeInvitation.token)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-amber-500 text-amber-700 dark:text-amber-400 text-xs font-medium">
                        Open Invite Page
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Click "+ New Invite Link" to generate your personal church invitation link.</p>
            )}
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold">Invitation & Referral History ({referrals.length})</h3>
            {referrals.length === 0 ? (
              <p className="text-slate-500">No one has registered with your invitation link yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {referrals.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{r.applicantName}</div>
                      <div className="text-slate-500">{r.applicantCommunity} · {r.createdAt.slice(0, 10)}</div>
                    </div>
                    <span className={r.approvalStatus === 'approved' ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                      {r.approvalStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'bible' && (
        <OfflineBibleModule
          bookmarks={bibleBookmarks}
          notes={bibleNotes}
          onSaveBookmark={onSaveBibleBookmark}
          onDeleteBookmark={onDeleteBibleBookmark}
          onSaveBibleNote={onSaveBibleNote}
        />
      )}

      {tab === 'announcements' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold">Church Announcements ({visibleAnnouncements.length})</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {isOffline
                  ? 'Offline Mode — displaying cached church announcements saved on this device.'
                  : fcmStatus?.configured
                  ? `Push + automatic sync active · Last synced ${lastSyncedAt ? lastSyncedAt.slice(0, 16).replace('T', ' ') : 'just now'}`
                  : `Automatic sync active (cached offline) · Last synced ${lastSyncedAt ? lastSyncedAt.slice(0, 16).replace('T', ' ') : 'just now'}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isOffline && (
                <button
                  type="button"
                  onClick={async () => {
                    const msg = await onEnableBrowserNotifications();
                    setFeedback(msg);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Enable Device Alerts
                </button>
              )}
              {unreadAnnouncements.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    for (const a of unreadAnnouncements) {
                      await onMarkAnnouncementRead(a.id);
                    }
                    setFeedback('Marked all church announcements as read.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark All Read ({unreadAnnouncements.length})
                </button>
              )}
            </div>
          </div>

          {visibleAnnouncements.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No announcements targeted to you right now. New notices sync automatically when published.
            </p>
          ) : (
            <div className="space-y-3">
              {visibleAnnouncements.map((a) => {
                const delivery = myDeliveryByAnnId.get(a.id);
                const isRead = delivery?.deliveryStatus === 'read';
                return (
                  <div
                    key={a.id}
                    className={`p-4 rounded-lg border text-xs space-y-2 ${isRead ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900' : 'border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {a.priority === 'emergency' ? '[EMERGENCY] ' : ''}{a.title}
                      </div>
                      <span className={`text-[11px] font-semibold shrink-0 ${isRead ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {isRead ? 'Read' : 'Unread'}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{a.body}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums">
                        {a.publishedAt.slice(0, 10)} · {a.authorName}
                        {a.targetType === 'department' && a.targetDepartmentName ? ` · ${a.targetDepartmentName}` : ''}
                        {a.targetType === 'selected_group' && a.targetGroup ? ` · ${a.targetGroup}` : ''}
                        {delivery?.deliveredAt ? ` · Delivered ${delivery.deliveredAt.slice(0, 16).replace('T', ' ')}` : ''}
                      </span>
                      {!isRead ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onMarkAnnouncementRead(a.id);
                            setFeedback(`Marked "${a.title}" as read.`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold"
                        >
                          <Check className="w-3 h-3" />
                          Mark as Read
                        </button>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                          Read {delivery?.readAt ? delivery.readAt.slice(0, 16).replace('T', ' ') : ''}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'events' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h3 className="text-base font-bold">Upcoming Church Events</h3>
          {events.map((ev) => {
            const rsvped = ev.registeredMemberIds.includes(currentUser.memberId || currentUser.id);
            return (
              <div key={ev.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-bold text-sm">{ev.title}</div>
                  <div className="text-slate-500 tabular-nums">{ev.date} · {ev.startTime} · {ev.location}</div>
                  <p className="text-slate-600 dark:text-slate-300 mt-1">{ev.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleEventRsvp(ev.id)}
                  className={`px-3.5 py-2 rounded-lg font-semibold shrink-0 ${rsvped ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'}`}
                >
                  {rsvped ? 'Registered' : 'Register / RSVP'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'attendance' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 text-xs">
          <h3 className="text-base font-bold">My Attendance History ({attendance.length})</h3>
          {attendance.length === 0 ? (
            <p className="text-slate-500">No attendance entries recorded yet.</p>
          ) : (
            attendance.map((a) => (
              <div key={a.id} className="py-2.5 border-b border-slate-100 dark:border-slate-800 flex justify-between">
                <span><strong>{a.serviceType}</strong> · {a.method}</span>
                <span className="tabular-nums text-slate-500">{a.date} · {a.arrivalTime}</span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'department' && myDepartments.length > 0 && (
        <div className="space-y-4">
          {myDepartments.map((dept) => {
            const deptAnnouncements = visibleAnnouncements.filter(
              (a) => a.targetType === 'department' && a.targetDepartmentId === dept.id
            );
            const deptEvents = events.filter((ev) => ev.responsibleDepartmentId === dept.id);
            const deptAttendance = attendance.filter((a) => a.departmentId === dept.id);
            const membership = deptMemberships.find((dm) => dm.departmentId === dept.id);
            return (
              <div key={dept.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{dept.name}</h3>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{dept.description}</p>
                    <p className="text-slate-500 mt-1">
                      Leader: <strong>{dept.leaderName || 'Assigned by Pastor'}</strong> · Schedule: {dept.meetingSchedule || 'As announced'}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-semibold">
                    {membership?.roleLabel || 'Member'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">Department Announcements ({deptAnnouncements.length})</div>
                    {deptAnnouncements.length === 0 ? (
                      <p className="text-slate-500">No department-specific notices yet.</p>
                    ) : (
                      deptAnnouncements.slice(0, 4).map((a) => (
                        <div key={a.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                          <div className="font-semibold">{a.title}</div>
                          <div className="text-slate-500 line-clamp-2 mt-0.5">{a.body}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">Programmes & Events ({deptEvents.length})</div>
                    {deptEvents.length === 0 ? (
                      <p className="text-slate-500">No upcoming department events.</p>
                    ) : (
                      deptEvents.slice(0, 4).map((ev) => (
                        <div key={ev.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                          <div className="font-semibold">{ev.title}</div>
                          <div className="text-slate-500 tabular-nums">{ev.date} · {ev.startTime}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">Department Attendance ({deptAttendance.length})</div>
                    {deptAttendance.length === 0 ? (
                      <p className="text-slate-500">No department check-ins recorded yet.</p>
                    ) : (
                      deptAttendance.slice(0, 4).map((a) => (
                        <div key={a.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 flex justify-between">
                          <span className="font-medium uppercase text-[10px] font-mono">{a.attendanceStatus || 'present'}</span>
                          <span className="text-slate-500 tabular-nums">{a.date} · {a.arrivalTime}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Bell, Calendar, CheckCircle2, Eye, Megaphone, MessageSquare, Share2, Users } from 'lucide-react';
import type {
  Announcement,
  AnnouncementDelivery,
  Church,
  ChurchEvent,
  Department,
  FcmStatusInfo,
  Member,
} from '../types/church';
import { computeAnnouncementDeliveryStats } from '../utils/churchLogic';

interface EventsAnnouncementsModuleProps {
  church: Church;
  events: ChurchEvent[];
  announcements: Announcement[];
  announcementDeliveries: AnnouncementDelivery[];
  departments: Department[];
  members: Member[];
  fcmStatus?: FcmStatusInfo;
  canCreate: boolean;
  isOffline: boolean;
  onCreateEvent: (data: Partial<ChurchEvent>) => Promise<void>;
  onCreateAnnouncement: (data: Partial<Announcement>) => Promise<void>;
}

const TARGET_GROUP_OPTIONS = [
  'Youth',
  'Child',
  'New Convert',
  'Visitor',
  'Elder/Deacon',
  'Full Member',
];

export const EventsAnnouncementsModule: React.FC<EventsAnnouncementsModuleProps> = ({
  church,
  events,
  announcements,
  announcementDeliveries,
  departments,
  members,
  fcmStatus,
  canCreate,
  isOffline,
  onCreateEvent,
  onCreateAnnouncement,
}) => {
  const [evtForm, setEvtForm] = useState({
    title: '',
    description: '',
    date: new Date().toISOString().slice(0, 10),
    startTime: '09:00',
    endTime: '12:00',
    location: church.location,
    category: 'Worship Service',
    responsibleDepartmentId: '',
    expectedParticipants: '100',
  });

  const [annForm, setAnnForm] = useState({
    title: '',
    body: '',
    priority: 'normal' as 'normal' | 'emergency',
    targetType: 'all' as 'all' | 'department' | 'leadership' | 'selected_group',
    targetDepartmentId: '',
    targetGroup: '',
    targetMemberIds: [] as string[],
    scheduledFor: '',
  });

  const [memberSearch, setMemberSearch] = useState('');
  const [expandedDeliveryId, setExpandedDeliveryId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const activeMembers = useMemo(
    () =>
      members.filter(
        (m) => m.membershipStatus !== 'Archived' && m.membershipStatus !== 'Transferred'
      ),
    [members]
  );

  const filteredMemberChoices = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return activeMembers
      .filter((m) => !q || m.fullName.toLowerCase().includes(q) || m.membershipNumber.toLowerCase().includes(q))
      .slice(0, 24);
  }, [activeMembers, memberSearch]);

  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);

  const toggleTargetMember = (memberId: string) => {
    setAnnForm((prev) => ({
      ...prev,
      targetMemberIds: prev.targetMemberIds.includes(memberId)
        ? prev.targetMemberIds.filter((id) => id !== memberId)
        : [...prev.targetMemberIds, memberId],
    }));
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const dept = departments.find((d) => d.id === evtForm.responsibleDepartmentId);
    await onCreateEvent({
      ...evtForm,
      responsibleDepartmentName: dept?.name || '',
      expectedParticipants: Number(evtForm.expectedParticipants || 0),
    });
    setFeedback(`Scheduled event "${evtForm.title}" for ${evtForm.date}.`);
    setEvtForm({ ...evtForm, title: '', description: '' });
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (annForm.targetType === 'department' && !annForm.targetDepartmentId) {
      setFeedback('Please choose a target department before publishing.');
      return;
    }
    if (annForm.targetType === 'selected_group' && !annForm.targetGroup && annForm.targetMemberIds.length === 0) {
      setFeedback('Please choose a group category or select at least one church member.');
      return;
    }

    await onCreateAnnouncement({
      title: annForm.title,
      body: annForm.body,
      priority: annForm.priority,
      targetType: annForm.targetType,
      targetDepartmentId: annForm.targetType === 'department' ? annForm.targetDepartmentId : '',
      targetGroup: annForm.targetType === 'selected_group' ? annForm.targetGroup : '',
      targetMemberIds: annForm.targetType === 'selected_group' ? annForm.targetMemberIds : [],
      scheduledFor: annForm.scheduledFor,
      channels: ['in_app'],
      deliveryStatus: isOffline ? 'pending_sync' : 'published_in_app',
    });

    setFeedback(
      isOffline
        ? `Announcement "${annForm.title}" saved offline and queued to distribute automatically when synced.`
        : `Announcement "${annForm.title}" distributed to targeted members of ${church.name}.`
    );
    setAnnForm({
      title: '',
      body: '',
      priority: 'normal',
      targetType: 'all',
      targetDepartmentId: '',
      targetGroup: '',
      targetMemberIds: [],
      scheduledFor: '',
    });
    setMemberSearch('');
  };

  const shareViaWhatsApp = (title: string, body: string) => {
    const text = encodeURIComponent(`${church.name}\n${title}\n\n${body}`);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const shareViaSms = (title: string, body: string) => {
    const text = encodeURIComponent(`${church.name}: ${title} - ${body}`);
    window.location.href = `sms:?body=${text}`;
  };

  const describeTargetAudience = (a: Announcement): string => {
    if (a.targetType === 'all') return 'All Active Members';
    if (a.targetType === 'leadership') return 'Church Leadership';
    if (a.targetType === 'department') {
      return `Department: ${a.targetDepartmentName || deptMap.get(a.targetDepartmentId || '') || 'Assigned Department'}`;
    }
    if (a.targetType === 'selected_group') {
      const parts: string[] = [];
      if (a.targetGroup) parts.push(`Group: ${a.targetGroup}`);
      if (a.targetMemberIds && a.targetMemberIds.length > 0) {
        parts.push(`${a.targetMemberIds.length} Selected Member${a.targetMemberIds.length === 1 ? '' : 's'}`);
      }
      return parts.join(' + ') || 'Selected Group';
    }
    return 'All Members';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Events Calendar & Announcements Center</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Automatic church-scoped distribution via in-app sync and optional FCM push — zero paid SMS gateway required.
          </p>
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            {fcmStatus?.configured
              ? `Firebase Admin FCM active (${fcmStatus.projectId || 'ecclesia-1e478'}) + automatic sync`
              : fcmStatus?.androidLinked && fcmStatus?.projectId
              ? `Android FCM linked (${fcmStatus.projectId}) · Automatic in-app sync active`
              : 'Automatic in-app sync active (FCM optional)'}
          </span>
        </div>
      </div>

      {fcmStatus?.configError && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
          Firebase Push Config Notice: {fcmStatus.configError} (In-app announcement sync remains active.)
        </div>
      )}

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Announcements */}
        <div className="lg:col-span-6 space-y-4">
          {canCreate && (
            <form onSubmit={handlePublishAnnouncement} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Megaphone className="w-4 h-4 text-amber-600" />
                Create & Distribute Announcement
              </div>
              <div>
                <label htmlFor="ann-title" className="block font-medium mb-1">Announcement Headline</label>
                <input
                  id="ann-title"
                  required
                  value={annForm.title}
                  onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                  placeholder="Announcement headline"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="ann-body" className="block font-medium mb-1">Message Body</label>
                <textarea
                  id="ann-body"
                  required
                  rows={3}
                  value={annForm.body}
                  onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
                  placeholder="Write announcement details..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label htmlFor="ann-priority" className="block font-medium mb-1">Priority</label>
                  <select
                    id="ann-priority"
                    value={annForm.priority}
                    onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value as any })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="normal">Normal Notice</option>
                    <option value="emergency">Emergency Notice</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ann-target" className="block font-medium mb-1">Target Audience</label>
                  <select
                    id="ann-target"
                    value={annForm.targetType}
                    onChange={(e) => setAnnForm({ ...annForm, targetType: e.target.value as any })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="all">All Registered Members</option>
                    <option value="department">Specific Department</option>
                    <option value="leadership">Leadership Only</option>
                    <option value="selected_group">Selected Group / Members</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ann-schedule" className="block font-medium mb-1">Schedule (Optional)</label>
                  <input
                    id="ann-schedule"
                    type="datetime-local"
                    value={annForm.scheduledFor}
                    onChange={(e) => setAnnForm({ ...annForm, scheduledFor: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>

              {annForm.targetType === 'department' && (
                <div>
                  <label htmlFor="ann-dept" className="block font-medium mb-1">Select Department</label>
                  <select
                    id="ann-dept"
                    value={annForm.targetDepartmentId}
                    onChange={(e) => setAnnForm({ ...annForm, targetDepartmentId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="">Select department...</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
              )}

              {annForm.targetType === 'selected_group' && (
                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                  <div>
                    <label htmlFor="ann-group" className="block font-medium mb-1">Membership Group Category (Optional)</label>
                    <select
                      id="ann-group"
                      value={annForm.targetGroup}
                      onChange={(e) => setAnnForm({ ...annForm, targetGroup: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                    >
                      <option value="">None (pick individual members below)</option>
                      {TARGET_GROUP_OPTIONS.map((grp) => (
                        <option key={grp} value={grp}>{grp}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="ann-member-search" className="font-medium flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        Select Specific Members ({annForm.targetMemberIds.length} chosen)
                      </label>
                    </div>
                    <input
                      id="ann-member-search"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Filter members by name or ID..."
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                    />
                    <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
                      {filteredMemberChoices.map((m) => {
                        const checked = annForm.targetMemberIds.includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleTargetMember(m.id)}
                            />
                            <span className="truncate">{m.fullName}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                Publish & Distribute Announcement
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">Church Announcements & Delivery Tracking ({announcements.length})</h3>
            <div className="space-y-3 max-h-[34rem] overflow-y-auto text-xs">
              {announcements.map((a) => {
                const stats = computeAnnouncementDeliveryStats(a.id, announcementDeliveries);
                const rows = announcementDeliveries.filter((d) => d.announcementId === a.id);
                const isExpanded = expandedDeliveryId === a.id;
                return (
                  <div key={a.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {a.priority === 'emergency' ? '[EMERGENCY] ' : ''}{a.title}
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">{a.publishedAt.slice(0, 10)}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{a.body}</p>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Audience: <strong className="text-slate-700 dark:text-slate-200">{describeTargetAudience(a)}</strong>
                      {' · '}
                      By {a.authorName}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-2 tabular-nums">
                        <span>Targeted: <strong className="text-slate-800 dark:text-slate-200">{stats.targetedCount}</strong></span>
                        <span>·</span>
                        <span>Delivered: <strong className="text-emerald-700 dark:text-emerald-400">{stats.deliveredCount}</strong></span>
                        <span>·</span>
                        <span>Push Sent: <strong className="text-slate-800 dark:text-slate-200">{stats.pushSentCount}</strong></span>
                        {stats.pushFailedCount > 0 && (
                          <>
                            <span>·</span>
                            <span>Push Failed: <strong className="text-red-600 dark:text-red-400">{stats.pushFailedCount}</strong></span>
                          </>
                        )}
                        <span>·</span>
                        <span>Read: <strong className="text-amber-700 dark:text-amber-400">{stats.readCount}</strong></span>
                        {stats.pendingCount > 0 && (
                          <>
                            <span>·</span>
                            <span>Offline Pending: <strong>{stats.pendingCount}</strong></span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setExpandedDeliveryId(isExpanded ? null : a.id)}
                          className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium hover:underline"
                        >
                          <Eye className="w-3 h-3" />
                          {isExpanded ? 'Hide Report' : 'Delivery & Read Log'}
                        </button>
                        <button type="button" onClick={() => shareViaWhatsApp(a.title, a.body)} className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium hover:underline">
                          <Share2 className="w-3 h-3" />
                          WhatsApp
                        </button>
                        <button type="button" onClick={() => shareViaSms(a.title, a.body)} className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 font-medium hover:underline">
                          <MessageSquare className="w-3 h-3" />
                          SMS
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                        <div className="font-semibold text-[11px] text-slate-700 dark:text-slate-300">
                          Recipient Delivery & Read Status ({rows.length})
                        </div>
                        {rows.length === 0 ? (
                          <div className="text-[11px] text-slate-500">
                            {a.deliveryStatus === 'pending_sync'
                              ? 'Queued offline — member delivery records will generate upon reconnection.'
                              : 'No matching recipients found for this target filter.'}
                          </div>
                        ) : (
                          <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                            {rows.map((r) => (
                              <div key={r.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                                <div className="min-w-0">
                                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate block">{r.recipientName}</span>
                                  {r.deliveryStatus === 'push_failed' && r.errorMessage && (
                                    <span className="text-[10px] text-red-600 dark:text-red-400 truncate block">{r.errorMessage}</span>
                                  )}
                                </div>
                                <span className={`tabular-nums shrink-0 flex items-center gap-1 ${r.deliveryStatus === 'push_failed' ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                  {r.deliveryStatus === 'read' && <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />}
                                  {r.deliveryStatus === 'read'
                                    ? `Read (${r.readAt ? r.readAt.slice(0, 16).replace('T', ' ') : 'synced'})`
                                    : r.deliveryStatus === 'push_sent'
                                    ? 'FCM Push Sent'
                                    : r.deliveryStatus === 'push_failed'
                                    ? 'Push Failed (Sync Ready)'
                                    : r.deliveryStatus === 'delivered_in_app'
                                    ? 'Delivered in App'
                                    : 'Pending Reconnect'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Events */}
        <div className="lg:col-span-6 space-y-4">
          {canCreate && (
            <form onSubmit={handleCreateEvent} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Calendar className="w-4 h-4 text-amber-600" />
                Schedule Church Event
              </div>
              <input required value={evtForm.title} onChange={(e) => setEvtForm({ ...evtForm, title: e.target.value })} placeholder="Event title" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="grid grid-cols-3 gap-2">
                <input type="date" required value={evtForm.date} onChange={(e) => setEvtForm({ ...evtForm, date: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input type="time" value={evtForm.startTime} onChange={(e) => setEvtForm({ ...evtForm, startTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <input type="time" value={evtForm.endTime} onChange={(e) => setEvtForm({ ...evtForm, endTime: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input required value={evtForm.location} onChange={(e) => setEvtForm({ ...evtForm, location: e.target.value })} placeholder="Location" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                <select value={evtForm.responsibleDepartmentId} onChange={(e) => setEvtForm({ ...evtForm, responsibleDepartmentId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="">All Church</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <textarea rows={2} value={evtForm.description} onChange={(e) => setEvtForm({ ...evtForm, description: e.target.value })} placeholder="Event description..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
                Add to Church Calendar
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold">Upcoming Church Calendar ({events.length})</h3>
            <div className="space-y-3 max-h-96 overflow-y-auto text-xs">
              {events.map((ev) => (
                <div key={ev.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900 dark:text-slate-100">{ev.title}</div>
                    <div className="text-slate-500 tabular-nums">{ev.date} · {ev.startTime} - {ev.endTime} · {ev.location}</div>
                    <p className="text-slate-600 dark:text-slate-300">{ev.description}</p>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {ev.responsibleDepartmentName || 'General Church'} · {ev.registeredMemberIds.length} registered / {ev.expectedParticipants} expected
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  HeartHandshake,
  Lock,
  Music,
  PlayCircle,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type {
  PrayerRequestItem,
  SermonItem,
  ServiceOrderItem,
  ServicePlanItem,
  UserAccount,
  VolunteerAssignment,
} from '../types/church';

interface MinistryHubModuleProps {
  currentUser: UserAccount;
}

export const MinistryHubModule: React.FC<MinistryHubModuleProps> = ({ currentUser }) => {
  const [tab, setTab] = useState<'plans' | 'sermons' | 'prayer'>('plans');
  const [loading, setLoading] = useState(true);
  const [sermons, setSermons] = useState<SermonItem[]>([]);
  const [prayerRequests, setPrayerRequests] = useState<PrayerRequestItem[]>([]);
  const [servicePlans, setServicePlans] = useState<ServicePlanItem[]>([]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const canManage = [
    'CHURCH_ADMIN',
    'PASTOR',
    'ADMINISTRATOR',
    'SECRETARY',
    'DEPARTMENT_LEADER',
    'DEPARTMENT_ASSISTANT',
    'DEPARTMENT_SECRETARY',
    'DEPARTMENT_ORGANIZER',
  ].includes(currentUser.role);
  const canModerate = ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(currentUser.role);

  // Forms
  const [sermonForm, setSermonForm] = useState({
    title: '',
    speaker: currentUser.role === 'PASTOR' ? currentUser.fullName : '',
    series: '',
    scriptureRef: '',
    date: new Date().toISOString().slice(0, 10),
    mediaUrl: '',
    summary: '',
  });
  const [prayerForm, setPrayerForm] = useState({
    category: 'Healing & Health',
    requestText: '',
    isAnonymous: false,
    isConfidential: false,
  });
  const [planForm, setPlanForm] = useState({
    title: 'Sunday Worship Service',
    serviceDate: new Date().toISOString().slice(0, 10),
    serviceTime: '09:00',
    theme: '',
    worshipLeader: '',
    notes: '',
  });
  const [orderDraft, setOrderDraft] = useState<ServiceOrderItem[]>([
    { id: 'ord_1', time: '09:00', segment: 'Opening Prayer & Call to Worship', leader: '' },
    { id: 'ord_2', time: '09:15', segment: 'Praise & Worship Set', leader: '' },
    { id: 'ord_3', time: '10:00', segment: 'Scripture Reading & Sermon', leader: '' },
    { id: 'ord_4', time: '10:45', segment: 'Offering & Closing Benediction', leader: '' },
  ]);
  const [volunteerDraft, setVolunteerDraft] = useState<VolunteerAssignment[]>([
    { id: 'vol_1', role: 'Lead Usher', personName: '', department: 'Ushering', confirmed: false },
    { id: 'vol_2', role: 'Sound & Livestream', personName: '', department: 'Media', confirmed: false },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        sermons: SermonItem[];
        prayerRequests: PrayerRequestItem[];
        servicePlans: ServicePlanItem[];
      }>('/api/ministry/overview');
      setSermons(res.sermons || []);
      setPrayerRequests(res.prayerRequests || []);
      setServicePlans(res.servicePlans || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load ministry hub records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddSermon = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/ministry/sermons', {
        method: 'POST',
        body: JSON.stringify(sermonForm),
      });
      setSermonForm({
        title: '',
        speaker: '',
        series: '',
        scriptureRef: '',
        date: new Date().toISOString().slice(0, 10),
        mediaUrl: '',
        summary: '',
      });
      setFeedback('Published sermon to the church media library.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not save sermon.');
    }
  };

  const handleAddPrayer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/ministry/prayer-requests', {
        method: 'POST',
        body: JSON.stringify(prayerForm),
      });
      setPrayerForm({ category: 'Healing & Health', requestText: '', isAnonymous: false, isConfidential: false });
      setFeedback(
        prayerForm.isConfidential
          ? 'Submitted confidential prayer request directly to pastoral leadership.'
          : 'Shared prayer request with your church family.'
      );
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not submit prayer request.');
    }
  };

  const handleAddServicePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/ministry/service-plans', {
        method: 'POST',
        body: JSON.stringify({
          ...planForm,
          orderOfService: orderDraft.filter((o) => o.segment.trim()),
          volunteers: volunteerDraft.filter((v) => v.role.trim()),
          status: 'planned',
        }),
      });
      setPlanForm({
        title: 'Sunday Worship Service',
        serviceDate: new Date().toISOString().slice(0, 10),
        serviceTime: '09:00',
        theme: '',
        worshipLeader: '',
        notes: '',
      });
      setFeedback('Saved worship service plan and volunteer roster.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not save service plan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Ministry Hub</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Worship planning, volunteer scheduling, sermons media library, and pastoral prayer care.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
          {[
            { id: 'plans', label: 'Worship & Volunteers', icon: Music },
            { id: 'sermons', label: 'Sermons & Media', icon: PlayCircle },
            { id: 'prayer', label: 'Prayer Care', icon: HeartHandshake },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500">
          Loading ministry schedules and media...
        </div>
      ) : null}

      {/* WORSHIP PLANNING & VOLUNTEER SCHEDULING */}
      {!loading && tab === 'plans' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          {canManage && (
            <form
              onSubmit={handleAddServicePlan}
              className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold">Plan Worship Service & Roster</h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={planForm.title}
                  onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
                  placeholder="Service Title *"
                  className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="date"
                  required
                  value={planForm.serviceDate}
                  onChange={(e) => setPlanForm({ ...planForm, serviceDate: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="time"
                  value={planForm.serviceTime}
                  onChange={(e) => setPlanForm({ ...planForm, serviceTime: e.target.value })}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  value={planForm.theme}
                  onChange={(e) => setPlanForm({ ...planForm, theme: e.target.value })}
                  placeholder="Service Theme / Scripture"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  value={planForm.worshipLeader}
                  onChange={(e) => setPlanForm({ ...planForm, worshipLeader: e.target.value })}
                  placeholder="Worship Leader"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between font-semibold">
                  <span>Order of Service</span>
                  <button
                    type="button"
                    onClick={() =>
                      setOrderDraft((prev) => [...prev, { id: `ord_${Date.now()}`, time: '', segment: '', leader: '' }])
                    }
                    className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400"
                  >
                    <Plus className="w-3 h-3" /> Add Item
                  </button>
                </div>
                {orderDraft.map((item, idx) => (
                  <div key={item.id} className="grid grid-cols-12 gap-1.5">
                    <input
                      value={item.time}
                      onChange={(e) => {
                        const next = [...orderDraft];
                        next[idx] = { ...item, time: e.target.value };
                        setOrderDraft(next);
                      }}
                      placeholder="Time"
                      className="col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                    />
                    <input
                      value={item.segment}
                      onChange={(e) => {
                        const next = [...orderDraft];
                        next[idx] = { ...item, segment: e.target.value };
                        setOrderDraft(next);
                      }}
                      placeholder="Segment"
                      className="col-span-6 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                    />
                    <input
                      value={item.leader}
                      onChange={(e) => {
                        const next = [...orderDraft];
                        next[idx] = { ...item, leader: e.target.value };
                        setOrderDraft(next);
                      }}
                      placeholder="Leader"
                      className="col-span-4 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                    />
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between font-semibold">
                  <span>Volunteer Assignments</span>
                  <button
                    type="button"
                    onClick={() =>
                      setVolunteerDraft((prev) => [
                        ...prev,
                        { id: `vol_${Date.now()}`, role: '', personName: '', department: '', confirmed: false },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400"
                  >
                    <Plus className="w-3 h-3" /> Add Volunteer
                  </button>
                </div>
                {volunteerDraft.map((vol, idx) => (
                  <div key={vol.id} className="grid grid-cols-12 gap-1.5">
                    <input
                      value={vol.role}
                      onChange={(e) => {
                        const next = [...volunteerDraft];
                        next[idx] = { ...vol, role: e.target.value };
                        setVolunteerDraft(next);
                      }}
                      placeholder="Role"
                      className="col-span-5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                    />
                    <input
                      value={vol.personName}
                      onChange={(e) => {
                        const next = [...volunteerDraft];
                        next[idx] = { ...vol, personName: e.target.value };
                        setVolunteerDraft(next);
                      }}
                      placeholder="Assigned Name"
                      className="col-span-7 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold"
              >
                Save Service Plan
              </button>
            </form>
          )}

          <div className={`${canManage ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-4`}>
            {servicePlans.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-slate-500">
                No worship service plans scheduled yet. Create your first order of service and volunteer roster.
              </div>
            ) : (
              servicePlans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold">{plan.title}</h4>
                      <div className="text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="w-3 h-3" /> {plan.serviceDate} · {plan.serviceTime}
                        </span>
                        {plan.theme && <span>· Theme: {plan.theme}</span>}
                        {plan.worshipLeader && <span>· Worship: {plan.worshipLeader}</span>}
                      </div>
                    </div>
                    {canModerate && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/ministry/service-plans/${plan.id}`, { method: 'DELETE' });
                          await loadData();
                        }}
                        aria-label={`Delete service plan ${plan.title}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {plan.orderOfService.length > 0 && (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border rounded-lg border-slate-200 dark:border-slate-800">
                      {plan.orderOfService.map((o, i) => (
                        <div key={o.id || i} className="px-3 py-1.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400 w-12">{o.time || '—'}</span>
                            <span className="font-medium">{o.segment}</span>
                          </div>
                          <span className="text-slate-500">{o.leader || 'TBD'}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {plan.volunteers.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {plan.volunteers.map((v, i) => (
                        <span
                          key={v.id || i}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                        >
                          <Users className="w-3 h-3 text-slate-500" />
                          <strong>{v.role}:</strong> {v.personName || 'Unassigned'}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SERMONS & MEDIA LIBRARY */}
      {!loading && tab === 'sermons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          {canManage && (
            <form
              onSubmit={handleAddSermon}
              className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 h-fit"
            >
              <h3 className="text-sm font-bold">Add Sermon / Teaching</h3>
              <input
                required
                value={sermonForm.title}
                onChange={(e) => setSermonForm({ ...sermonForm, title: e.target.value })}
                placeholder="Sermon Title *"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                required
                value={sermonForm.speaker}
                onChange={(e) => setSermonForm({ ...sermonForm, speaker: e.target.value })}
                placeholder="Speaker / Preacher *"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={sermonForm.series}
                  onChange={(e) => setSermonForm({ ...sermonForm, series: e.target.value })}
                  placeholder="Series Name"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
                <input
                  value={sermonForm.scriptureRef}
                  onChange={(e) => setSermonForm({ ...sermonForm, scriptureRef: e.target.value })}
                  placeholder="Scripture (e.g. Rom 8)"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <input
                type="date"
                value={sermonForm.date}
                onChange={(e) => setSermonForm({ ...sermonForm, date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <input
                type="url"
                value={sermonForm.mediaUrl}
                onChange={(e) => setSermonForm({ ...sermonForm, mediaUrl: e.target.value })}
                placeholder="Audio/Video Link (https://...)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
              <textarea
                rows={3}
                value={sermonForm.summary}
                onChange={(e) => setSermonForm({ ...sermonForm, summary: e.target.value })}
                placeholder="Key sermon outline & takeaways..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold"
              >
                Publish Sermon
              </button>
            </form>
          )}
          <div className={`${canManage ? 'lg:col-span-8' : 'lg:col-span-12'} grid grid-cols-1 md:grid-cols-2 gap-4 h-fit`}>
            {sermons.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-slate-500">
                No sermons published yet. Add sermon outlines, scripture references, and audio/video links.
              </div>
            ) : (
              sermons.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {s.series || 'Sunday Message'} {s.scriptureRef ? `· ${s.scriptureRef}` : ''}
                      </div>
                      <h4 className="text-sm font-bold mt-0.5">{s.title}</h4>
                      <div className="text-slate-500 tabular-nums mt-0.5">
                        {s.speaker} · {s.date}
                      </div>
                    </div>
                    {canModerate && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/ministry/sermons/${s.id}`, { method: 'DELETE' });
                          await loadData();
                        }}
                        aria-label={`Delete sermon ${s.title}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {s.summary && <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{s.summary}</p>}
                  {s.mediaUrl && (
                    <a
                      href={s.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-semibold hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Listen / Watch Message
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* PRAYER REQUESTS */}
      {!loading && tab === 'prayer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <form
            onSubmit={handleAddPrayer}
            className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 h-fit"
          >
            <h3 className="text-sm font-bold">Submit Prayer Request</h3>
            <select
              value={prayerForm.category}
              onChange={(e) => setPrayerForm({ ...prayerForm, category: e.target.value })}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option>Healing & Health</option>
              <option>Family & Marriage</option>
              <option>Guidance & Provision</option>
              <option>Thanksgiving & Praise</option>
              <option>Mission & Evangelism</option>
              <option>General</option>
            </select>
            <textarea
              required
              rows={4}
              value={prayerForm.requestText}
              onChange={(e) => setPrayerForm({ ...prayerForm, requestText: e.target.value })}
              placeholder="Share how the church family or pastoral team can pray with you..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5"
            />
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prayerForm.isAnonymous}
                onChange={(e) => setPrayerForm({ ...prayerForm, isAnonymous: e.target.checked })}
              />
              Post anonymously
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prayerForm.isConfidential}
                onChange={(e) => setPrayerForm({ ...prayerForm, isConfidential: e.target.checked })}
              />
              <Lock className="w-3.5 h-3.5 text-amber-600" />
              Confidential (Pastors & Admins only)
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold"
            >
              Submit Prayer Request
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            {prayerRequests.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-slate-500">
                No prayer requests posted yet. Submit a prayer need or praise report.
              </div>
            ) : (
              prayerRequests.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">{p.requesterName}</span>
                      <span className="text-slate-500">· {p.category}</span>
                      {p.isConfidential && (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                          <Lock className="w-3 h-3" /> Confidential
                        </span>
                      )}
                    </div>
                    <span
                      className={
                        p.status === 'answered'
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-slate-500 font-medium'
                      }
                    >
                      {p.status === 'answered' ? 'Answered Praise' : p.status}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{p.requestText}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/ministry/prayer-requests/${p.id}/pray`, { method: 'PATCH' });
                        await loadData();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 font-medium hover:border-amber-500"
                    >
                      <HeartHandshake className="w-3.5 h-3.5 text-amber-600" />
                      Prayed ({p.prayerCount})
                    </button>
                    {canModerate && p.status !== 'answered' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/ministry/prayer-requests/${p.id}/status`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'answered' }),
                          });
                          await loadData();
                        }}
                        className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Mark Answered
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

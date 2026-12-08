import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Phone, UserPlus } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { ChurchLogoMark } from './ChurchLogoMark';

interface PublicInviteViewProps {
  token: string;
  onExitToApp: () => void;
}

export const PublicInviteView: React.FC<PublicInviteViewProps> = ({ token, onExitToApp }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [inviteInfo, setInviteInfo] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    gender: 'Female',
    community: '',
    residentialAddress: '',
  });

  useEffect(() => {
    setLoading(true);
    apiRequest(`/api/public/invite/${encodeURIComponent(token)}`)
      .then((res) => setInviteInfo(res))
      .catch((err) => setError(err?.message || 'Invitation link is invalid or expired.'))
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest<{ message: string }>(`/api/public/invite/${encodeURIComponent(token)}/register`, {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setSubmittedMsg(res.message);
      setShowForm(false);
    } catch (err: any) {
      setError(err?.message || 'Could not submit registration.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
        {loading ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">Loading church invitation...</p>
        ) : error && !inviteInfo ? (
          <div className="space-y-4">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Invitation Unavailable</h1>
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <button type="button" onClick={onExitToApp} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
              Go to Ecclesia Register
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <ChurchLogoMark logoUrl={inviteInfo.church.logoUrl} churchName={inviteInfo.church.name} size="lg" />
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Invited by {inviteInfo.invitingMemberName} · {inviteInfo.church.churchCode}
                </p>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">{inviteInfo.church.name}</h1>
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {inviteInfo.church.welcomeIntro}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{inviteInfo.church.location}, {inviteInfo.church.region}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{inviteInfo.church.contactNumber}</span>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {submittedMsg ? (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">Registration Request Received</p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300">{submittedMsg}</p>
                </div>
              </div>
            ) : !showForm ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold hover:opacity-90"
                >
                  <UserPlus className="w-4 h-4" />
                  Register as a New Member
                </button>
                <button type="button" onClick={onExitToApp} className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300">
                  Already a Member? Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">New Member Registration Form</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="inv-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
                    <input id="inv-name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label htmlFor="inv-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Phone Number *</label>
                    <input id="inv-phone" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label htmlFor="inv-gender" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Gender *</label>
                    <select id="inv-gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="inv-comm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Community / Town *</label>
                    <input id="inv-comm" required value={form.community} onChange={(e) => setForm({ ...form, community: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="inv-addr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Residential Address *</label>
                    <input id="inv-addr" required value={form.residentialAddress} onChange={(e) => setForm({ ...form, residentialAddress: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
                  <button type="submit" className="px-5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold">Submit Registration</button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
};

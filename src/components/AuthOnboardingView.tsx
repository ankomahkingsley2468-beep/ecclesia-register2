import React, { useEffect, useState } from 'react';
import { Building2, LogIn, ShieldCheck, Smartphone, UserCheck, Sparkles, Image as ImageIcon } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type { Church, UserAccount, UserRole } from '../types/church';
import { FathersOfFaithBackground } from './FathersOfFaithBackground';

interface DemoAccountSummary {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  departmentType?: string | null;
  churchName: string;
}

interface AuthOnboardingViewProps {
  onAuthenticated: (token: string, user: UserAccount, church: Church | null) => void;
  onOpenDownloadPage: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Administrator',
  CHURCH_ADMIN: 'Church Administrator',
  PASTOR: 'Pastor / Leadership',
  FINANCE_OFFICER: 'Finance Officer',
  SECRETARY: 'Church Secretary',
  DEPARTMENT_LEADER: 'Department Leader',
  MEMBER: 'Church Member',
};

export const AuthOnboardingView: React.FC<AuthOnboardingViewProps> = ({
  onAuthenticated,
  onOpenDownloadPage,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'member'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [bgEnabled, setBgEnabled] = useState<boolean>(() => localStorage.getItem('ecclesia_faith_bg_enabled') !== 'false');

  const toggleBg = (val: boolean) => {
    setBgEnabled(val);
    localStorage.setItem('ecclesia_faith_bg_enabled', String(val));
  };

  // Church registration form state
  const [regForm, setRegForm] = useState({
    name: '',
    contactNumber: '',
    email: '',
    location: '',
    region: 'Greater Accra',
    district: '',
    country: 'Ghana',
    denomination: '',
    foundingDate: '',
    pastorName: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
    currency: 'GHS',
  });

  useEffect(() => {
    apiRequest<{ enabled: boolean; accounts: DemoAccountSummary[] }>('/api/auth/demo-accounts')
      .then((res) => {
        if (res.enabled) setDemoAccounts(res.accounts);
      })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount; church: Church | null }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (mode === 'member' && res.user.role !== 'MEMBER') {
        setError('This account is not registered as a church member. Use the regular Sign In option.');
        return;
      }
      onAuthenticated(res.token, res.user, res.church);
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSignIn = async (userId: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount; church: Church | null }>('/api/auth/demo-role', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      onAuthenticated(res.token, res.user, res.church);
    } catch (err: any) {
      setError(err?.message || 'Could not enter sample role.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterChurch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount; church: Church }>('/api/churches/register', {
        method: 'POST',
        body: JSON.stringify(regForm),
      });
      onAuthenticated(res.token, res.user, res.church);
    } catch (err: any) {
      setError(err?.message || 'Church registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <FathersOfFaithBackground enabled={bgEnabled}>
      <div className="min-h-screen flex flex-col text-white">
        <header className="flex flex-wrap items-center justify-between gap-4 px-6 lg:px-10 py-4 border-b border-white/10 bg-slate-950/70 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-400" />
              Ecclesia Register
            </span>
            <span className="hidden sm:inline-block text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
              Fathers of Faith Heritage Edition
            </span>
          </div>
          <nav className="flex flex-wrap items-center justify-end gap-3 text-xs sm:text-sm font-medium text-slate-300">
            <button type="button" onClick={() => setMode('login')} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Sign In
            </button>
            <button type="button" onClick={() => setMode('member')} className="hover:text-amber-300 transition-colors whitespace-nowrap shrink-0">
              Sign In as a Member
            </button>
            <button type="button" onClick={() => setMode('register')} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Register Church
            </button>
            <button type="button" onClick={onOpenDownloadPage} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Android & Windows Apps
            </button>
          </nav>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => toggleBg(!bgEnabled)}
              title="Toggle moving background feature"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 bg-white/10 text-xs font-semibold hover:bg-white/20 transition-all text-slate-200"
            >
              <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
              {bgEnabled ? 'Background: ON' : 'Background: OFF'}
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === 'register' ? 'login' : 'register')}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-all whitespace-nowrap shrink-0 shadow-lg"
            >
              {mode === 'register' ? 'Back to Sign In' : 'Register Church'}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <section className="lg:col-span-5 flex flex-col justify-between rounded-2xl overflow-hidden border border-white/15 bg-slate-900/80 backdrop-blur-md shadow-2xl">
            <div className="relative h-64 lg:h-80 w-full overflow-hidden bg-slate-950">
              <img
                src="https://images.unsplash.com/photo-1544717305-2782549b5136?q=80&w=1600&auto=format&fit=crop"
                alt="Fathers of Faith Christian Heritage"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-85"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent flex flex-col justify-end p-6">
                <p className="text-xs font-medium text-amber-300">Moving Christian Heritage · Youthful Faith · Offline-First</p>
                <h1 className="text-2xl font-bold text-white mt-1 text-balance">
                  Complete Church Register & Fathers of Faith Legacy
                </h1>
              </div>
            </div>

            <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-white">Strict Church Data Isolation</h2>
                    <p className="text-xs text-slate-300">Each congregation operates in an independent, role-protected workspace with audit trails.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Building2 className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-white">Offline-First Synchronization</h2>
                    <p className="text-xs text-slate-300">Register members, scan QR attendance, record finances, and read English & Akan/Twi Bible offline.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Smartphone className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-white">Role-Specific Dashboards</h2>
                    <p className="text-xs text-slate-300">Dedicated interfaces for Administrators, Pastors, Finance, Secretaries, 10+ Departments, and Members.</p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                <span>Android APK & Windows Setup Sources Included</span>
                <button type="button" onClick={onOpenDownloadPage} className="font-semibold text-amber-300 hover:underline">
                  View Releases
                </button>
              </div>
            </div>
          </section>

          <section className="lg:col-span-7 rounded-2xl border border-white/15 bg-slate-900/85 backdrop-blur-md p-6 lg:p-8 flex flex-col justify-between shadow-2xl">
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-950/70 border border-red-800 text-xs text-red-200" role="alert">
                {error}
              </div>
            )}

            {mode !== 'register' ? (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-bold text-white">{mode === 'member' ? 'Member Sign In' : 'Sign In to Your Church Workspace'}</h2>
                  <p className="text-sm text-slate-300 mt-1">{mode === 'member' ? 'Sign in using the email and password assigned to your church member account.' : 'Enter your assigned church credentials or launch a sample role below.'}</p>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="login-email" className="block text-xs font-medium text-slate-200 mb-1">Email Address</label>
                      <input
                        id="login-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@yourchurch.org"
                        className="w-full rounded-lg border border-white/20 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder-slate-500"
                      />
                    </div>
                    <div>
                      <label htmlFor="login-password" className="block text-xs font-medium text-slate-200 mb-1">Password</label>
                      <input
                        id="login-password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full rounded-lg border border-white/20 bg-slate-950/80 px-3 py-2.5 text-sm text-white placeholder-slate-500"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 text-sm font-semibold hover:bg-amber-400 disabled:opacity-50 transition-all shadow-lg"
                  >
                    <LogIn className="w-4 h-4" />
                    {loading ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>

                {mode === 'login' && demoAccounts.length > 0 && (
                  <div className="pt-5 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-300">
                        Quick Role Access · Grace Chapel International & Bethel Kumasi
                      </h3>
                      <span className="text-xs text-amber-400">Server-verified sessions</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {demoAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          disabled={loading}
                          onClick={() => handleDemoSignIn(acc.id)}
                          className="text-left p-3 rounded-lg border border-white/15 hover:border-amber-400 bg-slate-950/50 transition-colors flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {ROLE_LABELS[acc.role]}{acc.departmentType ? ` (${acc.departmentType})` : ''}
                            </div>
                            <div className="text-xs text-slate-400 truncate mt-0.5">
                              {acc.fullName} · {acc.churchName}
                            </div>
                          </div>
                          <UserCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleRegisterChurch} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Register a New Church</h2>
                  <p className="text-sm text-slate-300 mt-1">Creates an isolated church database space, unique Church ID, and initial Administrator account.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-900">
                  <div>
                    <label htmlFor="reg-church-name" className="block text-xs font-medium text-slate-200 mb-1">Church Name *</label>
                    <input id="reg-church-name" required value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder="e.g. Calvary Baptist Temple" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-contact" className="block text-xs font-medium text-slate-200 mb-1">Official Contact Number *</label>
                    <input id="reg-contact" required value={regForm.contactNumber} onChange={(e) => setRegForm({ ...regForm, contactNumber: e.target.value })} placeholder="+233 24 000 0000" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-location" className="block text-xs font-medium text-slate-200 mb-1">Physical Location *</label>
                    <input id="reg-location" required value={regForm.location} onChange={(e) => setRegForm({ ...regForm, location: e.target.value })} placeholder="Street / Landmark" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-region" className="block text-xs font-medium text-slate-200 mb-1">Region *</label>
                    <input id="reg-region" required value={regForm.region} onChange={(e) => setRegForm({ ...regForm, region: e.target.value })} placeholder="Greater Accra" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-district" className="block text-xs font-medium text-slate-200 mb-1">District *</label>
                    <input id="reg-district" required value={regForm.district} onChange={(e) => setRegForm({ ...regForm, district: e.target.value })} placeholder="Tema West" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-country" className="block text-xs font-medium text-slate-200 mb-1">Country *</label>
                    <input id="reg-country" required value={regForm.country} onChange={(e) => setRegForm({ ...regForm, country: e.target.value })} className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-pastor" className="block text-xs font-medium text-slate-200 mb-1">Senior Pastor Name *</label>
                    <input id="reg-pastor" required value={regForm.pastorName} onChange={(e) => setRegForm({ ...regForm, pastorName: e.target.value })} placeholder="Rev. Samuel Mensah" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-currency" className="block text-xs font-medium text-slate-200 mb-1">Currency</label>
                    <select id="reg-currency" value={regForm.currency} onChange={(e) => setRegForm({ ...regForm, currency: e.target.value })} className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white">
                      <option value="GHS">GHS (Ghana Cedi)</option>
                      <option value="USD">USD (US Dollar)</option>
                      <option value="GBP">GBP (British Pound)</option>
                      <option value="EUR">EUR (Euro)</option>
                      <option value="NGN">NGN (Nigerian Naira)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="reg-admin-name" className="block text-xs font-medium text-slate-200 mb-1">Administrator Name *</label>
                    <input id="reg-admin-name" required value={regForm.adminName} onChange={(e) => setRegForm({ ...regForm, adminName: e.target.value })} placeholder="Administrator Full Name" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-admin-email" className="block text-xs font-medium text-slate-200 mb-1">Administrator Email *</label>
                    <input id="reg-admin-email" type="email" required value={regForm.adminEmail} onChange={(e) => setRegForm({ ...regForm, adminEmail: e.target.value })} placeholder="admin@calvary.org" className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-admin-pass" className="block text-xs font-medium text-slate-200 mb-1">Administrator Password (min 6 chars) *</label>
                    <input id="reg-admin-pass" type="password" required minLength={6} value={regForm.adminPassword} onChange={(e) => setRegForm({ ...regForm, adminPassword: e.target.value })} className="w-full rounded-lg border border-white/20 bg-slate-950 px-3 py-2 text-sm text-white" />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setMode('login')} className="px-4 py-2 rounded-lg border border-white/20 text-xs font-medium text-slate-200 hover:bg-white/10">
                    Cancel
                  </button>
                  <button type="submit" disabled={loading} className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-50 shadow-lg">
                    {loading ? 'Creating Church Space...' : 'Complete Church Registration'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </main>
      </div>
    </FathersOfFaithBackground>
  );
};


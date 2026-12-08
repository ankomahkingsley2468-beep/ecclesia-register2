import React, { useEffect, useState } from 'react';
import { Building2, LogIn, ShieldCheck, Smartphone, UserCheck } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import type { Church, UserAccount, UserRole } from '../types/church';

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
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 lg:px-10 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          Ecclesia Register
        </div>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <button type="button" onClick={() => setMode('login')} className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
            Sign In
          </button>
          <button type="button" onClick={() => setMode('register')} className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
            Register Church
          </button>
          <button type="button" onClick={onOpenDownloadPage} className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
            Android & Windows Apps
          </button>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            {mode === 'login' ? 'Onboard New Church' : 'Back to Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <section className="lg:col-span-5 flex flex-col justify-between rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="relative h-64 lg:h-80 w-full overflow-hidden bg-slate-900">
            <img
              src="/src/assets/images/church_sanctuary_hero_1796714700383.jpg"
              alt="Sunlit modern church sanctuary"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent flex flex-col justify-end p-6">
              <p className="text-xs font-medium text-amber-300">Multi-Church · Offline-First · Ghana & International</p>
              <h1 className="text-2xl font-bold text-white mt-1 text-balance">
                Complete Church Register & Stewardship Ecosystem
              </h1>
            </div>
          </div>

          <div className="p-6 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Strict Church Data Isolation</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Each congregation operates in an independent, role-protected workspace with audit trails.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Building2 className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Offline-First Synchronization</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Register members, scan QR attendance, record finances, and read English & Akan/Twi Bible offline.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Smartphone className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Role-Specific Dashboards</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Dedicated interfaces for Administrators, Pastors, Finance, Secretaries, 10+ Departments, and Members.</p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Android APK & Windows Setup Sources Included</span>
              <button type="button" onClick={onOpenDownloadPage} className="font-semibold text-amber-700 dark:text-amber-400 hover:underline">
                View Releases
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 lg:p-8 flex flex-col justify-between">
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300" role="alert">
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Sign In to Your Church Workspace</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Enter your assigned church credentials or launch a sample role below.</p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@yourchurch.org"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4" />
                  {loading ? 'Signing In...' : 'Sign In'}
                </button>
              </form>

              {demoAccounts.length > 0 && (
                <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Quick Role Access · Grace Chapel International & Bethel Kumasi
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Server-verified sessions</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {demoAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={loading}
                        onClick={() => handleDemoSignIn(acc.id)}
                        className="text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-500 dark:hover:border-amber-500 bg-slate-50/70 dark:bg-slate-950/60 transition-colors flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {ROLE_LABELS[acc.role]}{acc.departmentType ? ` (${acc.departmentType})` : ''}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {acc.fullName} · {acc.churchName}
                          </div>
                        </div>
                        <UserCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleRegisterChurch} className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Register a New Church</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Creates an isolated church database space, unique Church ID, and initial Administrator account.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-church-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Church Name *</label>
                  <input id="reg-church-name" required value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder="e.g. Calvary Baptist Temple" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-contact" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Official Contact Number *</label>
                  <input id="reg-contact" required value={regForm.contactNumber} onChange={(e) => setRegForm({ ...regForm, contactNumber: e.target.value })} placeholder="+233 24 000 0000" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-location" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Physical Location *</label>
                  <input id="reg-location" required value={regForm.location} onChange={(e) => setRegForm({ ...regForm, location: e.target.value })} placeholder="Street / Landmark" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-region" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Region *</label>
                  <input id="reg-region" required value={regForm.region} onChange={(e) => setRegForm({ ...regForm, region: e.target.value })} placeholder="Greater Accra" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-district" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">District *</label>
                  <input id="reg-district" required value={regForm.district} onChange={(e) => setRegForm({ ...regForm, district: e.target.value })} placeholder="Tema West" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-country" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Country *</label>
                  <input id="reg-country" required value={regForm.country} onChange={(e) => setRegForm({ ...regForm, country: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-pastor" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Senior Pastor Name *</label>
                  <input id="reg-pastor" required value={regForm.pastorName} onChange={(e) => setRegForm({ ...regForm, pastorName: e.target.value })} placeholder="Rev. Samuel Mensah" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-currency" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Currency</label>
                  <select id="reg-currency" value={regForm.currency} onChange={(e) => setRegForm({ ...regForm, currency: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    <option value="GHS">GHS (Ghana Cedi)</option>
                    <option value="USD">USD (US Dollar)</option>
                    <option value="GBP">GBP (British Pound)</option>
                    <option value="EUR">EUR (Euro)</option>
                    <option value="NGN">NGN (Nigerian Naira)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-admin-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Administrator Name *</label>
                  <input id="reg-admin-name" required value={regForm.adminName} onChange={(e) => setRegForm({ ...regForm, adminName: e.target.value })} placeholder="Administrator Full Name" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="reg-admin-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Administrator Email *</label>
                  <input id="reg-admin-email" type="email" required value={regForm.adminEmail} onChange={(e) => setRegForm({ ...regForm, adminEmail: e.target.value })} placeholder="admin@calvary.org" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-admin-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Administrator Password (min 6 chars) *</label>
                  <input id="reg-admin-pass" type="password" required minLength={6} value={regForm.adminPassword} onChange={(e) => setRegForm({ ...regForm, adminPassword: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button type="button" onClick={() => setMode('login')} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50">
                  {loading ? 'Creating Church Space...' : 'Complete Church Registration'}
                </button>
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
};

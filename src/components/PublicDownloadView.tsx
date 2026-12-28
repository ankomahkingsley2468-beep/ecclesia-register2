import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, ExternalLink, Info, Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { QrCodeBlock } from './QrCodeBlock';
import type { AppRelease } from '../types/church';

interface PublicDownloadViewProps {
  onBack: () => void;
}

export const PublicDownloadView: React.FC<PublicDownloadViewProps> = ({ onBack }) => {
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [githubReleasesUrl, setGithubReleasesUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ releases: AppRelease[]; githubReleasesUrl?: string }>('/api/public/releases')
      .then((res) => {
        setReleases(res.releases || []);
        setGithubReleasesUrl(res.githubReleasesUrl || '');
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const androidLatest = releases.find((r) => r.platform === 'android');
  const windowsLatest = releases.find((r) => r.platform === 'windows');
  const pageUrl = typeof window !== 'undefined' ? `${window.location.origin}/?download=1` : '/?download=1';

  const androidHasDirect = Boolean(androidLatest?.hasDirectAsset && androidLatest.downloadUrl);
  const windowsHasDirect = Boolean(windowsLatest?.hasDirectAsset && windowsLatest.downloadUrl);
  const androidFallbackUrl = githubReleasesUrl || '/api/releases/manifest/android';
  const windowsFallbackUrl = githubReleasesUrl || '/api/releases/manifest/windows';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-amber-600"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Application
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">Official Application Distribution Center</span>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Ecclesia Register Official Applications</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl">
              Download the offline-first Android APK or Windows Desktop Installer from verified releases. After installing, open your Church Invitation Link or enter your Church Code to join your congregation.
            </p>
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 pt-1">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Release packages are built &amp; signed via GitHub Actions workflows (<code className="font-mono">.github/workflows/</code>).</span>
            </div>
          </div>
          <QrCodeBlock value={pageUrl} size={132} label="Download Page QR" downloadFileName="ecclesia-app-download-qr.png" />
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading release manifests...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Android Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <Smartphone className="w-6 h-6 text-amber-600" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Android Application (APK)</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {androidLatest?.releaseTag || `Version ${androidLatest?.version || '1.0.0'}`} · {androidLatest?.fileName || 'Ecclesia-Register-release.apk'}
                      {androidLatest?.sizeBytes ? ` · ${(androidLatest.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : ''}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {androidLatest?.releaseNotes || 'Offline-first Android companion for members, attendance check-in, and ministry updates.'}
                </p>

                {androidHasDirect ? (
                  <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Verified direct APK asset ready ({androidLatest?.releaseDate || 'published'}). Downloads straight from GitHub Releases.
                    </span>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      Direct signed APK binary is not published yet. Check the official releases page once a release workflow finishes.
                    </span>
                  </div>
                )}

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Installation Instructions</div>
                  <p>1. Download the signed <code className="font-mono">.apk</code> directly below.</p>
                  <p>2. Allow installation from this source when Android prompts you.</p>
                  <p>3. Open Ecclesia Register and enter your Church Code or scan your Invitation QR.</p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                {androidHasDirect ? (
                  <a
                    href={androidLatest!.downloadUrl}
                    download
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-90"
                  >
                    <Download className="w-4 h-4" />
                    Download Android APK ({androidLatest!.fileName})
                  </a>
                ) : (
                  <a
                    href={androidFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-90"
                  >
                    <Download className="w-4 h-4" />
                    View Android Releases Page
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href="/api/releases/manifest/android"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center w-full px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Inspect Android Release Manifest JSON
                </a>
              </div>
            </div>

            {/* Windows Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <Monitor className="w-6 h-6 text-amber-600" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Windows Desktop (EXE)</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Version {windowsLatest?.version || '1.0.0'} · {windowsLatest?.fileName || 'ChurchManagement-Setup.exe'}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {windowsLatest?.releaseNotes || 'Offline-first Windows desktop edition with local SQLite storage and church desk workflows.'}
                </p>

                {!windowsHasDirect && (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      <strong>Windows Installer Not Yet Published.</strong> No verified <code className="font-mono">.exe</code> release asset is currently available on GitHub Releases. Once the Windows build workflow publishes an installer, a direct download button will appear here automatically.
                    </span>
                  </div>
                )}

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Installation Instructions</div>
                  <p>1. Trigger <code className="font-mono">windows-release.yml</code> on GitHub Actions Windows runner.</p>
                  <p>2. Run <code className="font-mono">ChurchManagement-Setup.exe</code> (creates Desktop &amp; Start Menu shortcuts).</p>
                  <p>3. Optimized for 8 GB RAM laptops; preserves local SQLite data on upgrades.</p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                {windowsHasDirect ? (
                  <a
                    href={windowsLatest!.downloadUrl}
                    download
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg border-2 border-slate-900 dark:border-amber-500 text-slate-900 dark:text-amber-400 text-xs font-bold hover:bg-slate-900 hover:text-white dark:hover:bg-amber-500 dark:hover:text-slate-950 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Download Windows Installer ({windowsLatest!.fileName})
                  </a>
                ) : (
                  <a
                    href={windowsFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span>Unavailable — Check GitHub Releases</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href="/api/releases/manifest/windows"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center w-full px-3 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Inspect Windows Release Manifest JSON
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

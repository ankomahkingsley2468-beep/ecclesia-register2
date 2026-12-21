import React, { useEffect, useState } from 'react';
import { ArrowLeft, Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import { apiRequest, getApiBaseUrl } from '../services/apiClient';
import { QrCodeBlock } from './QrCodeBlock';
import type { AppRelease } from '../types/church';

interface PublicDownloadViewProps {
  onBack: () => void;
}

export const PublicDownloadView: React.FC<PublicDownloadViewProps> = ({ onBack }) => {
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ releases: AppRelease[] }>('/api/public/releases')
      .then((res) => setReleases(res.releases))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const androidLatest = releases.find((r) => r.platform === 'android');
  const windowsLatest = releases.find((r) => r.platform === 'windows');
  const websiteUrl = getApiBaseUrl() || window.location.origin;
  const openEcclesiaUrl = `${websiteUrl}/open`;
  const downloadUrl = `${websiteUrl}/download/android`;
  const windowsDownloadUrl = `${websiteUrl}/download/windows`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-amber-600">
            <ArrowLeft className="w-4 h-4" />
            Back to Application
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">Official Application Distribution Center</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <a href={websiteUrl} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-amber-500">
            <strong className="block text-sm">Website</strong>
            <span className="text-xs text-slate-500">Browse the Ecclesia Register website.</span>
          </a>
          <a href={openEcclesiaUrl} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-amber-500">
            <strong className="block text-sm">Open Ecclesia / Sign in</strong>
            <span className="text-xs text-slate-500">Sign in and open the workspace assigned to your account.</span>
          </a>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Ecclesia Register Official Applications</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl">
              Download the latest approved Android APK or Windows installer. Use Open Ecclesia to sign in to the current website with your registered account.
            </p>
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 pt-1">
              <ShieldCheck className="w-4 h-4" />
              <span>Release packages are built & signed via GitHub Actions workflows (.github/workflows/)</span>
            </div>
          </div>
          <QrCodeBlock value={downloadUrl} size={132} label="Download Page QR" downloadFileName="ecclesia-app-download-qr.png" />
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading release manifests...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-3">
                <Smartphone className="w-6 h-6 text-amber-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Android Application (APK)</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Version {androidLatest?.version || '1.0.0'} · {androidLatest?.fileName || 'ChurchManagement.apk'}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{androidLatest?.releaseNotes}</p>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Installation Instructions</div>
                <p>1. Publish a GitHub Release tag (e.g. v1.0.0) to trigger <code className="font-mono">android-release.yml</code>.</p>
                <p>2. Download the signed <code className="font-mono">ChurchManagement.apk</code> attached to the release.</p>
                <p>3. Install on Android and scan your Church Invitation QR or sign in.</p>
              </div>
              <a
                href={downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center w-full px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90"
              >
                Download latest Android APK directly (v{androidLatest?.version || 'Not yet published'})
              </a>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center gap-3">
                <Monitor className="w-6 h-6 text-amber-600" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Windows Desktop (EXE)</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Version {windowsLatest?.version || '1.0.0'} · {windowsLatest?.fileName || 'ChurchManagement-Setup.exe'}
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{windowsLatest?.releaseNotes}</p>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Installation Instructions</div>
                <p>1. Trigger <code className="font-mono">windows-release.yml</code> on GitHub Actions Windows runner.</p>
                <p>2. Run <code className="font-mono">ChurchManagement-Setup.exe</code> (creates Desktop & Start Menu shortcuts).</p>
                <p>3. Optimized for 8 GB RAM laptops; preserves local SQLite data on upgrades.</p>
              </div>
              <a
                href={windowsDownloadUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Download Windows Installer directly (v{windowsLatest?.version || 'Latest approved release'})
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

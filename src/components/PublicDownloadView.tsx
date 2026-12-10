import React, { useEffect, useState } from 'react';
import { ArrowLeft, Monitor, ShieldCheck, Smartphone } from 'lucide-react';
import { apiRequest } from '../services/apiClient';
import { QrCodeBlock } from './QrCodeBlock';
import type { AppRelease } from '../types/church';

interface PublicDownloadViewProps { onBack: () => void; }

const RELEASES_PAGE = 'https://github.com/ankomahkingsley2468-beep/ecclesia-register2/releases';

export const PublicDownloadView: React.FC<PublicDownloadViewProps> = ({ onBack }) => {
  const [releases, setReleases] = useState<AppRelease[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    apiRequest<{ releases: AppRelease[] }>('/api/public/releases')
      .then((res) => setReleases((res.releases || []).filter((release) => release.isVerified && /^https:\/\//i.test(release.downloadUrl))))
      .catch((err: any) => setLoadError(err?.message || 'Could not load the release list.'))
      .finally(() => setLoading(false));
  }, []);

  const latestFor = (platform: AppRelease['platform']) =>
    releases.filter((release) => release.platform === platform)
      .sort((a, b) => new Date(b.releaseDate || b.createdAt).getTime() - new Date(a.releaseDate || a.createdAt).getTime())[0];

  const androidLatest = latestFor('android');
  const windowsLatest = latestFor('windows');
  const downloadPageUrl = typeof window !== 'undefined' ? window.location.origin + '/?download=1' : '/?download=1';

  const ReleaseCard = ({ platform, release }: { platform: AppRelease['platform']; release?: AppRelease }) => {
    const android = platform === 'android';
    const Icon = android ? Smartphone : Monitor;
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Icon className="w-6 h-6 text-amber-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{android ? 'Android Application (APK)' : 'Windows Desktop Installer (EXE)'}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{release ? 'Version ' + release.version + ' · ' + release.fileName : 'No verified release published yet'}</p>
          </div>
        </div>
        {release ? (
          <>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{release.releaseNotes || 'Official Ecclesia Register release.'}</p>
            <p className="text-[11px] text-slate-500">Released: {new Date(release.releaseDate || release.createdAt).toLocaleDateString()}</p>
            <a href={release.downloadUrl} download={release.fileName} className="inline-flex items-center justify-center w-full px-4 py-3 rounded-lg bg-amber-500 text-slate-950 text-sm font-bold hover:bg-amber-400">
              Download latest {android ? 'APK' : 'Windows installer'}
            </a>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">There is no verified download for this platform yet. This page will show the download button automatically when an official release is published.</p>
            <a href={RELEASES_PAGE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center w-full px-4 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800">
              Check official release history
            </a>
          </div>
        )}
        {release?.sha256 && <p className="break-all text-[10px] text-slate-500">SHA-256: {release.sha256}</p>}
      </section>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-amber-600">
            <ArrowLeft className="w-4 h-4" /> Back to Application
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">Official Application Downloads</span>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Ecclesia Register Releases</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl">Choose the latest verified Android or Windows release. Download links below point directly to the official release files.</p>
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 pt-1">
              <ShieldCheck className="w-4 h-4" /> Only verified release files are shown as downloadable.
            </div>
          </div>
          <QrCodeBlock value={downloadPageUrl} size={132} label="Download Page QR" downloadFileName="ecclesia-app-download-qr.png" />
        </div>
        {loading ? <p className="text-sm text-slate-500">Loading verified releases…</p> : (
          <>
            {loadError && <p role="alert" className="text-sm text-red-600">{loadError}</p>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <ReleaseCard platform="android" release={androidLatest} />
              <ReleaseCard platform="windows" release={windowsLatest} />
            </div>
          </>
        )}
      </div>
    </div>
  );
};

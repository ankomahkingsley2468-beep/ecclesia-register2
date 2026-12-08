import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Download, QrCode, Upload, X } from 'lucide-react';

interface QrCodeBlockProps {
  value: string;
  size?: number;
  label?: string;
  downloadFileName?: string;
}

export const QrCodeBlock: React.FC<QrCodeBlockProps> = ({
  value,
  size = 160,
  label,
  downloadFileName,
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value || 'ecclesia', { width: size * 2, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={label || 'QR Code'}
          style={{ width: size, height: size }}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1.5"
        />
      ) : (
        <div style={{ width: size, height: size }} className="rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center">
          <QrCode className="w-6 h-6 text-slate-400" />
        </div>
      )}
      {downloadFileName && dataUrl && (
        <a
          href={dataUrl}
          download={downloadFileName}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-amber-600"
        >
          <Download className="w-3.5 h-3.5" />
          Download QR
        </a>
      )}
    </div>
  );
};

interface QrScannerPanelProps {
  onScanSuccess: (decodedPayload: string) => void;
  placeholder?: string;
}

export const QrScannerPanel: React.FC<QrScannerPanelProps> = ({ onScanSuccess, placeholder }) => {
  const [manualInput, setManualInput] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  };

  useEffect(() => () => stopCamera(), []);

  const startCamera = async () => {
    setStatusMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const tick = () => {
          if (!videoRef.current || !ctx || videoRef.current.readyState !== 4) {
            rafRef.current = requestAnimationFrame(tick);
            return;
          }
          canvas.width = videoRef.current.videoWidth;
          canvas.height = videoRef.current.videoHeight;
          ctx.drawImage(videoRef.current, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            stopCamera();
            onScanSuccess(code.data);
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }, 80);
    } catch {
      setStatusMsg('Camera access unavailable. You can upload a QR image or enter/paste the membership QR payload below.');
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code?.data) {
          setStatusMsg('');
          onScanSuccess(code.data);
        } else {
          setStatusMsg('No readable QR code found in the selected image.');
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    onScanSuccess(manualInput.trim());
    setManualInput('');
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">QR Code Scanner & Verification</div>
        <div className="flex items-center gap-2">
          {!cameraOn ? (
            <button type="button" onClick={startCamera} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium">
              <Camera className="w-3.5 h-3.5" />
              Scan with Camera
            </button>
          ) : (
            <button type="button" onClick={stopCamera} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium">
              <X className="w-3.5 h-3.5" />
              Stop Camera
            </button>
          )}
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <Upload className="w-3.5 h-3.5" />
            Scan QR Image
            <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
          </label>
        </div>
      </div>

      {cameraOn && (
        <div className="rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-black max-h-56">
          <video ref={videoRef} className="w-full h-56 object-cover" muted playsInline />
        </div>
      )}

      {statusMsg && <p className="text-xs text-amber-700 dark:text-amber-400">{statusMsg}</p>}

      <form onSubmit={handleManualSubmit} className="flex gap-2">
        <input
          type="text"
          value={manualInput}
          onChange={(e) => setManualInput(e.target.value)}
          placeholder={placeholder || 'Paste QR code payload or enter Membership No. (e.g. GCI-2026-0001)'}
          aria-label="QR payload or membership number"
          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        />
        <button type="submit" className="px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 whitespace-nowrap">
          Verify QR
        </button>
      </form>
    </div>
  );
};

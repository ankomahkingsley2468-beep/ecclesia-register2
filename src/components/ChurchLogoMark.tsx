import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCw, Upload, X, Check } from 'lucide-react';

interface ChurchLogoMarkProps {
  logoUrl?: string;
  churchName: string;
  size?: 'sm' | 'md' | 'lg';
  clickable?: boolean;
  onClick?: () => void;
}

export const ChurchLogoMark: React.FC<ChurchLogoMarkProps> = ({
  logoUrl,
  churchName,
  size = 'md',
  clickable = false,
  onClick,
}) => {
  const dim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-20 h-20' : 'w-11 h-11';
  const inner = logoUrl ? (
    <img
      src={logoUrl}
      alt={`${churchName} logo`}
      referrerPolicy="no-referrer"
      className={`${dim} rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white`}
    />
  ) : (
    <div
      className={`${dim} rounded-lg bg-slate-900 dark:bg-slate-800 text-amber-400 flex items-center justify-center border border-slate-700 shrink-0`}
      aria-label={`${churchName} emblem`}
    >
      <svg viewBox="0 0 36 36" className="w-2/3 h-2/3" fill="none" stroke="currentColor" strokeWidth="2.2">
        <path d="M18 4v28M10 13h16" strokeLinecap="round" />
        <circle cx="18" cy="18" r="14" strokeOpacity="0.35" />
      </svg>
    </div>
  );

  if (clickable && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Click to customize church logo"
        aria-label="Customize church logo"
        className="group relative inline-flex items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-amber-500 cursor-pointer"
      >
        {inner}
        <span className="absolute -bottom-1 -right-1 bg-slate-900 text-white text-[10px] px-1.5 py-0.5 rounded border border-slate-700 opacity-0 group-hover:opacity-100 transition-opacity">
          Edit
        </span>
      </button>
    );
  }
  return inner;
};

interface ChurchLogoModalProps {
  isOpen: boolean;
  currentLogoUrl?: string;
  churchName: string;
  onSave: (dataUrl: string) => Promise<void>;
  onClose: () => void;
}

export const ChurchLogoModal: React.FC<ChurchLogoModalProps> = ({
  isOpen,
  currentLogoUrl,
  churchName,
  onSave,
  onClose,
}) => {
  const [sourceImg, setSourceImg] = useState<string>(currentLogoUrl || '');
  const [rotation, setRotation] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSourceImg(currentLogoUrl || '');
      setRotation(0);
      setZoom(1);
      setError('');
    } else {
      stopCamera();
    }
  }, [isOpen, currentLogoUrl]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen || !sourceImg || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = 256;
      canvas.width = size;
      canvas.height = size;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      const scale = Math.max(size / img.width, size / img.height) * zoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    };
    img.src = sourceImg;
  }, [isOpen, sourceImg, rotation, zoom]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please select a PNG, JPG, or WEBP image.');
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceImg(reader.result);
        setRotation(0);
        setZoom(1);
      }
    };
    reader.readAsDataURL(file);
  };

  const startCamera = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setError('Camera unavailable on this device or permission denied. Upload an image file instead.');
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const temp = document.createElement('canvas');
    temp.width = 320;
    temp.height = 320;
    const ctx = temp.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, 320, 320);
      setSourceImg(temp.toDataURL('image/png'));
      stopCamera();
    }
  };

  const handleSave = async () => {
    if (!sourceImg) {
      setError('Choose or capture a logo before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      // Render the current source image at the final 256px size here instead of
      // reading the preview canvas, whose image.onload callback may not have fired yet.
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('The selected logo image could not be decoded.'));
        img.src = sourceImg;
      });
      const output = document.createElement('canvas');
      output.width = 256;
      output.height = 256;
      const ctx = output.getContext('2d');
      if (!ctx) throw new Error('Could not prepare the logo image for saving.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 256);
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate((rotation * Math.PI) / 180);
      const scale = Math.max(256 / img.width, 256 / img.height) * zoom;
      ctx.drawImage(img, -(img.width * scale) / 2, -(img.height * scale) / 2, img.width * scale, img.height * scale);
      ctx.restore();
      const finalDataUrl = output.toDataURL('image/png');
      await onSave(finalDataUrl);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save church logo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Church Logo Manager">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Church Logo Management</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Upload, rotate, crop, and optimize logo for {churchName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close logo manager" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="w-40 h-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
            {cameraActive ? (
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            ) : sourceImg ? (
              <canvas ref={canvasRef} className="w-full h-full object-contain" />
            ) : (
              <ChurchLogoMark churchName={churchName} size="lg" />
            )}
          </div>

          <div className="flex-1 space-y-3 w-full">
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer hover:opacity-90">
                <Upload className="w-3.5 h-3.5" />
                Upload PNG / JPG / WEBP
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} className="sr-only" />
              </label>
              {!cameraActive ? (
                <button type="button" onClick={startCamera} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Camera className="w-3.5 h-3.5" />
                  Take Photo
                </button>
              ) : (
                <button type="button" onClick={capturePhoto} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-medium">
                  Capture Frame
                </button>
              )}
            </div>

            {sourceImg && !cameraActive && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-600 dark:text-slate-400">Crop Zoom ({zoom.toFixed(1)}x)</span>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-amber-600"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    Rotate 90°
                  </button>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.2}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  aria-label="Crop zoom level"
                  className="w-full accent-amber-600"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Logo'}
          </button>
        </div>
      </div>
    </div>
  );
};

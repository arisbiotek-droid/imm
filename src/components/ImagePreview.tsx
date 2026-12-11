import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FolderUp,
  Image as ImageIcon,
  ImageOff,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchDriveImageFromSheets,
  getCachedProxyImage,
} from '../services/sheetsSync';
import {
  extractGoogleDriveId,
  getImageFallbackCandidates,
  isAppSheetImagePath,
  parseImageLinks,
} from '../utils/inventoryHelpers';

interface SmartImageProps {
  rawUrl: string;
  alt: string;
  className?: string;
  fallbackIconSize?: number;
  onAllFailed?: () => void;
}

export function SmartImage({
  rawUrl,
  alt,
  className = '',
  fallbackIconSize = 14,
  onAllFailed,
}: SmartImageProps) {
  const candidates = getImageFallbackCandidates(rawUrl);
  const needsProxyImmediately = candidates.length === 0 && isAppSheetImagePath(rawUrl);

  const [attemptIndex, setAttemptIndex] = useState(0);
  const [proxyUrl, setProxyUrl] = useState<string | null>(() =>
    getCachedProxyImage(rawUrl) ?? null
  );
  const [proxyAttempted, setProxyAttempted] = useState(false);
  const [proxyLoading, setProxyLoading] = useState(false);
  const [failedAll, setFailedAll] = useState(false);

  const triggerProxyFetch = useCallback(() => {
    const canProxy =
      isAppSheetImagePath(rawUrl) || Boolean(extractGoogleDriveId(rawUrl));
    if (!canProxy) {
      setFailedAll(true);
      onAllFailed?.();
      return;
    }

    const cached = getCachedProxyImage(rawUrl);
    if (cached !== undefined) {
      if (cached) {
        setProxyUrl(cached);
      } else {
        setFailedAll(true);
        onAllFailed?.();
      }
      setProxyAttempted(true);
      return;
    }

    setProxyLoading(true);
    setProxyAttempted(true);
    fetchDriveImageFromSheets(rawUrl)
      .then((dataUrl) => {
        if (dataUrl) {
          setProxyUrl(dataUrl);
        } else {
          setFailedAll(true);
          onAllFailed?.();
        }
      })
      .catch(() => {
        setFailedAll(true);
        onAllFailed?.();
      })
      .finally(() => {
        setProxyLoading(false);
      });
  }, [rawUrl, onAllFailed]);

  useEffect(() => {
    const cached = getCachedProxyImage(rawUrl);
    setAttemptIndex(0);
    setProxyUrl(cached ?? null);
    setProxyAttempted(cached !== undefined);
    setProxyLoading(false);
    const failed = cached === null && needsProxyImmediately;
    setFailedAll(failed);
    if (failed) {
      onAllFailed?.();
    }
  }, [rawUrl, needsProxyImmediately, onAllFailed]);

  useEffect(() => {
    if (needsProxyImmediately && !proxyAttempted && !proxyUrl && !failedAll) {
      triggerProxyFetch();
    }
  }, [needsProxyImmediately, proxyAttempted, proxyUrl, failedAll, triggerProxyFetch]);

  if (proxyUrl) {
    return (
      <img
        src={proxyUrl}
        alt={alt}
        className={className}
      />
    );
  }

  if (proxyLoading) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 text-teal-600 p-1">
        <Loader2 size={fallbackIconSize} className="animate-spin" />
      </div>
    );
  }

  if (failedAll || candidates.length === 0) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400 p-1">
        <ImageOff size={fallbackIconSize} />
      </div>
    );
  }

  return (
    <img
      src={candidates[attemptIndex]}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      className={className}
      onError={() => {
        if (attemptIndex + 1 < candidates.length) {
          setAttemptIndex((prev) => prev + 1);
        } else if (!proxyAttempted) {
          triggerProxyFetch();
        } else {
          setFailedAll(true);
          onAllFailed?.();
        }
      }}
    />
  );
}

interface ImageThumbnailCellProps {
  rawLinks?: string;
  title: string;
  onPreview: (links: string[], title: string, startIndex: number) => void;
}

export function ImageThumbnailCell({
  rawLinks,
  title,
  onPreview,
}: ImageThumbnailCellProps) {
  const links = parseImageLinks(rawLinks);
  if (links.length === 0) {
    return <span className="text-xs text-slate-400">—</span>;
  }

  const visibleLinks = links.slice(0, 2);
  const extraCount = links.length - visibleLinks.length;

  return (
    <div className="flex items-center gap-1.5">
      {visibleLinks.map((url, idx) => (
        <button
          key={`${url}-${idx}`}
          type="button"
          onClick={() => onPreview(links, title, idx)}
          title={`Lihat foto ${idx + 1} dari ${links.length}`}
          className="group relative w-9 h-9 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 hover:border-teal-500 transition-colors shrink-0 cursor-pointer"
        >
          <SmartImage
            rawUrl={url}
            alt={`${title} #${idx + 1}`}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
        </button>
      ))}
      {extraCount > 0 && (
        <button
          type="button"
          onClick={() => onPreview(links, title, 2)}
          className="text-[11px] font-semibold text-teal-700 hover:text-teal-800 px-1.5 py-1 rounded bg-teal-50 hover:bg-teal-100 transition-colors cursor-pointer tabular-nums"
        >
          +{extraCount}
        </button>
      )}
    </div>
  );
}

interface InlineImagePreviewStripProps {
  rawLinks?: string;
  onPreview?: (links: string[], title: string, startIndex: number) => void;
  title?: string;
}

export function InlineImagePreviewStrip({
  rawLinks,
  onPreview,
  title = 'Pratinjau Gambar',
}: InlineImagePreviewStripProps) {
  const links = parseImageLinks(rawLinks);
  if (links.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {links.map((url, idx) => (
        <button
          key={`${url}-${idx}`}
          type="button"
          onClick={() => onPreview?.(links, title, idx)}
          className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 hover:border-teal-500 transition-colors cursor-pointer"
          title={url}
        >
          <SmartImage
            rawUrl={url}
            alt={`${title} ${idx + 1}`}
            className="w-full h-full object-cover"
          />
        </button>
      ))}
      <span className="text-[11px] text-slate-500">
        {links.length} tautan gambar terdeteksi
      </span>
    </div>
  );
}

interface ImageLightboxModalProps {
  links: string[] | null;
  title: string;
  initialIndex?: number;
  onClose: () => void;
}

export function ImageLightboxModal({
  links,
  title,
  initialIndex = 0,
  onClose,
}: ImageLightboxModalProps) {
  const [currentIdx, setCurrentIdx] = useState(initialIndex);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setCurrentIdx(initialIndex);
    setImageError(false);
  }, [links, initialIndex]);

  useEffect(() => {
    if (!links || links.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && links.length > 1) {
        setImageError(false);
        setCurrentIdx((i) => (i + 1) % links.length);
      }
      if (e.key === 'ArrowLeft' && links.length > 1) {
        setImageError(false);
        setCurrentIdx((i) => (i - 1 + links.length) % links.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [links, onClose]);

  if (!links || links.length === 0) return null;

  const safeIdx = Math.min(currentIdx, links.length - 1);
  const currentRawUrl = links[safeIdx];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImageIcon size={18} className="text-teal-600 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                {title}
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                Foto {safeIdx + 1} dari {links.length}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/^data:image\//i.test(currentRawUrl) ? (
              <a
                href={currentRawUrl}
                download={`medtech-foto-${safeIdx + 1}.jpg`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <Download size={13} />
                Unduh Foto
              </a>
            ) : !isAppSheetImagePath(currentRawUrl) ? (
              <a
                href={currentRawUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <ExternalLink size={13} />
                Buka Link Asli
              </a>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              aria-label="Tutup pratinjau"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="relative bg-slate-900 flex items-center justify-center min-h-[340px] max-h-[70vh] p-4">
          {imageError ? (
            <div className="text-center max-w-md py-10 px-6 bg-slate-800/80 border border-slate-700 rounded-xl text-slate-200">
              <ImageOff size={32} className="mx-auto text-amber-400 mb-3" />
              <p className="text-sm font-semibold mb-1.5">
                Gambar tidak dapat dimuat langsung di pratinjau
              </p>
              {isAppSheetImagePath(currentRawUrl) ? (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Path AppSheet (<code className="font-mono text-slate-200">{currentRawUrl}</code>) disimpan di Google Drive. Pastikan <strong>Code.gs</strong> terbaru sudah disalin &amp; di-deploy ulang di Google Apps Script lalu lakukan Sinkronisasi agar foto Drive terbaca otomatis.
                </p>
              ) : (
                <>
                  <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                    Jika tautan berasal dari Google Drive, pastikan izin berbagi file diset ke
                    &ldquo;Siapa saja yang memiliki link&rdquo;, atau deploy ulang Apps Script terbaru untuk memuat foto Drive privat otomatis.
                  </p>
                  <a
                    href={currentRawUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    <ExternalLink size={14} />
                    Buka Gambar di Tab Baru
                  </a>
                </>
              )}
            </div>
          ) : (
            <SmartImage
              key={currentRawUrl}
              rawUrl={currentRawUrl}
              alt={`${title} - Foto ${safeIdx + 1}`}
              className="max-h-[62vh] max-w-full object-contain rounded-lg"
              fallbackIconSize={28}
              onAllFailed={() => setImageError(true)}
            />
          )}

          {links.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setImageError(false);
                  setCurrentIdx((i) => (i - 1 + links.length) % links.length);
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-lg flex items-center justify-center cursor-pointer"
                aria-label="Foto sebelumnya"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setImageError(false);
                  setCurrentIdx((i) => (i + 1) % links.length);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-slate-800 shadow-lg flex items-center justify-center cursor-pointer"
                aria-label="Foto berikutnya"
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}
        </div>

        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4">
          <p className="text-[11px] font-mono text-slate-500 truncate">
            {/^data:image\//i.test(currentRawUrl)
              ? `Foto tersimpan lokal / hasil kamera (${Math.round(currentRawUrl.length / 1024)} KB)`
              : currentRawUrl}
          </p>
          {links.length > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {links.map((l, idx) => (
                <button
                  key={`${idx}`}
                  type="button"
                  onClick={() => {
                    setImageError(false);
                    setCurrentIdx(idx);
                  }}
                  className={`w-2.5 h-2.5 rounded-full transition-colors cursor-pointer ${
                    idx === safeIdx ? 'bg-teal-600' : 'bg-slate-300 hover:bg-slate-400'
                  }`}
                  aria-label={`Pilih foto ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== COMPRESS & CAPTURE HELPERS ==================== */

async function compressImageFile(file: File | Blob, maxDim = 1000, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface CameraCaptureModalProps {
  onCapture: (dataUrl: string) => void;
  onFallbackNativeInput: () => void;
  onClose: () => void;
}

function CameraCaptureModal({
  onCapture,
  onFallbackNativeInput,
  onClose,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Browser tidak mendukung akses kamera langsung.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg(
            'Izin kamera ditolak atau perangkat kamera tidak ditemukan. Gunakan pilihan file / kamera perangkat.'
          );
        }
      });

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, stopStream]);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const maxDim = 1000;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
    stopStream();
    onCapture(dataUrl);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs"
      onClick={() => {
        stopStream();
        onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera size={17} className="text-teal-600" />
            <h4 className="text-sm font-bold text-slate-900">Ambil Foto dari Kamera</h4>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="bg-slate-900 relative min-h-[260px] flex items-center justify-center p-3">
          {errorMsg ? (
            <div className="text-center text-slate-200 max-w-xs space-y-3 py-6">
              <Camera size={32} className="mx-auto text-amber-400" />
              <p className="text-xs leading-relaxed">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  onClose();
                  onFallbackNativeInput();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <FolderUp size={14} />
                Buka Kamera / Pilih File Perangkat
              </button>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full max-h-[55vh] rounded-lg object-contain bg-black"
            />
          )}
        </div>

        {!errorMsg && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <RefreshCw size={13} />
              Putar Kamera
            </button>

            <button
              type="button"
              disabled={!ready}
              onClick={handleSnap}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <Camera size={14} />
              Jepret Foto
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface ImageCaptureFieldProps {
  label?: string;
  value: string;
  onChange: (nextVal: string) => void;
  onPreview?: (links: string[], title: string, idx: number) => void;
  previewTitle?: string;
}

export function ImageCaptureField({
  label = 'Foto / Link Gambar Barang',
  value,
  onChange,
  onPreview,
  previewTitle = 'Foto Barang',
}: ImageCaptureFieldProps) {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [processing, setProcessing] = useState(false);

  const images = parseImageLinks(value);

  const appendImages = (newEntries: string[]) => {
    const merged = [...images, ...newEntries.filter(Boolean)];
    onChange(merged.join('\n'));
  };

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    setProcessing(true);
    try {
      const compressed = await Promise.all(list.map((f) => compressImageFile(f)));
      appendImages(compressed);
    } finally {
      setProcessing(false);
    }
  };

  const handleAddUrl = () => {
    const parsed = parseImageLinks(urlDraft);
    if (parsed.length === 0) return;
    appendImages(parsed);
    setUrlDraft('');
  };

  const handleRemoveIndex = (idxToRemove: number) => {
    const next = images.filter((_, idx) => idx !== idxToRemove);
    onChange(next.join('\n'));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block font-semibold text-slate-700">{label}</label>
        <span className="text-[11px] text-slate-400 tabular-nums">
          {images.length} gambar terlampir
        </span>
      </div>

      {/* Dropzone + Camera & Folder Buttons */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            handleFiles(e.dataTransfer.files);
          }
        }}
        className={`border-2 border-dashed rounded-xl p-3.5 transition-colors ${
          isDragging
            ? 'border-teal-500 bg-teal-50/70'
            : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] text-slate-600">
            <p className="font-semibold text-slate-800">
              {processing
                ? 'Memproses gambar...'
                : 'Tarik & lepas file gambar dari folder ke sini'}
            </p>
            <p className="text-slate-500 mt-0.5">
              Atau ambil langsung dari kamera / pilih file / tempel link Google Drive
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
            >
              <Camera size={14} />
              Ambil Foto Kamera
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <FolderUp size={14} />
              Pilih dari Folder
            </button>
          </div>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={folderInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* URL Input Row */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            placeholder="Atau tempel link gambar / Google Drive lalu klik Tambah Link..."
            className="w-full pl-8 pr-3 py-1.5 font-mono text-[11px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-500"
          />
        </div>
        <button
          type="button"
          onClick={handleAddUrl}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer shrink-0"
        >
          <Plus size={13} />
          Tambah Link
        </button>
      </div>

      {/* Attached Thumbnails */}
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2.5 pt-1">
          {images.map((url, idx) => (
            <div
              key={`${idx}-${url.slice(0, 24)}`}
              className="group relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
            >
              <button
                type="button"
                onClick={() => onPreview?.(images, previewTitle, idx)}
                className="w-full h-full cursor-pointer block"
                title="Klik untuk perbesar"
              >
                <SmartImage
                  rawUrl={url}
                  alt={`${previewTitle} ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              </button>
              <button
                type="button"
                onClick={() => handleRemoveIndex(idx)}
                title="Hapus gambar ini"
                className="absolute top-0.5 right-0.5 w-5 h-5 rounded-md bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      {cameraOpen && (
        <CameraCaptureModal
          onCapture={(dataUrl) => {
            appendImages([dataUrl]);
            setCameraOpen(false);
          }}
          onFallbackNativeInput={() => nativeCameraInputRef.current?.click()}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}


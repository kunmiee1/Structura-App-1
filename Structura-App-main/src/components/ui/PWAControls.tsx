import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Monitor,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full bg-[#3B0E1F] text-[#FFFDFB] border border-[#D6B08A]/40 shadow-xl flex items-center gap-2 text-xs font-semibold whitespace-nowrap"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#D6B08A]" />
      <span>Offline mode — viewing cached StructuraHQ shell</span>
    </div>
  );
}

export function PWAInstallButton({
  variant = 'pill',
  className = '',
}: {
  variant?: 'pill' | 'sidebar' | 'card';
  className?: string;
}) {
  const { canNativeInstall, isInstalled, isIos, isMobile, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [installedToast, setInstalledToast] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      setInstalledToast(true);
      setTimeout(() => setInstalledToast(false), 3500);
    } else if (outcome === 'manual') {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className={`w-full p-3 rounded-2xl bg-gradient-to-br from-[#FAF1E4] to-[#F7EAEF] dark:from-[#2D111C] dark:to-[#2B1A13] border border-[#E3D1C1] dark:border-[#4B2031] hover:border-[#8F2246] dark:hover:border-[#D6B08A] transition-all flex items-center gap-3 text-left shadow-[0_4px_12px_-4px_rgba(46,11,24,0.08)] ${className}`}
        >
          <img
            src="/pwa-192x192.png"
            alt="StructuraHQ App"
            className="w-9 h-9 rounded-xl shadow-sm shrink-0 object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] truncate">
              Install StructuraHQ
            </p>
            <p className="text-[11px] text-[#70555E] dark:text-[#C2A4AE] truncate">
              {canNativeInstall ? '1-click Phone & PC app' : 'Phone & Desktop app'}
            </p>
          </div>
          <Download className="w-4 h-4 text-[#8F2246] dark:text-[#D6B08A] shrink-0" />
        </button>
      ) : variant === 'card' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#FFFDFB] dark:bg-[#230D16] border border-[#E3D6C9] dark:border-[#441D2D] hover:border-[#8F2246] text-xs font-semibold text-[#2E0B18] dark:text-[#F8EFF2] shadow-xs transition-all ${className}`}
        >
          <img
            src="/pwa-192x192.png"
            alt="StructuraHQ"
            className="w-6 h-6 rounded-lg object-cover shrink-0"
          />
          <span>Install App on Phone or PC</span>
          <Download className="w-3.5 h-3.5 text-[#8F2246] dark:text-[#D6B08A]" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Install StructuraHQ as an app on your phone or computer"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full text-xs font-semibold bg-[#FAF1E4] hover:bg-[#F3E2CC] dark:bg-[#311A16] dark:hover:bg-[#3D221D] text-[#6E4822] dark:text-[#E6C5A3] border border-[#E6D2BC] dark:border-[#533326] transition-all whitespace-nowrap shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install App</span>
        </button>
      )}

      {installedToast && (
        <div className="fixed bottom-24 lg:bottom-6 right-4 z-[70] px-4 py-2.5 rounded-2xl bg-[#3B0E1F] text-[#FFFDFB] shadow-xl flex items-center gap-2 text-xs font-semibold border border-[#D6B08A]/40">
          <CheckCircle2 className="w-4 h-4 text-[#D6B08A]" />
          <span>StructuraHQ installed on your device</span>
        </div>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#1F050E]/60 backdrop-blur-[3px] p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install StructuraHQ App"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full sm:max-w-md bg-[#FFFDFB] dark:bg-[#230D16] border border-[#E3D6C9] dark:border-[#441D2D] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden text-[#2E0B18] dark:text-[#F8EFF2]">
            <div className="px-5 py-4 bg-gradient-to-r from-[#FAF2E6] to-[#F7EAEF] dark:from-[#2C101B] dark:to-[#2D1813] border-b border-[#E3D6C9] dark:border-[#441D2D] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="StructuraHQ 3D App Icon"
                  className="w-11 h-11 rounded-2xl shadow-md object-cover shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-semibold truncate">Install StructuraHQ</h3>
                  <p className="text-xs text-[#70555E] dark:text-[#C2A4AE] truncate">
                    Works as a native app on Phone, Tablet &amp; PC
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-full text-[#70555E] dark:text-[#C2A4AE] hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {isIos ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8F2246] dark:text-[#D6B08A]">
                    <Smartphone className="w-4 h-4" />
                    <span>iPhone &amp; iPad (Safari)</span>
                  </div>
                  <ol className="space-y-2.5 text-sm text-[#583340] dark:text-[#DEC8CF]">
                    <li className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#F6EFE7] dark:bg-[#2C121C]">
                      <Share className="w-4 h-4 text-[#8F2246] dark:text-[#D6B08A] shrink-0 mt-0.5" />
                      <span>
                        Tap the <strong>Share</strong> icon in your Safari toolbar.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-3 rounded-2xl bg-[#F6EFE7] dark:bg-[#2C121C]">
                      <PlusSquare className="w-4 h-4 text-[#8F2246] dark:text-[#D6B08A] shrink-0 mt-0.5" />
                      <span>
                        Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                        <strong>Add</strong>.
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8F2246] dark:text-[#D6B08A]">
                    {isMobile ? (
                      <Smartphone className="w-4 h-4" />
                    ) : (
                      <Monitor className="w-4 h-4" />
                    )}
                    <span>
                      {isMobile
                        ? 'Android Phone & Tablet'
                        : 'Windows, Mac & Chromebook Desktop'}
                    </span>
                  </div>
                  <div className="space-y-2.5 text-sm text-[#583340] dark:text-[#DEC8CF]">
                    <div className="p-3.5 rounded-2xl bg-[#F6EFE7] dark:bg-[#2C121C] space-y-1">
                      <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        Chrome / Edge / Brave
                      </p>
                      <p className="text-xs leading-relaxed">
                        {isMobile
                          ? 'Open the browser menu (⋮) and tap "Install app" or "Add to Home screen".'
                          : 'Click the Install icon in the right side of your address bar, or open browser menu → Cast, save, and share → Install StructuraHQ.'}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#F6EFE7] dark:bg-[#2C121C] space-y-1">
                      <p className="font-semibold text-[#2E0B18] dark:text-[#F8EFF2]">
                        Safari (macOS / iOS)
                      </p>
                      <p className="text-xs leading-relaxed">
                        Click <strong>Share</strong> (or File menu on Mac) and select{' '}
                        <strong>Add to Dock</strong> or <strong>Add to Home Screen</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 text-sm font-semibold btn-ink rounded-full"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

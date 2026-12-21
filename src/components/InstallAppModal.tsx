import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share,
  Smartphone,
  WifiOff,
  X,
  PlusSquare,
  MoreVertical,
} from 'lucide-react';
import type { PwaPlatform } from '../hooks/usePwaInstall';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  canPromptInstall: boolean;
  isInstalled: boolean;
  platform: PwaPlatform;
  onPromptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onOpenMobilePreview?: () => void;
  onOpenQrDownload?: () => void;
}

export function InstallAppModal({
  isOpen,
  onClose,
  canPromptInstall,
  isInstalled,
  platform,
  onPromptInstall,
  onOpenMobilePreview,
  onOpenQrDownload,
}: InstallAppModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [selectedGuide, setSelectedGuide] = useState<'android' | 'ios'>(
    platform === 'ios' ? 'ios' : 'android'
  );
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]');

  useEffect(() => {
    if (!isOpen || !appUrl) return;
    let cancelled = false;
    QRCode.toDataURL(`${appUrl}/?source=pwa`, {
      width: 220,
      margin: 2,
      color: { dark: '#0b0f1e', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, appUrl]);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    setInstalling(true);
    setInstallFeedback(null);
    const outcome = await onPromptInstall();
    setInstalling(false);
    if (outcome === 'accepted') {
      setInstallFeedback('SchemaPulse Studio was added to your home screen.');
    } else if (outcome === 'dismissed') {
      setInstallFeedback('Install prompt dismissed. You can install anytime from browser menu.');
    } else {
      setInstallFeedback('Use the steps below for your phone browser to install.');
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${appUrl}/?source=pwa`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Install SchemaPulse Mobile App"
      data-testid="install-app-modal"
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/75 backdrop-blur-md mobile-fade-enter"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D111E] text-slate-900 dark:text-slate-100 shadow-2xl p-5 safe-pb mobile-sheet-enter space-y-4">
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center -mt-2 pb-1">
          <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/icon-192.png"
              alt="SchemaPulse app icon"
              className="w-12 h-12 rounded-2xl shadow-lg border border-white/10 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight truncate">
                Install SchemaPulse
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Full-screen mobile app · Works offline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install modal"
            className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 shrink-0 mobile-tap"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status / One-Tap Install */}
        {isInstalled ? (
          <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-sm font-medium">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>Installed and running in standalone app mode.</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {canPromptInstall && (
              <button
                type="button"
                data-testid="pwa-install-now-btn"
                disabled={installing}
                onClick={handleInstallClick}
                className="w-full h-12 rounded-2xl bg-violet-600 hover:bg-violet-500 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg transition-all mobile-tap disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{installing ? 'Opening Installer…' : 'Install App on This Device'}</span>
              </button>
            )}
            {installFeedback && (
              <p className="text-xs text-center text-emerald-600 dark:text-emerald-400 font-medium">
                {installFeedback}
              </p>
            )}
          </div>
        )}

        {/* Feature highlights */}
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { icon: Smartphone, label: 'Mobile UI', sub: 'Bottom tabs' },
            { icon: WifiOff, label: 'Offline Ready', sub: 'Cached shell' },
            { icon: Download, label: 'SQL Export', sub: '1-tap files' },
          ].map((feat) => (
            <div
              key={feat.label}
              className="p-2.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.06]"
            >
              <feat.icon className="w-4 h-4 mx-auto text-violet-500 dark:text-violet-400 mb-1" />
              <div className="text-[11px] font-semibold">{feat.label}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{feat.sub}</div>
            </div>
          ))}
        </div>

        {/* Platform Install Guide */}
        <div className="rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07] p-3.5 space-y-3">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setSelectedGuide('android')}
              className={`h-8 rounded-lg text-xs font-semibold transition-all mobile-tap ${
                selectedGuide === 'android'
                  ? 'bg-white dark:bg-[#192038] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Android (Chrome)
            </button>
            <button
              type="button"
              onClick={() => setSelectedGuide('ios')}
              className={`h-8 rounded-lg text-xs font-semibold transition-all mobile-tap ${
                selectedGuide === 'ios'
                  ? 'bg-white dark:bg-[#192038] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              iPhone (Safari)
            </button>
          </div>

          {selectedGuide === 'android' ? (
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>Open this app URL in <strong>Chrome</strong> on your Android phone.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span className="inline-flex items-center gap-1 flex-wrap">
                  Tap the menu <MoreVertical className="w-3.5 h-3.5 inline" /> and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>Confirm <strong>Install</strong>. SchemaPulse appears on your home screen like a native app.</span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>Open this app URL in <strong>Safari</strong> on your iPhone.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span className="inline-flex items-center gap-1 flex-wrap">
                  Tap <strong>Share</strong> <Share className="w-3.5 h-3.5 inline text-sky-500" /> in the bottom bar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span className="inline-flex items-center gap-1 flex-wrap">
                  Scroll and tap <strong>Add to Home Screen</strong> <PlusSquare className="w-3.5 h-3.5 inline" />, then <strong>Add</strong>.
                </span>
              </li>
            </ol>
          )}
        </div>

        {/* QR Code to open on Phone */}
        {platform === 'desktop' && (
          <div className="rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.07] p-3.5 flex items-center gap-3.5">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Scan QR code on phone to open SchemaPulse"
                className="w-24 h-24 rounded-xl bg-white p-1.5 border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-24 h-24 rounded-xl bg-slate-200 dark:bg-white/10 animate-pulse shrink-0" />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <div className="text-xs font-bold">Scan with Phone Camera</div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                  {isLocalhost
                    ? 'Deploy to HTTPS (e.g. Vercel) so your phone can scan & install it.'
                    : 'Open this link on your phone and install to your home screen.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 px-3 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-semibold inline-flex items-center gap-1.5 mobile-tap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Link Copied' : 'Copy App Link'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Secondary actions */}
        <div className="grid grid-cols-2 gap-2">
          {onOpenMobilePreview && (
            <button
              type="button"
              data-testid="toggle-mobile-preview-from-modal"
              onClick={() => {
                onClose();
                onOpenMobilePreview();
              }}
              className="h-11 px-3 rounded-2xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-xs font-semibold inline-flex items-center justify-center gap-1.5 mobile-tap"
            >
              <Smartphone className="w-3.5 h-3.5 text-violet-500" />
              <span>Preview Mobile UI</span>
            </button>
          )}
          {onOpenQrDownload && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenQrDownload();
              }}
              className="h-11 px-3 rounded-2xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-xs font-semibold inline-flex items-center justify-center gap-1.5 mobile-tap"
            >
              <ExternalLink className="w-3.5 h-3.5 text-emerald-500" />
              <span>Export DB QR</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

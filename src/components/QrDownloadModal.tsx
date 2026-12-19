import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, QrCode, Smartphone, X } from 'lucide-react';
import { SafeImage } from './SafeImage';
import type { DatabaseProject } from '../types/schema';

interface QrDownloadModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  onClose: () => void;
}

type QrExportFormat = 'hub' | 'sql' | 'json' | 'csv';

export function QrDownloadModal({ isOpen, project, onClose }: QrDownloadModalProps) {
  const [format, setFormat] = useState<QrExportFormat>('hub');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [synced, setSynced] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const targetUrl =
    format === 'hub'
      ? `${origin}/mobile-download/${encodeURIComponent(project.id)}`
      : `${origin}/api/mobile-export/${encodeURIComponent(project.id)}?format=${format}`;

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    // Ensure backend has the latest project snapshot before mobile phone scans the QR code
    fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project }),
    })
      .then(() => {
        if (!cancelled) setSynced(true);
      })
      .catch(() => {});

    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen, project, targetUrl]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR Code Mobile Database Download"
      data-testid="qr-download-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-[#2A3055] bg-white dark:bg-[#0E1122] text-slate-900 dark:text-slate-100 shadow-2xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-600 inline-flex items-center justify-center text-white shadow-md">
              <QrCode className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold">Mobile QR Database Download</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Scan with your phone camera to download {project.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR download modal"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Selector */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-[11px] font-semibold">
          {(
            [
              { id: 'hub', label: 'Mobile Hub' },
              { id: 'sql', label: '.SQL' },
              { id: 'json', label: '.JSON' },
              { id: 'csv', label: '.CSV' },
            ] as { id: QrExportFormat; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFormat(item.id)}
              className={`py-1.5 rounded-lg transition-all ${
                format === item.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* QR Code Preview */}
        <div className="flex flex-col items-center justify-center p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090C18] space-y-3">
          {qrDataUrl ? (
            <SafeImage
              testId="qr-download-image"
              src={qrDataUrl}
              alt={`QR Code to download ${project.name}`}
              className="w-52 h-52 rounded-2xl bg-white p-2 shadow-lg border border-slate-200"
              fallback={
                <div className="w-52 h-52 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400">
                  <QrCode className="w-12 h-12" />
                </div>
              }
            />
          ) : (
            <div className="w-52 h-52 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          )}
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            <Smartphone className="w-3.5 h-3.5" />
            <span>
              {synced ? 'Synced latest schema to mobile link' : 'Preparing mobile link...'} · {project.tables.length} tables
            </span>
          </div>
        </div>

        {/* Copy & Direct Download */}
        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-[10.5px]">
            <span className="truncate flex-1 text-slate-600 dark:text-slate-300">{targetUrl}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(targetUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                } catch {
                  // ignore
                }
              }}
              className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 inline-flex items-center gap-1 shrink-0 font-sans text-[11px] font-semibold"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={`/api/mobile-export/${encodeURIComponent(project.id)}?format=${format === 'hub' ? 'sql' : format}`}
              download
              className="py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-semibold text-center hover:brightness-110 inline-flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Direct Download</span>
            </a>
            <a
              href={`/mobile-download/${encodeURIComponent(project.id)}`}
              target="_blank"
              rel="noreferrer"
              className="py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-center hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Mobile Hub</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import { Download, Smartphone, X, Share } from 'lucide-react';

export default function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem('campusbus_install_dismissed') === '1'
  );

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    if (isStandalone || dismissed) return;

    const ua = window.navigator.userAgent || '';
    const isIos = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    if (isIos) {
      setShowIosGuide(true);
    }

    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [dismissed]);

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    localStorage.setItem('campusbus_install_dismissed', '1');
    setDismissed(true);
  };

  return (
    <div className="mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-[#0F294A] to-[#1E3A8A] text-white shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5 text-teal-300" />
        </div>
        <div className="text-xs">
          <div className="font-bold text-sm">Install CampusBus App</div>
          {deferredPrompt ? (
            <p className="text-slate-200 mt-0.5">
              Add CampusBus to your home screen for instant launch splash, full-screen tracking, and live bus alerts.
            </p>
          ) : (
            <p className="text-slate-200 mt-0.5 flex flex-wrap items-center gap-1">
              On iPhone/iPad: tap <Share className="w-3.5 h-3.5 inline text-teal-300" /> Share in Safari, then choose{' '}
              <strong>Add to Home Screen</strong>.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Install App
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
          aria-label="Dismiss Install Banner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

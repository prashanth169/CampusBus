import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Fade out the branded PWA launch splash screen cleanly once React renders
const hideLaunchSplash = () => {
  const splash = document.getElementById('cb-launch-splash');
  if (!splash) return;
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  const delayMs = isStandalone ? 450 : 120;
  window.setTimeout(() => {
    splash.classList.add('cb-splash-hide');
    window.setTimeout(() => splash.remove(), 400);
  }, delayMs);
};
hideLaunchSplash();

// Register Service Worker for installable PWA shell & Web Push alerts
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              newWorker.postMessage?.({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch(() => {});
  });
}

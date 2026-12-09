import React, { useEffect, useRef, useState } from 'react';
import { authAPI } from '../services/api';

let cachedConfig = null;
let scriptPromise = null;

function loadGsiScript(timeoutMs = 5000) {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Google Sign-In script load timed out'));
    }, timeoutMs);

    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => {
        clearTimeout(timer);
        resolve();
      });
      existing.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Failed to load Google Sign-In script'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Failed to load Google Sign-In script'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Renders Google's official Identity Services button using client ID fetched from backend /api/auth/config.
 */
export default function GoogleSignInButton({
  text = 'signin_with', // 'signin_with' | 'continue_with' | 'signup_with'
  onCredential,
  onError,
  disabled = false,
}) {
  const buttonContainerRef = useRef(null);
  const [available, setAvailable] = useState(false);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  }, [onCredential, onError]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        if (!cachedConfig) {
          const res = await authAPI.getConfig();
          cachedConfig = res.data;
        }
        if (!cachedConfig?.googleAuthEnabled || !cachedConfig?.googleClientId) {
          if (mounted) {
            setAvailable(false);
            setLoading(false);
          }
          return;
        }

        await loadGsiScript(5000);
        if (!mounted || !buttonContainerRef.current || !window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: cachedConfig.googleClientId,
          callback: (response) => {
            if (response?.credential) {
              onCredentialRef.current?.(response.credential);
            } else {
              onErrorRef.current?.('Google sign-in was cancelled or did not return an identity token.');
            }
          },
        });

        buttonContainerRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(buttonContainerRef.current, {
          theme: 'outline',
          size: 'large',
          type: 'standard',
          shape: 'rectangular',
          text,
          width: Math.min(360, buttonContainerRef.current.offsetWidth || 340),
        });

        if (mounted) {
          setAvailable(true);
          setScriptFailed(false);
          setLoading(false);
        }
      } catch (err) {
        if (mounted) {
          setAvailable(false);
          setScriptFailed(Boolean(cachedConfig?.googleAuthEnabled));
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      mounted = false;
    };
  }, [text]);

  if (!loading && !available && !scriptFailed) return null;

  const fallbackLabel = text === 'continue_with' ? 'Continue with Google' : 'Sign in with Google';

  return (
    <div className={`w-full flex flex-col items-center ${disabled ? 'opacity-60 pointer-events-none' : ''}`}>
      {loading ? (
        <div className="w-full h-10 rounded-xl bg-slate-100 animate-pulse" />
      ) : scriptFailed ? (
        <button
          type="button"
          onClick={() =>
            onErrorRef.current?.(
              'Google Sign-In script could not be reached. Please check your network connection or disable script blockers.'
            )
          }
          className="w-full py-2.5 px-4 rounded-xl border border-campus-border bg-white hover:bg-slate-50 text-xs font-semibold text-campus-dark flex items-center justify-center gap-2 transition"
        >
          <span>{fallbackLabel}</span>
        </button>
      ) : (
        <div ref={buttonContainerRef} className="w-full flex justify-center min-h-[40px]" />
      )}
    </div>
  );
}

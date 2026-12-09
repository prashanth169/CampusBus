import React, { useEffect, useRef, useState } from 'react';
import { authAPI } from '../services/api';
import LoadingSpinner from './LoadingSpinner';

let cachedConfig = null;
let scriptPromise = null;

function loadGsiScript(timeoutMs = 7000) {
  if (window.google?.accounts?.id || window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      scriptPromise = null;
      reject(new Error('Google Sign-In script load timed out'));
    }, timeoutMs);

    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      if (window.google?.accounts) {
        clearTimeout(timer);
        resolve();
        return;
      }
      existing.addEventListener('load', () => {
        clearTimeout(timer);
        resolve();
      });
      existing.addEventListener('error', () => {
        clearTimeout(timer);
        scriptPromise = null;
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
      scriptPromise = null;
      reject(new Error('Failed to load Google Sign-In script'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Renders Google's Identity Services button with OAuth2 Token Popup fallback and smooth circular loading indicator.
 */
export default function GoogleSignInButton({
  text = 'signin_with', // 'signin_with' | 'continue_with' | 'signup_with'
  onCredential,
  onError,
  disabled = false,
  authenticating = false,
}) {
  const buttonContainerRef = useRef(null);
  const tokenClientRef = useRef(null);
  const [available, setAvailable] = useState(false);
  const [gsiButtonRendered, setGsiButtonRendered] = useState(false);
  const [loading, setLoading] = useState(true);
  const [popupPending, setPopupPending] = useState(false);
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

        await loadGsiScript(7000);
        if (!mounted) return;

        // Prepare OAuth2 Token Client as reliable click-triggered popup fallback
        if (window.google?.accounts?.oauth2) {
          tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
            client_id: cachedConfig.googleClientId,
            scope: 'openid email profile',
            callback: (tokenResponse) => {
              setPopupPending(false);
              if (tokenResponse?.error) {
                if (tokenResponse.error === 'popup_closed_by_user' || tokenResponse.error === 'access_denied') {
                  onErrorRef.current?.('Google authentication was cancelled.');
                } else {
                  onErrorRef.current?.(`Google sign-in error: ${tokenResponse.error}`);
                }
                return;
              }
              if (tokenResponse?.access_token) {
                onCredentialRef.current?.({ accessToken: tokenResponse.access_token });
              } else {
                onErrorRef.current?.('Google authentication did not return a valid token.');
              }
            },
            error_callback: (err) => {
              setPopupPending(false);
              if (err?.type === 'popup_closed') {
                onErrorRef.current?.('Google sign-in popup was closed before completing.');
              } else if (err?.type === 'popup_failed_to_open') {
                onErrorRef.current?.('Popup blocked by browser. Please allow popups for this site.');
              } else {
                onErrorRef.current?.('Google authentication failed to open.');
              }
            },
          });
        }

        if (window.google?.accounts?.id && buttonContainerRef.current) {
          window.google.accounts.id.initialize({
            client_id: cachedConfig.googleClientId,
            use_fedcm_for_prompt: false,
            callback: (response) => {
              if (response?.credential) {
                onCredentialRef.current?.({ credential: response.credential });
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
          setGsiButtonRendered(true);
        }

        if (mounted) {
          setAvailable(true);
          setLoading(false);
        }
      } catch (err) {
        if (mounted) {
          setAvailable(Boolean(cachedConfig?.googleAuthEnabled));
          setGsiButtonRendered(false);
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      mounted = false;
    };
  }, [text]);

  if (!loading && !available) return null;

  const fallbackLabel = text === 'continue_with' ? 'Continue with Google' : 'Sign in with Google';
  const isBusy = disabled || authenticating || popupPending;

  const handleOAuthPopupClick = async () => {
    if (isBusy) return;
    setPopupPending(true);
    try {
      if (!tokenClientRef.current) {
        await loadGsiScript(7000);
        if (cachedConfig?.googleClientId && window.google?.accounts?.oauth2) {
          tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
            client_id: cachedConfig.googleClientId,
            scope: 'openid email profile',
            callback: (resp) => {
              setPopupPending(false);
              if (resp?.access_token) {
                onCredentialRef.current?.({ accessToken: resp.access_token });
              } else {
                onErrorRef.current?.('Google authentication was cancelled or failed.');
              }
            },
          });
        }
      }
      if (tokenClientRef.current) {
        tokenClientRef.current.requestAccessToken({ prompt: 'select_account' });
      } else {
        setPopupPending(false);
        onErrorRef.current?.(
          'Google Identity Services could not be initialized. Please check network access or disable ad/script blockers.'
        );
      }
    } catch (e) {
      setPopupPending(false);
      onErrorRef.current?.('Failed to connect to Google Sign-In. Please check your connection.');
    }
  };

  return (
    <div className="relative w-full flex flex-col items-center">
      {loading ? (
        <div className="w-full h-10 rounded-xl border border-campus-border bg-slate-50 flex items-center justify-center gap-2 text-xs text-campus-muted">
          <LoadingSpinner size="xs" color="primary" inline label="Loading Google Sign-In..." />
        </div>
      ) : (
        <>
          <div className={`w-full flex flex-col items-center gap-2 ${isBusy ? 'opacity-50 pointer-events-none' : ''}`}>
            {gsiButtonRendered ? (
              <div ref={buttonContainerRef} className="w-full flex justify-center min-h-[40px]" />
            ) : (
              <button
                type="button"
                onClick={handleOAuthPopupClick}
                disabled={isBusy}
                className="w-full py-2.5 px-4 rounded-xl border border-campus-border bg-white hover:bg-slate-50 text-xs font-semibold text-campus-dark flex items-center justify-center gap-2.5 shadow-sm transition"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                <span>{fallbackLabel}</span>
              </button>
            )}
          </div>

          {isBusy && (
            <div className="mt-2 flex items-center justify-center gap-2 text-xs font-medium text-campus-royal">
              <LoadingSpinner size="xs" color="primary" inline label="Authenticating with Google..." />
            </div>
          )}
        </>
      )}
    </div>
  );
}

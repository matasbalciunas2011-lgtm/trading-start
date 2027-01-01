import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Lock, Mail, User as UserIcon, X } from 'lucide-react';
import {
  checkCurrentDomainAuthorized,
  firebaseProjectId,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'signin' | 'signup';
  onClose: () => void;
  onSuccess?: () => void;
}

interface ParsedAuthError {
  message: string;
  unauthorizedDomain?: string;
}

function extractAuthCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(auth\/[a-z0-9-]+)\b/i);
  return match ? match[1].toLowerCase() : '';
}

function formatAuthError(err: unknown, provider: 'google' | 'email'): ParsedAuthError {
  const code = extractAuthCode(err);
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return {
      message: `Google sign-in is blocked on "${hostname}" until it is added to Firebase Authorized domains.`,
      unauthorizedDomain: hostname,
    };
  }
  if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
    return {
      message: 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and click "Continue with Google" again.',
    };
  }
  if (code === 'auth/popup-closed-by-user' || msg.includes('auth/popup-closed-by-user')) {
    return { message: 'Sign-in window was closed before finishing. Click again to sign in.' };
  }
  if (code === 'auth/cancelled-popup-request' || msg.includes('auth/cancelled-popup-request')) {
    return { message: '' };
  }
  if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
    return { message: 'Network error during sign-in. Check your internet connection and try again.' };
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return { message: 'An account with this email already exists using a different sign-in method.' };
  }
  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    if (provider === 'google') {
      return {
        message: 'Google sign-in is currently disabled in Firebase Authentication. Enable Google under Sign-in method.',
      };
    }
    return {
      message: 'Email/password sign-in is not turned on in Firebase. Use "Continue with Google" above for instant access.',
    };
  }
  if (code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use')) {
    return { message: 'An account with this email already exists. Switch to Sign in.' };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return { message: 'Incorrect email or password.' };
  }
  if (code === 'auth/weak-password') {
    return { message: 'Password must be at least 6 characters.' };
  }
  if (code === 'auth/invalid-email') {
    return { message: 'Please enter a valid email address.' };
  }
  if (code === 'auth/too-many-requests') {
    return { message: 'Too many attempts. Please wait a moment and try again.' };
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return { message: 'Open this site in a normal browser tab (Chrome/Safari) to complete Google sign-in.' };
  }
  return { message: msg.replace(/^Firebase:\s*/i, '').slice(0, 180) || 'Sign-in failed. Please try again.' };
}

export function AuthModal({ open, initialMode = 'signin', onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ParsedAuthError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setNotice(null);
      setCopiedDomain(false);
      setShowEmailForm(false);
      setUnauthorizedHost(null);
      let cancelled = false;
      void checkCurrentDomainAuthorized().then((res) => {
        if (!cancelled && res.checked && !res.authorized && res.hostname) {
          setUnauthorizedHost(res.hostname);
          setError({
            message: `Google sign-in is blocked on "${res.hostname}" by Firebase until this domain is added to Authorized domains.`,
            unauthorizedDomain: res.hostname,
          });
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [open, initialMode]);

  if (!open) return null;

  const consoleAuthSettingsUrl = `https://console.firebase.google.com/project/${encodeURIComponent(firebaseProjectId)}/authentication/settings`;

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      window.setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleGoogle = async (bypassDomainCheck = false) => {
    if (!bypassDomainCheck && unauthorizedHost) {
      setError({
        message: `Google sign-in is blocked on "${unauthorizedHost}" by Firebase until this domain is added to Authorized domains.`,
        unauthorizedDomain: unauthorizedHost,
      });
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
      onClose();
    } catch (err) {
      const parsed = formatAuthError(err, 'google');
      if (parsed.message) {
        setError(parsed);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError({ message: 'Enter your email and password.' });
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError({ message: 'Password must be at least 6 characters.' });
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
        setNotice('Account created. Please check your inbox and verify your email to unlock saving and demo trades.');
        onSuccess?.();
      } else {
        await signInWithEmail(email, password);
        onSuccess?.();
        onClose();
      }
    } catch (err) {
      setError(formatAuthError(err, 'email'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#111113] p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="auth-modal-title" className="text-lg font-bold text-white">
              {mode === 'signin' ? 'Sign in to Balt Trading' : 'Create your account'}
            </h2>
            <p className="text-xs text-zinc-400">
              Every person gets their own private demo account — created automatically on first sign-in and always resumed when you log back in.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in window"
            className="text-zinc-500 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleGoogle()}
          disabled={busy}
          className="w-full flex items-center justify-center gap-2.5 rounded-md bg-white px-4 py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-60 transition-colors"
        >
          <span>{busy ? 'Opening Google...' : 'Continue with Google'}</span>
        </button>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs text-red-200 leading-relaxed space-y-2"
          >
            <p>{error.message}</p>
            {error.unauthorizedDomain && (
              <div className="space-y-2 pt-1 border-t border-red-500/20 text-[11px] text-zinc-200">
                <p>
                  Add this exact domain in{' '}
                  <span className="font-semibold text-white">
                    Firebase Console → Authentication → Settings → Authorized domains
                  </span>
                  :
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded border border-zinc-700 bg-[#09090B] px-2 py-1 font-mono text-[11px] text-white truncate">
                    {error.unauthorizedDomain}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyDomain(error.unauthorizedDomain!)}
                    className="inline-flex items-center gap-1 rounded border border-zinc-600 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-800 shrink-0"
                  >
                    {copiedDomain ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copiedDomain ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                  <a
                    href={consoleAuthSettingsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-white underline hover:text-zinc-300"
                  >
                    Open Firebase Auth Settings
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  {unauthorizedHost && (
                    <button
                      type="button"
                      onClick={() => void handleGoogle(true)}
                      className="text-zinc-400 underline hover:text-zinc-200"
                    >
                      Try popup anyway
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {notice && (
          <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 leading-relaxed">
            {notice}
          </div>
        )}

        <div className="pt-1">
          <button
            type="button"
            onClick={() => {
              setShowEmailForm((v) => !v);
              setError(null);
            }}
            className="w-full text-center text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            {showEmailForm ? 'Hide email option' : 'Use email instead'}
          </button>
        </div>

        {showEmailForm && (
          <div className="space-y-3 border-t border-zinc-800 pt-3">
            <div className="inline-flex w-full rounded-md border border-zinc-800 bg-[#09090B] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded py-1.5 font-medium transition-colors ${
                  mode === 'signin' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setNotice(null);
                }}
                className={`flex-1 rounded py-1.5 font-medium transition-colors ${
                  mode === 'signup' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3 text-xs">
              {mode === 'signup' && (
                <label className="block space-y-1">
                  <span className="text-zinc-300">Name</span>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                      maxLength={60}
                      className="w-full rounded-md border border-zinc-700 bg-[#09090B] pl-9 pr-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-zinc-300">Email</span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full rounded-md border border-zinc-700 bg-[#09090B] pl-9 pr-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                  />
                </div>
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-300">Password</span>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    className="w-full rounded-md border border-zinc-700 bg-[#09090B] pl-9 pr-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                  />
                </div>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-md border border-zinc-600 bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 hover:border-zinc-400 disabled:opacity-60 transition-colors"
              >
                {busy ? 'Please wait...' : mode === 'signin' ? 'Sign in with Email' : 'Create Account'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck } from 'lucide-react';
import { setPinToken } from '../lib/pinAuth';

interface PinGateProps {
  onUnlocked: () => void;
}

export function PinGate({ onUnlocked }: PinGateProps) {
  const [checking, setChecking] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/pin-status')
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        setConfigured(Boolean(d.configured));
      })
      .catch(() => {
        if (!active) return;
        setConfigured(true);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const submitVerify = async (value: string) => {
    if (busy || value.length < 4) return;
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch('/api/auth/pin-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: value }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setError(data.error || 'Incorrect PIN.');
        setPin('');
        return;
      }
      if (data.token) {
        setPinToken(String(data.token));
        onUnlocked();
      } else {
        setError('Could not start session. Try again.');
      }
    } catch {
      setError('Connection error. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const submitSetup = async (firstPin: string, secondPin: string) => {
    if (busy) return;
    if (firstPin !== secondPin) {
      setError('PINs do not match. Try again.');
      setPin('');
      setConfirmPin('');
      setStep('enter');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const resp = await fetch('/api/auth/pin-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: firstPin }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setError(data.error || 'Could not save PIN.');
        if (resp.status === 409) {
          setConfigured(true);
        }
        setPin('');
        setConfirmPin('');
        setStep('enter');
        return;
      }
      if (data.token) {
        setPinToken(String(data.token));
        onUnlocked();
      }
    } catch {
      setError('Connection error. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (busy) return;
    setError(null);
    if (!configured && step === 'confirm') {
      if (confirmPin.length >= 8) return;
      const next = confirmPin + digit;
      setConfirmPin(next);
      if (next.length === pin.length) {
        void submitSetup(pin, next);
      }
      return;
    }
    if (pin.length >= 8) return;
    const next = pin + digit;
    setPin(next);
    if (configured && next.length === 4) {
      void submitVerify(next);
    }
  };

  const handleBackspace = () => {
    if (busy) return;
    setError(null);
    if (!configured && step === 'confirm') {
      setConfirmPin((p) => p.slice(0, -1));
    } else {
      setPin((p) => p.slice(0, -1));
    }
  };

  const handlePrimaryAction = () => {
    if (busy) return;
    if (!configured) {
      if (step === 'enter') {
        if (pin.length < 4) {
          setError('Choose a 4 to 8 digit PIN.');
          return;
        }
        setStep('confirm');
      } else {
        void submitSetup(pin, confirmPin);
      }
      return;
    }
    void submitVerify(pin);
  };

  // Support physical keyboard digits, Backspace, and Enter
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (checking) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handlePrimaryAction();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const activeValue = !configured && step === 'confirm' ? confirmPin : pin;
  const dotCount = Math.max(4, activeValue.length);

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#111113] p-7 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900">
            {configured ? (
              <Lock className="h-5 w-5 text-white" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
            )}
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">Bellwatch</h1>
          <p className="text-xs text-zinc-400">
            {checking
              ? 'Checking app security...'
              : configured
              ? 'Enter your PIN to access live markets & demo trading'
              : step === 'enter'
              ? 'First-time setup: choose your 4–8 digit access PIN'
              : 'Re-enter your PIN to confirm and lock the app'}
          </p>
        </div>

        {!checking && (
          <>
            {/* Masked PIN dots */}
            <div className="flex items-center justify-center gap-3 py-1" aria-label="PIN digits entered">
              {Array.from({ length: dotCount }).map((_, idx) => {
                const filled = idx < activeValue.length;
                return (
                  <span
                    key={idx}
                    className={`h-3.5 w-3.5 rounded-full border transition-all ${
                      filled
                        ? 'border-white bg-white scale-110'
                        : 'border-zinc-700 bg-[#09090B]'
                    }`}
                  />
                );
              })}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-center text-xs text-red-300"
              >
                {error}
              </div>
            )}

            {/* Numeric keypad */}
            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={busy}
                  onClick={() => handleDigit(digit)}
                  className="h-12 rounded-lg border border-zinc-800 bg-[#09090B] font-mono text-lg font-semibold text-white hover:border-zinc-500 hover:bg-zinc-900 active:scale-95 disabled:opacity-50 transition-all"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setPin('');
                  setConfirmPin('');
                  setStep('enter');
                }}
                className="h-12 rounded-lg border border-zinc-800 bg-[#09090B] text-xs font-medium text-zinc-400 hover:border-zinc-600 hover:text-white disabled:opacity-50 transition-colors"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDigit('0')}
                className="h-12 rounded-lg border border-zinc-800 bg-[#09090B] font-mono text-lg font-semibold text-white hover:border-zinc-500 hover:bg-zinc-900 active:scale-95 disabled:opacity-50 transition-all"
              >
                0
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleBackspace}
                aria-label="Delete last digit"
                className="h-12 rounded-lg border border-zinc-800 bg-[#09090B] flex items-center justify-center text-zinc-300 hover:border-zinc-600 hover:text-white disabled:opacity-50 transition-colors"
              >
                <Delete className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={busy || activeValue.length < 4}
              onClick={handlePrimaryAction}
              className="w-full rounded-lg bg-white py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 transition-colors"
            >
              {busy
                ? 'Verifying...'
                : !configured
                ? step === 'enter'
                  ? 'Continue'
                  : 'Save PIN & Unlock'
                : 'Unlock'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { setPinToken } from '../lib/pinAuth';

interface PinGateProps {
  onUnlocked: () => void;
}

export function PinGate({ onUnlocked }: PinGateProps) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pinRef = useRef('');
  const busyRef = useRef(false);
  const onUnlockedRef = useRef(onUnlocked);
  pinRef.current = pin;
  busyRef.current = busy;
  onUnlockedRef.current = onUnlocked;

  const submitVerify = async (value: string) => {
    if (busyRef.current || value.length < 4) return;
    busyRef.current = true;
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
        const fallbackMsg =
          resp.status === 401
            ? 'Wrong PIN. Try again.'
            : `Unlock failed (HTTP ${resp.status}). Refresh and try again.`;
        setError(data.error || fallbackMsg);
        pinRef.current = '';
        setPin('');
        return;
      }
      if (data.token) {
        setPinToken(String(data.token));
        onUnlockedRef.current();
      } else {
        setError('Could not unlock. Try again.');
        pinRef.current = '';
        setPin('');
      }
    } catch {
      setError('Server connection error. Try again.');
      pinRef.current = '';
      setPin('');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (busyRef.current) return;
    if (pinRef.current.length >= 8) return;
    setError(null);
    const next = pinRef.current + digit;
    pinRef.current = next;
    setPin(next);
    if (next.length === 4) {
      void submitVerify(next);
    }
  };

  const handleBackspace = () => {
    if (busyRef.current) return;
    setError(null);
    const next = pinRef.current.slice(0, -1);
    pinRef.current = next;
    setPin(next);
  };

  const handleClear = () => {
    if (busyRef.current) return;
    setError(null);
    pinRef.current = '';
    setPin('');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void submitVerify(pinRef.current);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dotCount = Math.max(4, pin.length);

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#111113] p-7 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900">
            <Lock className="h-5 w-5 text-white" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">Balt Trading</h1>
          <p className="text-xs text-zinc-400">
            Enter app PIN to continue
          </p>
        </div>

        {/* Masked PIN dots */}
        <div className="flex items-center justify-center gap-3 py-1" aria-label="PIN digits entered">
          {Array.from({ length: dotCount }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border transition-all ${
                  filled ? 'border-white bg-white scale-110' : 'border-zinc-700 bg-[#09090B]'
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
            onClick={handleClear}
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
          disabled={busy || pin.length < 4}
          onClick={() => void submitVerify(pin)}
          className="w-full rounded-lg bg-white py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 transition-colors"
        >
          {busy ? 'Unlocking...' : 'Unlock'}
        </button>
      </div>
    </div>
  );
}

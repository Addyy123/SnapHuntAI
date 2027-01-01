import React, { useEffect, useState } from 'react';
import { KeyRound, X, CheckCircle2, ShieldCheck } from 'lucide-react';

export default function KeyModal({
  isOpen,
  onClose,
  sessionKey,
  rememberDevice,
  onSaveKey,
  hasServerKey,
}) {
  const [inputVal, setInputVal] = useState(sessionKey || '');
  const [remember, setRemember] = useState(Boolean(rememberDevice));

  useEffect(() => {
    if (isOpen) {
      setInputVal(sessionKey || '');
      setRemember(Boolean(rememberDevice));
    }
  }, [isOpen, sessionKey, rememberDevice]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSaveKey(inputVal.trim(), remember);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-xs">
      <div className="animate-pop-in w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FF5A36]/10 text-[#FF5A36]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-900">Groq Vision API Key</h2>
              <p className="text-xs text-zinc-500">Model: qwen/qwen3.8-27b</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {hasServerKey && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>A cloud Groq key is already active. You can optionally override it below.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="groq-key-input" className="block text-xs font-semibold uppercase tracking-wide text-zinc-500">
              API Key (gsk_...)
            </label>
            <input
              id="groq-key-input"
              type="password"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"
              className="mt-1.5 w-full rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 font-mono text-sm text-zinc-900 outline-none transition focus:border-[#FF5A36] focus:bg-white focus:ring-2 focus:ring-[#FF5A36]/15"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-zinc-200 bg-[#FAF8F5] px-3.5 py-2.5 text-xs font-medium text-zinc-700">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 rounded accent-[#FF5A36]"
            />
            <span>Remember on this device (no need to re-enter every time)</span>
          </label>

          <div className="flex items-start gap-2 rounded-2xl bg-zinc-50 px-3.5 py-2.5 text-xs text-zinc-600">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Never saved to the cloud database or shared with other players. Get or rotate your key at{' '}
              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#FF5A36] underline-offset-2 hover:underline"
              >
                console.groq.com/keys
              </a>
              .
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {sessionKey && (
              <button
                type="button"
                onClick={() => {
                  setInputVal('');
                  setRemember(false);
                  onSaveKey('', false);
                  onClose();
                }}
                className="rounded-full px-4 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
              >
                Forget Key
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#18181B] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 active:scale-[0.98]"
            >
              {remember ? 'Save on Device' : 'Save for Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

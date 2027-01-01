import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Lightbulb,
  SkipForward,
  Flame,
  Trophy,
  Copy,
  Check,
  Sparkles,
  Loader2,
  RotateCcw,
  ArrowRight,
  KeyRound,
  LogOut,
} from 'lucide-react';
import CameraCapture from './CameraCapture.jsx';

const DIFF_STYLES = {
  easy: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  hard: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function GameView({
  room,
  player,
  players,
  currentUser,
  onJudgePhoto,
  onSkipRound,
  onLeaveRoom,
  onOpenKeyModal,
  canJudge,
}) {
  const roundIndex = player?.currentRoundIndex ?? 0;
  const isFinished = Boolean(player?.finished) || roundIndex >= room.challenges.length;
  const challenge = room.challenges[Math.min(roundIndex, room.challenges.length - 1)];

  const [capturedImage, setCapturedImage] = useState(null);
  const [judging, setJudging] = useState(false);
  const [verdict, setVerdict] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(room.roundSeconds);
  const roundStartRef = useRef(Date.now());

  // Reset round state whenever roundIndex changes
  useEffect(() => {
    setCapturedImage(null);
    setVerdict(null);
    setErrorMsg('');
    setShowHint(false);
    setSecondsLeft(room.roundSeconds);
    roundStartRef.current = Date.now();
  }, [roundIndex, room.code, room.roundSeconds]);

  // Countdown timer
  useEffect(() => {
    if (isFinished || verdict?.roundComplete || judging) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isFinished, roundIndex, verdict?.roundComplete, judging]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitJudge = async () => {
    if (!capturedImage || judging) return;
    if (!canJudge) {
      onOpenKeyModal();
      return;
    }
    setJudging(true);
    setErrorMsg('');
    const elapsedSec = Math.max(0.5, (Date.now() - roundStartRef.current) / 1000);
    try {
      const result = await onJudgePhoto({
        roundIndex,
        imageDataUrl: capturedImage,
        timeTakenSec: elapsedSec,
      });
      setVerdict(result.verdict);
    } catch (err) {
      if (err.code === 'MISSING_GROQ_KEY') {
        onOpenKeyModal();
      }
      setErrorMsg(err.message || 'Could not judge photo. Please try again.');
    } finally {
      setJudging(false);
    }
  };

  const handleRetry = () => {
    setCapturedImage(null);
    setVerdict(null);
    setErrorMsg('');
  };

  const handleNextOrSkip = async () => {
    setErrorMsg('');
    if (verdict?.roundComplete) {
      // Player doc already advanced in backend, verdict cleared by effect when roundIndex updates
      setVerdict(null);
      setCapturedImage(null);
      return;
    }
    try {
      await onSkipRound(roundIndex);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to skip round.');
    }
  };

  const sortedPlayers = [...(players || [])].sort(
    (a, b) => (b.score - a.score) || (b.foundCount - a.foundCount)
  );

  const timerPct = Math.max(0, Math.min(100, (secondsLeft / Math.max(1, room.roundSeconds)) * 100));
  const timerUrgent = secondsLeft <= 10;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Main Play Column */}
      <div className="space-y-4 lg:col-span-8">
        {/* Room Header Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-zinc-200 bg-white px-5 py-3.5 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 font-mono text-xs font-bold tracking-wider text-zinc-900">
              {room.code}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 rounded-full border border-zinc-200 px-2.5 py-1 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCode ? 'Copied' : 'Copy Code'}
            </button>
            <span className="hidden text-sm font-semibold text-zinc-700 sm:inline">{room.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-mono text-xs font-bold text-amber-700">
              <Flame className="h-3.5 w-3.5" />
              {player?.streak || 0} streak
            </span>
            <span className="font-mono text-sm font-bold text-[#FF5A36]">{player?.score || 0} pts</span>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1 rounded-full p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
              title="Leave room"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Victory Screen */}
        {isFinished ? (
          <div className="animate-pop-in rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-amber-100 text-amber-600">
              <Trophy className="h-10 w-10" />
            </div>
            <h2 className="mt-5 font-display text-3xl font-bold text-zinc-900">Hunt Complete!</h2>
            <p className="mt-2 text-sm text-zinc-500">
              Your score is saved to the cloud leaderboard for room <span className="font-mono font-bold text-zinc-800">{room.code}</span>.
            </p>
            <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#FAF8F5] p-4 border border-zinc-200/70">
                <p className="font-mono text-2xl font-bold text-[#FF5A36]">{player?.score || 0}</p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500">Points</p>
              </div>
              <div className="rounded-2xl bg-[#FAF8F5] p-4 border border-zinc-200/70">
                <p className="font-mono text-2xl font-bold text-emerald-600">
                  {player?.foundCount || 0}/{room.totalRounds}
                </p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500">Verified</p>
              </div>
              <div className="rounded-2xl bg-[#FAF8F5] p-4 border border-zinc-200/70">
                <p className="font-mono text-2xl font-bold text-zinc-800">{player?.retriesUsed || 0}</p>
                <p className="mt-0.5 text-xs font-medium text-zinc-500">Retries</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#18181B] px-6 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800"
            >
              Start a New Hunt
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          /* Active Round Card */
          <div className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm sm:p-6 space-y-5">
            {/* Progress & Timer */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Round {roundIndex + 1} / {room.totalRounds}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                    DIFF_STYLES[challenge.difficulty] || DIFF_STYLES.medium
                  }`}
                >
                  {challenge.difficulty} · {challenge.points} pts
                </span>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-sm font-bold ${
                  timerUrgent ? 'bg-rose-50 text-rose-600' : 'bg-zinc-100 text-zinc-800'
                }`}
              >
                <Clock className="h-4 w-4" />
                {secondsLeft}s
              </div>
            </div>

            {/* Timer Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
              <div
                className={`h-full rounded-full transition-all duration-700 ${
                  timerUrgent ? 'bg-rose-500' : secondsLeft < room.roundSeconds * 0.4 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>

            {/* Challenge Prompt */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#FF5A36]">
                Find &amp; snap this object
              </p>
              <h2 className="font-display text-2xl font-bold leading-tight text-zinc-900 sm:text-3xl">
                {challenge.prompt}
              </h2>
              {challenge.hint && (
                <div>
                  {showHint ? (
                    <p className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800">
                      <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                      {challenge.hint}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowHint(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 transition hover:text-zinc-800"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      Need a hint?
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Missing key banner */}
            {!canJudge && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                <span>Add your Groq API key to let the AI Judge verify your photos.</span>
                <button
                  type="button"
                  onClick={onOpenKeyModal}
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-800"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Add Key
                </button>
              </div>
            )}

            {/* Camera / Upload */}
            <CameraCapture
              capturedImage={capturedImage}
              challengePrompt={challenge.prompt}
              secondsLeft={secondsLeft}
              onCapture={(dataUrl) => {
                setCapturedImage(dataUrl);
                setVerdict(null);
                setErrorMsg('');
              }}
              onClear={() => {
                setCapturedImage(null);
                setVerdict(null);
              }}
              disabled={judging}
            />

            {/* Error alert */}
            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* AI Verdict Card */}
            {verdict && (
              <div
                className={`animate-pop-in rounded-3xl border p-5 ${
                  verdict.matched
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-rose-200 bg-rose-50/70'
                }`}
              >
                <div className="flex items-start gap-3">
                  {verdict.matched ? (
                    <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-rose-600" />
                  )}
                  <div className="flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className={`font-display text-lg font-bold ${verdict.matched ? 'text-emerald-900' : 'text-rose-900'}`}>
                        {verdict.matched ? `Verified! +${verdict.pointsAwarded} pts` : 'Not a match yet!'}
                      </h3>
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-xs font-bold text-zinc-700">
                        {verdict.confidence}% confident
                      </span>
                    </div>
                    <p className="text-sm font-medium text-zinc-800">{verdict.reason}</p>
                    <p className="text-xs text-zinc-600">
                      AI spotted: <span className="font-semibold text-zinc-800">{verdict.detectedObject}</span> · Attempt {verdict.attemptNumber}/{verdict.maxAttempts}
                    </p>
                    {verdict.tip && (
                      <p className="mt-2 rounded-xl bg-white/75 px-3 py-2 text-xs font-medium text-zinc-700">
                        💡 Retry tip: {verdict.tip}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={handleNextOrSkip}
                disabled={judging}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-zinc-200 px-4 py-3 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50 sm:w-auto sm:py-2.5"
              >
                <SkipForward className="h-3.5 w-3.5" />
                {secondsLeft === 0 ? 'Time Up — Next' : 'Skip Round'}
              </button>

              <div className="flex w-full items-center gap-2.5 sm:w-auto">
                {verdict?.canRetry && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-zinc-800 active:scale-[0.98] sm:w-auto sm:py-2.5"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Retry Shot
                  </button>
                )}

                {capturedImage && !verdict && (
                  <button
                    type="button"
                    onClick={handleSubmitJudge}
                    disabled={judging}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#FF5A36] px-6 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#e84b29] active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:py-2.5"
                  >
                    {judging ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        AI Judge checking…
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Judge My Photo
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Multiplayer Leaderboard Sidebar */}
      <div className="lg:col-span-4">
        <div className="sticky top-6 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-zinc-900 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" />
              Live Leaderboard
            </h3>
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-zinc-600">
              {sortedPlayers.length} {sortedPlayers.length === 1 ? 'player' : 'players'}
            </span>
          </div>

          <div className="mt-4 space-y-2.5">
            {sortedPlayers.map((p, idx) => {
              const isMe = p.uid === currentUser?.uid;
              return (
                <div
                  key={p.uid}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                    isMe ? 'border-[#FF5A36]/40 bg-[#FF5A36]/5' : 'border-zinc-100 bg-[#FAF8F5]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        idx === 0
                          ? 'bg-amber-400 text-amber-950'
                          : idx === 1
                          ? 'bg-zinc-300 text-zinc-800'
                          : idx === 2
                          ? 'bg-orange-200 text-orange-900'
                          : 'bg-zinc-100 text-zinc-500'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-900">
                        {p.displayName} {isMe && <span className="text-xs font-medium text-[#FF5A36]">(you)</span>}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {p.finished ? 'Finished' : `Round ${Math.min(room.totalRounds, (p.currentRoundIndex || 0) + 1)}`} · {p.foundCount || 0} found
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold text-zinc-900">{p.score || 0}</span>
                </div>
              );
            })}
          </div>

          {room.mode === 'multiplayer' && (
            <div className="mt-5 rounded-2xl border border-dashed border-zinc-200 bg-[#FAF8F5] p-3.5 text-center">
              <p className="text-[11px] font-medium text-zinc-500">Share this code with friends</p>
              <p className="mt-1 font-mono text-xl font-bold tracking-[0.2em] text-zinc-900">{room.code}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

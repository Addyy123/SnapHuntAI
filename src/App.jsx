import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  Camera,
  KeyRound,
  LogIn,
  LogOut,
  Users,
  Zap,
  Trophy,
  Sparkles,
  Clock,
  ArrowRight,
  Loader2,
  CheckCircle2,
  Flame,
  History,
  UserRound,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType, signInAsGuest, signInWithGoogle, signOutUser } from './firebase.js';
import GameView from './components/GameView.jsx';
import KeyModal from './components/KeyModal.jsx';

const DIFFICULTY_OPTIONS = [
  { id: 'easy', label: 'Easy', desc: 'Quick everyday items', pts: '100 pts' },
  { id: 'medium', label: 'Medium', desc: 'Colors, patterns & tech', pts: '200 pts' },
  { id: 'hard', label: 'Hard', desc: 'Creative & detective tasks', pts: '350 pts' },
  { id: 'mixed', label: 'Mixed', desc: 'Escalating fun rounds', pts: '100–350' },
];

const THEME_OPTIONS = [
  { id: 'classic', label: 'Classic Home' },
  { id: 'desi', label: 'Desi Ghar Special' },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [guestNickname, setGuestNickname] = useState('');
  const [hasServerKey, setHasServerKey] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem('snaphunt_groq_key'));
    } catch {
      return false;
    }
  });
  const [sessionKey, setSessionKey] = useState(() => {
    try {
      return window.localStorage.getItem('snaphunt_groq_key') || '';
    } catch {
      return '';
    }
  });
  const [keyModalOpen, setKeyModalOpen] = useState(false);

  const handleSaveKey = (newKey, shouldRemember) => {
    const cleaned = String(newKey || '').trim();
    setSessionKey(cleaned);
    setRememberDevice(Boolean(cleaned && shouldRemember));
    try {
      if (cleaned && shouldRemember) {
        window.localStorage.setItem('snaphunt_groq_key', cleaned);
      } else {
        window.localStorage.removeItem('snaphunt_groq_key');
      }
    } catch {
      // ignore storage errors
    }
  };

  // Lobby form state
  const [mode, setMode] = useState('solo');
  const [difficulty, setDifficulty] = useState('mixed');
  const [theme, setTheme] = useState('classic');
  const [customTopic, setCustomTopic] = useState('');
  const [roundSeconds, setRoundSeconds] = useState(60);
  const [totalRounds, setTotalRounds] = useState(5);
  const [joinCode, setJoinCode] = useState('');
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState('');

  // Active game state
  const [activeRoom, setActiveRoom] = useState(null);
  const [activePlayers, setActivePlayers] = useState([]);
  const [myHistory, setMyHistory] = useState([]);

  const canJudge = hasServerKey || Boolean(sessionKey && sessionKey.startsWith('gsk_'));

  // Load server health
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setHasServerKey(Boolean(d.hasServerGroqKey)))
      .catch(() => {});
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Authenticated helper for API calls
  const apiFetch = async (url, options = {}) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Please continue as Guest or sign in with Google first.');
    const idToken = await current.getIdToken();
    const playerName = (current.displayName || guestNickname || '').trim();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(playerName ? { 'x-player-name': playerName } : {}),
      ...(sessionKey ? { 'x-groq-api-key': sessionKey } : {}),
      ...(options.headers || {}),
    };
    const resp = await fetch(url, { ...options, headers });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new Error(data.error || 'Request failed');
      err.code = data.code;
      throw err;
    }
    return data;
  };

  // Realtime Firestore listeners for active room & players (gated on auth)
  useEffect(() => {
    if (!user || !activeRoom?.code) return undefined;

    const roomRef = doc(db, 'rooms', activeRoom.code);
    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (snap.exists()) {
          setActiveRoom(snap.data());
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `rooms/${activeRoom.code}`);
      }
    );

    const playersQuery = query(collection(db, 'roomPlayers'), where('roomId', '==', activeRoom.code));
    const unsubPlayers = onSnapshot(
      playersQuery,
      (snap) => {
        setActivePlayers(snap.docs.map((d) => d.data()));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'roomPlayers');
      }
    );

    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }, [user, activeRoom?.code]);

  // Fetch recent history on sign-in
  useEffect(() => {
    if (!user) {
      setMyHistory([]);
      return;
    }
    apiFetch('/api/my-games')
      .then((d) => setMyHistory(d.games || []))
      .catch(() => {});
  }, [user, activeRoom?.code]);

  const handleGuestSignIn = async (customName = guestNickname) => {
    setAuthError('');
    try {
      const guestUser = await signInAsGuest(customName);
      setUser(guestUser);
      return guestUser;
    } catch (err) {
      setAuthError('Could not start guest session. Please try again.');
      throw err;
    }
  };

  const ensureSignedIn = async ({ preferGuest = false } = {}) => {
    setAuthError('');
    if (auth.currentUser) return auth.currentUser;
    if (preferGuest) {
      return handleGuestSignIn(guestNickname);
    }
    try {
      return await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err.code === 'auth/popup-blocked' || err.code === 'auth/unauthorized-domain'
          ? 'Sign-in popup was blocked or unauthorized. You can use Play as Guest instead!'
          : 'Google Sign-In was cancelled.'
      );
      throw err;
    }
  };

  const handleStartGame = async () => {
    setLobbyError('');
    setLobbyBusy(true);
    try {
      await ensureSignedIn({ preferGuest: true });
      const data = await apiFetch('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          difficulty,
          theme,
          customTopic: customTopic.trim(),
          roundSeconds,
          totalRounds,
        }),
      });
      setActiveRoom(data.room);
      setActivePlayers([data.player]);
    } catch (err) {
      if (err.code !== 'auth/popup-closed-by-user') {
        setLobbyError(err.message || 'Could not start game.');
      }
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJoinGame = async (e) => {
    e.preventDefault();
    const cleaned = joinCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setLobbyError('Enter a valid 6-character room code.');
      return;
    }
    setLobbyError('');
    setLobbyBusy(true);
    try {
      await ensureSignedIn({ preferGuest: true });
      const data = await apiFetch(`/api/rooms/${cleaned}/join`, { method: 'POST' });
      setActiveRoom(data.room);
      // Load full leaderboard snapshot
      const roomState = await apiFetch(`/api/rooms/${cleaned}`);
      setActivePlayers(roomState.players || [data.player]);
      setJoinCode('');
    } catch (err) {
      setLobbyError(err.message || 'Could not join room.');
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJudgePhoto = async ({ roundIndex, imageDataUrl, timeTakenSec }) => {
    return apiFetch(`/api/rooms/${activeRoom.code}/judge`, {
      method: 'POST',
      body: JSON.stringify({ roundIndex, imageDataUrl, timeTakenSec }),
    });
  };

  const handleSkipRound = async (roundIndex) => {
    await apiFetch(`/api/rooms/${activeRoom.code}/skip`, {
      method: 'POST',
      body: JSON.stringify({ roundIndex }),
    });
  };

  const activePlayer = activePlayers.find((p) => p.uid === user?.uid) || activePlayers[0] || null;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[#FAF8F5]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveRoom(null)}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FF5A36] text-white shadow-sm">
              <Camera className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-zinc-900">
                SnapHunt <span className="text-[#FF5A36]">AI</span>
              </span>
              <p className="hidden text-[11px] font-medium text-zinc-500 sm:block">Real-world scavenger hunt</p>
            </div>
          </button>

          <div className="flex items-center gap-2.5">
            {!hasServerKey && (
              <button
                type="button"
                onClick={() => setKeyModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  canJudge
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{canJudge ? 'Key Active' : 'Setup Key'}</span>
              </button>
            )}

            {authReady && user ? (
              <div className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1 pl-2.5 pr-1">
                <span className="max-w-[120px] truncate text-xs font-semibold text-zinc-800">
                  {user.displayName || 'Player'}
                </span>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
                  title="Switch player"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleGuestSignIn().catch(() => {})}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800"
              >
                <UserRound className="h-3.5 w-3.5" />
                Quick Play
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {authError && (
          <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
            {authError}{' '}
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold underline"
            >
              Open in Browser to Sign In
            </a>
          </div>
        )}

        {activeRoom ? (
          <GameView
            room={activeRoom}
            player={activePlayer}
            players={activePlayers}
            currentUser={user}
            onJudgePhoto={handleJudgePhoto}
            onSkipRound={handleSkipRound}
            onLeaveRoom={() => setActiveRoom(null)}
            onOpenKeyModal={() => setKeyModalOpen(true)}
            canJudge={canJudge}
          />
        ) : (
          <div className="space-y-8">
            {/* Hero */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-7 space-y-5 pt-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A36]/25 bg-[#FF5A36]/10 px-3.5 py-1 text-xs font-bold text-[#FF5A36]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Get out of your chair &amp; race the clock
                </div>
                <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-zinc-900 sm:text-5xl">
                  Find real objects.
                  <br />
                  Let the <span className="text-[#FF5A36]">AI Judge</span> score it.
                </h1>
                <p className="max-w-xl text-base text-zinc-600 leading-relaxed">
                  Grab your phone camera, sprint around the house for wild challenges, get instant AI verification with retry tips, and battle friends on a live shared leaderboard.
                </p>

                {/* Feature Chips */}
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700">
                    <Clock className="h-3.5 w-3.5 text-amber-500" /> Timed rounds
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700">
                    <Flame className="h-3.5 w-3.5 text-[#FF5A36]" /> Retry tips &amp; streaks
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700">
                    <Users className="h-3.5 w-3.5 text-emerald-600" /> Multiplayer rooms
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700">
                    <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" /> Zero local setup
                  </span>
                </div>

                {/* Join Existing Room Bar */}
                <form
                  onSubmit={handleJoinGame}
                  className="flex flex-col gap-2.5 rounded-3xl border border-zinc-200 bg-white p-3.5 shadow-xs sm:flex-row sm:items-center max-w-md"
                >
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                    placeholder="ENTER 6-CHAR CODE"
                    className="flex-1 bg-transparent px-3 py-2 font-mono text-sm font-bold tracking-[0.18em] text-zinc-900 placeholder:font-sans placeholder:font-medium placeholder:tracking-normal placeholder:text-zinc-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={lobbyBusy || joinCode.length !== 6}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-40"
                  >
                    Join Room
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>

              {/* Create Game Card */}
              <div className="lg:col-span-5 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm space-y-5">
                <div className="flex rounded-2xl bg-zinc-100 p-1">
                  <button
                    type="button"
                    onClick={() => setMode('solo')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                      mode === 'solo' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'
                    }`}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Solo Sprint
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('multiplayer')}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                      mode === 'multiplayer' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Multiplayer Room
                  </button>
                </div>

                {!user && (
                  <div>
                    <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">
                      Guest Nickname <span className="font-normal normal-case text-zinc-400">(optional, no email needed)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={32}
                      value={guestNickname}
                      onChange={(e) => setGuestNickname(e.target.value)}
                      placeholder="e.g. Aditya, SpeedRunner, ChaiMaster..."
                      className="mt-1.5 w-full rounded-2xl border border-zinc-200 bg-[#FAF8F5] px-4 py-2.5 text-xs font-medium text-zinc-900 outline-none transition focus:border-[#FF5A36] focus:bg-white"
                    />
                  </div>
                )}

                {/* Difficulty Picker */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">Difficulty</label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDifficulty(opt.id)}
                        className={`rounded-2xl border p-3 text-left transition ${
                          difficulty === opt.id
                            ? 'border-[#FF5A36] bg-[#FF5A36]/5 ring-1 ring-[#FF5A36]/30'
                            : 'border-zinc-200 hover:bg-zinc-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-zinc-900">{opt.label}</span>
                          <span className="font-mono text-[10px] font-bold text-[#FF5A36]">{opt.pts}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-zinc-500">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Theme Pack */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wide text-zinc-500">Pack / Theme</label>
                  <div className="flex gap-2">
                    {THEME_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setTheme(t.id);
                          setCustomTopic('');
                        }}
                        className={`flex-1 rounded-full border py-2 text-xs font-semibold transition ${
                          theme === t.id && !customTopic
                            ? 'border-zinc-900 bg-zinc-900 text-white'
                            : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={customTopic}
                    onChange={(e) => setCustomTopic(e.target.value)}
                    placeholder="Or custom AI topic (e.g. Kitchen Chaos, Study Desk)…"
                    className="w-full rounded-2xl border border-zinc-200 bg-[#FAF8F5] px-4 py-2.5 text-xs text-zinc-900 outline-none transition focus:border-[#FF5A36] focus:bg-white"
                  />
                </div>

                {/* Sliders: Rounds & Timer */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-zinc-600">
                      <span>Rounds</span>
                      <span className="font-mono text-zinc-900">{totalRounds}</span>
                    </div>
                    <input
                      type="range"
                      min="3"
                      max="10"
                      value={totalRounds}
                      onChange={(e) => setTotalRounds(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#FF5A36]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-zinc-600">
                      <span>Timer</span>
                      <span className="font-mono text-zinc-900">{roundSeconds}s</span>
                    </div>
                    <input
                      type="range"
                      min="30"
                      max="120"
                      step="15"
                      value={roundSeconds}
                      onChange={(e) => setRoundSeconds(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#FF5A36]"
                    />
                  </div>
                </div>

                {lobbyError && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {lobbyError}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleStartGame}
                  disabled={lobbyBusy}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FF5A36] py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#e84b29] active:scale-[0.98] disabled:opacity-60"
                >
                  {lobbyBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Setting up hunt…
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" />
                      {mode === 'multiplayer' ? 'Create Multiplayer Room' : 'Start Solo Hunt'}
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* Recent Cloud Games History */}
            {myHistory.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-bold text-zinc-900 flex items-center gap-2">
                  <History className="h-4 w-4 text-zinc-500" />
                  Your Recent Hunts
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {myHistory.slice(0, 6).map((g) => (
                    <button
                      key={`${g.roomId}_${g.uid}`}
                      type="button"
                      onClick={async () => {
                        try {
                          const data = await apiFetch(`/api/rooms/${g.roomId}`);
                          setActiveRoom(data.room);
                          setActivePlayers(data.players || [g]);
                        } catch {
                          // ignore
                        }
                      }}
                      className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-left transition hover:border-[#FF5A36]/50 hover:shadow-xs"
                    >
                      <div>
                        <p className="font-mono text-xs font-bold text-zinc-900">Room {g.roomId}</p>
                        <p className="text-[11px] text-zinc-500">
                          {g.foundCount || 0} found · {g.finished ? 'Completed' : `Round ${(g.currentRoundIndex || 0) + 1}`}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-mono text-xs font-bold text-amber-700">
                        <Trophy className="h-3 w-3" />
                        {g.score || 0}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <KeyModal
        isOpen={keyModalOpen}
        onClose={() => setKeyModalOpen(false)}
        sessionKey={sessionKey}
        rememberDevice={rememberDevice}
        onSaveKey={handleSaveKey}
        hasServerKey={hasServerKey}
      />
    </div>
  );
}

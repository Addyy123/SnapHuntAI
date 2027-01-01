import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, applicationDefault, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { CHALLENGE_PACKS, computeScore, generateRoomCode, pickChallenges } from './challenges.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env if present (never overrides existing env vars from Secret Manager / Vercel)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

if (!getApps().length) {
  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const credential = saJson ? cert(JSON.parse(saJson)) : applicationDefault();
  initializeApp({
    credential,
    projectId: firebaseConfig.projectId,
  });
}

const adminAuth = getAuth();
const db = getFirestore(firebaseConfig.firestoreDatabaseId);

const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const MAX_ATTEMPTS_PER_ROUND = 3;

const app = express();
app.use(express.json({ limit: '10mb' }));

// Verify Firebase ID token middleware
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in with Google to continue.' });
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const headerName = String(req.headers['x-player-name'] || '').trim().slice(0, 40);
    const fallbackName = decoded.uid ? `Guest_${decoded.uid.slice(0, 4).toUpperCase()}` : 'Guest';
    req.user = {
      uid: decoded.uid,
      displayName: (decoded.name || headerName || decoded.email?.split('@')[0] || fallbackName).slice(0, 60),
      email: decoded.email || '',
      photoURL: (decoded.picture || '').slice(0, 400),
      isAnonymous: Boolean(decoded.firebase?.sign_in_provider === 'anonymous'),
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

function getEffectiveGroqKey(req) {
  const headerKey = (req.headers['x-groq-api-key'] || '').toString().trim();
  if (headerKey && headerKey.startsWith('gsk_')) return headerKey;
  return (process.env.GROQ_API_KEY || '').trim();
}

function sanitizeImageDataUrl(imageDataUrl) {
  if (typeof imageDataUrl !== 'string') return null;
  const trimmed = imageDataUrl.trim();
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) return null;
  // Rough 6MB decoded ceiling to stay well inside Groq limits
  if (match[2].length > 8_000_000) return null;
  return trimmed;
}

async function callGroqVisionJudge({ apiKey, challengePrompt, difficulty, hint, imageDataUrl }) {
  const systemPrompt = [
    'You are the playful, sharp, fair AI Judge for a real-world home scavenger hunt game called SnapHunt.',
    'Inspect the photo carefully and decide if it genuinely satisfies the target challenge.',
    'Watch out for cheating (e.g., showing a drawing or screen if the object looks clearly like a phone screen photo — still be fair if unsure).',
    'Respond ONLY with a valid JSON object matching this exact schema:',
    '{',
    '  "matched": boolean,',
    '  "confidence": integer from 0 to 100,',
    '  "detectedObject": short string naming what you actually see (max 80 chars),',
    '  "reason": short, energetic 1-sentence judge verdict (max 220 chars),',
    '  "tip": short actionable retry tip if matched is false, else "" (max 160 chars)',
    '}',
  ].join('\n');

  const userText = [
    `Challenge (${difficulty}): "${challengePrompt}"`,
    hint ? `Hint given to player: "${hint}"` : '',
    'Does this photo clearly satisfy the challenge? Return JSON only.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_VISION_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: userText },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ],
      temperature: 0.2,
      max_completion_tokens: 350,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const status = response.status;
    if (status === 401) {
      throw Object.assign(new Error('Invalid Groq API key. Double-check your key in Settings.'), { statusCode: 400 });
    }
    if (status === 429) {
      throw Object.assign(new Error('Groq rate limit hit — wait a few seconds and retry.'), { statusCode: 429 });
    }
    throw Object.assign(
      new Error(`Groq Vision error (${status}): ${errText.slice(0, 180)}`),
      { statusCode: 502 }
    );
  }

  const data = await response.json();
  const raw = data?.choices?.[0]?.message?.content || '{}';
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
  }

  const matched = Boolean(parsed.matched);
  const confidence = Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || (matched ? 82 : 30))));
  return {
    matched,
    confidence,
    detectedObject: String(parsed.detectedObject || 'Object in frame').slice(0, 120),
    reason: String(parsed.reason || (matched ? 'Nice catch — challenge verified!' : 'Not quite the target object yet.')).slice(0, 300),
    tip: matched ? '' : String(parsed.tip || 'Try moving closer with better lighting and clear framing.').slice(0, 200),
  };
}

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerGroqKey: Boolean((process.env.GROQ_API_KEY || '').trim()),
    visionModel: GROQ_VISION_MODEL,
  });
});

// Public preview of challenge packs (safe static catalog)
app.get('/api/packs', (_req, res) => {
  res.json({
    packs: {
      easy: { label: 'Easy Warmup', count: CHALLENGE_PACKS.easy.length, points: 100, sample: CHALLENGE_PACKS.easy.slice(0, 3) },
      medium: { label: 'Home Detective', count: CHALLENGE_PACKS.medium.length, points: 200, sample: CHALLENGE_PACKS.medium.slice(0, 3) },
      hard: { label: 'Pro Chaos', count: CHALLENGE_PACKS.hard.length, points: 350, sample: CHALLENGE_PACKS.hard.slice(0, 3) },
      desi: { label: 'Desi Ghar Special', count: CHALLENGE_PACKS.desi.length, points: 200, sample: CHALLENGE_PACKS.desi.slice(0, 3) },
    },
  });
});

// Create a solo or multiplayer room
app.post('/api/rooms', requireAuth, async (req, res) => {
  try {
    const mode = req.body?.mode === 'multiplayer' ? 'multiplayer' : 'solo';
    const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(req.body?.difficulty)
      ? req.body.difficulty
      : 'mixed';
    const theme = ['classic', 'desi'].includes(req.body?.theme) ? req.body.theme : 'classic';
    const roundSeconds = Math.max(20, Math.min(180, Math.round(Number(req.body?.roundSeconds) || 60)));
    const totalRounds = Math.max(3, Math.min(10, Math.round(Number(req.body?.totalRounds) || 5)));
    const customName = String(req.body?.name || '').trim().slice(0, 60);

    // Optional AI-generated challenges when Groq key is available
    let challenges = pickChallenges({ difficulty, theme, totalRounds });
    if (req.body?.customTopic && String(req.body.customTopic).trim()) {
      const apiKey = getEffectiveGroqKey(req);
      if (apiKey) {
        const topic = String(req.body.customTopic).trim().slice(0, 60);
        try {
          const genResp = await fetch(GROQ_ENDPOINT, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: GROQ_VISION_MODEL,
              messages: [
                {
                  role: 'system',
                  content:
                    'Generate creative, safe, real-world indoor scavenger hunt challenges. Return ONLY valid JSON: { "challenges": [ { "prompt": string, "hint": string, "difficulty": "easy"|"medium"|"hard", "category": string } ] }',
                },
                {
                  role: 'user',
                  content: `Generate ${totalRounds} fun household scavenger hunt challenges for theme "${topic}" at "${difficulty}" difficulty.`,
                },
              ],
              temperature: 0.7,
              max_completion_tokens: 700,
              response_format: { type: 'json_object' },
            }),
          });
          if (genResp.ok) {
            const genData = await genResp.json();
            const parsed = JSON.parse(genData?.choices?.[0]?.message?.content || '{}');
            if (Array.isArray(parsed.challenges) && parsed.challenges.length >= 3) {
              challenges = parsed.challenges.slice(0, totalRounds).map((c, idx) => {
                const diff = ['easy', 'medium', 'hard'].includes(c.difficulty) ? c.difficulty : 'medium';
                const pts = diff === 'easy' ? 100 : diff === 'hard' ? 350 : 200;
                return {
                  id: `ai-${idx}-${Date.now().toString(36)}`,
                  prompt: String(c.prompt || 'Find something interesting').slice(0, 160),
                  hint: String(c.hint || 'Look around the room!').slice(0, 160),
                  difficulty: diff,
                  points: pts,
                  category: String(c.category || topic).slice(0, 40),
                };
              });
            }
          }
        } catch (err) {
          console.warn('AI challenge generation fallback:', err?.message);
        }
      }
    }

    let code = generateRoomCode();
    let roomRef = db.collection('rooms').doc(code);
    for (let attempt = 0; attempt < 4; attempt++) {
      const existing = await roomRef.get();
      if (!existing.exists) break;
      code = generateRoomCode();
      roomRef = db.collection('rooms').doc(code);
    }

    const now = new Date().toISOString();
    const roomDoc = {
      code,
      name: customName || (mode === 'multiplayer' ? `${req.user.displayName}'s Hunt` : 'Solo Quick Hunt'),
      hostId: req.user.uid,
      hostName: req.user.displayName,
      mode,
      difficulty,
      theme: req.body?.customTopic ? String(req.body.customTopic).trim().slice(0, 40) : theme,
      roundSeconds,
      totalRounds: challenges.length,
      status: 'active',
      memberIds: [req.user.uid],
      challenges,
      createdAt: now,
      updatedAt: now,
    };

    const playerRef = db.collection('roomPlayers').doc(`${code}_${req.user.uid}`);
    const playerDoc = {
      roomId: code,
      uid: req.user.uid,
      displayName: req.user.displayName,
      photoURL: req.user.photoURL,
      score: 0,
      foundCount: 0,
      retriesUsed: 0,
      streak: 0,
      currentRoundIndex: 0,
      finished: false,
      joinedAt: now,
      updatedAt: now,
    };

    const batch = db.batch();
    batch.set(roomRef, roomDoc);
    batch.set(playerRef, playerDoc);
    await batch.commit();

    return res.status(201).json({ room: roomDoc, player: playerDoc });
  } catch (err) {
    console.error('Create room error:', err);
    return res.status(500).json({ error: 'Could not create game room right now.' });
  }
});

// Join an existing multiplayer room by code
app.post('/api/rooms/:code/join', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== 6) {
      return res.status(400).json({ error: 'Room code must be 6 letters/numbers.' });
    }

    const roomRef = db.collection('rooms').doc(code);
    const snap = await roomRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: `Room "${code}" not found.` });
    }

    const room = snap.data();
    const memberIds = Array.isArray(room.memberIds) ? room.memberIds : [];
    const now = new Date().toISOString();

    if (!memberIds.includes(req.user.uid)) {
      if (memberIds.length >= 20) {
        return res.status(400).json({ error: 'This room is full (max 20 players).' });
      }
      memberIds.push(req.user.uid);
      await roomRef.update({ memberIds, updatedAt: now });
    }

    const playerRef = db.collection('roomPlayers').doc(`${code}_${req.user.uid}`);
    const playerSnap = await playerRef.get();
    let playerDoc;
    if (!playerSnap.exists) {
      playerDoc = {
        roomId: code,
        uid: req.user.uid,
        displayName: req.user.displayName,
        photoURL: req.user.photoURL,
        score: 0,
        foundCount: 0,
        retriesUsed: 0,
        streak: 0,
        currentRoundIndex: 0,
        finished: false,
        joinedAt: now,
        updatedAt: now,
      };
      await playerRef.set(playerDoc);
    } else {
      playerDoc = playerSnap.data();
    }

    return res.json({ room: { ...room, memberIds }, player: playerDoc });
  } catch (err) {
    console.error('Join room error:', err);
    return res.status(500).json({ error: 'Could not join room right now.' });
  }
});

// Get room state + live leaderboard
app.get('/api/rooms/:code', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const roomSnap = await db.collection('rooms').doc(code).get();
    if (!roomSnap.exists) {
      return res.status(404).json({ error: 'Room not found.' });
    }
    const room = roomSnap.data();
    if (!Array.isArray(room.memberIds) || !room.memberIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'Join this room first to view its scoreboard.' });
    }
    const playersSnap = await db.collection('roomPlayers').where('roomId', '==', code).get();
    const players = playersSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.score - a.score) || (b.foundCount - a.foundCount));

    return res.json({ room, players });
  } catch (err) {
    console.error('Get room error:', err);
    return res.status(500).json({ error: 'Could not load room.' });
  }
});

// Judge a photo submission using Groq Vision
app.post('/api/rooms/:code/judge', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const apiKey = getEffectiveGroqKey(req);
    if (!apiKey) {
      return res.status(400).json({
        error: 'Groq API key not configured yet. Open the Key button in the top bar to add your gsk_ key for this session.',
        code: 'MISSING_GROQ_KEY',
      });
    }

    const imageDataUrl = sanitizeImageDataUrl(req.body?.imageDataUrl);
    if (!imageDataUrl) {
      return res.status(400).json({ error: 'Please capture or upload a valid JPEG/PNG/WebP image.' });
    }

    const roomRef = db.collection('rooms').doc(code);
    const roomSnap = await roomRef.get();
    if (!roomSnap.exists) {
      return res.status(404).json({ error: 'Room not found.' });
    }
    const room = roomSnap.data();
    if (!Array.isArray(room.memberIds) || !room.memberIds.includes(req.user.uid)) {
      return res.status(403).json({ error: 'You are not a member of this room.' });
    }

    const playerRef = db.collection('roomPlayers').doc(`${code}_${req.user.uid}`);
    const playerSnap = await playerRef.get();
    if (!playerSnap.exists) {
      return res.status(404).json({ error: 'Player record not found in room.' });
    }
    const player = playerSnap.data();
    const roundIndex = Number(req.body?.roundIndex ?? player.currentRoundIndex);
    const challenge = room.challenges?.[roundIndex];
    if (!challenge) {
      return res.status(400).json({ error: 'Invalid round index.' });
    }

    // Count existing attempts for this player & round
    const prevSubsSnap = await db
      .collection('submissions')
      .where('uid', '==', req.user.uid)
      .where('roomId', '==', code)
      .where('roundIndex', '==', roundIndex)
      .get();

    const attemptNumber = prevSubsSnap.size + 1;
    if (attemptNumber > MAX_ATTEMPTS_PER_ROUND) {
      return res.status(400).json({ error: 'Max 3 attempts reached for this round. Skip to the next challenge!' });
    }

    const timeTakenSec = Math.max(0, Math.min(room.roundSeconds, Number(req.body?.timeTakenSec) || 10));

    const verdict = await callGroqVisionJudge({
      apiKey,
      challengePrompt: challenge.prompt,
      difficulty: challenge.difficulty,
      hint: challenge.hint,
      imageDataUrl,
    });

    const pointsAwarded = computeScore({
      basePoints: challenge.points,
      matched: verdict.matched,
      timeTakenSec,
      roundSeconds: room.roundSeconds,
      attemptNumber,
      streak: player.streak || 0,
    });

    const now = new Date().toISOString();
    const submissionDoc = {
      roomId: code,
      uid: req.user.uid,
      playerName: req.user.displayName,
      roundIndex,
      challengeId: challenge.id,
      challengePrompt: challenge.prompt,
      attemptNumber,
      matched: verdict.matched,
      confidence: verdict.confidence,
      pointsAwarded,
      detectedObject: verdict.detectedObject,
      reason: verdict.reason,
      tip: verdict.tip,
      timeTakenSec: Math.round(timeTakenSec * 10) / 10,
      createdAt: now,
    };

    const nextRoundIndex =
      verdict.matched || attemptNumber >= MAX_ATTEMPTS_PER_ROUND
        ? Math.min(room.totalRounds, roundIndex + 1)
        : roundIndex;
    const finished = nextRoundIndex >= room.totalRounds;

    const updatedPlayer = {
      ...player,
      score: (player.score || 0) + pointsAwarded,
      foundCount: (player.foundCount || 0) + (verdict.matched ? 1 : 0),
      retriesUsed: (player.retriesUsed || 0) + (!verdict.matched ? 1 : 0),
      streak: verdict.matched ? (player.streak || 0) + 1 : 0,
      currentRoundIndex: nextRoundIndex,
      finished,
      updatedAt: now,
    };

    const batch = db.batch();
    batch.set(db.collection('submissions').doc(), submissionDoc);
    batch.set(playerRef, updatedPlayer);
    await batch.commit();

    return res.json({
      verdict: {
        ...verdict,
        pointsAwarded,
        attemptNumber,
        maxAttempts: MAX_ATTEMPTS_PER_ROUND,
        canRetry: !verdict.matched && attemptNumber < MAX_ATTEMPTS_PER_ROUND,
        roundComplete: verdict.matched || attemptNumber >= MAX_ATTEMPTS_PER_ROUND,
      },
      player: updatedPlayer,
    });
  } catch (err) {
    console.error('Judge error:', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'AI Judge failed to analyze the photo.' });
  }
});

// Skip round (or timeout)
app.post('/api/rooms/:code/skip', requireAuth, async (req, res) => {
  try {
    const code = String(req.params.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const roomSnap = await db.collection('rooms').doc(code).get();
    if (!roomSnap.exists) return res.status(404).json({ error: 'Room not found.' });
    const room = roomSnap.data();

    const playerRef = db.collection('roomPlayers').doc(`${code}_${req.user.uid}`);
    const playerSnap = await playerRef.get();
    if (!playerSnap.exists) return res.status(404).json({ error: 'Player not found.' });
    const player = playerSnap.data();

    const roundIndex = Number(req.body?.roundIndex ?? player.currentRoundIndex);
    const nextRoundIndex = Math.min(room.totalRounds, Math.max(player.currentRoundIndex, roundIndex + 1));
    const finished = nextRoundIndex >= room.totalRounds;
    const updatedPlayer = {
      ...player,
      streak: 0,
      currentRoundIndex: nextRoundIndex,
      finished,
      updatedAt: new Date().toISOString(),
    };
    await playerRef.set(updatedPlayer);
    return res.json({ player: updatedPlayer });
  } catch (err) {
    console.error('Skip error:', err);
    return res.status(500).json({ error: 'Could not advance round.' });
  }
});

// Player's recent game history
app.get('/api/my-games', requireAuth, async (req, res) => {
  try {
    const snap = await db
      .collection('roomPlayers')
      .where('uid', '==', req.user.uid)
      .limit(20)
      .get();
    const games = snap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.updatedAt || b.joinedAt).localeCompare(String(a.updatedAt || a.joinedAt)));
    return res.json({ games });
  } catch (err) {
    console.error('My games error:', err);
    return res.status(500).json({ error: 'Could not load history.' });
  }
});

// Serve built Vite frontend
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

if (!process.env.VERCEL) {
  const PORT = Number(process.env.PORT) || 8080;
  const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  app.listen(PORT, HOST, () => {
    console.log(`SnapHunt AI running at http://localhost:${PORT}`);
  });
}

export default app;

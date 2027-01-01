import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHALLENGE_PACKS } from './challenges.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env if present (never overrides existing env vars from Vercel / Cloud Run)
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

const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

const app = express();
app.use(express.json({ limit: '10mb' }));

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
  if (match[2].length > 8_000_000) return null;
  return trimmed;
}

async function callGroqVisionJudge({ apiKey, challengePrompt, difficulty, hint, imageDataUrl }) {
  const systemPrompt = [
    'You are the playful, sharp, fair AI Judge for a real-world home scavenger hunt game called SnapHunt.',
    'Inspect the photo carefully and decide if it genuinely satisfies the target challenge.',
    'Watch out for cheating (e.g., showing a drawing or phone screen if clearly fake — still be fair if unsure).',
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
    `Challenge (${difficulty || 'medium'}): "${challengePrompt}"`,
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
      throw Object.assign(new Error('Invalid Groq API key configured on the server.'), { statusCode: 400 });
    }
    if (status === 429) {
      throw Object.assign(new Error('Groq rate limit hit — wait a few seconds and retry.'), { statusCode: 429 });
    }
    throw Object.assign(new Error(`Groq Vision error (${status}): ${errText.slice(0, 180)}`), { statusCode: 502 });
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
    reason: String(
      parsed.reason || (matched ? 'Nice catch — challenge verified!' : 'Not quite the target object yet.')
    ).slice(0, 300),
    tip: matched
      ? ''
      : String(parsed.tip || 'Try moving closer with better lighting and clear framing.').slice(0, 200),
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerGroqKey: Boolean((process.env.GROQ_API_KEY || '').trim()),
    visionModel: GROQ_VISION_MODEL,
  });
});

// Public preview of challenge packs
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

// AI Challenge Generator (uses hidden server GROQ_API_KEY)
app.post('/api/challenges/generate', async (req, res) => {
  const apiKey = getEffectiveGroqKey(req);
  if (!apiKey) {
    return res.json({ challenges: null });
  }
  const topic = String(req.body?.topic || '').trim().slice(0, 60);
  const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(req.body?.difficulty)
    ? req.body.difficulty
    : 'mixed';
  const totalRounds = Math.max(3, Math.min(10, Math.round(Number(req.body?.totalRounds) || 5)));
  if (!topic) {
    return res.json({ challenges: null });
  }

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
    if (!genResp.ok) {
      return res.json({ challenges: null });
    }
    const genData = await genResp.json();
    const parsed = JSON.parse(genData?.choices?.[0]?.message?.content || '{}');
    if (!Array.isArray(parsed.challenges) || parsed.challenges.length < 3) {
      return res.json({ challenges: null });
    }
    const challenges = parsed.challenges.slice(0, totalRounds).map((c, idx) => {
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
    return res.json({ challenges });
  } catch {
    return res.json({ challenges: null });
  }
});

// Stateless AI Vision Judge proxy — requires ONLY GROQ_API_KEY (no Firebase service account key needed!)
app.post('/api/judge', async (req, res) => {
  try {
    const apiKey = getEffectiveGroqKey(req);
    if (!apiKey) {
      return res.status(400).json({
        error: 'Groq API key not configured yet. Add GROQ_API_KEY in Vercel Environment Variables (or click Setup Key).',
        code: 'MISSING_GROQ_KEY',
      });
    }

    const imageDataUrl = sanitizeImageDataUrl(req.body?.imageDataUrl);
    if (!imageDataUrl) {
      return res.status(400).json({ error: 'Please capture or upload a valid JPEG/PNG/WebP image.' });
    }

    const challengePrompt = String(req.body?.challengePrompt || '').trim().slice(0, 200);
    if (!challengePrompt) {
      return res.status(400).json({ error: 'Missing challenge prompt.' });
    }

    const difficulty = ['easy', 'medium', 'hard'].includes(req.body?.difficulty)
      ? req.body.difficulty
      : 'medium';
    const hint = String(req.body?.hint || '').trim().slice(0, 200);

    const verdict = await callGroqVisionJudge({
      apiKey,
      challengePrompt,
      difficulty,
      hint,
      imageDataUrl,
    });

    return res.json({ verdict });
  } catch (err) {
    console.error('Judge error:', err);
    return res.status(err.statusCode || 500).json({ error: err.message || 'AI Judge failed to analyze the photo.' });
  }
});

// Serve built Vite frontend locally and on Cloud Run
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

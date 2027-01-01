# SnapHunt AI 🎯📸

An AI-powered real-world scavenger hunt game built with **React**, **Vite**, **Tailwind CSS**, **Express**, **Firebase (Anonymous Auth + Firestore)**, and **Groq Vision (`qwen/qwen3.8-27b`)**.

## Features
- **Full-Screen Mobile Camera** — live viewfinder with rear/front flip, floating challenge HUD, and photo upload fallback
- **AI Judge + Retry Tips** — verifies photos with confidence %, detected object, fun verdicts, and max 3 attempts per round
- **Timed Rounds & Streaks** — speed bonus, streak bonus, and `Easy`, `Medium`, `Hard`, `Mixed`, **Desi Ghar Special**, or custom AI topics
- **Guest-Only Quick Play** — zero email required (powered by Firebase Anonymous Auth)
- **Multiplayer Rooms** — 6-character shareable room codes with real-time Firestore leaderboards

## Deploy to Vercel (Only 1 Secret Needed!)
1. Import this repository into [Vercel](https://vercel.com/new).
2. Add **Environment Variables**:
   - `GROQ_API_KEY` — your Groq API key (`gsk_...` from [console.groq.com/keys](https://console.groq.com/keys))
   - `GROQ_VISION_MODEL` — `qwen/qwen3.8-27b` *(optional)*

## Local Development
```bash
npm install
cp .env.example .env   # add your GROQ_API_KEY
npm run build
npm start
```

Live Link - https://snap-hunt-ai.vercel.app/

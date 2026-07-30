# VoiceUP — Setup & Run Instructions

VoiceUP transcribes long voice notes, breaks them into topics, and lets you record focused audio replies — including live spoken reactions captured automatically while you listen.

## What you need installed

1. **Node.js 24+** — https://nodejs.org
2. **pnpm** — after installing Node, run: `npm install -g pnpm`
3. **PostgreSQL** (optional — the app currently runs stateless, but the database schema is included)

## Environment variables

Create a `.env` file (or set these in your shell) with:

| Variable | Purpose |
|---|---|
| `AI_INTEGRATIONS_OPENAI_API_KEY` | OpenAI API key — used for transcription (Whisper) and topic segmentation (GPT). On Replit this is provisioned automatically; elsewhere use your own key from https://platform.openai.com |
| `AI_INTEGRATIONS_OPENAI_BASE_URL` | OpenAI API base URL. Outside Replit, set this to `https://api.openai.com/v1` |
| `DATABASE_URL` | Postgres connection string (only needed if you wire up persistence) |

## Install & run

```bash
# 1. Install all dependencies
pnpm install

# 2. Start the API server (terminal 1)
pnpm --filter @workspace/api-server run dev

# 3. Start the web app (terminal 2)
pnpm --filter @workspace/voiceup run dev
```

The web app proxies `/api/*` requests to the API server.

## Useful commands

- `pnpm run typecheck` — typecheck all packages
- `pnpm run build` — typecheck + build everything
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API client from the OpenAPI spec

## Project layout

- `artifacts/voiceup/` — React + Vite frontend
  - `src/pages/home.tsx` — main page and all state
  - `src/hooks/use-live-react.ts` — voice-activated live reaction capture
  - `src/lib/audio-utils.ts` — audio splicing, merging, and WAV export
- `artifacts/api-server/` — Express API (`/voiceup/transcribe`, `/voiceup/segment`)
- `lib/api-spec/openapi.yaml` — API contract (source of truth)
- `lib/db/` — Drizzle ORM schema (defined, not yet wired in)

## Key features

- Upload a voice note → automatic transcription and topic breakdown
- Record a reply per topic, or one full reply
- **Live React**: toggle per topic — while listening, just speak; playback pauses, your reaction is recorded, and playback resumes automatically
- 3 share options per topic (and for combined segments): reactions mixed into the original, response only, or a full combined note
- Everything downloads/shares as WAV via your device's share sheet

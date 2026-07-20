# VoiceUP

A web app that transcribes long voice notes, breaks them into topics, and lets you record a focused audio reply per topic.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Required env: `AI_INTEGRATIONS_OPENAI_API_KEY` — provisioned automatically by the Replit OpenAI AI integration
- Required env: `AI_INTEGRATIONS_OPENAI_BASE_URL` — provisioned automatically by the Replit OpenAI AI integration

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM (`conversations` and `messages` tables defined but not wired into VoiceUP; app is effectively stateless)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/voiceup/` — React + Vite frontend (preview path: `/`)
  - `src/pages/home.tsx` — main page; owns all state and orchestrates the full upload → reply flow
  - `src/components/audio-upload.tsx` — drag-and-drop / file picker for voice note upload
  - `src/components/audio-player.tsx` — shared playback widget; supports segment highlighting and auto-stop
  - `src/components/topic-card.tsx` — displays one AI-detected topic with summary bullets, transcript toggle, and reply recorder
  - `src/components/reply-recorder.tsx` — mic recording widget with pause/resume; saves blob in parent state
  - `src/lib/audio-utils.ts` — `createWavFile()`: client-side WAV muxer used to combine reply blobs
  - `src/hooks/use-audio-recorder.ts` — MediaRecorder hook
- `artifacts/api-server/` — Express 5 API server (preview path: `/api`)
  - `src/routes/voiceup.ts` — `/voiceup/transcribe` (multipart → Whisper) and `/voiceup/segment` (transcript → GPT topics)
- `lib/api-spec/openapi.yaml` — source-of-truth API contract; defines `Topic`, `SegmentInput`, `SegmentResult`
- `lib/integrations-openai-ai-server/src/audio/client.ts` — OpenAI client helpers: `transcribeAudio`, `openai` singleton
- `lib/db/src/schema/conversations.ts`, `messages.ts` — Drizzle tables defined but not exported from `index.ts` and not used by VoiceUP routes

## Architecture decisions

- **`gpt-4o-mini-transcribe` for transcription** — the `/voiceup/transcribe` route calls `openai.audio.transcriptions.create` with model `gpt-4o-mini-transcribe` (via the Replit OpenAI AI integration proxy). The server resolves a model-compatible filename from the upload MIME type when the original extension is missing or unsupported (handles iOS Voice Memo `.m4a` uploads that arrive with ambiguous headers).
- **GPT for topic segmentation** — GPT is prompted to return verbatim `transcript_segment` text rather than guessing timestamps. The server then computes `start_time`/`end_time` via character-offset proportional mapping against the full transcript, which is far more reliable than asking the model to estimate times directly.
- **In-memory audio; no server persistence** — uploaded audio and recorded replies never leave the browser except for the transcription API call. Reply blobs are stored as `Blob` objects in React state and combined into a WAV file entirely client-side via the Web Audio API. Nothing is saved to the database.
- **Stateless API** — the server holds no session state. Each request is self-contained (audio file or transcript text in, structured data out), making the backend trivially scalable. The existing `conversations`/`messages` tables are not used by VoiceUP routes.
- **Client-side WAV mux for export** — combining replies uses `AudioContext.decodeAudioData` + a hand-rolled WAV muxer (`createWavFile`) in the browser. This avoids a round-trip server upload and keeps audio data local.

## Product

VoiceUP turns long voice notes into structured, reply-friendly conversations:

1. **Upload** — user drops or picks an audio file (mp3, m4a, wav, webm, ogg, flac; up to 50 MB)
2. **Transcribe** — audio is sent to Whisper; a full text transcript is returned
3. **Segment** — the transcript is sent to GPT, which identifies every meaningful topic shift and returns a title, bullet-point summary, and the verbatim transcript excerpt for each topic
4. **Review** — topics are shown as cards; each card has a "Play Segment" button that seeks the original audio to the relevant portion; the full transcript is also accessible on a second tab
5. **Reply** — user records an audio reply per topic (with pause/resume support); only one recording runs at a time; replies can be re-recorded
6. **Combine & export** — all replies are stitched together in topic order into a single WAV file; user can download it or share via the native share sheet (WhatsApp on mobile)

## User preferences

## Gotchas

- **Replit OpenAI AI integration is required** — both routes (`/voiceup/transcribe` and `/voiceup/segment`) call OpenAI via the Replit integration proxy. The server hard-throws on startup if `AI_INTEGRATIONS_OPENAI_API_KEY` or `AI_INTEGRATIONS_OPENAI_BASE_URL` are missing. Provision the integration in the Replit integrations panel before running.
- **iOS Voice Memo compatibility** — iOS exports `.m4a` files that sometimes arrive with a generic MIME type (`audio/octet-stream` or no extension). The `resolveFilename()` helper in `voiceup.ts` maps MIME types to a Whisper-accepted filename; if both extension and MIME type are ambiguous, it falls back to `audio.webm` which may fail — always test with real iOS uploads.
- **In-memory audio only** — no audio is persisted anywhere. Refreshing the page loses all replies. There is no undo; re-recording overwrites the previous blob.
- **Audio format support** — the server accepts mp3, mp4, m4a, wav, webm, ogg, flac, mpeg, mpga. Files outside this list are passed through with a `.webm` extension as a fallback; Whisper may reject them.
- **50 MB upload limit** — enforced by `multer` in `voiceup.ts`. Very long voice notes may exceed this.
- **Timestamp accuracy** — topic `start_time`/`end_time` are estimated from character-offset position in the transcript, not from Whisper's word-level timestamps. Accuracy degrades for speakers with irregular pacing or long pauses.
- **DB tables exist but are unused by VoiceUP** — `conversations` and `messages` tables are defined in `lib/db/src/schema/` but are not exported from `schema/index.ts` and not referenced by any VoiceUP route. Running `pnpm --filter @workspace/db run push` will create these tables but they have no effect on the app today.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

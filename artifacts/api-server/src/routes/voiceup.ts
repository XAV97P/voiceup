import { Router } from "express";
import multer from "multer";
import { openai, transcribeAudioVerbose, type WhisperSegment } from "@workspace/integrations-openai-ai-server/audio";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

/** Map MIME type to a filename extension OpenAI Whisper accepts. */
function resolveFilename(originalname: string, mimeType: string): string {
  const ext = originalname.split(".").pop()?.toLowerCase();
  const supported = ["mp3", "mp4", "m4a", "wav", "webm", "ogg", "flac", "mpeg", "mpga"];
  if (ext && supported.includes(ext)) return originalname;

  if (mimeType.includes("wav")) return "audio.wav";
  if (mimeType.includes("mp3") || mimeType.includes("mpeg")) return "audio.mp3";
  if (mimeType.includes("mp4")) return "audio.mp4";
  if (mimeType.includes("m4a")) return "audio.m4a";
  if (mimeType.includes("ogg")) return "audio.ogg";
  if (mimeType.includes("flac")) return "audio.flac";
  return "audio.webm";
}

/** Format Whisper segments into a timed transcript string for the GPT prompt. */
function formatTimedTranscript(segments: WhisperSegment[]): string {
  return segments
    .map((s) => {
      const start = s.start.toFixed(2);
      const end = s.end.toFixed(2);
      return `[${start}s-${end}s] ${s.text}`;
    })
    .join("\n");
}

router.post("/voiceup/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No audio file provided" });
      return;
    }

    const { buffer, originalname, mimetype } = req.file;
    const filename = resolveFilename(originalname || "audio", mimetype || "audio/webm");

    const result = await transcribeAudioVerbose(buffer, filename, mimetype || undefined);

    res.json({
      transcript: result.text,
      duration: result.duration,
      whisperSegments: result.segments,
    });
  } catch (err) {
    req.log.error({ err }, "Transcription failed");
    res.status(500).json({ error: "Transcription failed" });
  }
});

router.post("/voiceup/segment", async (req, res) => {
  try {
    const { transcript, duration, whisperSegments } = req.body as {
      transcript: string;
      duration?: number | null;
      whisperSegments?: WhisperSegment[];
    };

    if (!transcript || typeof transcript !== "string") {
      res.status(400).json({ error: "transcript is required" });
      return;
    }

    const hasTiming = Array.isArray(whisperSegments) && whisperSegments.length > 0;
    const durationHint = duration
      ? `The total audio duration is ${duration.toFixed(1)} seconds.`
      : "";

    // When Whisper gives us real timed segments, use them in the prompt so GPT
    // can assign accurate start_time / end_time values instead of guessing.
    const timedTranscript = hasTiming
      ? `\n\nHere is the transcript with precise per-sentence timestamps from Whisper:\n${formatTimedTranscript(whisperSegments!)}\n\nUse the timestamps above to assign accurate start_time and end_time values to each topic. start_time should be the timestamp of the first sentence belonging to a topic; end_time should be the timestamp end of the last sentence belonging to that topic.`
      : "";

    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 8192,
      messages: [
        {
          role: "system",
          content: `You are an expert at analysing voice note transcripts and identifying meaningful conversation topics.
Split the transcript into as many topics as naturally exist — do not merge or collapse distinct subjects, and do not artificially limit the number of topics. Every meaningful shift in subject, question, or idea warrants its own topic.
Return a JSON array only — no markdown, no explanation, just a raw JSON array.
Each item in the array must have exactly these fields:
- id: a unique string like "topic-1", "topic-2", etc.
- title: a short (3-6 word) descriptive title
- summary: 2-4 concise bullet points (each starting with "• ") covering the key points raised in this topic
- start_time: start time in seconds (number) — use the Whisper timestamps when provided
- end_time: end time in seconds (number) — use the Whisper timestamps when provided
- transcript_segment: the verbatim portion of the transcript belonging to this topic
- index: 0-based integer order`,
        },
        {
          role: "user",
          content: `Please split this transcript into meaningful conversation topics. ${durationHint}${timedTranscript}\n\nFull transcript:\n${transcript}`,
        },
      ],
    });

    const rawContent = completion.choices[0]?.message?.content ?? "[]";

    let topics: unknown[];
    try {
      const cleaned = rawContent.trim().replace(/^```json\s*/i, "").replace(/```\s*$/, "");
      topics = JSON.parse(cleaned) as unknown[];
    } catch {
      req.log.error({ rawContent }, "Failed to parse topic segmentation response");
      res.status(500).json({ error: "Failed to parse topic segmentation response" });
      return;
    }

    res.json({ topics });
  } catch (err) {
    req.log.error({ err }, "Topic segmentation failed");
    res.status(500).json({ error: "Topic segmentation failed" });
  }
});

export default router;

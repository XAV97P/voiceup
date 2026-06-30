import { Router } from "express";
import multer from "multer";
import { openai, transcribeAudio } from "@workspace/integrations-openai-ai-server/audio";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

/** Map MIME type to a filename extension OpenAI Whisper accepts. */
function resolveFilename(originalname: string, mimeType: string): string {
  // Prefer the original filename extension if it looks valid
  const ext = originalname.split(".").pop()?.toLowerCase();
  const supported = ["mp3", "mp4", "m4a", "wav", "webm", "ogg", "flac", "mpeg", "mpga"];
  if (ext && supported.includes(ext)) return originalname;

  // Fall back to deriving from MIME type
  if (mimeType.includes("wav")) return "audio.wav";
  if (mimeType.includes("mp3") || mimeType.includes("mpeg")) return "audio.mp3";
  if (mimeType.includes("mp4")) return "audio.mp4";
  if (mimeType.includes("m4a")) return "audio.m4a";
  if (mimeType.includes("ogg")) return "audio.ogg";
  if (mimeType.includes("flac")) return "audio.flac";
  return "audio.webm";
}

router.post("/voiceup/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No audio file provided" });
      return;
    }

    const { buffer, originalname, mimetype } = req.file;
    const filename = resolveFilename(originalname || "audio", mimetype || "audio/webm");

    const transcript = await transcribeAudio(buffer, filename, mimetype || undefined);

    res.json({ transcript, duration: null, words: [] });
  } catch (err) {
    req.log.error({ err }, "Transcription failed");
    res.status(500).json({ error: "Transcription failed" });
  }
});

router.post("/voiceup/segment", async (req, res) => {
  try {
    const { transcript, duration } = req.body as { transcript: string; duration?: number | null };

    if (!transcript || typeof transcript !== "string") {
      res.status(400).json({ error: "transcript is required" });
      return;
    }

    const durationHint = duration
      ? `The total audio duration is approximately ${Math.round(duration)} seconds.`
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
- start_time: approximate start time in seconds (number or null if not determinable)
- end_time: approximate end time in seconds (number or null if not determinable)
- transcript_segment: the verbatim portion of the transcript belonging to this topic
- index: 0-based integer order`,
        },
        {
          role: "user",
          content: `Please split this transcript into meaningful conversation topics. ${durationHint}\n\nTranscript:\n${transcript}`,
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

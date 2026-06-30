import { Router } from "express";
import multer from "multer";
import { toFile } from "openai";
import { openai } from "@workspace/integrations-openai-ai-server/audio";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

router.post("/voiceup/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No audio file provided" });
      return;
    }

    const buffer = req.file.buffer;
    const originalName = req.file.originalname || "audio.webm";
    const mimeType = req.file.mimetype || "audio/webm";

    const audioFile = await toFile(buffer, originalName, { type: mimeType });

    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: "gpt-4o-mini-transcribe",
      response_format: "json",
    });

    res.json({
      transcript: transcription.text,
      duration: null,
      words: [],
    });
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

    const durationHint = duration ? `The total audio duration is approximately ${Math.round(duration)} seconds.` : "";

    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 8192,
      messages: [
        {
          role: "system",
          content: `You are an expert at analysing voice note transcripts and identifying meaningful conversation topics.
Split the transcript into meaningful, coherent topics. Each topic should represent a distinct subject, idea, or thread in the conversation.
Return a JSON array only — no markdown, no explanation, just a raw JSON array.
Each item in the array must have exactly these fields:
- id: a unique string like "topic-1", "topic-2", etc.
- title: a short (3-6 word) descriptive title
- summary: 1-2 sentences summarising what is discussed in this topic
- start_time: approximate start time in seconds (number or null if not determinable)
- end_time: approximate end time in seconds (number or null if not determinable)
- transcript_segment: the verbatim portion of the transcript belonging to this topic
- index: 0-based integer order`,
        },
        {
          role: "user",
          content: `Please split this transcript into meaningful conversation topics. ${durationHint}

Transcript:
${transcript}`,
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

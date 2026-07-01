import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Play, ChevronDown, ChevronUp } from "lucide-react";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import { ReplyRecorder } from "./reply-recorder";

interface TopicCardProps {
  topic: Topic;
  onPlaySegment: (start: number, end: number | null) => void;
  onSaveReply: (id: string, blob: Blob) => void;
  existingReply?: Blob;
  activeRecordingId: string | null;
  onRecordingStart: (id: string) => void;
  onRecordingStop: () => void;
}

function parseSummaryBullets(summary: unknown): string[] {
  if (!summary || typeof summary !== "string") return [];
  if (summary.includes("•")) {
    return summary.split("•").map((s) => s.trim()).filter(Boolean);
  }
  return summary.split(/(?<=\.)\s+/).map((s) => s.trim()).filter(Boolean);
}

export function TopicCard({
  topic,
  onPlaySegment,
  onSaveReply,
  existingReply,
  activeRecordingId,
  onRecordingStart,
  onRecordingStop,
}: TopicCardProps) {
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const bullets = parseSummaryBullets(topic.summary);
  const hasTimestamp = topic.start_time != null;

  return (
    <Card className="mb-4 overflow-hidden border-border/50 shadow-sm hover:shadow-md transition-shadow">
      <div className="h-1 bg-primary/20 w-full" />
      <CardContent className="p-4">

        {/* Topic label */}
        <span className="inline-block text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded mb-2">
          Topic {topic.index + 1}
        </span>

        {/* Title — full width */}
        <h3 className="font-semibold text-base leading-snug mb-3">{topic.title}</h3>

        {/* Play segment button — full width */}
        {hasTimestamp && (
          <Button
            variant="secondary"
            size="sm"
            className="w-full mb-3 justify-center"
            onClick={() => onPlaySegment(topic.start_time!, topic.end_time ?? null)}
            data-testid={`button-play-topic-${topic.id}`}
          >
            <Play className="w-3.5 h-3.5 mr-1.5" /> Play Segment
          </Button>
        )}

        {/* Bullet point summaries — full width */}
        <ul className="space-y-1.5 mb-4">
          {bullets.map((bullet, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/50 flex-shrink-0" />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>

        {/* Expandable transcript */}
        <div className="border border-border/50 rounded-md overflow-hidden mb-4">
          <button
            className="w-full flex items-center justify-between px-3 py-2 bg-muted/40 hover:bg-muted/70 transition-colors text-left"
            onClick={() => setTranscriptOpen((o) => !o)}
            data-testid={`button-toggle-transcript-${topic.id}`}
          >
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {transcriptOpen ? "Hide transcript" : "View transcript"}
            </span>
            {transcriptOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
            )}
          </button>
          {transcriptOpen && (
            <div className="px-3 py-3 bg-background border-t border-border/50">
              <p className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap">
                {topic.transcript_segment}
              </p>
            </div>
          )}
        </div>

        <ReplyRecorder
          id={topic.id}
          onSave={onSaveReply}
          existingBlob={existingReply}
          isGloballyRecording={activeRecordingId !== null && activeRecordingId !== topic.id}
          onRecordingStart={() => onRecordingStart(topic.id)}
          onRecordingStop={onRecordingStop}
        />
      </CardContent>
    </Card>
  );
}

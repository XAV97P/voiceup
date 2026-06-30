import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Play, ChevronDown, ChevronUp } from "lucide-react";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import { ReplyRecorder } from "./reply-recorder";

interface TopicCardProps {
  topic: Topic;
  onPlaySegment: (time: number) => void;
  onSaveReply: (id: string, blob: Blob) => void;
  existingReply?: Blob;
}

function parseSummaryBullets(summary: string): string[] {
  // If the summary already uses bullet markers, split on them
  if (summary.includes("•")) {
    return summary
      .split("•")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  // Otherwise split on sentence boundaries
  return summary
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function TopicCard({ topic, onPlaySegment, onSaveReply, existingReply }: TopicCardProps) {
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const bullets = parseSummaryBullets(topic.summary);

  return (
    <Card className="mb-4 overflow-hidden border-border/50 shadow-sm hover:shadow-md transition-shadow">
      <div className="h-1 bg-primary/20 w-full" />
      <CardContent className="p-5">
        {/* Header row */}
        <div className="flex items-start justify-between gap-4 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded flex-shrink-0">
                Topic {topic.index + 1}
              </span>
              <h3 className="font-semibold text-base leading-snug">{topic.title}</h3>
            </div>

            {/* Bullet point summary */}
            <ul className="space-y-1">
              {bullets.map((bullet, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/50 flex-shrink-0" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Play segment button */}
          {topic.start_time != null && (
            <Button
              variant="secondary"
              size="sm"
              className="flex-shrink-0"
              onClick={() => onPlaySegment(topic.start_time!)}
              data-testid={`button-play-topic-${topic.id}`}
            >
              <Play className="w-3.5 h-3.5 mr-1.5" /> Play Segment
            </Button>
          )}
        </div>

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

        <ReplyRecorder id={topic.id} onSave={onSaveReply} existingBlob={existingReply} />
      </CardContent>
    </Card>
  );
}

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Play } from "lucide-react";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import { ReplyRecorder } from "./reply-recorder";

interface TopicCardProps {
  topic: Topic;
  onPlaySegment: (time: number) => void;
  onSaveReply: (id: string, blob: Blob) => void;
  existingReply?: Blob;
}

export function TopicCard({ topic, onPlaySegment, onSaveReply, existingReply }: TopicCardProps) {
  return (
    <Card className="mb-4 overflow-hidden border-border/50 shadow-sm hover:shadow-md transition-shadow">
      <div className="h-1 bg-primary/20 w-full" />
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
                Topic {topic.index + 1}
              </span>
              <h3 className="font-semibold text-lg">{topic.title}</h3>
            </div>
            <p className="text-sm text-muted-foreground">{topic.summary}</p>
          </div>
          {topic.start_time !== undefined && topic.start_time !== null && (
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
        
        <div className="bg-muted/50 p-3 rounded-md mb-4 border border-border/50">
          <p className="text-sm text-foreground/80 italic line-clamp-3">"{topic.transcript_segment}"</p>
        </div>

        <ReplyRecorder id={topic.id} onSave={onSaveReply} existingBlob={existingReply} />
      </CardContent>
    </Card>
  );
}

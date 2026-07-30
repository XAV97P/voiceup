import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Play, ChevronDown, ChevronUp, Download, Share2,
  Layers, MessageSquare, Combine, Loader2,
} from "lucide-react";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import { ReplyRecorder } from "./reply-recorder";
import { LiveReactPanel } from "./live-react-panel";
import type { LiveReaction, MicSensitivity } from "@/hooks/use-live-react";
import {
  buildReactionsMix,
  buildCombinedAudio,
} from "@/lib/audio-utils";
import { SharePreview } from "./share-preview";

interface TopicCardProps {
  topic: Topic;
  onPlaySegment: (start: number, end: number | null) => void;
  onSaveReply: (id: string, blob: Blob) => void;
  existingReply?: Blob;
  activeRecordingId: string | null;
  onRecordingStart: (id: string) => void;
  onRecordingStop: () => void;
  // Live react
  liveReactEnabled: boolean;
  onToggleLiveReact: (enabled: boolean) => void;
  liveReactions: LiveReaction[];
  isLiveReactSessionActive: boolean;
  isCapturingReaction: boolean;
  onDeleteReaction: (reactionId: string) => void;
  micSensitivity: MicSensitivity;
  onMicSensitivityChange: (level: MicSensitivity) => void;
  /** Original audio URL for merging */
  audioUrl: string | null;
}

type ShareVariant = "reactions-mix" | "response-only" | "combined";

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
  liveReactEnabled,
  onToggleLiveReact,
  liveReactions,
  isLiveReactSessionActive,
  isCapturingReaction,
  onDeleteReaction,
  micSensitivity,
  onMicSensitivityChange,
  audioUrl,
}: TopicCardProps) {
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [sharingVariant, setSharingVariant] = useState<ShareVariant | null>(null);
  const [preview, setPreview] = useState<{
    variant: ShareVariant;
    blob: Blob | null;
    filename: string;
    label: string;
  } | null>(null);
  const bullets = parseSummaryBullets(topic.summary);
  const hasTimestamp = topic.start_time != null;
  const hasReactions = liveReactions.length > 0;
  const hasReply = !!existingReply;
  const showShareOptions = hasReactions || hasReply;

  const variantLabels: Record<ShareVariant, string> = {
    "reactions-mix": "Reactions mixed into original",
    "response-only": "My response only",
    combined: "Full combined note",
  };

  const handleShare = async (variant: ShareVariant) => {
    if (!audioUrl) return;
    // Toggle off if the same variant's preview is already open
    if (preview?.variant === variant) {
      setPreview(null);
      return;
    }
    setSharingVariant(variant);
    const slug = topic.title.toLowerCase().replace(/\s+/g, "-").slice(0, 20);
    const label = variantLabels[variant];
    const filename =
      variant === "reactions-mix"
        ? `voiceup-reactions-${slug}.wav`
        : variant === "response-only"
        ? `voiceup-reply-${slug}.wav`
        : `voiceup-combined-${slug}.wav`;
    setPreview({ variant, blob: null, filename, label });
    try {
      const start = topic.start_time ?? 0;
      const end = topic.end_time ?? null;

      let blob: Blob;
      if (variant === "reactions-mix") {
        blob = await buildReactionsMix(audioUrl, start, end, liveReactions);
      } else if (variant === "response-only") {
        if (!existingReply) { setSharingVariant(null); setPreview(null); return; }
        blob = existingReply;
      } else {
        blob = await buildCombinedAudio(audioUrl, start, end, liveReactions, existingReply ?? null);
      }

      setPreview({ variant, blob, filename, label });
    } catch {
      setPreview(null);
      alert("Could not prepare audio. Please try again.");
    } finally {
      setSharingVariant(null);
    }
  };

  return (
    <Card className="mb-4 overflow-hidden border-border/50 shadow-sm hover:shadow-md transition-shadow">
      <div className="h-1 bg-primary/20 w-full" />
      <CardContent className="p-4">

        {/* Topic label */}
        <span className="inline-block text-xs font-mono text-muted-foreground bg-secondary px-1.5 py-0.5 rounded mb-2">
          Topic {topic.index + 1}
        </span>

        {/* Title */}
        <h3 className="font-semibold text-base leading-snug mb-3">{topic.title}</h3>

        {/* Play segment + Live React toggle row */}
        {hasTimestamp && (
          <div className="flex items-center gap-2 mb-3">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1 justify-center"
              onClick={() => onPlaySegment(topic.start_time!, topic.end_time ?? null)}
              data-testid={`button-play-topic-${topic.id}`}
            >
              <Play className="w-3.5 h-3.5 mr-1.5" /> Play Segment
            </Button>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <Switch
                id={`live-react-${topic.id}`}
                checked={liveReactEnabled}
                onCheckedChange={onToggleLiveReact}
                data-testid={`switch-live-react-${topic.id}`}
              />
              <Label
                htmlFor={`live-react-${topic.id}`}
                className="text-xs text-muted-foreground cursor-pointer select-none whitespace-nowrap"
              >
                Live React
              </Label>
            </div>
          </div>
        )}

        {/* Live React panel */}
        {liveReactEnabled && (
          <LiveReactPanel
            reactions={liveReactions}
            isSessionActive={isLiveReactSessionActive}
            isCapturing={isCapturingReaction}
            onDeleteReaction={onDeleteReaction}
            sensitivity={micSensitivity}
            onSensitivityChange={onMicSensitivityChange}
          />
        )}

        {/* Bullet point summaries */}
        <ul className="space-y-1.5 mb-4 mt-3">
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

        {/* Reply recorder */}
        <ReplyRecorder
          id={topic.id}
          onSave={onSaveReply}
          existingBlob={existingReply}
          isGloballyRecording={activeRecordingId !== null && activeRecordingId !== topic.id}
          onRecordingStart={() => onRecordingStart(topic.id)}
          onRecordingStop={onRecordingStop}
        />

        {/* ── Share options ─────────────────────────────────────────────────── */}
        {showShareOptions && (
          <div className="mt-4 pt-4 border-t border-border/50">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Share this segment
            </p>
            <div className="grid grid-cols-1 gap-2">
              {/* Option 1 — reactions mix */}
              {hasReactions && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs h-9"
                  onClick={() => handleShare("reactions-mix")}
                  disabled={sharingVariant !== null}
                  data-testid={`button-share-reactions-mix-${topic.id}`}
                >
                  {sharingVariant === "reactions-mix" ? (
                    <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                  ) : (
                    <Layers className="w-3.5 h-3.5 mr-2 text-violet-500" />
                  )}
                  Reactions mixed into original
                </Button>
              )}

              {/* Option 2 — response only */}
              {hasReply && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs h-9"
                  onClick={() => handleShare("response-only")}
                  disabled={sharingVariant !== null}
                  data-testid={`button-share-response-only-${topic.id}`}
                >
                  {sharingVariant === "response-only" ? (
                    <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5 mr-2 text-blue-500" />
                  )}
                  My response only
                </Button>
              )}

              {/* Option 3 — combined */}
              {(hasReactions || hasReply) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs h-9"
                  onClick={() => handleShare("combined")}
                  disabled={sharingVariant !== null}
                  data-testid={`button-share-combined-${topic.id}`}
                >
                  {sharingVariant === "combined" ? (
                    <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                  ) : (
                    <Combine className="w-3.5 h-3.5 mr-2 text-emerald-500" />
                  )}
                  Full combined note
                </Button>
              )}
            </div>
            {preview && (
              <SharePreview
                label={preview.label}
                blob={preview.blob}
                filename={preview.filename}
                shareTitle={`VoiceUP — ${topic.title}`}
                onClose={() => setPreview(null)}
                testId={`${preview.variant}-${topic.id}`}
              />
            )}
            <p className="text-xs text-muted-foreground/60 mt-2 leading-relaxed">
              {hasReactions && !hasReply
                ? "Record a reply below to unlock all 3 share options."
                : !hasReactions && hasReply
                ? 'Use "Live React" while playing to add live reactions.'
                : "Downloads as WAV or opens your share sheet on mobile."}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

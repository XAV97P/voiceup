import { useState } from "react";
import { Play, Pause, Trash2, Mic, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import type { LiveReaction, MicSensitivity } from "@/hooks/use-live-react";

interface LiveReactPanelProps {
  reactions: LiveReaction[];
  isSessionActive: boolean;
  isCapturing: boolean;
  onDeleteReaction: (id: string) => void;
  sensitivity: MicSensitivity;
  onSensitivityChange: (level: MicSensitivity) => void;
}

const SENSITIVITY_LEVELS: MicSensitivity[] = ["low", "medium", "high"];
const SENSITIVITY_LABELS: Record<MicSensitivity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function LiveReactPanel({
  reactions,
  isSessionActive,
  isCapturing,
  onDeleteReaction,
  sensitivity,
  onSensitivityChange,
}: LiveReactPanelProps) {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioEls, setAudioEls] = useState<Record<string, string>>({});

  const getUrl = (r: LiveReaction): string => {
    if (audioEls[r.id]) return audioEls[r.id];
    const url = URL.createObjectURL(r.blob);
    setAudioEls((prev) => ({ ...prev, [r.id]: url }));
    return url;
  };

  const togglePlay = (r: LiveReaction) => {
    const el = document.getElementById(`live-reaction-audio-${r.id}`) as HTMLAudioElement | null;
    if (!el) return;
    if (playingId === r.id) {
      el.pause();
      setPlayingId(null);
    } else {
      // Stop previous
      if (playingId) {
        const prev = document.getElementById(`live-reaction-audio-${playingId}`) as HTMLAudioElement | null;
        prev?.pause();
        if (prev) prev.currentTime = 0;
      }
      el.currentTime = 0;
      el.play().catch(() => {});
      setPlayingId(r.id);
    }
  };

  return (
    <div className="mt-3 space-y-2">
      {/* Status bar */}
      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
          isCapturing
            ? "bg-destructive/10 border border-destructive/20 text-destructive"
            : isSessionActive
            ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
            : "bg-muted/40 border border-border/50 text-muted-foreground"
        }`}
      >
        {isCapturing ? (
          <>
            <span className="w-2 h-2 rounded-full bg-destructive animate-pulse flex-shrink-0" />
            <Radio className="w-3.5 h-3.5 flex-shrink-0" />
            Capturing your reaction…
          </>
        ) : isSessionActive ? (
          <>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
            <Mic className="w-3.5 h-3.5 flex-shrink-0" />
            Listening — speak any time to react
          </>
        ) : (
          <>
            <Mic className="w-3.5 h-3.5 flex-shrink-0" />
            Live react will activate when you play this segment
          </>
        )}
      </div>

      {/* Mic sensitivity */}
      <div className="px-3 py-2 rounded-lg border border-border/50 bg-muted/20 space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-medium text-muted-foreground">
            Mic sensitivity
          </Label>
          <span className="text-xs font-medium text-foreground/80" data-testid="text-mic-sensitivity">
            {SENSITIVITY_LABELS[sensitivity]}
          </span>
        </div>
        <Slider
          value={[SENSITIVITY_LEVELS.indexOf(sensitivity)]}
          min={0}
          max={2}
          step={1}
          onValueChange={([v]) => onSensitivityChange(SENSITIVITY_LEVELS[v])}
          data-testid="slider-mic-sensitivity"
        />
        <p className="text-[10px] text-muted-foreground/70 leading-snug">
          Lower it in a noisy room to avoid false triggers; raise it if soft speech isn't detected.
        </p>
      </div>

      {/* Captured reactions list */}
      {reactions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground font-medium px-1">
            Captured reactions ({reactions.length})
          </p>
          {reactions.map((r, idx) => (
            <div
              key={r.id}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors ${
                playingId === r.id
                  ? "bg-primary/5 border-primary/30"
                  : "bg-muted/20 border-border/40"
              }`}
            >
              {/* Hidden audio element */}
              <audio
                id={`live-reaction-audio-${r.id}`}
                src={getUrl(r)}
                onEnded={() => setPlayingId(null)}
              />

              {/* Play/pause */}
              <button
                onClick={() => togglePlay(r)}
                className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                  playingId === r.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary hover:bg-primary/10"
                }`}
              >
                {playingId === r.id ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <Play className="w-3 h-3 ml-0.5" />
                )}
              </button>

              <span className="text-xs flex-1 min-w-0 truncate text-foreground/80">
                Reaction {idx + 1}
                <span className="text-muted-foreground ml-1.5">
                  @ {formatTime(r.playbackPosition)}
                </span>
              </span>

              {playingId === r.id && (
                <div className="flex gap-0.5 items-end h-3.5 flex-shrink-0">
                  {[60, 100, 75].map((h, i) => (
                    <div
                      key={i}
                      className="w-0.5 bg-primary rounded-full animate-pulse"
                      style={{ height: `${h}%`, animationDelay: `${i * 0.15}s` }}
                    />
                  ))}
                </div>
              )}

              <Button
                variant="ghost"
                size="icon"
                className="w-6 h-6 text-muted-foreground hover:text-destructive flex-shrink-0"
                onClick={() => {
                  if (playingId === r.id) setPlayingId(null);
                  onDeleteReaction(r.id);
                }}
                title="Delete reaction"
              >
                <Trash2 className="w-3 h-3" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {reactions.length === 0 && !isSessionActive && (
        <p className="text-xs text-muted-foreground/60 px-1 italic">
          No reactions captured yet.
        </p>
      )}
    </div>
  );
}

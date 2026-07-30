import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from "react";
import { Play, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface AudioSegment {
  start: number;
  end: number | null;
}

export interface AudioPlayerHandle {
  pause: () => void;
  resume: () => void;
  getCurrentTime: () => number;
  isCurrentlyPlaying: () => boolean;
}

interface AudioPlayerProps {
  url: string;
  onTimeUpdate?: (currentTime: number) => void;
  segment?: AudioSegment | null;
  onUserInteraction?: () => void;
  onPlaybackStarted?: () => void;
  onPlaybackStopped?: () => void;
  label?: string | null;
}

export const AudioPlayer = forwardRef<AudioPlayerHandle, AudioPlayerProps>(
  function AudioPlayer({ url, onTimeUpdate, segment, onUserInteraction, onPlaybackStarted, onPlaybackStopped, label }, ref) {
    const [isPlaying, setIsPlaying] = useState(false);
    const [duration, setDuration] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const audioRef = useRef<HTMLAudioElement>(null);
    const segmentEndRef = useRef<number | null>(null);

    useImperativeHandle(ref, () => ({
      pause: () => { audioRef.current?.pause(); },
      resume: () => { audioRef.current?.play().catch(() => {}); },
      getCurrentTime: () => audioRef.current?.currentTime ?? 0,
      isCurrentlyPlaying: () => !!(audioRef.current && !audioRef.current.paused),
    }));

    // When segment changes, seek to start and play
    useEffect(() => {
      if (segment && audioRef.current) {
        segmentEndRef.current = segment.end;
        audioRef.current.currentTime = segment.start;
        audioRef.current.play().catch(() => {});
      }
    }, [segment]);

    const handleTimeUpdate = () => {
      if (!audioRef.current) return;
      const ct = audioRef.current.currentTime;
      setCurrentTime(ct);
      onTimeUpdate?.(ct);
      if (segmentEndRef.current !== null && ct >= segmentEndRef.current) {
        audioRef.current.pause();
        segmentEndRef.current = null;
      }
    };

    const togglePlay = () => {
      segmentEndRef.current = null;
      onUserInteraction?.();
      if (!audioRef.current) return;
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play().catch(() => {});
      }
    };

    const handleProgressClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!audioRef.current || !duration || !isFinite(duration)) return;
      segmentEndRef.current = null;
      onUserInteraction?.();
      const rect = e.currentTarget.getBoundingClientRect();
      const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      audioRef.current.currentTime = pos * duration;
    };

    const formatTime = (t: number) => {
      const m = Math.floor(t / 60);
      const s = Math.floor(t % 60);
      return `${m}:${s.toString().padStart(2, "0")}`;
    };

    const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
    const segStartPct = segment && duration > 0 ? (segment.start / duration) * 100 : null;
    const segEndPct =
      segment && duration > 0
        ? ((segment.end ?? duration) / duration) * 100
        : null;

    return (
      <div className="space-y-1.5">
        {label && (
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs bg-primary/15 text-primary font-medium px-2 py-0.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              {label}
            </span>
            <span className="text-xs text-muted-foreground">— tap play to listen freely</span>
          </div>
        )}

        <div className="bg-card border rounded-lg px-4 py-3 flex items-center gap-4">
          <audio
            ref={audioRef}
            src={url}
            onPlay={() => { setIsPlaying(true); onPlaybackStarted?.(); }}
            onPause={() => { setIsPlaying(false); onPlaybackStopped?.(); }}
            onEnded={() => { setIsPlaying(false); segmentEndRef.current = null; onPlaybackStopped?.(); }}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={() => audioRef.current && setDuration(audioRef.current.duration)}
          />

          <Button
            variant="secondary"
            size="icon"
            className="rounded-full flex-shrink-0 w-9 h-9"
            onClick={togglePlay}
            data-testid="button-play-pause-main"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </Button>

          <div className="flex-1 flex items-center gap-3 min-w-0">
            <span className="text-xs font-mono text-muted-foreground w-10 text-right flex-shrink-0">
              {formatTime(currentTime)}
            </span>

            <div
              className="h-2 flex-1 bg-secondary rounded-full cursor-pointer relative overflow-hidden"
              onClick={handleProgressClick}
              data-testid="progress-bar-main"
            >
              {segStartPct !== null && segEndPct !== null && (
                <div
                  className="absolute top-0 bottom-0 bg-primary/25 pointer-events-none"
                  style={{ left: `${segStartPct}%`, width: `${segEndPct - segStartPct}%` }}
                />
              )}
              <div
                className="absolute top-0 left-0 bottom-0 bg-primary rounded-full transition-none"
                style={{ width: `${progressPct}%` }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-primary rounded-full shadow border-2 border-background transition-none"
                style={{ left: `calc(${progressPct}% - 6px)` }}
              />
            </div>

            <span className="text-xs font-mono text-muted-foreground w-10 flex-shrink-0">
              {formatTime(duration)}
            </span>
          </div>
        </div>
      </div>
    );
  }
);

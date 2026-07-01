import { useAudioRecorder } from "@/hooks/use-audio-recorder";
import { Button } from "@/components/ui/button";
import { Mic, Square, RotateCcw, Pause, Play } from "lucide-react";
import { AudioPlayer } from "./audio-player";
import { useState } from "react";

interface ReplyRecorderProps {
  id: string;
  onSave: (id: string, blob: Blob) => void;
  existingBlob?: Blob;
  isGloballyRecording?: boolean;
  onRecordingStart?: () => void;
  onRecordingStop?: () => void;
}

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function ReplyRecorder({
  id,
  onSave,
  existingBlob,
  isGloballyRecording = false,
  onRecordingStart,
  onRecordingStop,
}: ReplyRecorderProps) {
  const {
    recorderState,
    isRecording,
    isPaused,
    recordingTime,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
  } = useAudioRecorder();

  const [audioUrl, setAudioUrl] = useState<string | null>(
    existingBlob ? URL.createObjectURL(existingBlob) : null
  );

  const handleStart = () => {
    startRecording();
    setAudioUrl(null);
    onRecordingStart?.();
  };

  const handleStop = async () => {
    const blob = await stopRecording();
    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
    onSave(id, blob);
    onRecordingStop?.();
  };

  if (audioUrl && recorderState === "idle") {
    return (
      <div className="space-y-3 mt-4 bg-muted/30 p-3 rounded-lg border border-border/50">
        <div className="flex justify-between items-center mb-1">
          <span className="text-xs font-semibold text-primary uppercase tracking-wider">
            Recorded Reply
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleStart}
            className="h-7 text-xs"
            data-testid={`button-rerecord-${id}`}
            disabled={isGloballyRecording}
          >
            <RotateCcw className="w-3 h-3 mr-1" /> Re-record
          </Button>
        </div>
        <AudioPlayer url={audioUrl} />
      </div>
    );
  }

  if (isRecording || isPaused) {
    return (
      <div
        className={`flex items-center gap-3 p-3 rounded-lg border mt-4 animate-in fade-in slide-in-from-bottom-2 ${
          isPaused
            ? "bg-amber-500/10 border-amber-500/20"
            : "bg-destructive/10 border-destructive/20"
        }`}
      >
        <div
          className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
            isPaused ? "bg-amber-500" : "bg-destructive animate-pulse"
          }`}
        />
        <span
          className={`text-sm font-mono font-medium tabular-nums flex-shrink-0 ${
            isPaused ? "text-amber-600" : "text-destructive"
          }`}
        >
          {formatTime(recordingTime)}
        </span>
        <span className={`text-xs flex-shrink-0 ${isPaused ? "text-amber-600" : "text-destructive/70"}`}>
          {isPaused ? "Paused" : "Recording"}
        </span>
        <div className="flex-1" />
        {isPaused ? (
          <Button
            variant="outline"
            size="sm"
            onClick={resumeRecording}
            className="h-7 text-xs border-amber-500/40 text-amber-700 hover:bg-amber-500/10"
            data-testid={`button-resume-${id}`}
          >
            <Play className="w-3 h-3 mr-1" /> Resume
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={pauseRecording}
            className="h-7 text-xs"
            data-testid={`button-pause-${id}`}
          >
            <Pause className="w-3 h-3 mr-1" /> Pause
          </Button>
        )}
        <Button
          variant="destructive"
          size="sm"
          onClick={handleStop}
          className="h-7 text-xs"
          data-testid={`button-stop-${id}`}
        >
          <Square className="w-3 h-3 mr-1" /> Stop
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-4">
      {isGloballyRecording ? (
        <div className="w-full py-2 px-3 text-xs text-center text-muted-foreground bg-muted/40 rounded-lg border border-dashed">
          Finish the current recording before starting another
        </div>
      ) : (
        <Button
          onClick={handleStart}
          variant="outline"
          className="w-full border-primary/20 hover:border-primary hover:bg-primary/5 text-primary"
          data-testid={`button-record-${id}`}
        >
          <Mic className="w-4 h-4 mr-2" /> Record Reply
        </Button>
      )}
    </div>
  );
}

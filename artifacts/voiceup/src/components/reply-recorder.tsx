import { useAudioRecorder } from "@/hooks/use-audio-recorder";
import { Button } from "@/components/ui/button";
import { Mic, Square, RotateCcw } from "lucide-react";
import { AudioPlayer } from "./audio-player";
import { useState } from "react";

interface ReplyRecorderProps {
  id: string;
  onSave: (id: string, blob: Blob) => void;
  existingBlob?: Blob;
}

export function ReplyRecorder({ id, onSave, existingBlob }: ReplyRecorderProps) {
  const { isRecording, recordingTime, startRecording, stopRecording } = useAudioRecorder();
  const [audioUrl, setAudioUrl] = useState<string | null>(existingBlob ? URL.createObjectURL(existingBlob) : null);

  const formatTime = (time: number) => {
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleStart = () => {
    startRecording();
    setAudioUrl(null);
  };

  const handleStop = async () => {
    const blob = await stopRecording();
    setAudioUrl(URL.createObjectURL(blob));
    onSave(id, blob);
  };

  if (audioUrl) {
    return (
      <div className="space-y-3 mt-4 bg-muted/30 p-3 rounded-lg border border-border/50">
        <div className="flex justify-between items-center mb-1">
          <span className="text-xs font-semibold text-primary uppercase tracking-wider">Recorded Reply</span>
          <Button variant="ghost" size="sm" onClick={handleStart} className="h-7 text-xs" data-testid={`button-rerecord-${id}`}>
            <RotateCcw className="w-3 h-3 mr-1" /> Re-record
          </Button>
        </div>
        <AudioPlayer url={audioUrl} />
      </div>
    );
  }

  return (
    <div className="mt-4">
      {isRecording ? (
        <div className="flex items-center gap-4 bg-destructive/10 p-3 rounded-lg border border-destructive/20 animate-in fade-in slide-in-from-bottom-2">
          <div className="w-3 h-3 rounded-full bg-destructive animate-pulse" />
          <span className="text-sm font-mono font-medium text-destructive">{formatTime(recordingTime)}</span>
          <div className="flex-1">
            {/* Fake waveform for recording state */}
            <div className="flex items-center h-4 gap-0.5 justify-center opacity-70">
              {[...Array(20)].map((_, i) => (
                <div key={i} className="w-1 bg-destructive rounded-full animate-pulse" style={{ height: `${Math.random() * 100}%`, animationDelay: `${i * 0.05}s` }} />
              ))}
            </div>
          </div>
          <Button variant="destructive" size="sm" onClick={handleStop} data-testid={`button-stop-${id}`}>
            <Square className="w-4 h-4 mr-2" /> Stop
          </Button>
        </div>
      ) : (
        <Button onClick={handleStart} variant="outline" className="w-full border-primary/20 hover:border-primary hover:bg-primary/5 text-primary" data-testid={`button-record-${id}`}>
          <Mic className="w-4 h-4 mr-2" /> Record Reply
        </Button>
      )}
    </div>
  );
}

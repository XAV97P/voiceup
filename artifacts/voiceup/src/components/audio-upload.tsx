import { useState, useRef, useCallback } from "react";
import { UploadCloud, FileAudio, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AudioUploadProps {
  onUpload: (file: File) => void;
}

export function AudioUpload({ onUpload }: AudioUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFile(e.target.files[0]);
    }
  };

  const handleFile = (file: File) => {
    // iOS Safari can report audio files as "video/mp4" (Voice Memos) or with an
    // empty MIME type. Fall back to checking the file extension so iOS users are
    // not incorrectly rejected.
    const AUDIO_EXTENSIONS = new Set([
      "mp3", "m4a", "mp4", "wav", "aac", "ogg", "flac", "webm", "mpga", "mpeg", "caf",
    ]);
    const ext = (file.name.split(".").pop() ?? "").toLowerCase();
    const isAudioMime =
      file.type.startsWith("audio/") ||
      file.type === "video/mp4" || // iOS Voice Memos
      file.type === "";             // iOS sometimes omits the MIME type entirely
    const isAudioExt = AUDIO_EXTENSIONS.has(ext);

    if (isAudioMime || isAudioExt) {
      onUpload(file);
    } else {
      alert("Please upload an audio file (MP3, M4A, WAV, etc.).");
    }
  };

  return (
    <div
      className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors ${
        isDragging
          ? "border-primary bg-primary/5"
          : "border-border hover:border-primary/50 hover:bg-muted/50"
      }`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      data-testid="upload-zone"
    >
      <div className="flex justify-center mb-4">
        <div className="p-4 bg-primary/10 rounded-full">
          <UploadCloud className="w-8 h-8 text-primary" />
        </div>
      </div>
      <h3 className="text-lg font-semibold mb-2">Upload Voice Note</h3>
      <p className="text-sm text-muted-foreground mb-6">
        Drag and drop your audio file here, or click to browse
      </p>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="audio/*,video/mp4,.mp3,.m4a,.mp4,.wav,.aac,.ogg,.flac,.webm,.caf"
        className="hidden"
        data-testid="input-audio-file"
      />
      <Button
        onClick={() => fileInputRef.current?.click()}
        data-testid="button-browse-files"
      >
        Browse Files
      </Button>
      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <FileAudio className="w-4 h-4" />
        <span>Supports MP3, M4A, WAV, WEBM — including Voice Memos</span>
      </div>
    </div>
  );
}

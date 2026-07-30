import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { AudioPlayer } from "@/components/audio-player";
import { Loader2, Share2, X } from "lucide-react";
import { shareOrDownloadBlob } from "@/lib/audio-utils";

interface SharePreviewProps {
  /** Label describing what is being previewed (e.g. "Reactions mixed into original") */
  label: string;
  /** The generated WAV blob, or null while it's still building */
  blob: Blob | null;
  filename: string;
  shareTitle: string;
  onClose: () => void;
  /** test id suffix */
  testId: string;
}

/**
 * Small inline preview panel shown after a share option is chosen.
 * Lets the user listen to the generated audio before confirming
 * the actual share / download.
 */
export function SharePreview({ label, blob, filename, shareTitle, onClose, testId }: SharePreviewProps) {
  const [isSharing, setIsSharing] = useState(false);
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  const handleConfirm = async () => {
    if (!blob) return;
    setIsSharing(true);
    try {
      await shareOrDownloadBlob(blob, filename, shareTitle);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        alert("Could not share audio. Please try again.");
      }
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      className="mt-2 p-3 rounded-lg border border-primary/30 bg-primary/5 space-y-2"
      data-testid={`share-preview-${testId}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Preview — {label}
        </span>
        <button
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          aria-label="Close preview"
          data-testid={`button-close-preview-${testId}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!blob || !url ? (
        <div className="flex items-center gap-2 py-3 justify-center text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Building preview...
        </div>
      ) : (
        <>
          <AudioPlayer url={url} />
          <Button
            size="sm"
            className="w-full"
            onClick={handleConfirm}
            disabled={isSharing}
            data-testid={`button-confirm-share-${testId}`}
          >
            {isSharing ? (
              <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
            ) : (
              <Share2 className="w-3.5 h-3.5 mr-2" />
            )}
            Share / Download
          </Button>
        </>
      )}
    </div>
  );
}

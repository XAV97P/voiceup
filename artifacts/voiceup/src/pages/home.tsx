import { useState, useRef } from "react";
import { AudioUpload } from "@/components/audio-upload";
import { AudioPlayer, AudioSegment } from "@/components/audio-player";
import { TopicCard } from "@/components/topic-card";
import { ReplyRecorder } from "@/components/reply-recorder";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import {
  Loader2, Download, Share2, FileAudio, RotateCcw,
  Play, Pause, PlayCircle,
} from "lucide-react";
import { createWavFile } from "@/lib/audio-utils";

export default function Home() {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [isSegmenting, setIsSegmenting] = useState(false);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [activeSegment, setActiveSegment] = useState<AudioSegment | null>(null);
  const [activeTopicTitle, setActiveTopicTitle] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, Blob>>({});
  const [replyUrls, setReplyUrls] = useState<Record<string, string>>({});
  const [downloadDone, setDownloadDone] = useState(false);

  // One recording at a time
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(null);

  // Reply playback
  const [playingReplyId, setPlayingReplyId] = useState<string | null>(null);
  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const replyAudioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  // Replies in topic order, full reply last
  const orderedReplyIds = [
    ...topics.filter((t) => replies[t.id]).map((t) => t.id),
    ...(replies["full"] ? ["full"] : []),
  ];

  const resetToHome = () => {
    // Stop any playing reply
    if (playingReplyId) {
      replyAudioRefs.current[playingReplyId]?.pause();
    }
    // Revoke blob URLs
    Object.values(replyUrls).forEach((u) => URL.revokeObjectURL(u));
    setAudioUrl(null);
    setIsTranscribing(false);
    setTranscript(null);
    setIsSegmenting(false);
    setTopics([]);
    setActiveSegment(null);
    setActiveTopicTitle(null);
    setReplies({});
    setReplyUrls({});
    setDownloadDone(false);
    setActiveRecordingId(null);
    setPlayingReplyId(null);
    setIsPlayingAll(false);
  };

  /** Read audio duration from the browser before calling the API. */
  const getAudioDuration = (file: File): Promise<number | null> =>
    new Promise((resolve) => {
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      audio.addEventListener("loadedmetadata", () => {
        URL.revokeObjectURL(url);
        resolve(isFinite(audio.duration) ? audio.duration : null);
      });
      audio.addEventListener("error", () => {
        URL.revokeObjectURL(url);
        resolve(null);
      });
      audio.src = url;
    });

  const handleUpload = async (uploadedFile: File) => {
    setAudioUrl(URL.createObjectURL(uploadedFile));
    setIsTranscribing(true);
    setTranscript(null);
    setTopics([]);
    setActiveSegment(null);
    setActiveTopicTitle(null);
    setDownloadDone(false);

    try {
      const formData = new FormData();
      formData.append("audio", uploadedFile);

      const [duration, transcribeRes] = await Promise.all([
        getAudioDuration(uploadedFile),
        fetch("/api/voiceup/transcribe", { method: "POST", body: formData }),
      ]);

      const transcribeData: { transcript: string } = transcribeRes.ok
        ? await transcribeRes.json()
        : { transcript: "" };

      setTranscript(transcribeData.transcript);
      setIsTranscribing(false);
      setIsSegmenting(true);

      const segmentRes = await fetch("/api/voiceup/segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: transcribeData.transcript, duration }),
      });

      const segmentData = segmentRes.ok ? await segmentRes.json() : { topics: [] };
      setTopics(segmentData.topics ?? []);
      setIsSegmenting(false);
    } catch {
      setIsTranscribing(false);
      setIsSegmenting(false);
    }
  };

  const handlePlaySegment = (start: number, end: number | null, title: string) => {
    setActiveSegment({ start, end });
    setActiveTopicTitle(title);
  };

  const handleUserInteraction = () => {
    setActiveSegment(null);
    setActiveTopicTitle(null);
  };

  const handleSaveReply = (id: string, blob: Blob) => {
    setReplies((prev) => ({ ...prev, [id]: blob }));
    setReplyUrls((prev) => {
      if (prev[id]) URL.revokeObjectURL(prev[id]);
      return { ...prev, [id]: URL.createObjectURL(blob) };
    });
  };

  // ── Reply playback ────────────────────────────────────────────────────────

  const stopCurrentReply = () => {
    if (playingReplyId) {
      const el = replyAudioRefs.current[playingReplyId];
      if (el) { el.pause(); el.currentTime = 0; }
    }
  };

  const playReply = (id: string) => {
    stopCurrentReply();
    setPlayingReplyId(id);
    setTimeout(() => replyAudioRefs.current[id]?.play(), 0);
  };

  const toggleReply = (id: string) => {
    if (playingReplyId === id) {
      replyAudioRefs.current[id]?.pause();
      setPlayingReplyId(null);
      setIsPlayingAll(false);
    } else {
      setIsPlayingAll(false);
      playReply(id);
    }
  };

  const handlePlayAll = () => {
    if (orderedReplyIds.length === 0) return;
    setIsPlayingAll(true);
    playReply(orderedReplyIds[0]);
  };

  const handleStopAll = () => {
    stopCurrentReply();
    setIsPlayingAll(false);
    setPlayingReplyId(null);
  };

  const handleReplyEnded = (id: string) => {
    if (isPlayingAll) {
      const idx = orderedReplyIds.indexOf(id);
      if (idx >= 0 && idx < orderedReplyIds.length - 1) {
        const nextId = orderedReplyIds[idx + 1];
        setPlayingReplyId(nextId);
        setTimeout(() => replyAudioRefs.current[nextId]?.play(), 0);
        return;
      }
      setIsPlayingAll(false);
    }
    setPlayingReplyId(null);
  };

  // ── Combine audio ─────────────────────────────────────────────────────────

  const combineReplies = async (): Promise<Blob | null> => {
    const orderedBlobs: Blob[] = [];
    topics.forEach((t) => { if (replies[t.id]) orderedBlobs.push(replies[t.id]); });
    if (replies["full"]) orderedBlobs.push(replies["full"]);
    if (orderedBlobs.length === 0) return null;

    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const buffers = await Promise.all(
      orderedBlobs.map(async (blob) => {
        const ab = await blob.arrayBuffer();
        return audioContext.decodeAudioData(ab);
      })
    );
    return createWavFile(buffers);
  };

  const handleCombineAndDownload = async () => {
    try {
      const wavBlob = await combineReplies();
      if (!wavBlob) return;
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "voiceup-reply.wav";
      a.click();
      URL.revokeObjectURL(url);
      setDownloadDone(true);
    } catch {
      alert("Failed to combine audio files.");
    }
  };

  const handleWhatsAppShare = async () => {
    try {
      const wavBlob = await combineReplies();
      if (!wavBlob) {
        alert("No replies recorded yet.");
        return;
      }

      const file = new File([wavBlob], "voiceup-reply.wav", { type: "audio/wav" });

      // Use native share sheet (iOS/Android) which includes WhatsApp
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "My VoiceUP Reply" });
      } else {
        // Desktop fallback: download the file + guide
        const url = URL.createObjectURL(wavBlob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "voiceup-reply.wav";
        a.click();
        URL.revokeObjectURL(url);
        alert("File downloaded. Open WhatsApp and attach the file to send your reply.");
      }
      setDownloadDone(true);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        alert("Could not share. Please use 'Combine & Download' instead.");
      }
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-background text-foreground pb-20">
      {/* Hidden audio elements for reply playback */}
      {Object.entries(replyUrls).map(([id, url]) => (
        <audio
          key={id}
          ref={(el) => { replyAudioRefs.current[id] = el; }}
          src={url}
          onEnded={() => handleReplyEnded(id)}
          onPause={() => {
            // Only clear playingReplyId if not mid-play-all
            if (!isPlayingAll) setPlayingReplyId((prev) => (prev === id ? null : prev));
          }}
        />
      ))}

      {/* App header */}
      <header className="border-b bg-card z-40 relative">
        <div className="container max-w-4xl mx-auto px-4 py-4 flex items-center gap-2">
          <button
            onClick={resetToHome}
            className="flex items-center gap-2 hover:opacity-75 transition-opacity"
            data-testid="button-logo-home"
            aria-label="Go to home"
          >
            <div className="bg-primary text-primary-foreground p-1.5 rounded-lg">
              <FileAudio className="w-5 h-5" />
            </div>
            <h1 className="font-bold text-xl tracking-tight">VoiceUP</h1>
          </button>
          {audioUrl && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto text-muted-foreground"
              onClick={resetToHome}
              data-testid="button-start-over-header"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Start over
            </Button>
          )}
        </div>
      </header>

      {/* Sticky audio player */}
      {audioUrl && (
        <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-sm border-b shadow-sm">
          <div className="container max-w-4xl mx-auto px-4 py-3">
            <div className="mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Original Message
              </span>
            </div>
            <AudioPlayer
              url={audioUrl}
              segment={activeSegment}
              label={activeTopicTitle}
              onUserInteraction={handleUserInteraction}
            />
          </div>
        </div>
      )}

      <main className="container max-w-4xl mx-auto px-4 py-8">
        {!audioUrl ? (
          <div className="max-w-xl mx-auto mt-12">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold mb-3 tracking-tight">Break Down Long Voice Notes</h2>
              <p className="text-lg text-muted-foreground">
                We transcribe, organise and summarise every point so you can respond thoughtfully
              </p>
            </div>
            <AudioUpload onUpload={handleUpload} />
          </div>
        ) : (
          <div className="grid md:grid-cols-12 gap-8">
            {/* Left column */}
            <div className="md:col-span-7 space-y-6">
              {isTranscribing || isSegmenting ? (
                <div className="flex flex-col items-center justify-center py-20 border rounded-xl bg-card border-dashed">
                  <Loader2 className="w-10 h-10 animate-spin text-primary mb-4" />
                  <h3 className="text-lg font-medium">
                    {isTranscribing ? "Transcribing audio..." : "Analysing topics..."}
                  </h3>
                  <p className="text-sm text-muted-foreground mt-2">This will just take a moment</p>
                </div>
              ) : transcript && (
                <section className="bg-card border rounded-xl overflow-hidden shadow-sm">
                  <Tabs defaultValue="topics" className="w-full">
                    <div className="border-b px-4 py-3 bg-muted/20 flex justify-between items-center">
                      <h2 className="font-semibold">Analysis</h2>
                      <TabsList className="grid w-full max-w-[240px] grid-cols-2">
                        <TabsTrigger value="topics" data-testid="tab-topics">By Topics</TabsTrigger>
                        <TabsTrigger value="full" data-testid="tab-full">Full Transcript</TabsTrigger>
                      </TabsList>
                    </div>
                    <div className="p-4 bg-muted/5">
                      <TabsContent value="topics" className="mt-0 space-y-0">
                        {topics.length > 0 ? (
                          topics.map((topic) => (
                            <TopicCard
                              key={topic.id}
                              topic={topic}
                              onPlaySegment={(start, end) => handlePlaySegment(start, end, topic.title)}
                              onSaveReply={handleSaveReply}
                              existingReply={replies[topic.id]}
                              activeRecordingId={activeRecordingId}
                              onRecordingStart={setActiveRecordingId}
                              onRecordingStop={() => setActiveRecordingId(null)}
                            />
                          ))
                        ) : (
                          <div className="text-center py-8 text-muted-foreground">
                            No topics detected in this audio.
                          </div>
                        )}
                      </TabsContent>
                      <TabsContent value="full" className="mt-0">
                        <div className="prose prose-sm max-w-none dark:prose-invert mb-6 p-4 bg-background rounded-lg border">
                          <p>{transcript}</p>
                        </div>
                        <div className="pt-4 border-t">
                          <h3 className="font-medium mb-3">Record Full Reply</h3>
                          <ReplyRecorder
                            id="full"
                            onSave={handleSaveReply}
                            existingBlob={replies["full"]}
                            isGloballyRecording={activeRecordingId !== null && activeRecordingId !== "full"}
                            onRecordingStart={() => setActiveRecordingId("full")}
                            onRecordingStop={() => setActiveRecordingId(null)}
                          />
                        </div>
                      </TabsContent>
                    </div>
                  </Tabs>
                </section>
              )}
            </div>

            {/* Right column: replies panel */}
            <div className="md:col-span-5">
              <div className="sticky top-[100px]">
                <section className="bg-card border rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-semibold text-lg flex items-center gap-2">
                      Your Replies
                      <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-full text-xs font-bold">
                        {orderedReplyIds.length}
                      </span>
                    </h2>
                    {orderedReplyIds.length > 1 && (
                      isPlayingAll ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleStopAll}
                          data-testid="button-stop-all"
                          className="text-xs h-8"
                        >
                          <Pause className="w-3.5 h-3.5 mr-1.5" /> Stop All
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handlePlayAll}
                          data-testid="button-play-all"
                          className="text-xs h-8"
                        >
                          <PlayCircle className="w-3.5 h-3.5 mr-1.5" /> Play All
                        </Button>
                      )
                    )}
                  </div>

                  {orderedReplyIds.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground border-2 border-dashed rounded-lg bg-muted/10">
                      Record replies to see them here
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <div className="space-y-2">
                        {orderedReplyIds.map((id) => {
                          const topic = topics.find((t) => t.id === id);
                          const title = id === "full" ? "Full Reply" : topic?.title || "Reply";
                          const isPlaying = playingReplyId === id;
                          return (
                            <div
                              key={id}
                              className={`p-3 rounded-lg border transition-colors ${
                                isPlaying
                                  ? "bg-primary/5 border-primary/30"
                                  : "bg-muted/30 border-border/50"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                {/* Play/pause button */}
                                <button
                                  onClick={() => toggleReply(id)}
                                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                                    isPlaying
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-secondary hover:bg-primary/10"
                                  }`}
                                  data-testid={`button-play-reply-${id}`}
                                >
                                  {isPlaying ? (
                                    <Pause className="w-3.5 h-3.5" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 ml-0.5" />
                                  )}
                                </button>

                                {/* Title */}
                                <span className="text-sm font-medium flex-1 min-w-0 truncate">
                                  {title}
                                </span>

                                {/* Now playing indicator */}
                                {isPlaying && (
                                  <div className="flex gap-0.5 items-end h-4 flex-shrink-0">
                                    {[1, 2, 3].map((i) => (
                                      <div
                                        key={i}
                                        className="w-1 bg-primary rounded-full animate-pulse"
                                        style={{
                                          height: `${[60, 100, 75][i - 1]}%`,
                                          animationDelay: `${i * 0.15}s`,
                                        }}
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="pt-4 border-t space-y-3">
                        <Button
                          className="w-full"
                          size="lg"
                          onClick={handleCombineAndDownload}
                          data-testid="button-combine-download"
                        >
                          <Download className="w-4 h-4 mr-2" /> Combine & Download All
                        </Button>
                        <Button
                          variant="outline"
                          className="w-full"
                          onClick={handleWhatsAppShare}
                          data-testid="button-share-whatsapp"
                        >
                          <Share2 className="w-4 h-4 mr-2" /> Share on WhatsApp
                        </Button>

                        {downloadDone && (
                          <div className="pt-2 border-t text-center space-y-2">
                            <p className="text-sm text-muted-foreground">
                              Ready to reply to another message?
                            </p>
                            <Button
                              variant="secondary"
                              className="w-full"
                              onClick={resetToHome}
                              data-testid="button-start-over-replies"
                            >
                              <RotateCcw className="w-4 h-4 mr-2" />
                              Start over
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

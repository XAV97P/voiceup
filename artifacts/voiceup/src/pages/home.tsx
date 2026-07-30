import { useState, useRef, useCallback } from "react";
import { AudioUpload } from "@/components/audio-upload";
import { AudioPlayer, AudioPlayerHandle, AudioSegment } from "@/components/audio-player";
import { TopicCard } from "@/components/topic-card";
import { ReplyRecorder } from "@/components/reply-recorder";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import {
  Loader2, Download, Share2, FileAudio, RotateCcw,
  Play, Pause, PlayCircle, Layers, MessageSquare, Combine, ListChecks,
} from "lucide-react";
import { createWavFile, shareOrDownloadBlob, buildReactionsMix, buildCombinedAudio } from "@/lib/audio-utils";
import { SharePreview } from "@/components/share-preview";
import { useLiveReact, LiveReaction } from "@/hooks/use-live-react";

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
  const [activeRecordingId, setActiveRecordingId] = useState<string | null>(null);
  const [playingReplyId, setPlayingReplyId] = useState<string | null>(null);
  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const replyAudioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  // ── AudioPlayer imperative handle ─────────────────────────────────────────
  const audioPlayerRef = useRef<AudioPlayerHandle>(null);

  // ── Live react state ─────────────────────────────────────────────────────
  const [liveReactEnabled, setLiveReactEnabled] = useState<Record<string, boolean>>({});
  const [liveReactions, setLiveReactions] = useState<Record<string, LiveReaction[]>>({});
  const [activeLiveReactTopicId, setActiveLiveReactTopicId] = useState<string | null>(null);

  /**
   * Guard flag: true while the live-react engine is deliberately pausing the
   * player to record a reaction. Prevents handlePlaybackStopped from treating
   * that pause as a terminal "user stopped playback" event.
   */
  const liveReactPausingRef = useRef(false);

  const handleReactionCaptured = useCallback((reaction: LiveReaction) => {
    setActiveLiveReactTopicId((id) => {
      if (id) {
        setLiveReactions((prev) => ({
          ...prev,
          [id]: [...(prev[id] ?? []), reaction],
        }));
      }
      return id;
    });
  }, []);

  const { isSessionActive, isCapturing, startSession, stopSession, sensitivity, setSensitivity } = useLiveReact({
    onPausePlayback: () => {
      liveReactPausingRef.current = true;
      audioPlayerRef.current?.pause();
      // Reset after the pause event has propagated through React's event loop
      setTimeout(() => { liveReactPausingRef.current = false; }, 0);
    },
    onResumePlayback: () => audioPlayerRef.current?.resume(),
    getCurrentPlaybackTime: () => audioPlayerRef.current?.getCurrentTime() ?? 0,
    onReactionCaptured: handleReactionCaptured,
  });

  // ── Bottom combiner selection ─────────────────────────────────────────────
  const [selectedSegmentIds, setSelectedSegmentIds] = useState<Set<string>>(new Set());
  const [combinerSharing, setCombinerSharing] = useState<string | null>(null); // variant being generated
  const [combinerPreview, setCombinerPreview] = useState<{
    variant: "reactions-mix" | "response-only" | "combined";
    blob: Blob | null;
    filename: string;
    label: string;
  } | null>(null);

  const toggleSegmentSelection = (id: string) => {
    setSelectedSegmentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Replies in topic order, full reply last
  const orderedReplyIds = [
    ...topics.filter((t) => replies[t.id]).map((t) => t.id),
    ...(replies["full"] ? ["full"] : []),
  ];

  const resetToHome = () => {
    if (playingReplyId) replyAudioRefs.current[playingReplyId]?.pause();
    stopSession();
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
    setLiveReactEnabled({});
    setLiveReactions({});
    setActiveLiveReactTopicId(null);
    setSelectedSegmentIds(new Set());
    setCombinerPreview(null);
  };

  const getAudioDuration = (file: File): Promise<number | null> =>
    new Promise((resolve) => {
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      audio.addEventListener("loadedmetadata", () => { URL.revokeObjectURL(url); resolve(isFinite(audio.duration) ? audio.duration : null); });
      audio.addEventListener("error", () => { URL.revokeObjectURL(url); resolve(null); });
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
    setLiveReactEnabled({});
    setLiveReactions({});
    setSelectedSegmentIds(new Set());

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

  const handlePlaySegment = async (start: number, end: number | null, title: string, topicId: string) => {
    // Stop any active live react session first
    if (isSessionActive) stopSession();

    setActiveSegment({ start, end });
    setActiveTopicTitle(title);

    // Start live react if enabled for this topic
    if (liveReactEnabled[topicId]) {
      setActiveLiveReactTopicId(topicId);
      await startSession();
    } else {
      setActiveLiveReactTopicId(null);
    }
  };

  const handleUserInteraction = () => {
    setActiveSegment(null);
    setActiveTopicTitle(null);
    if (isSessionActive) stopSession();
    setActiveLiveReactTopicId(null);
  };

  const handlePlaybackStopped = () => {
    // Ignore pauses that the live-react engine itself triggered to record a
    // reaction — those are not terminal stops.
    if (liveReactPausingRef.current) return;
    if (isSessionActive) stopSession();
    setActiveLiveReactTopicId(null);
  };

  const handleSaveReply = (id: string, blob: Blob) => {
    setReplies((prev) => ({ ...prev, [id]: blob }));
    setReplyUrls((prev) => {
      if (prev[id]) URL.revokeObjectURL(prev[id]);
      return { ...prev, [id]: URL.createObjectURL(blob) };
    });
  };

  const handleToggleLiveReact = (topicId: string, enabled: boolean) => {
    setLiveReactEnabled((prev) => ({ ...prev, [topicId]: enabled }));
    // If we're disabling and a session is active for this topic, stop it
    if (!enabled && activeLiveReactTopicId === topicId && isSessionActive) {
      stopSession();
      setActiveLiveReactTopicId(null);
    }
  };

  const handleDeleteReaction = (topicId: string, reactionId: string) => {
    setLiveReactions((prev) => ({
      ...prev,
      [topicId]: (prev[topicId] ?? []).filter((r) => r.id !== reactionId),
    }));
  };

  // ── Reply playback ─────────────────────────────────────────────────────────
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

  // ── Combine all replies (legacy: right panel) ─────────────────────────────
  const combineReplies = async (): Promise<Blob | null> => {
    const orderedBlobs: Blob[] = [];
    topics.forEach((t) => { if (replies[t.id]) orderedBlobs.push(replies[t.id]); });
    if (replies["full"]) orderedBlobs.push(replies["full"]);
    if (orderedBlobs.length === 0) return null;
    const audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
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
      await shareOrDownloadBlob(wavBlob, "voiceup-reply.wav", "My VoiceUP Reply");
      setDownloadDone(true);
    } catch {
      alert("Failed to combine audio files.");
    }
  };

  const handleWhatsAppShare = async () => {
    try {
      const wavBlob = await combineReplies();
      if (!wavBlob) { alert("No replies recorded yet."); return; }
      await shareOrDownloadBlob(wavBlob, "voiceup-reply.wav", "My VoiceUP Reply");
      setDownloadDone(true);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        alert("Could not share. Please use 'Combine & Download' instead.");
      }
    }
  };

  // ── Bottom combiner ───────────────────────────────────────────────────────
  const selectedTopics = topics.filter((t) => selectedSegmentIds.has(t.id));

  const handleCombinerShare = async (variant: "reactions-mix" | "response-only" | "combined") => {
    if (!audioUrl || selectedTopics.length === 0) return;
    // Toggle off if the same variant's preview is already open
    if (combinerPreview?.variant === variant) {
      setCombinerPreview(null);
      return;
    }
    setCombinerSharing(variant);
    const label =
      variant === "reactions-mix"
        ? "Reactions mixed into originals"
        : variant === "response-only"
        ? "My responses only"
        : "Full combined note";
    const variantSlug = variant === "reactions-mix" ? "reactions" : variant === "response-only" ? "responses" : "combined";
    setCombinerPreview({ variant, blob: null, filename: `voiceup-${variantSlug}-combined.wav`, label });
    try {
      const segmentBlobs: Blob[] = [];

      for (const topic of selectedTopics) {
        const start = topic.start_time ?? 0;
        const end = topic.end_time ?? null;
        const reactions = liveReactions[topic.id] ?? [];
        const response = replies[topic.id] ?? null;

        let segBlob: Blob;
        if (variant === "reactions-mix") {
          segBlob = await buildReactionsMix(audioUrl, start, end, reactions);
        } else if (variant === "response-only") {
          if (!response) continue;
          segBlob = response;
        } else {
          segBlob = await buildCombinedAudio(audioUrl, start, end, reactions, response);
        }
        segmentBlobs.push(segBlob);
      }

      // Also include the full reply blob for response-only or combined
      if (variant === "response-only" || variant === "combined") {
        if (replies["full"]) segmentBlobs.push(replies["full"]);
      }

      if (segmentBlobs.length === 0) {
        setCombinerPreview(null);
        alert("No audio to combine for the selected segments with this option.");
        return;
      }

      // Concatenate all segment blobs via AudioContext
      const audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const buffers = await Promise.all(
        segmentBlobs.map(async (b) => {
          const ab = await b.arrayBuffer();
          return audioContext.decodeAudioData(ab);
        })
      );
      const combined = createWavFile(buffers);
      await audioContext.close();

      setCombinerPreview({ variant, blob: combined, filename: `voiceup-${variantSlug}-combined.wav`, label });
    } catch {
      setCombinerPreview(null);
      alert("Failed to combine selected segments.");
    } finally {
      setCombinerSharing(null);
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
              ref={audioPlayerRef}
              url={audioUrl}
              segment={activeSegment}
              label={activeTopicTitle}
              onUserInteraction={handleUserInteraction}
              onPlaybackStopped={handlePlaybackStopped}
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
                          <>
                            {topics.map((topic) => (
                              <TopicCard
                                key={topic.id}
                                topic={topic}
                                onPlaySegment={(start, end) =>
                                  handlePlaySegment(start, end, topic.title, topic.id)
                                }
                                onSaveReply={handleSaveReply}
                                existingReply={replies[topic.id]}
                                activeRecordingId={activeRecordingId}
                                onRecordingStart={setActiveRecordingId}
                                onRecordingStop={() => setActiveRecordingId(null)}
                                liveReactEnabled={!!liveReactEnabled[topic.id]}
                                onToggleLiveReact={(enabled) => handleToggleLiveReact(topic.id, enabled)}
                                liveReactions={liveReactions[topic.id] ?? []}
                                isLiveReactSessionActive={
                                  isSessionActive && activeLiveReactTopicId === topic.id
                                }
                                isCapturingReaction={
                                  isCapturing && activeLiveReactTopicId === topic.id
                                }
                                onDeleteReaction={(reactionId) =>
                                  handleDeleteReaction(topic.id, reactionId)
                                }
                                micSensitivity={sensitivity}
                                onMicSensitivityChange={setSensitivity}
                                audioUrl={audioUrl}
                              />
                            ))}

                            {/* ── Bottom combiner ──────────────────────────── */}
                            {topics.length > 1 && (
                              <div className="mt-6 border rounded-xl overflow-hidden shadow-sm bg-card">
                                <div className="border-b px-4 py-3 bg-muted/20 flex items-center gap-2">
                                  <ListChecks className="w-4 h-4 text-muted-foreground" />
                                  <h3 className="font-semibold text-sm">Combine Selected Segments</h3>
                                </div>
                                <div className="p-4 space-y-4">
                                  <p className="text-xs text-muted-foreground">
                                    Select segments to combine, then choose how to share.
                                  </p>

                                  {/* Segment checkboxes */}
                                  <div className="space-y-2">
                                    {topics.map((topic) => {
                                      const hasContent =
                                        (liveReactions[topic.id]?.length ?? 0) > 0 ||
                                        !!replies[topic.id];
                                      return (
                                        <div
                                          key={topic.id}
                                          className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/50 bg-muted/10"
                                        >
                                          <Checkbox
                                            id={`combiner-check-${topic.id}`}
                                            checked={selectedSegmentIds.has(topic.id)}
                                            onCheckedChange={() => toggleSegmentSelection(topic.id)}
                                            data-testid={`checkbox-combiner-${topic.id}`}
                                          />
                                          <Label
                                            htmlFor={`combiner-check-${topic.id}`}
                                            className="text-sm flex-1 cursor-pointer"
                                          >
                                            {topic.title}
                                          </Label>
                                          {hasContent && (
                                            <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                              {[
                                                (liveReactions[topic.id]?.length ?? 0) > 0 && "reactions",
                                                replies[topic.id] && "reply",
                                              ]
                                                .filter(Boolean)
                                                .join(" + ")}
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>

                                  {selectedSegmentIds.size > 0 && (
                                    <div className="pt-3 border-t space-y-2">
                                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                        Share {selectedSegmentIds.size} segment{selectedSegmentIds.size > 1 ? "s" : ""} as
                                      </p>

                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="w-full justify-start text-xs h-9"
                                        onClick={() => handleCombinerShare("reactions-mix")}
                                        disabled={combinerSharing !== null}
                                        data-testid="button-combiner-reactions-mix"
                                      >
                                        {combinerSharing === "reactions-mix" ? (
                                          <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                                        ) : (
                                          <Layers className="w-3.5 h-3.5 mr-2 text-violet-500" />
                                        )}
                                        Reactions mixed into originals
                                      </Button>

                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="w-full justify-start text-xs h-9"
                                        onClick={() => handleCombinerShare("response-only")}
                                        disabled={combinerSharing !== null}
                                        data-testid="button-combiner-response-only"
                                      >
                                        {combinerSharing === "response-only" ? (
                                          <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                                        ) : (
                                          <MessageSquare className="w-3.5 h-3.5 mr-2 text-blue-500" />
                                        )}
                                        My responses only
                                      </Button>

                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="w-full justify-start text-xs h-9"
                                        onClick={() => handleCombinerShare("combined")}
                                        disabled={combinerSharing !== null}
                                        data-testid="button-combiner-combined"
                                      >
                                        {combinerSharing === "combined" ? (
                                          <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                                        ) : (
                                          <Combine className="w-3.5 h-3.5 mr-2 text-emerald-500" />
                                        )}
                                        Full combined note
                                      </Button>

                                      {combinerPreview && (
                                        <SharePreview
                                          label={combinerPreview.label}
                                          blob={combinerPreview.blob}
                                          filename={combinerPreview.filename}
                                          shareTitle="My VoiceUP Combined Note"
                                          onClose={() => setCombinerPreview(null)}
                                          testId={`combiner-${combinerPreview.variant}`}
                                        />
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </>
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
                                isPlaying ? "bg-primary/5 border-primary/30" : "bg-muted/30 border-border/50"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => toggleReply(id)}
                                  className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                                    isPlaying ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-primary/10"
                                  }`}
                                  data-testid={`button-play-reply-${id}`}
                                >
                                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                                </button>
                                <span className="text-sm font-medium flex-1 min-w-0 truncate">{title}</span>
                                {isPlaying && (
                                  <div className="flex gap-0.5 items-end h-4 flex-shrink-0">
                                    {[1, 2, 3].map((i) => (
                                      <div
                                        key={i}
                                        className="w-1 bg-primary rounded-full animate-pulse"
                                        style={{ height: `${[60, 100, 75][i - 1]}%`, animationDelay: `${i * 0.15}s` }}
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

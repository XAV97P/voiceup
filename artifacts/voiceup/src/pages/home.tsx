import { useState } from "react";
import { AudioUpload } from "@/components/audio-upload";
import { AudioPlayer } from "@/components/audio-player";
import { TopicCard } from "@/components/topic-card";
import { ReplyRecorder } from "@/components/reply-recorder";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSegmentTopics } from "@workspace/api-client-react";
import { Topic } from "@workspace/api-client-react/src/generated/api.schemas";
import { Loader2, Download, Share2, FileAudio } from "lucide-react";
import { createWavFile } from "@/lib/audio-utils";

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  
  const [isSegmenting, setIsSegmenting] = useState(false);
  const [topics, setTopics] = useState<Topic[]>([]);
  
  const [playbackTime, setPlaybackTime] = useState<number | null>(null);
  
  const [replies, setReplies] = useState<Record<string, Blob>>({});
  
  const segmentTopicsMutation = useSegmentTopics();

  const handleUpload = async (uploadedFile: File) => {
    setFile(uploadedFile);
    setAudioUrl(URL.createObjectURL(uploadedFile));
    
    // Simulate transcription (no real endpoint in this mockup)
    // Real implementation would call /api/voiceup/transcribe
    setIsTranscribing(true);
    
    try {
      const formData = new FormData();
      formData.append('audio', uploadedFile);
      
      const response = await fetch('/api/voiceup/transcribe', {
        method: 'POST',
        body: formData
      });
      
      let data;
      if (response.ok) {
        data = await response.json();
      } else {
        // Fallback for mockup
        await new Promise(r => setTimeout(r, 2000));
        data = {
          transcript: "Hey, I wanted to talk about the project timeline. I think we need to push the deadline by two weeks because the backend API isn't ready. Also, about the marketing budget, we should probably increase it for the Q3 campaign to capture more leads. Let me know what you think.",
          duration: 30
        };
      }
      
      setTranscript(data.transcript);
      setIsTranscribing(false);
      
      // Auto segment
      setIsSegmenting(true);
      
      segmentTopicsMutation.mutate(
        { data: { transcript: data.transcript, duration: data.duration } },
        {
          onSuccess: (res) => {
            setTopics(res.topics);
            setIsSegmenting(false);
          },
          onError: () => {
            // Fallback for mockup
            setTimeout(() => {
              setTopics([
                { id: "1", title: "Project Timeline", summary: "Proposal to delay deadline by 2 weeks due to backend API.", start_time: 0, end_time: 10, transcript_segment: "Hey, I wanted to talk about the project timeline. I think we need to push the deadline by two weeks because the backend API isn't ready.", index: 0 },
                { id: "2", title: "Marketing Budget", summary: "Suggestion to increase Q3 campaign budget.", start_time: 10, end_time: 20, transcript_segment: "Also, about the marketing budget, we should probably increase it for the Q3 campaign to capture more leads.", index: 1 }
              ]);
              setIsSegmenting(false);
            }, 1500);
          }
        }
      );
      
    } catch (err) {
      console.error(err);
      setIsTranscribing(false);
      setIsSegmenting(false);
    }
  };

  const handleSaveReply = (id: string, blob: Blob) => {
    setReplies(prev => ({ ...prev, [id]: blob }));
  };

  const handleCombineAndDownload = async () => {
    // Sort replies by topic index if possible, otherwise just use values
    const orderedBlobs: Blob[] = [];
    
    // Add topic replies in order
    topics.forEach(t => {
      if (replies[t.id]) orderedBlobs.push(replies[t.id]);
    });
    
    // Add full reply if it exists
    if (replies['full']) orderedBlobs.push(replies['full']);
    
    if (orderedBlobs.length === 0) return;
    
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const buffers = await Promise.all(
        orderedBlobs.map(async blob => {
          const arrayBuffer = await blob.arrayBuffer();
          return await audioContext.decodeAudioData(arrayBuffer);
        })
      );
      
      const wavBlob = createWavFile(buffers);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'voiceup-reply.wav';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to combine audio", err);
      alert("Failed to combine audio files.");
    }
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent("I've recorded a voice reply for you. Check it out on VoiceUP!");
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-20">
      <header className="border-b bg-card">
        <div className="container max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-primary text-primary-foreground p-1.5 rounded-lg">
              <FileAudio className="w-5 h-5" />
            </div>
            <h1 className="font-bold text-xl tracking-tight">VoiceUP</h1>
          </div>
        </div>
      </header>

      <main className="container max-w-4xl mx-auto px-4 py-8">
        {!audioUrl ? (
          <div className="max-w-xl mx-auto mt-12">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold mb-3 tracking-tight">Structured Voice Replies</h2>
              <p className="text-lg text-muted-foreground">Upload a voice note. We'll transcribe it, break it into topics, and let you reply point by point.</p>
            </div>
            <AudioUpload onUpload={handleUpload} />
          </div>
        ) : (
          <div className="grid md:grid-cols-12 gap-8">
            <div className="md:col-span-7 space-y-6">
              <section className="space-y-4">
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Original Message</h2>
                <AudioPlayer url={audioUrl} externalTime={playbackTime} />
              </section>

              {isTranscribing || isSegmenting ? (
                <div className="flex flex-col items-center justify-center py-20 border rounded-xl bg-card border-dashed">
                  <Loader2 className="w-10 h-10 animate-spin text-primary mb-4" />
                  <h3 className="text-lg font-medium">{isTranscribing ? "Transcribing audio..." : "Analysing topics..."}</h3>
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
                          topics.map(topic => (
                            <TopicCard 
                              key={topic.id} 
                              topic={topic} 
                              onPlaySegment={setPlaybackTime}
                              onSaveReply={handleSaveReply}
                              existingReply={replies[topic.id]}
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
                          <ReplyRecorder id="full" onSave={handleSaveReply} existingBlob={replies['full']} />
                        </div>
                      </TabsContent>
                    </div>
                  </Tabs>
                </section>
              )}
            </div>

            <div className="md:col-span-5">
              <div className="sticky top-6">
                <section className="bg-card border rounded-xl p-5 shadow-sm">
                  <h2 className="font-semibold text-lg mb-4 flex items-center justify-between">
                    <span>Your Replies</span>
                    <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-full text-xs font-bold">
                      {Object.keys(replies).length}
                    </span>
                  </h2>
                  
                  {Object.keys(replies).length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground border-2 border-dashed rounded-lg bg-muted/10">
                      Record replies to see them here
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <div className="space-y-3">
                        {Object.entries(replies).map(([id, blob]) => {
                          const topic = topics.find(t => t.id === id);
                          const title = id === 'full' ? 'Full Reply' : topic?.title || 'Reply';
                          return (
                            <div key={id} className="bg-muted/30 p-3 rounded-lg border flex items-center justify-between">
                              <span className="text-sm font-medium truncate pr-2">{title}</span>
                              <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => {
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = `reply-${id}.webm`;
                                a.click();
                              }} data-testid={`button-download-${id}`}>
                                <Download className="w-3 h-3 mr-1" /> Save
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                      
                      <div className="pt-4 border-t space-y-3">
                        <Button className="w-full" size="lg" onClick={handleCombineAndDownload} data-testid="button-combine-download">
                          <Download className="w-4 h-4 mr-2" /> Combine & Download All
                        </Button>
                        <Button variant="outline" className="w-full" onClick={handleWhatsAppShare} data-testid="button-share-whatsapp">
                          <Share2 className="w-4 h-4 mr-2" /> Share on WhatsApp
                        </Button>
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

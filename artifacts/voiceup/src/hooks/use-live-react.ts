import { useState, useRef, useCallback, useEffect } from 'react';

export type MicSensitivity = 'low' | 'medium' | 'high';

/**
 * RMS thresholds per sensitivity level. Higher sensitivity = lower threshold
 * (softer speech triggers capture); lower sensitivity = higher threshold
 * (better for noisy rooms). 'medium' matches the original fixed threshold.
 */
export const VAD_THRESHOLDS: Record<MicSensitivity, number> = {
  low: 0.03,
  medium: 0.012,
  high: 0.005,
};

const SENSITIVITY_STORAGE_KEY = 'voiceup-mic-sensitivity';

function loadStoredSensitivity(): MicSensitivity {
  try {
    const v = localStorage.getItem(SENSITIVITY_STORAGE_KEY);
    if (v === 'low' || v === 'medium' || v === 'high') return v;
  } catch {
    // localStorage unavailable — fall through to default
  }
  return 'medium';
}

const PRE_SPEECH_MS = 100;
const SILENCE_MS = 700;
const POLL_MS = 50;

export interface LiveReaction {
  id: string;
  blob: Blob;
  /** Seconds into the ORIGINAL audio where the listener started speaking */
  playbackPosition: number;
}

type VadState = 'idle' | 'pre-speech' | 'capturing' | 'silence-wait';

interface UseLiveReactOptions {
  onPausePlayback: () => void;
  onResumePlayback: () => void;
  getCurrentPlaybackTime: () => number;
  onReactionCaptured: (reaction: LiveReaction) => void;
}

export function useLiveReact({
  onPausePlayback,
  onResumePlayback,
  getCurrentPlaybackTime,
  onReactionCaptured,
}: UseLiveReactOptions) {
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [sensitivity, setSensitivityState] = useState<MicSensitivity>(loadStoredSensitivity);
  const thresholdRef = useRef<number>(VAD_THRESHOLDS[loadStoredSensitivity()]);

  const setSensitivity = useCallback((level: MicSensitivity) => {
    setSensitivityState(level);
    thresholdRef.current = VAD_THRESHOLDS[level];
    try {
      localStorage.setItem(SENSITIVITY_STORAGE_KEY, level);
    } catch {
      // localStorage unavailable — setting just won't persist
    }
  }, []);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const pollRef = useRef<number | null>(null);
  const vadStateRef = useRef<VadState>('idle');
  const preSpeechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const capturePositionRef = useRef<number>(0);
  const mimeTypeRef = useRef<string>('audio/webm');

  // Stable refs so closures always see latest callbacks
  const onPauseRef = useRef(onPausePlayback);
  const onResumeRef = useRef(onResumePlayback);
  const getTimeRef = useRef(getCurrentPlaybackTime);
  const onCapturedRef = useRef(onReactionCaptured);
  useEffect(() => { onPauseRef.current = onPausePlayback; }, [onPausePlayback]);
  useEffect(() => { onResumeRef.current = onResumePlayback; }, [onResumePlayback]);
  useEffect(() => { getTimeRef.current = getCurrentPlaybackTime; }, [getCurrentPlaybackTime]);
  useEffect(() => { onCapturedRef.current = onReactionCaptured; }, [onReactionCaptured]);

  const stopRecordingChunk = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      // If no active recorder, just resume playback and reset
      vadStateRef.current = 'idle';
      setIsCapturing(false);
      onResumeRef.current();
      return;
    }
    recorder.stop();
    // onstop will finalise the reaction and resume playback
  }, []);

  const startRecordingChunk = useCallback(() => {
    if (!streamRef.current) return;
    const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const mimeType = mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    mimeTypeRef.current = mimeType || 'audio/webm';

    const recorder = mimeType
      ? new MediaRecorder(streamRef.current, { mimeType })
      : new MediaRecorder(streamRef.current);

    chunksRef.current = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeTypeRef.current });
      chunksRef.current = [];
      if (blob.size > 0) {
        const reaction: LiveReaction = {
          id: `reaction-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          blob,
          playbackPosition: capturePositionRef.current,
        };
        onCapturedRef.current(reaction);
      }
      setIsCapturing(false);
      vadStateRef.current = 'idle';
      onResumeRef.current();
    };

    mediaRecorderRef.current = recorder;
    recorder.start(100);
    capturePositionRef.current = getTimeRef.current();
    onPauseRef.current();
    setIsCapturing(true);
  }, []);

  const stopPoll = useCallback(() => {
    if (pollRef.current !== null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (preSpeechTimerRef.current) {
      clearTimeout(preSpeechTimerRef.current);
      preSpeechTimerRef.current = null;
    }
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const startPoll = useCallback(() => {
    if (pollRef.current !== null) return;
    const analyser = analyserRef.current;
    if (!analyser) return;

    const dataArray = new Float32Array(analyser.fftSize);

    pollRef.current = window.setInterval(() => {
      if (!analyserRef.current) return;
      analyserRef.current.getFloatTimeDomainData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) sum += dataArray[i] * dataArray[i];
      const rms = Math.sqrt(sum / dataArray.length);

      const state = vadStateRef.current;

      if (rms > thresholdRef.current) {
        // Speech energy detected
        if (state === 'idle') {
          vadStateRef.current = 'pre-speech';
          preSpeechTimerRef.current = setTimeout(() => {
            if (vadStateRef.current === 'pre-speech') {
              vadStateRef.current = 'capturing';
              startRecordingChunk();
            }
          }, PRE_SPEECH_MS);
        } else if (state === 'silence-wait') {
          // Speech resumed before silence timer fired — cancel it
          if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
          }
          vadStateRef.current = 'capturing';
        }
      } else {
        // Silence
        if (state === 'pre-speech') {
          if (preSpeechTimerRef.current) {
            clearTimeout(preSpeechTimerRef.current);
            preSpeechTimerRef.current = null;
          }
          vadStateRef.current = 'idle';
        } else if (state === 'capturing') {
          vadStateRef.current = 'silence-wait';
          silenceTimerRef.current = setTimeout(() => {
            if (vadStateRef.current === 'silence-wait') {
              stopRecordingChunk();
            }
          }, SILENCE_MS);
        }
      }
    }, POLL_MS);
  }, [startRecordingChunk, stopRecordingChunk]);

  const startSession = useCallback(async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audioCtxRef.current = audioCtx;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      analyserRef.current = analyser;

      vadStateRef.current = 'idle';
      setIsSessionActive(true);
      startPoll();
      return true;
    } catch (err) {
      console.error('Failed to start live react session', err);
      return false;
    }
  }, [startPoll]);

  const stopSession = useCallback(() => {
    stopPoll();

    // Stop any ongoing recording
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      // Suppress onstop side-effects for forced stop
      recorder.onstop = null;
      recorder.stop();
    }
    mediaRecorderRef.current = null;

    // Stop mic stream
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;

    // Close audio context
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;

    vadStateRef.current = 'idle';
    setIsSessionActive(false);
    setIsCapturing(false);
  }, [stopPoll]);

  // Cleanup on unmount
  useEffect(() => () => { stopSession(); }, [stopSession]);

  return { isSessionActive, isCapturing, startSession, stopSession, sensitivity, setSensitivity };
}

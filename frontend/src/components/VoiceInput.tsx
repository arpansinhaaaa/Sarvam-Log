import { useEffect, useRef, useState } from "react";

import { ApiError, transcribeAudio } from "../services/api";

const MAX_SECONDS = 30;
const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

type VoiceStatus = "idle" | "requesting" | "recording" | "transcribing";

interface VoiceInputProps {
  /** Called with the transcript when transcription succeeds. */
  onTranscript: (text: string) => void;
  /** Called with a user-facing error message, or null when cleared. */
  onError?: (message: string | null) => void;
  /** Disable the control (e.g. while an answer is loading). */
  disabled?: boolean;
  /** Optional language hint; defaults to automatic detection. */
  languageCode?: string;
}

function isSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined"
  );
}

function pickMimeType(): string {
  if (typeof window.MediaRecorder?.isTypeSupported !== "function") return "";
  for (const candidate of MIME_CANDIDATES) {
    if (window.MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function describeMicError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Microphone access was denied. Allow microphone access in your browser and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was found on this device.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The microphone is in use by another application.";
  }
  return "Could not start recording. Please try again.";
}

function MicIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="notepad-voice-icon"
    >
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0" />
      <path d="M12 17v4" />
      <path d="M8 21h8" />
    </svg>
  );
}

/**
 * Voice question input for the Notepad composer. Records a short clip with
 * MediaRecorder, sends it to the backend for Sarvam speech-to-text, and hands
 * the transcript back for review. Audio is never stored by Sarvam Log.
 */
export function VoiceInput({
  onTranscript,
  onError,
  disabled = false,
  languageCode = "unknown",
}: VoiceInputProps) {
  const [supported] = useState(isSupported);
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [elapsed, setElapsed] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const startingRef = useRef(false);

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function releaseMic() {
    clearTimer();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    return () => {
      clearTimer();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  async function finishRecording() {
    releaseMic();
    const recorder = recorderRef.current;
    const mimeType = recorder?.mimeType || "audio/webm";
    const chunks = chunksRef.current;
    chunksRef.current = [];
    recorderRef.current = null;

    const totalSize = chunks.reduce((sum, chunk) => sum + chunk.size, 0);
    if (totalSize === 0) {
      setStatus("idle");
      onError?.("No audio was recorded. Please try again.");
      return;
    }

    setStatus("transcribing");
    try {
      const blob = new Blob(chunks, { type: mimeType });
      const result = await transcribeAudio(blob, languageCode);
      const transcript = result.transcript.trim();
      if (!transcript) {
        setStatus("idle");
        onError?.("No speech was detected. Please try again.");
        return;
      }
      onError?.(null);
      onTranscript(transcript);
      setStatus("idle");
    } catch (error) {
      setStatus("idle");
      onError?.(
        error instanceof ApiError ? error.message : "Transcription failed. Please try again.",
      );
    }
  }

  function stopRecording() {
    clearTimer();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
  }

  async function startRecording() {
    if (status === "recording") {
      stopRecording();
      return;
    }
    if (disabled || status === "requesting" || status === "transcribing") return;
    if (startingRef.current) return;

    startingRef.current = true;
    onError?.(null);
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new window.MediaRecorder(stream, { mimeType })
        : new window.MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        void finishRecording();
      };
      recorder.onerror = () => {
        releaseMic();
        setStatus("idle");
        onError?.("Recording failed. Please try again.");
      };
      recorder.start();
      startedAtRef.current = Date.now();
      setElapsed(0);
      setStatus("recording");
      timerRef.current = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(seconds);
        if (seconds >= MAX_SECONDS) stopRecording();
      }, 250);
    } catch (error) {
      releaseMic();
      setStatus("idle");
      onError?.(describeMicError(error));
    } finally {
      startingRef.current = false;
    }
  }

  if (!supported) return null;

  const recording = status === "recording";
  const transcribing = status === "transcribing";
  const requesting = status === "requesting";
  const busy = requesting || transcribing || (disabled && !recording);

  const label = recording
    ? "Stop"
    : transcribing
      ? "Transcribing…"
      : requesting
        ? "Starting…"
        : "Voice";

  return (
    <button
      type="button"
      onClick={() => void startRecording()}
      disabled={busy}
      aria-label={
        recording
          ? "Stop recording"
          : transcribing
            ? "Transcribing voice question"
            : "Ask by voice"
      }
      aria-pressed={recording}
      className={`notepad-btn notepad-voice-btn${recording ? " notepad-voice-recording" : ""}`}
    >
      {transcribing ? <span className="notepad-spinner" aria-hidden="true" /> : <MicIcon />}
      <span>{label}</span>
      {recording ? (
        <>
          <span className="notepad-rec-dot" aria-hidden="true" />
          <span className="notepad-voice-time">{formatElapsed(elapsed)}</span>
        </>
      ) : null}
    </button>
  );
}

import { useEffect, useRef, useState } from "react";

import { ApiError, generateSpeech } from "../services/api";

const SPEEDS = [1, 1.25, 1.5, 2] as const;

type ListenStatus = "idle" | "loading" | "ready" | "error";

interface ListenControlProps {
  /** Raw answer text (Markdown); the backend cleans it for speech. */
  text: string;
  /** Answer language code, e.g. "en-IN". */
  languageCode: string;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

function PlayIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 4.5v15l12-7.5-12-7.5Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="5" y="5" width="14" height="14" rx="1" />
    </svg>
  );
}

/**
 * Listen to an answer with Sarvam text-to-speech. Audio is generated only
 * when the user presses Listen, reused for the current answer, and released
 * when the answer changes or the component unmounts.
 */
export function ListenControl({ text, languageCode }: ListenControlProps) {
  const [status, setStatus] = useState<ListenStatus>("idle");
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const cacheRef = useRef<{ key: string; url: string } | null>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  function stopAndRelease() {
    const audio = audioRef.current;
    if (audio) {
      audio.onloadedmetadata = null;
      audio.ontimeupdate = null;
      audio.onended = null;
      audio.onerror = null;
      audio.onplay = null;
      audio.onpause = null;
      audio.pause();
      audioRef.current = null;
    }
    if (urlRef.current) {
      if (typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    cacheRef.current = null;
  }

  useEffect(() => {
    stopAndRelease();
    setStatus("idle");
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setError(null);
    return () => stopAndRelease();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs only
  }, [text, languageCode]);

  async function loadAudio(): Promise<HTMLAudioElement | null> {
    const key = `${languageCode}:${text}`;
    if (cacheRef.current?.key === key && audioRef.current) {
      return audioRef.current;
    }
    setStatus("loading");
    setError(null);
    try {
      const result = await generateSpeech(text, languageCode);
      const blob = base64ToBlob(result.audio_base64, result.mime_type || "audio/wav");
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const audio = new window.Audio(url);
      audio.playbackRate = speedRef.current;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration);
      };
      audio.ontimeupdate = () => setCurrentTime(audio.currentTime);
      audio.onended = () => {
        setPlaying(false);
        setCurrentTime(0);
      };
      audio.onerror = () => {
        setPlaying(false);
        setStatus("error");
        setError("Playback failed. Please try again.");
      };
      audio.onplay = () => setPlaying(true);
      audio.onpause = () => setPlaying(false);
      audioRef.current = audio;
      cacheRef.current = { key, url };
      setStatus("ready");
      return audio;
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof ApiError ? err.message : "Could not generate audio. Please try again.",
      );
      return null;
    }
  }

  async function handlePlayPause() {
    if (status === "loading") return;
    const existing = audioRef.current;
    if (existing) {
      if (existing.paused) {
        try {
          await existing.play();
        } catch {
          setStatus("error");
          setError("Playback could not start. Please try again.");
        }
      } else {
        existing.pause();
      }
      return;
    }
    const audio = await loadAudio();
    if (!audio) return;
    try {
      await audio.play();
    } catch {
      setStatus("error");
      setError("Playback could not start. Please try again.");
    }
  }

  function handleStop() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setCurrentTime(0);
    setPlaying(false);
  }

  function handleSpeed(value: number) {
    setSpeed(value);
    speedRef.current = value;
    if (audioRef.current) audioRef.current.playbackRate = value;
  }

  function handleSeek(value: number) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setCurrentTime(value);
  }

  const hasAudio = audioRef.current !== null;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <button
        type="button"
        onClick={() => void handlePlayPause()}
        disabled={status === "loading"}
        aria-label={playing ? "Pause answer audio" : "Listen to answer"}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status === "loading" ? (
          <span
            className="h-3 w-3 animate-spin rounded-full border-2 border-line border-t-ink"
            aria-hidden="true"
          />
        ) : playing ? (
          <PauseIcon />
        ) : (
          <PlayIcon />
        )}
        <span>{status === "loading" ? "Generating audio…" : playing ? "Pause" : "Listen"}</span>
      </button>

      {hasAudio ? (
        <>
          <button
            type="button"
            onClick={handleStop}
            aria-label="Stop answer audio"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-xs font-medium text-muted transition-colors duration-150 ease-smooth hover:border-line-strong hover:text-ink"
          >
            <StopIcon />
            <span>Stop</span>
          </button>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={(event) => handleSeek(Number(event.target.value))}
            aria-label="Audio progress"
            className="h-1 w-28 accent-accent sm:w-40"
          />
          <span className="font-mono text-[0.6875rem] tabular-nums text-faint">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </>
      ) : null}

      <div role="group" aria-label="Playback speed" className="flex items-center gap-0.5">
        {SPEEDS.map((value) => {
          const active = speed === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => handleSpeed(value)}
              className={`rounded px-1.5 py-0.5 font-mono text-[0.6875rem] transition-colors duration-150 ease-smooth ${
                active ? "bg-surface-2 font-semibold text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {value}x
            </button>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="w-full text-xs text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}

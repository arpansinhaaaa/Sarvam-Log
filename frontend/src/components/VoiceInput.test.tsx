import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { VoiceInput } from "./VoiceInput";

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  const status = init?.status ?? 200;
  return {
    ok: status < 400,
    status,
    headers: { get: () => null },
    json: async () => body,
  } as unknown as Response;
}

const stopTrack = vi.fn();

class FakeMediaRecorder {
  static isTypeSupported = vi.fn(() => true);
  state = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "audio/webm";
  }

  start() {
    this.state = "recording";
  }

  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio-bytes"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

function stubRecorder() {
  const getUserMedia = vi.fn().mockResolvedValue({
    getTracks: () => [{ stop: stopTrack }],
  });
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia },
    configurable: true,
  });
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  return getUserMedia;
}

beforeEach(() => {
  stopTrack.mockClear();
  FakeMediaRecorder.isTypeSupported.mockClear();
});

afterEach(() => {
  Object.defineProperty(navigator, "mediaDevices", {
    value: undefined,
    configurable: true,
  });
});

it("renders the Voice button when recording is supported", () => {
  stubRecorder();
  render(<VoiceInput onTranscript={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Ask by voice" })).toBeInTheDocument();
});

it("records, transcribes and passes the transcript", async () => {
  stubRecorder();
  const fetchMock = vi.fn().mockResolvedValue(
    jsonResponse({ transcript: "What is Sarvam 105B?", language_code: "en-IN" }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const onTranscript = vi.fn();

  render(<VoiceInput onTranscript={onTranscript} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask by voice" }));

  const stopButton = await screen.findByRole("button", { name: "Stop recording" });
  expect(stopButton).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(stopButton);

  await waitFor(() => expect(onTranscript).toHaveBeenCalledWith("What is Sarvam 105B?"));
  expect(stopTrack).toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("/api/transcribe");
  expect(init.method).toBe("POST");
  expect(init.body).toBeInstanceOf(FormData);
});

it("reports microphone permission denial", async () => {
  const getUserMedia = vi.fn().mockRejectedValue(
    Object.assign(new Error("denied"), { name: "NotAllowedError" }),
  );
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia },
    configurable: true,
  });
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  const onError = vi.fn();

  render(<VoiceInput onTranscript={vi.fn()} onError={onError} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask by voice" }));

  await waitFor(() =>
    expect(onError).toHaveBeenCalledWith(
      "Microphone access was denied. Allow microphone access in your browser and try again.",
    ),
  );
});

it("reports an empty transcript", async () => {
  stubRecorder();
  const fetchMock = vi
    .fn()
    .mockResolvedValue(jsonResponse({ transcript: "", language_code: "unknown" }));
  vi.stubGlobal("fetch", fetchMock);
  const onError = vi.fn();

  render(<VoiceInput onTranscript={vi.fn()} onError={onError} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask by voice" }));
  const stopButton = await screen.findByRole("button", { name: "Stop recording" });
  fireEvent.click(stopButton);

  await waitFor(() =>
    expect(onError).toHaveBeenCalledWith("No speech was detected. Please try again."),
  );
});

it("shows the backend error when transcription fails", async () => {
  stubRecorder();
  const fetchMock = vi.fn().mockResolvedValue(
    jsonResponse(
      { error: { code: "provider_not_configured", message: "Speech-to-text is unavailable." } },
      { status: 503 },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  const onError = vi.fn();

  render(<VoiceInput onTranscript={vi.fn()} onError={onError} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask by voice" }));
  const stopButton = await screen.findByRole("button", { name: "Stop recording" });
  fireEvent.click(stopButton);

  await waitFor(() => expect(onError).toHaveBeenCalledWith("Speech-to-text is unavailable."));
});

it("hides the button when recording is unsupported", () => {
  vi.stubGlobal("MediaRecorder", undefined);
  render(<VoiceInput onTranscript={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Ask by voice" })).not.toBeInTheDocument();
});

it("auto-stops at 30 seconds", async () => {
  vi.useFakeTimers();
  stubRecorder();
  const fetchMock = vi
    .fn()
    .mockResolvedValue(jsonResponse({ transcript: "hello", language_code: "en-IN" }));
  vi.stubGlobal("fetch", fetchMock);
  const onTranscript = vi.fn();

  render(<VoiceInput onTranscript={onTranscript} />);
  fireEvent.click(screen.getByRole("button", { name: "Ask by voice" }));
  await act(async () => {
    await Promise.resolve();
  });
  expect(screen.getByRole("button", { name: "Stop recording" })).toBeInTheDocument();

  await act(async () => {
    vi.advanceTimersByTime(30_000);
  });
  vi.useRealTimers();

  await waitFor(() => expect(onTranscript).toHaveBeenCalledWith("hello"));
});

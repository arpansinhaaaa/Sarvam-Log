import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ListenControl } from "./ListenControl";

class FakeAudio {
  static instances: FakeAudio[] = [];
  src: string;
  paused = true;
  playbackRate = 1;
  currentTime = 0;
  duration = 12;
  onloadedmetadata: (() => void) | null = null;
  ontimeupdate: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onplay: (() => void) | null = null;
  onpause: (() => void) | null = null;
  play = vi.fn(async () => {
    this.paused = false;
    this.onplay?.();
  });
  pause = vi.fn(() => {
    this.paused = true;
    this.onpause?.();
  });

  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: { get: () => null },
    json: async () => body,
  } as unknown as Response;
}

function blobResponse(blob: Blob, status = 200): Response {
  return {
    ok: status < 400,
    status,
    headers: { get: () => null },
    blob: async () => blob,
    json: async () => ({}),
  } as unknown as Response;
}

let createObjectURL: ReturnType<typeof vi.fn>;
let revokeObjectURL: ReturnType<typeof vi.fn>;

beforeEach(() => {
  FakeAudio.instances = [];
  vi.stubGlobal("Audio", FakeAudio);
  createObjectURL = vi.fn(() => "blob:mock-audio");
  revokeObjectURL = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  // @ts-expect-error -- jsdom does not define these by default
  delete URL.createObjectURL;
  // @ts-expect-error -- jsdom does not define these by default
  delete URL.revokeObjectURL;
});

function stubTts(fetchMock: ReturnType<typeof vi.fn>) {
  fetchMock.mockImplementation(async (input: string) => {
    if (input === "/api/tts") {
      return blobResponse(new Blob(["RIFF"], { type: "audio/wav" }));
    }
    return jsonResponse({});
  });
}

describe("ListenControl", () => {
  it("does not request or play audio until the user clicks Listen", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<ListenControl text="Sarvam 105B is a model." languageCode="en-IN" />);

    expect(screen.getByRole("button", { name: "Listen to answer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1x" })).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(FakeAudio.instances).toHaveLength(0);
  });

  it("requests Sarvam TTS with the answer text and language, then plays", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    render(<ListenControl text="Sarvam 105B is a model." languageCode="hi-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));

    await waitFor(() => expect(FakeAudio.instances).toHaveLength(1));
    const audio = FakeAudio.instances[0];
    await waitFor(() => expect(audio.play).toHaveBeenCalled());

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tts");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      text: "Sarvam 105B is a model.",
      language_code: "hi-IN",
    });
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));

    expect(await screen.findByRole("button", { name: "Pause answer audio" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop answer audio" })).toBeInTheDocument();
    expect(screen.getByLabelText("Audio progress")).toBeInTheDocument();
  });

  it("pauses, resumes and stops playback", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    const pauseButton = await screen.findByRole("button", { name: "Pause answer audio" });
    const audio = FakeAudio.instances[0];

    fireEvent.click(pauseButton);
    expect(audio.pause).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Listen to answer" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await waitFor(() => expect(audio.play).toHaveBeenCalledTimes(2));

    audio.currentTime = 4;
    act(() => {
      audio.onloadedmetadata?.();
    });
    fireEvent.click(screen.getByRole("button", { name: "Stop answer audio" }));
    expect(audio.currentTime).toBe(0);
    expect(screen.getByText("0:00 / 0:12")).toBeInTheDocument();
  });

  it("updates elapsed time and seeks from the progress control", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await screen.findByRole("button", { name: "Pause answer audio" });
    const audio = FakeAudio.instances[0];

    act(() => {
      audio.duration = 12;
      audio.onloadedmetadata?.();
      audio.currentTime = 5;
      audio.ontimeupdate?.();
    });
    expect(screen.getByText("0:05 / 0:12")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Audio progress"), { target: { value: "8" } });
    expect(audio.currentTime).toBe(8);
    expect(screen.getByText("0:08 / 0:12")).toBeInTheDocument();
  });

  it("applies playback speed without requesting new audio", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await screen.findByRole("button", { name: "Pause answer audio" });
    const audio = FakeAudio.instances[0];

    fireEvent.click(screen.getByRole("button", { name: "1.5x" }));
    expect(audio.playbackRate).toBe(1.5);
    expect(screen.getByRole("button", { name: "1.5x" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "1x" })).toHaveAttribute("aria-pressed", "false");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reuses generated audio when replaying the same answer", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await screen.findByRole("button", { name: "Pause answer audio" });
    fireEvent.click(screen.getByRole("button", { name: "Pause answer audio" }));
    await screen.findByRole("button", { name: "Listen to answer" });

    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await waitFor(() => expect(FakeAudio.instances[0].play).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(FakeAudio.instances).toHaveLength(1);
  });

  it("shows the backend error message when TTS fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        { error: { code: "provider_not_configured", message: "Text-to-speech is not configured." } },
        503,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Text-to-speech is not configured.");
    expect(screen.getByRole("button", { name: "Listen to answer" })).toBeEnabled();
  });

  it("reports playback errors without crashing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await screen.findByRole("button", { name: "Pause answer audio" });

    act(() => {
      FakeAudio.instances[0].onerror?.();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Playback failed. Please try again.");
  });

  it("stops and releases audio when unmounted", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    const { unmount } = render(<ListenControl text="Answer text" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await screen.findByRole("button", { name: "Pause answer audio" });
    const audio = FakeAudio.instances[0];

    unmount();
    expect(audio.pause).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-audio");
  });

  it("stops and releases audio when the answer changes", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    stubTts(fetchMock);

    const { rerender } = render(<ListenControl text="First answer" languageCode="en-IN" />);
    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await screen.findByRole("button", { name: "Pause answer audio" });
    const audio = FakeAudio.instances[0];

    rerender(<ListenControl text="Second answer" languageCode="en-IN" />);
    expect(audio.pause).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-audio");
    expect(screen.getByRole("button", { name: "Listen to answer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop answer audio" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Listen to answer" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).text).toBe("Second answer");
  });
});

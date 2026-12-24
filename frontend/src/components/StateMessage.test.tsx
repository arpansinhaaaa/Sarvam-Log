import { afterEach, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

import { LoadingSteps } from "./StateMessage";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows the first loading stage immediately", () => {
  render(<LoadingSteps />);

  expect(screen.getByText("checking the knowledge base…")).toBeInTheDocument();
});

it("rotates to the next stage on the interval and loops", () => {
  vi.useFakeTimers();
  render(<LoadingSteps />);

  act(() => {
    vi.advanceTimersByTime(1500);
  });
  expect(screen.getByText("reading the indexed sources…")).toBeInTheDocument();

  act(() => {
    vi.advanceTimersByTime(3000);
  });
  expect(screen.getByText("checking the citations…")).toBeInTheDocument();

  // Loops back to the first stage once all stages have been shown.
  act(() => {
    vi.advanceTimersByTime(1500);
  });
  expect(screen.getByText("checking the knowledge base…")).toBeInTheDocument();
});

it("announces once for screen readers, not on every rotation", () => {
  vi.useFakeTimers();
  const { container } = render(<LoadingSteps />);

  const announcement = screen.getByText("Searching the indexed knowledge base…");
  expect(announcement).toBeInTheDocument();
  expect(announcement.className).toContain("sr-only");

  act(() => {
    vi.advanceTimersByTime(1500);
  });
  expect(screen.getByText("reading the indexed sources…")).toBeInTheDocument();
  // The rotations are decorative: still exactly one announcement line.
  expect(container.querySelectorAll(".sr-only")).toHaveLength(1);
});

it("stays on the first stage for users who prefer reduced motion", () => {
  vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
  vi.useFakeTimers();
  render(<LoadingSteps />);

  act(() => {
    vi.advanceTimersByTime(6000);
  });
  expect(screen.getByText("checking the knowledge base…")).toBeInTheDocument();
  expect(screen.queryByText("reading the indexed sources…")).not.toBeInTheDocument();
});

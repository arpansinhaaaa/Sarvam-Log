import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CopyButton } from "./CopyButton";
import { ListenControl } from "./ListenControl";

it("announces copy feedback through a live region", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

  render(<CopyButton text="print('hi')" label="Copy Python example" />);
  const button = screen.getByRole("button", { name: "Copy Python example" });
  expect(button).toHaveAttribute("aria-live", "polite");

  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument());
  expect(writeText).toHaveBeenCalledWith("print('hi')");
});

it("keeps playback speed buttons' visual state in sync with aria-pressed", () => {
  render(<ListenControl text="Answer text" languageCode="en-IN" />);
  const oneX = screen.getByRole("button", { name: "1x" });
  const twoX = screen.getByRole("button", { name: "2x" });
  expect(oneX).toHaveAttribute("aria-pressed", "true");
  expect(oneX.className).toContain("bg-surface-2");
  expect(twoX).toHaveAttribute("aria-pressed", "false");
  expect(twoX.className).not.toContain("bg-surface-2");

  fireEvent.click(twoX);
  expect(twoX).toHaveAttribute("aria-pressed", "true");
  expect(twoX.className).toContain("bg-surface-2");
  expect(oneX).toHaveAttribute("aria-pressed", "false");
  expect(oneX.className).not.toContain("bg-surface-2");
});

import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { Markdown } from "./Markdown";

it("renders a GFM table as a real table with headers and cells", () => {
  render(
    <Markdown article>{`| Feature | Saaras | Bulbul |\n|---|---|---|\n| Purpose | ASR | TTS |`}</Markdown>,
  );

  const table = screen.getByRole("table");
  expect(table).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Feature" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Saaras" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "ASR" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "TTS" })).toBeInTheDocument();
});

it("renders bold and italic without raw asterisks", () => {
  render(<Markdown article>{"**Bulbul** is a TTS model. *Saaras* is an ASR model."}</Markdown>);

  const strong = screen.getByText("Bulbul");
  expect(strong.tagName).toBe("STRONG");
  const emphasis = screen.getByText("Saaras");
  expect(emphasis.tagName).toBe("EM");
  expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
});

it("renders headings with a sane hierarchy", () => {
  render(
    <Markdown article>{"## Saaras vs Bulbul\n\nShort explanation.\n\n### When to use each\n\n- List items."}</Markdown>,
  );

  expect(screen.getByRole("heading", { level: 2, name: "Saaras vs Bulbul" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 3, name: "When to use each" })).toBeInTheDocument();
  expect(screen.getByRole("list")).toBeInTheDocument();
  // jsdom does not compute accessible names for list items, so assert the
  // rendered text directly.
  expect(screen.getByText("List items.").closest("li")).not.toBeNull();
});

it("renders fenced code blocks with a copy control and no fake content", () => {
  render(
    <Markdown article>{"```python\nclient.chat(message=\"hi\")\n```"}</Markdown>,
  );

  expect(screen.getByText('client.chat(message="hi")')).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Copy python code" })).toBeInTheDocument();
});

it("renders inline code distinctly", () => {
  render(<Markdown article>{"Use the `sarvam-105b` model id."}</Markdown>);

  expect(screen.getByText("sarvam-105b").tagName).toBe("CODE");
});

it("renders blockquotes and horizontal rules", () => {
  render(<Markdown article>{"> quoted note\n\n---\n\nafter"}</Markdown>);

  expect(screen.getByText("quoted note").closest("blockquote")).not.toBeNull();
  expect(document.querySelector("hr")).not.toBeNull();
});

it("preserves single line breaks inside a paragraph", () => {
  render(<Markdown article>{"first line\nsecond line"}</Markdown>);

  const paragraph = screen.getByText(/first line/);
  expect(paragraph.querySelector("br")).not.toBeNull();
  expect(paragraph.textContent).toContain("first line");
  expect(paragraph.textContent).toContain("second line");
});

it("never renders links for unsafe schemes", () => {
  const { container } = render(
    <Markdown article>{"Safe [docs](https://docs.sarvam.ai/) and [bad](javascript:alert(1)) links."}</Markdown>,
  );

  const safe = screen.getByRole("link", { name: "docs" });
  expect(safe).toHaveAttribute("href", "https://docs.sarvam.ai/");
  expect(safe).toHaveAttribute("target", "_blank");
  expect(screen.queryByRole("link", { name: "bad" })).not.toBeInTheDocument();
  // The stripped link's label stays as ordinary text in the paragraph.
  const paragraph = container.querySelector("p");
  expect(paragraph?.textContent).toContain("bad");
});

it("keeps in-page anchors in the same tab", () => {
  render(<Markdown article>{"See [E1](#citation-E1)."}</Markdown>);

  const anchor = screen.getByRole("link", { name: "E1" });
  expect(anchor).toHaveAttribute("href", "#citation-E1");
  expect(anchor).not.toHaveAttribute("target");
});

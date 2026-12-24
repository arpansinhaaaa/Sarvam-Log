import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { MarkdownText } from "./MarkdownText";

it("renders plain text unchanged", () => {
  render(<MarkdownText text="Sarvam 105B is a 105-billion-parameter model." />);
  expect(screen.getByText("Sarvam 105B is a 105-billion-parameter model.")).toBeInTheDocument();
});

it("converts markdown links into safe new-tab anchors", () => {
  render(
    <MarkdownText text="Uses [React](https://react.dev/) and [Tailwind CSS](https://tailwindcss.com/)." />,
  );

  const react = screen.getByRole("link", { name: "React" });
  expect(react).toHaveAttribute("href", "https://react.dev/");
  expect(react).toHaveAttribute("target", "_blank");
  expect(react).toHaveAttribute("rel", "noopener noreferrer");

  const tailwind = screen.getByRole("link", { name: "Tailwind CSS" });
  expect(tailwind).toHaveAttribute("href", "https://tailwindcss.com/");

  // The raw markdown never appears as literal text.
  expect(screen.queryByText(/\[React\]/)).not.toBeInTheDocument();
  expect(screen.queryByText(/https:\/\/react\.dev\//)).not.toBeInTheDocument();
});

it("linkifies bare URLs and keeps trailing punctuation as text", () => {
  render(<MarkdownText text="See https://docs.sarvam.ai/api for details." />);

  const link = screen.getByRole("link", { name: "https://docs.sarvam.ai/api" });
  expect(link).toHaveAttribute("href", "https://docs.sarvam.ai/api");
  expect(screen.getByText("See", { exact: false })).toBeInTheDocument();
  expect(screen.getByText(/for details\./)).toBeInTheDocument();
});

it("keeps a sentence period out of a bare URL", () => {
  render(<MarkdownText text="Built with https://vitejs.dev." />);

  const link = screen.getByRole("link", { name: "https://vitejs.dev" });
  expect(link).toHaveAttribute("href", "https://vitejs.dev");
  // The period stays outside the link, as ordinary text in the paragraph.
  expect(screen.getByText(/Built with/).textContent).toBe("Built with https://vitejs.dev.");
});

it("never links non-http schemes", () => {
  render(<MarkdownText text="Never [click](javascript:alert(1)) here." />);

  // The sanitizer strips the dangerous href; the label renders as plain text.
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.getByText(/Never click here\./)).toBeInTheDocument();
});

it("trims heading marks at line starts but keeps mid-line hashtags", () => {
  render(
    <MarkdownText text={"# Tech Stack - Frontend\nuses #SECInsight and #React tags"} />,
  );

  expect(screen.getByText(/Tech Stack - Frontend/)).toBeInTheDocument();
  expect(screen.queryByText(/# Tech Stack/)).not.toBeInTheDocument();
  expect(screen.getByText(/uses #SECInsight and #React tags/)).toBeInTheDocument();
});

it("renders an empty string without crashing", () => {
  render(<MarkdownText text="" />);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("strips a truncated badge anchor down to its text (SEC Insights sample)", () => {
  const { container } = render(
    <MarkdownText
      text={'A real world full-stack application using LlamaIndex\n\nSEC Insights AI\n<a href="https://www.producthunt.com/posts/sec-insights-ai" target="_blank"><img src="https://api.producthunt.com/widgets/top-post-badge.svg" alt="SEC Insights AI - Revo'}
    />,
  );
  const text = container.textContent ?? "";
  expect(text).toContain("A real world full-stack application using LlamaIndex");
  expect(text).toContain("SEC Insights AI");
  expect(text).not.toContain("<a");
  expect(text).not.toContain("<img");
  expect(text).not.toContain("alt=");
});

it("strips comments, centering tags and a truncated picture block (vllm sample)", () => {
  const { container } = render(
    <MarkdownText
      text={'A high-throughput and memory-efficient inference and serving engine for LLMs\n\n<!-- markdownlint-disable MD001 MD041 --> <p align="center"> <picture> <source media="(prefers-color-scheme: dark)" srcset="https://example.com/dark.png"> <img alt="vLLM" src="https://example.com/logo'}
    />,
  );
  const text = container.textContent ?? "";
  expect(text).toContain("high-throughput");
  expect(text).not.toContain("<!--");
  expect(text).not.toContain("<p");
  expect(text).not.toContain("<picture");
  expect(text).not.toContain("<source");
  expect(text).not.toContain("<img");
});

it("unwraps centering divs and drops markdown badges (sglang sample)", () => {
  const { container } = render(
    <MarkdownText
      text={'SGLang is a high-performance serving framework for large language models. <div align="center" id="sglangtop">\n<img src="https://example.com/logo.png" alt="logo" width="400"></img>\n\nPyPI\n![PyPI - Downloads](https://example.com/badge/sglang)'}
    />,
  );
  const text = container.textContent ?? "";
  expect(text).toContain("SGLang is a high-performance serving framework");
  expect(text).not.toContain("<div");
  expect(text).not.toContain("PyPI - Downloads");
});

it("removes a truncated badge link (Harbor sample)", () => {
  const { container } = render(
    <MarkdownText text={"Harbor is a framework for running agent evaluations. # Harbor\n\nDocs\n[![Cookbook](https://img.shields.io/badge/Cookbook-000000?st"} />,
  );
  const text = container.textContent ?? "";
  expect(text).toContain("Harbor is a framework for running agent evaluations");
  expect(text).not.toContain("[![Cookbook]");
});

it("decodes HTML entities in excerpts", () => {
  // Built at runtime so the encoded entity survives in this source file.
  const ampersand = String.fromCharCode(38);
  const encoded = `AT${ampersand}#0045;T and ${ampersand}amp; friends`;
  const { container } = render(<MarkdownText text={encoded} />);
  const text = container.textContent ?? "";
  expect(text).toContain("AT-T");
  expect(text).toContain("& friends");
});

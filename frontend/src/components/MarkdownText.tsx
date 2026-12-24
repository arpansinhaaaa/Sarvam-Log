import { Markdown } from "./Markdown";

interface MarkdownTextProps {
  /** Raw text extracted from an indexed source; may carry source markdown. */
  text: string;
  className?: string;
}

/** Heading marks only at a line start — mid-line hashtags stay as content. */
const HEADING_RE = /^#{1,6}\s+/gm;

/* Crawled READMEs embed raw HTML decoration (badges, logos, centering divs,
 * theme-switching picture blocks). It is not excerpt content, and the answer
 * renderer never executes raw HTML — so it is stripped before parsing:
 * comments and media blocks drop entirely, structural tags unwrap to their
 * text, badge images and badge links vanish, and the basic HTML entities
 * decode. Markdown links and formatting flow through untouched. */
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
const HTML_BLOCK_RE =
  /<(script|style|svg|picture|iframe|video|audio)\b[\s\S]*?<\/\1\s*>/gi;
const HTML_VOID_RE =
  /<\/?(img|br|hr|source|input|area|base|col|embed|track|wbr)\b[^>]*\/?>/gi;
const HTML_TAG_RE =
  /<\/?(a|abbr|b|bdi|bdo|blockquote|caption|center|cite|code|dd|del|details|div|dl|dt|em|figure|figcaption|h[1-6]|i|kbd|li|mark|ol|p|pre|q|s|small|span|strong|sub|summary|sup|table|tbody|td|tfoot|th|thead|tr|u|ul)\b[^>]*>/gi;
/** Excerpts get truncated mid-tag; nothing left in angle brackets is content. */
const LEFTOVER_TAG_RE = /<\/?[a-zA-Z][^<>]*>/g;
const BADGE_LINK_RE = /\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g;
const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\([^)]*\)/g;
const EMPTY_BRACKET_RE = /\[\s*\]/g;
/** Excerpts truncate at 400 characters, often mid-tag or mid-badge; the
 *  dangling fragment at the very end is never content. */
const DANGLING_TAG_RE = /<[a-zA-Z!\/][^><]*$/;
const DANGLING_BADGE_LINK_RE = /\[!\[[^\]]*\]\([^)]*$/;
const NUMERIC_ENTITY_RE = /&#(\d+);/g;
const EXCESS_BLANK_LINES_RE = /\n{3,}/g;
/** A bare ampersand, split out so entity patterns stay literal in this source. */
const AMP = "&";

function stripEmbeddedHtml(text: string): string {
  return (
    text
      .replace(DANGLING_TAG_RE, "")
      .replace(DANGLING_BADGE_LINK_RE, "")
      .replace(HTML_COMMENT_RE, "")
      .replace(HTML_BLOCK_RE, "")
      .replace(BADGE_LINK_RE, "")
      .replace(MARKDOWN_IMAGE_RE, "")
      .replace(EMPTY_BRACKET_RE, "")
      .replace(HTML_VOID_RE, "")
      .replace(HTML_TAG_RE, "")
      .replace(LEFTOVER_TAG_RE, "")
      // Entity decoding: numeric first, named entities assembled from a bare
      // ampersand (split so the source stays literal), decoded amp-last so
      // nothing double-decodes.
      .replace(NUMERIC_ENTITY_RE, (_match, code: string) => String.fromCharCode(Number(code)))
      .replace(new RegExp(AMP + "lt;", "g"), "<")
      .replace(new RegExp(AMP + "gt;", "g"), ">")
      .replace(new RegExp(AMP + "quot;", "g"), '"')
      .replace(new RegExp(AMP + "#39;", "g"), "'")
      .replace(new RegExp(AMP + "apos;", "g"), "'")
      .replace(new RegExp(AMP + "amp;", "g"), AMP)
      .replace(EXCESS_BLANK_LINES_RE, "\n\n")
      .trim()
  );
}

/**
 * Renders text extracted from crawled sources as compact Markdown: the same
 * proper parser as AI answers (links, tables, emphasis, code) without article
 * spacing, with heading marks flattened and embedded HTML decoration removed,
 * so a two-sentence excerpt reads as prose instead of a wall of badge markup.
 */
export function MarkdownText({ text, className }: MarkdownTextProps) {
  return (
    <Markdown className={className}>{stripEmbeddedHtml(text).replace(HEADING_RE, "")}</Markdown>
  );
}

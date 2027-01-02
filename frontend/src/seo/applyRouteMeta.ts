import { FEED_ALTERNATES, ROUTE_META, buildJsonLd } from "./routeMeta";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Ensure the root feed alternate links survive prerendering. */
function ensureFeedAlternates(html: string): string {
  let out = html;
  for (const feed of FEED_ALTERNATES) {
    if (out.includes(`href="${feed.href}"`)) continue;
    const tag = `<link rel="alternate" type="${feed.type}" title="${escapeHtml(feed.title)}" href="${feed.href}" />`;
    out = out.replace("</head>", `    ${tag}\n  </head>`);
  }
  return out;
}

/** Replace the head metadata of the built index.html with a route's own values. */
export function applyRouteMeta(html: string, path: string, siteUrl: string): string {
  const meta = ROUTE_META[path];
  if (!meta) return html;
  const url = `${siteUrl}${path === "/" ? "/" : path}`;
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
    `<meta name="description" content="${description}" />`,
  );
  out = out.replace(
    /<link rel="canonical" href="[^"]*" \/>/,
    `<link rel="canonical" href="${url}" />`,
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:title" content="${title}" />`,
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
    `<meta property="og:description" content="${description}" />`,
  );
  out = out.replace(
    /<meta property="og:url" content="[^"]*" \/>/,
    `<meta property="og:url" content="${url}" />`,
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/,
    `<meta name="twitter:title" content="${title}" />`,
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
    `<meta name="twitter:description" content="${description}" />`,
  );
  out = out.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script type="application/ld+json">\n${JSON.stringify(buildJsonLd(path, siteUrl), null, 2)}\n    </script>`,
  );
  return ensureFeedAlternates(out);
}

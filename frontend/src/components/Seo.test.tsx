import { afterEach, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { SITE_URL, useJsonLd, useSeo } from "./Seo";

function Page() {
  useSeo({
    title: "Pricing test title",
    description: "Pricing test description",
    path: "/pricing",
  });
  useJsonLd("test-faq", { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [] });
  return <p>page</p>;
}

afterEach(() => {
  document.head
    .querySelectorAll(
      'meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"], script#test-faq',
    )
    .forEach((element) => element.remove());
});

it("sets per-route title, description, canonical, Open Graph and Twitter tags", () => {
  render(<Page />);

  expect(document.title).toBe("Pricing test title");
  expect(
    document.head.querySelector('meta[name="description"]')?.getAttribute("content"),
  ).toBe("Pricing test description");
  expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
    `${SITE_URL}/pricing`,
  );
  expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(
    "Pricing test title",
  );
  expect(
    document.head.querySelector('meta[property="og:description"]')?.getAttribute("content"),
  ).toBe("Pricing test description");
  expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(
    `${SITE_URL}/pricing`,
  );
  expect(document.head.querySelector('meta[name="twitter:title"]')?.getAttribute("content")).toBe(
    "Pricing test title",
  );
  expect(
    document.head.querySelector('meta[name="twitter:description"]')?.getAttribute("content"),
  ).toBe("Pricing test description");
  expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
    "index, follow",
  );
});

it("adds route JSON-LD and removes it on unmount", () => {
  const { unmount } = render(<Page />);
  const script = document.getElementById("test-faq");
  expect(script?.textContent).toContain('"FAQPage"');

  unmount();
  expect(document.getElementById("test-faq")).toBeNull();
});

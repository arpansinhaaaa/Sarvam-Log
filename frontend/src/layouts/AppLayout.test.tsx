import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

import { AskRedirect } from "../App";
import { AppLayout } from "./AppLayout";

vi.mock("../services/prefetch", () => ({
  prefetchListRoutes: vi.fn(),
  prefetchRoute: vi.fn(),
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderLayout(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="*" element={<div>page content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

it("opens the Tools dropdown with grouped links and closes on Escape", () => {
  renderLayout("/");

  const tools = screen.getByRole("button", { name: /tools/i });
  expect(tools).toHaveAttribute("aria-expanded", "false");
  expect(document.getElementById("tools-menu")).toBeNull();

  fireEvent.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "true");

  const menu = document.getElementById("tools-menu");
  expect(menu).not.toBeNull();
  const scoped = within(menu as HTMLElement);
  expect(scoped.getByText("Discover")).toBeInTheDocument();
  expect(scoped.getByText("Build")).toBeInTheDocument();
  expect(scoped.getByText("About project")).toBeInTheDocument();
  expect(scoped.getByRole("link", { name: "Weekly digest" })).toHaveAttribute("href", "/digest");
  expect(scoped.getByRole("link", { name: "Deprecations" })).toHaveAttribute("href", "/deprecations");
  expect(scoped.getByRole("link", { name: "Examples" })).toHaveAttribute("href", "/examples");
  expect(scoped.getByRole("link", { name: "Playground" })).toHaveAttribute("href", "/playground");
  expect(scoped.getByRole("link", { name: "Error codes" })).toHaveAttribute("href", "/errors");
  expect(scoped.getByRole("link", { name: "Compare models" })).toHaveAttribute("href", "/compare");
  expect(scoped.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
  expect(scoped.getByRole("link", { name: "Case study" })).toHaveAttribute("href", "/case-study");
  expect(scoped.getByRole("link", { name: "RSS feed" })).toHaveAttribute("href", "/feed.xml");

  fireEvent.keyDown(document, { key: "Escape" });
  expect(tools).toHaveAttribute("aria-expanded", "false");
});

it("opens Tools on mouse enter and closes on mouse leave without flicker", () => {
  renderLayout("/");
  const tools = screen.getByRole("button", { name: /tools/i });
  const wrapper = tools.parentElement as HTMLElement;
  expect(document.getElementById("tools-menu")).toBeNull();

  fireEvent.mouseEnter(wrapper);
  expect(tools).toHaveAttribute("aria-expanded", "true");
  expect(document.getElementById("tools-menu")).not.toBeNull();

  // Clicking while hover-opened keeps the menu open instead of closing it.
  fireEvent.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "true");

  fireEvent.mouseLeave(wrapper);
  expect(tools).toHaveAttribute("aria-expanded", "false");
});

it("keeps Tools click and keyboard toggling accessible", () => {
  renderLayout("/");
  const tools = screen.getByRole("button", { name: /tools/i });
  fireEvent.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "true");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(tools).toHaveAttribute("aria-expanded", "false");
});

it("renders navbar labels lowercase", () => {
  renderLayout("/");
  const nav = screen.getByRole("navigation", { name: "Primary" });
  for (const label of ["Ask", "What's New", "Models", "APIs", "Changes", "Sources", "About"]) {
    expect(within(nav).getByRole("link", { name: label }).className).toContain("lowercase");
  }
  expect(within(nav).getByRole("button", { name: /tools/i }).className).toContain("lowercase");
});

it("marks Tools active when a tool route is open", () => {
  renderLayout("/pricing");
  expect(screen.getByRole("button", { name: /tools/i }).className).toContain("text-accent-text");
});

it("shows the same tool groups in the mobile menu", () => {
  renderLayout("/");
  const menuButton = screen.getByRole("button", { name: "Open menu" });
  expect(menuButton.className).toContain("h-11");
  expect(menuButton.className).toContain("w-11");
  fireEvent.click(menuButton);

  const mobile = document.getElementById("mobile-nav");
  expect(mobile).not.toBeNull();
  const scoped = within(mobile as HTMLElement);
  expect(scoped.getByText("Tools")).toBeInTheDocument();
  expect(scoped.getByText("Discover")).toBeInTheDocument();
  expect(scoped.getByText("Build")).toBeInTheDocument();
  expect(scoped.getByText("About project")).toBeInTheDocument();
  expect(scoped.getByRole("link", { name: "Weekly digest" })).toBeInTheDocument();
  expect(scoped.getByRole("link", { name: "Playground" })).toBeInTheDocument();
  expect(scoped.getByRole("link", { name: "Case study" })).toBeInTheDocument();
});

it("sets the route title before the page chunk loads", () => {
  renderLayout("/pricing");
  expect(document.title).toBe(
    "Sarvam AI Pricing & Rate Limits — Source-Linked Dashboard | Sarvam Log",
  );
});

it("links to the Privacy page from the footer", () => {
  renderLayout("/");
  const footer = screen.getByRole("contentinfo");
  const privacy = within(footer).getByRole("link", { name: "Privacy" });
  expect(privacy).toHaveAttribute("href", "/privacy");
});

it("links to the RSS, Atom and JSON feeds from the footer", () => {
  renderLayout("/");
  const footer = screen.getByRole("contentinfo");
  expect(within(footer).getByRole("link", { name: "RSS feed" })).toHaveAttribute(
    "href",
    "/feed.xml",
  );
  expect(within(footer).getByRole("link", { name: "Atom feed" })).toHaveAttribute(
    "href",
    "/atom.xml",
  );
  expect(within(footer).getByRole("link", { name: "JSON feed" })).toHaveAttribute(
    "href",
    "/feed.json",
  );
});

it("matches the footer background, blur and border to the header navbar", () => {
  renderLayout("/");
  const header = document.querySelector("header.sticky");
  const footer = screen.getByRole("contentinfo");
  expect(header).not.toBeNull();
  for (const className of ["bg-canvas/85", "backdrop-blur-sm", "border-line"]) {
    expect(header?.className).toContain(className);
    expect(footer.className).toContain(className);
  }
  expect(footer.className).not.toContain("sticky");
});

it("keeps only the navbar sticky", () => {
  renderLayout("/");
  const sticky = Array.from(document.querySelectorAll(".sticky"));
  expect(sticky).toHaveLength(1);
  expect(sticky[0].tagName).toBe("HEADER");
});

it("uses section-heading fonts for subheadings and leaves body text as written", () => {
  renderLayout("/");
  const footer = screen.getByRole("contentinfo");
  const footerHeading = within(footer).getByRole("heading", { name: "explore" });
  expect(footerHeading.className).toContain("font-display");
  expect(footerHeading.className).toContain("font-[460]");
  expect(footerHeading.className).toContain("text-sm");
  expect(footerHeading.className).not.toContain("uppercase");
  const description = within(footer).getByText(/A developer intelligence/);
  expect(description.className).not.toContain("lowercase");
  expect(description.className).not.toContain("uppercase");
  const privacy = within(footer).getByRole("link", { name: "Privacy" });
  expect(privacy.className).not.toContain("lowercase");
});

it("redirects /ask to / and keeps the query string", () => {
  render(
    <MemoryRouter initialEntries={["/ask?q=What%20is%20Sarvam%20105B%3F&lang=hi-IN"]}>
      <Routes>
        <Route path="/ask" element={<AskRedirect />} />
        <Route path="/" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );

  expect(screen.getByTestId("location")).toHaveTextContent(
    "/?q=What%20is%20Sarvam%20105B%3F&lang=hi-IN",
  );
});

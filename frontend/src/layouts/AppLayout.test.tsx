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

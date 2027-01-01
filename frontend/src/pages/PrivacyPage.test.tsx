import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { PrivacyPage } from "./PrivacyPage";

function renderPage() {
  return render(
    <MemoryRouter>
      <PrivacyPage />
    </MemoryRouter>,
  );
}

it("renders the privacy policy with the independent-project statement", () => {
  renderPage();

  expect(screen.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeInTheDocument();
  expect(screen.getByText(/not an official Sarvam AI product/i)).toBeInTheDocument();
  expect(
    screen.getByText(
      (_, node) =>
        node?.tagName === "P" &&
        /affiliated with, or endorsed by Sarvam AI/i.test(node.textContent ?? ""),
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Arpan Sinha" })).toHaveAttribute(
    "href",
    "https://mrsinhaaaa.in",
  );
  expect(screen.getByRole("link", { name: /Terms & Attribution/i })).toHaveAttribute(
    "href",
    "/terms",
  );
  expect(screen.getByRole("link", { name: /About page/i })).toHaveAttribute("href", "/about");
});

it("states no accounts, no cookies and no analytics", () => {
  renderPage();

  expect(screen.getByText(/no sign-up, login, or user accounts/i)).toBeInTheDocument();
  expect(screen.getByText(/sets no cookies/i)).toBeInTheDocument();
  expect(screen.getByText(/runs no\s+analytics, advertising, or tracking scripts/i)).toBeInTheDocument();
});

it("describes what is stored in the database and what is not", () => {
  renderPage();

  expect(screen.getByText(/Only when you press/i)).toBeInTheDocument();
  expect(screen.getAllByText(/No user id and no IP address are stored with it/i)).toHaveLength(2);
  expect(screen.getByText(/Chat questions are not stored/i)).toBeInTheDocument();
  expect(screen.getByText(/not written to the database/i)).toBeInTheDocument();
});

it("lists the browser-tab storage keys and third parties", () => {
  renderPage();

  expect(screen.getByText("si-theme")).toBeInTheDocument();
  expect(screen.getByText("sarvam-intelligence:session-history")).toBeInTheDocument();
  expect(screen.getByText("sarvam-log:playground-key")).toBeInTheDocument();
  expect(screen.getByText("sarvam-log:admin-token")).toBeInTheDocument();
  expect(screen.getByText("X-Admin-Token")).toBeInTheDocument();
  expect(screen.getByText(/never sent to the Sarvam Log\s+backend/i)).toBeInTheDocument();

  expect(screen.getByText("Sarvam AI API.")).toBeInTheDocument();
  expect(screen.getByText("Neon.")).toBeInTheDocument();
  expect(screen.getByText("Vercel.")).toBeInTheDocument();
  expect(screen.getByText("GitHub Actions.")).toBeInTheDocument();
});

it("sets the page title and canonical URL", () => {
  renderPage();

  expect(document.title).toBe("Privacy Policy | Sarvam Log");
  const canonical = document.head.querySelector('link[rel="canonical"]');
  expect(canonical?.getAttribute("href")).toBe("https://sarvamlog.mrsinhaaaa.in/privacy");
});

import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";

import { DitheredArt } from "../components/DitheredArt";
import { KnowledgeFreshness } from "../components/KnowledgeFreshness";
import { ThemeToggle } from "../components/ThemeToggle";
import { Wordmark } from "../components/Wordmark";
import { prefetchListRoutes, prefetchRoute } from "../services/prefetch";

const NAV_ITEMS = [
  { to: "/", label: "Ask", end: true },
  { to: "/updates", label: "What's New" },
  { to: "/models", label: "Models" },
  { to: "/apis", label: "APIs" },
  { to: "/changes", label: "Changes" },
  { to: "/sources", label: "Sources" },
  { to: "/about", label: "About" },
];

const FOOTER_EXPLORE_LINKS = [
  { to: "/", label: "Ask", end: true },
  { to: "/updates", label: "What's New" },
  { to: "/models", label: "Models" },
  { to: "/apis", label: "APIs" },
];

const FOOTER_RESOURCE_LINKS = [
  { to: "/changes", label: "Changes" },
  { to: "/sources", label: "Sources" },
  { to: "/about", label: "About" },
  { to: "/terms", label: "Terms & Attribution", end: false },
];

const FOOTER_TOOL_LINKS = [
  { to: "/case-study", label: "Case study" },
  { to: "/digest", label: "Weekly digest" },
  { to: "/deprecations", label: "Deprecations" },
  { to: "/compare", label: "Compare models" },
  { to: "/pricing", label: "Pricing" },
  { to: "/errors", label: "Error codes" },
  { to: "/playground", label: "Playground" },
  { to: "/examples", label: "Examples" },
];

/** Data-dense list pages get the full kivi 1160px column; prose pages keep a
 * comfortable reading width. */
const WIDE_PATHS = /^\/(sources|models|apis|changes|updates|digest|compare|pricing|examples|deprecations)\/?$/;

const EASE = [0.16, 1, 0.3, 1] as const;

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}

/** Shared nav link treatment: muted at rest, ink on hover, lime when active. */
function navLinkClassName({ isActive }: { isActive: boolean }) {
  return `relative inline-block whitespace-nowrap py-1 text-lg lowercase transition-colors duration-150 ease-smooth ${isActive ? "text-accent-text" : "text-muted hover:text-ink"
    }`;
}

/** App shell: kivi's centered top-nav layout (1160px column, 32px gutter),
 * with the aurora and dithered artwork stage behind the content. */
export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const contentWidth = WIDE_PATHS.test(location.pathname)
    ? "max-w-[1160px]"
    : "max-w-[760px]";

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Warm the list caches after first paint so section pages open on data
  // instead of a skeleton; hover/focus prefetch still runs for immediate clicks.
  useEffect(() => {
    prefetchListRoutes();
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col">
        <div className="aurora" aria-hidden="true">
          <span className="aurora-blue" />
        </div>
        <div className="dot-grid" aria-hidden="true" />
        <DitheredArt />

        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-sm">
          <div className="mx-auto flex h-20 w-full max-w-[1160px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <Link to="/" className="shrink-0 py-1">
              <Wordmark size="nav" />
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={navLinkClassName}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  onFocus={() => prefetchRoute(item.to)}
                >
                  {({ isActive }) => (
                    <>
                      {item.label}
                      {isActive ? (
                        <motion.span
                          layoutId="nav-underline"
                          className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-accent"
                          transition={{ duration: 0.15, ease: EASE }}
                        />
                      ) : null}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="mobile-nav"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                onClick={() => setMenuOpen((open) => !open)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink transition-colors duration-150 ease-smooth hover:border-line-strong lg:hidden"
              >
                <MenuIcon />
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {menuOpen ? (
              <motion.nav
                id="mobile-nav"
                aria-label="Mobile"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.15, ease: EASE }}
                className="overflow-hidden border-t border-line bg-canvas lg:hidden"
              >
                <ul className="mx-auto max-w-[1160px] px-4 py-3 sm:px-6">
                  {NAV_ITEMS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) =>
                          `block whitespace-nowrap rounded-lg px-3 py-2.5 text-lg lowercase transition-colors duration-150 ease-smooth ${isActive
                            ? "bg-surface-2 font-semibold text-accent-text"
                            : "text-muted hover:bg-surface-2 hover:text-ink"
                          }`
                        }
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </motion.nav>
            ) : null}
          </AnimatePresence>
        </header>

        <main
          id="main-content"
          className={`mx-auto w-full flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-16 ${contentWidth}`}
        >
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15, ease: EASE }}
          >
            <Suspense
              fallback={
                <div role="status" className="py-16 text-center text-sm text-muted">
                  Loading…
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </motion.div>
        </main>

        <footer className="border-t border-line">
          <div className="mx-auto w-full max-w-[1160px] px-4 py-12 sm:px-6 lg:px-8">
            <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]">
              <div className="max-w-sm">
                <Wordmark />
                <p className="mt-3 text-sm leading-relaxed text-muted lowercase">
                  A developer intelligence and discovery platform for Sarvam AI. Independent,
                  evidence-cited and continuously updated through automated documentation indexing.
                </p>
              </div>

              <nav aria-label="Explore">
                <h2 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
                  explore
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_EXPLORE_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="w-fit lowercase text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Resources">
                <h2 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
                  resources
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_RESOURCE_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="w-fit lowercase text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Tools">
                <h2 className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
                  tools
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_TOOL_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        className="w-fit lowercase text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                  <li>
                    <a
                      href="/api/rss.xml"
                      className="w-fit lowercase text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                    >
                      RSS feed
                    </a>
                  </li>
                </ul>
              </nav>
            </div>

            <div className="mt-10 border-t border-line pt-5">
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                Building in India. Building for India. Building with Indians.
                <img
                  src="/india-flag.gif"
                  alt=""
                  aria-hidden="true"
                  width={30}
                  height={20}
                  loading="lazy"
                  className="inline-block h-5 w-auto rounded-[2px]"
                />
              </p>
              <div className="mt-4 flex flex-col gap-2 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
                <p>
                  &copy; {new Date().getFullYear()} Sarvam Log. All rights reserved.
                </p>
                <KnowledgeFreshness />
              </div>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

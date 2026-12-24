import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";

import { KnowledgeFreshness } from "../components/KnowledgeFreshness";
import { ThemeToggle } from "../components/ThemeToggle";
import { Wordmark } from "../components/Wordmark";
import { prefetchRoute } from "../services/prefetch";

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

/** Data-dense list pages get a wide desktop column; prose pages (Ask, About,
 * Terms) keep the comfortable reading width. */
const WIDE_PATHS = /^\/(sources|models|apis|changes|updates)\/?$/;

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}

/** Shared nav link treatment: faint at rest, ink when active, with the
 * reference rail's animated one-pixel underline. */
function navLinkClassName({ isActive }: { isActive: boolean }) {
  return `relative inline-block py-0.5 text-sm lowercase transition-colors duration-200 ease-smooth ${
    isActive ? "text-ink" : "text-muted hover:text-ink"
  }`;
}

/** App shell: the reference site's fixed left navigation rail (desktop), a
 * plain top bar with a drawer on mobile, and a footer carrying the fresh-sync
 * status and the Terms. */
export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  // Wide pages (tables) trade the reference's generous margins for usable
  // columns; prose pages keep the comfortable reading width.
  const contentLayout = WIDE_PATHS.test(location.pathname)
    ? "lg:ml-[260px] lg:mr-8 lg:max-w-[1280px] 2xl:max-w-[1400px]"
    : "lg:ml-[280px] lg:mr-20 lg:max-w-[720px]";

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        {/* Desktop: the reference's fixed left rail, vertically centred. */}
        <nav
          aria-label="Primary"
          className="fixed left-10 top-1/2 z-40 hidden w-[180px] -translate-y-1/2 lg:block"
        >
          <Link to="/" className="inline-block pb-4">
            <Wordmark />
          </Link>
          <ul className="space-y-2">
            {NAV_ITEMS.map((item) => (
              <li key={item.to}>
                <NavLink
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
                          className="absolute inset-x-0 -bottom-0.5 h-px bg-ink"
                          transition={{ type: "spring", stiffness: 500, damping: 42 }}
                        />
                      ) : null}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <ThemeToggle />
          </div>
        </nav>

        {/* Mobile: plain top bar with a drawer. */}
        <header className="sticky top-0 z-40 border-b border-line bg-canvas lg:hidden">
          <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
            <Link to="/" className="py-1">
              <Wordmark />
            </Link>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="mobile-nav"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                onClick={() => setMenuOpen((open) => !open)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink transition-colors duration-200 ease-smooth hover:border-line-strong"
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
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden border-t border-line bg-canvas lg:hidden"
              >
                <ul className="px-4 py-3 sm:px-6">
                  {NAV_ITEMS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className={({ isActive }) =>
                          `block rounded-lg px-3 py-2.5 text-sm lowercase transition-colors duration-200 ease-smooth ${
                            isActive ? "font-semibold text-ink" : "text-muted hover:bg-surface-2 hover:text-ink"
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

        {/* Content column, offset past the rail like the reference layout. */}
        <main
          id="main-content"
          className={`min-w-0 flex-1 px-4 py-10 sm:px-6 lg:py-16 ${contentLayout}`}
        >
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <Outlet />
          </motion.div>
        </main>

        <footer className="border-t border-line bg-canvas">
          <div className={`px-4 py-12 sm:px-6 ${contentLayout}`}>
            <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr]">
              <div className="max-w-sm">
                <Wordmark />
                <p className="mt-3 text-sm leading-relaxed text-muted lowercase">
                  A multilingual, evidence-cited knowledge base for Sarvam AI's public
                  ecosystem, continuously updated through automated documentation indexing.
                </p>
              </div>

              <nav aria-label="Explore">
                <h2 className="text-xs font-medium lowercase text-muted">explore</h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_EXPLORE_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="w-fit lowercase text-muted transition-colors duration-200 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Resources">
                <h2 className="text-xs font-medium lowercase text-muted">resources</h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_RESOURCE_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="w-fit lowercase text-muted transition-colors duration-200 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>

            <div className="mt-10 flex flex-col gap-2 border-t border-line pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
              <p>
                &copy; {new Date().getFullYear()} Sarvam Log. All rights reserved.
              </p>
              <KnowledgeFreshness />
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}

import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";

import { DitheredArt } from "../components/DitheredArt";
import { KnowledgeFreshness } from "../components/KnowledgeFreshness";
import { ROUTE_TITLES } from "../components/Seo";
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
  { to: "/privacy", label: "Privacy", end: false },
];

const FOOTER_FEED_LINKS = [
  { href: "/feed.xml", label: "RSS feed" },
  { href: "/atom.xml", label: "Atom feed" },
  { href: "/feed.json", label: "JSON feed" },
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

interface ToolLink {
  to?: string;
  href?: string;
  label: string;
}

/** Header and mobile Tools menu, grouped so every tool is reachable in two
 * clicks from the home page. */
const TOOL_GROUPS: { label: string; items: ToolLink[] }[] = [
  {
    label: "Discover",
    items: [
      { to: "/digest", label: "Weekly digest" },
      { to: "/deprecations", label: "Deprecations" },
      { to: "/examples", label: "Examples" },
    ],
  },
  {
    label: "Build",
    items: [
      { to: "/playground", label: "Playground" },
      { to: "/errors", label: "Error codes" },
      { to: "/compare", label: "Compare models" },
      { to: "/pricing", label: "Pricing" },
    ],
  },
  {
    label: "About project",
    items: [
      { to: "/case-study", label: "Case study" },
      { href: "/feed.xml", label: "RSS feed" },
    ],
  },
];

const TOOL_PATHS = TOOL_GROUPS.flatMap((group) =>
  group.items.flatMap((item) => (item.to ? [item.to] : [])),
);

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
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const toolsHoverRef = useRef(false);
  const location = useLocation();
  const contentWidth = WIDE_PATHS.test(location.pathname)
    ? "max-w-[1160px]"
    : location.pathname === "/"
      ? "max-w-[760px] xl:max-w-[920px]"
      : "max-w-[760px]";
  const toolsActive = TOOL_PATHS.some(
    (path) => location.pathname === path || location.pathname.startsWith(`${path}/`),
  );

  // Close the mobile drawer and Tools dropdown whenever the route changes.
  useEffect(() => {
    setMenuOpen(false);
    setToolsOpen(false);
  }, [location.pathname]);

  // Set the route's title before paint so a lazy page chunk never flashes the
  // previous page's title.
  useLayoutEffect(() => {
    const title = ROUTE_TITLES[location.pathname];
    if (title) document.title = title;
  }, [location.pathname]);

  // Close the Tools dropdown on Escape or a click outside it.
  useEffect(() => {
    if (!toolsOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setToolsOpen(false);
    }
    function onPointerDown(event: MouseEvent) {
      if (toolsRef.current && !toolsRef.current.contains(event.target as Node)) {
        setToolsOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [toolsOpen]);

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
              <div
                ref={toolsRef}
                className="relative"
                onMouseEnter={() => {
                  toolsHoverRef.current = true;
                  setToolsOpen(true);
                }}
                onMouseLeave={() => {
                  toolsHoverRef.current = false;
                  setToolsOpen(false);
                }}
              >
                <button
                  type="button"
                  aria-expanded={toolsOpen}
                  aria-haspopup="true"
                  aria-controls="tools-menu"
                  onClick={() => {
                    if (toolsHoverRef.current && toolsOpen) {
                      toolsHoverRef.current = false;
                      return;
                    }
                    setToolsOpen((open) => !open);
                  }}
                  className={`relative inline-flex items-center gap-1 whitespace-nowrap py-1 text-lg lowercase transition-colors duration-150 ease-smooth ${toolsActive ? "text-accent-text" : "text-muted hover:text-ink"
                    }`}
                >
                  Tools
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                    className={`transition-transform duration-150 ease-smooth ${toolsOpen ? "rotate-180" : ""}`}
                  >
                    <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {toolsActive ? (
                    <motion.span
                      layoutId="nav-underline"
                      className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-accent"
                      transition={{ duration: 0.15, ease: EASE }}
                    />
                  ) : null}
                </button>
                <AnimatePresence initial={false}>
                  {toolsOpen ? (
                    <motion.div
                      id="tools-menu"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.12, ease: EASE }}
                      className="absolute right-0 top-full z-50 w-[30rem] pt-3"
                    >
                      <div className="rounded-xl border border-line bg-canvas p-4 shadow-soft">
                        <div className="grid grid-cols-3 gap-4">
                        {TOOL_GROUPS.map((group) => (
                          <div key={group.label}>
                            <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-muted">
                              {group.label}
                            </p>
                            <ul className="mt-2 space-y-1.5 text-sm">
                              {group.items.map((item) => (
                                <li key={item.label}>
                                  {item.to ? (
                                    <NavLink
                                      to={item.to}
                                      className={({ isActive }) =>
                                        `block rounded-md px-2 py-1.5 transition-colors duration-150 ease-smooth ${isActive
                                          ? "bg-surface-2 font-semibold text-accent-text"
                                          : "text-muted hover:bg-surface-2 hover:text-ink"
                                        }`
                                      }
                                    >
                                      {item.label}
                                    </NavLink>
                                  ) : (
                                    <a
                                      href={item.href}
                                      className="block rounded-md px-2 py-1.5 text-muted transition-colors duration-150 ease-smooth hover:bg-surface-2 hover:text-ink"
                                    >
                                      {item.label}
                                    </a>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </nav>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="mobile-nav"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                onClick={() => setMenuOpen((open) => !open)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line text-ink transition-colors duration-150 ease-smooth hover:border-line-strong lg:hidden"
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
                  <li className="mt-4 border-t border-line pt-3">
                    <p className="px-3 font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-muted">
                      Tools
                    </p>
                  </li>
                  {TOOL_GROUPS.map((group) => (
                    <li key={group.label} className="mt-3 border-t border-line pt-3">
                      <p className="px-3 font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-muted">
                        {group.label}
                      </p>
                      <ul className="mt-1">
                        {group.items.map((item) => (
                          <li key={item.label}>
                            {item.to ? (
                              <NavLink
                                to={item.to}
                                className={({ isActive }) =>
                                  `block whitespace-nowrap rounded-lg px-3 py-2.5 text-base transition-colors duration-150 ease-smooth ${isActive
                                    ? "bg-surface-2 font-semibold text-accent-text"
                                    : "text-muted hover:bg-surface-2 hover:text-ink"
                                  }`
                                }
                              >
                                {item.label}
                              </NavLink>
                            ) : (
                              <a
                                href={item.href}
                                className="block whitespace-nowrap rounded-lg px-3 py-2.5 text-base text-muted transition-colors duration-150 ease-smooth hover:bg-surface-2 hover:text-ink"
                              >
                                {item.label}
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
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
                <div
                  role="status"
                  aria-busy="true"
                  aria-label="Loading page"
                  className="min-h-[60vh] space-y-4"
                >
                  <div className="skeleton-line h-3 w-24" />
                  <div className="skeleton-line h-8 w-2/3" />
                  <div className="skeleton-line h-4 w-full" />
                  <div className="skeleton-line h-4 w-5/6" />
                  <div className="mt-8 space-y-3">
                    <div className="skeleton-line h-16 w-full" />
                    <div className="skeleton-line h-16 w-full" />
                    <div className="skeleton-line h-16 w-full" />
                  </div>
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </motion.div>
        </main>

        <footer className="border-t border-line bg-canvas/85 backdrop-blur-sm">
          <div className="mx-auto w-full max-w-[1160px] px-4 py-12 sm:px-6 lg:px-8">
            <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]">
              <div className="max-w-sm">
                <Wordmark />
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  A developer intelligence and discovery platform for Sarvam AI. Independent,
                  evidence-cited and continuously updated through automated documentation indexing.
                </p>
              </div>

              <nav aria-label="Explore">
                <h2 className="font-display text-sm font-[460] lowercase tracking-tight text-muted">
                  explore
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_EXPLORE_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="w-fit text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Resources">
                <h2 className="font-display text-sm font-[460] lowercase tracking-tight text-muted">
                  resources
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_RESOURCE_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        className="w-fit text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

              <nav aria-label="Tools">
                <h2 className="font-display text-sm font-[460] lowercase tracking-tight text-muted">
                  tools
                </h2>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {FOOTER_TOOL_LINKS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        className="w-fit text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                  {FOOTER_FEED_LINKS.map((item) => (
                    <li key={item.href}>
                      <a
                        href={item.href}
                        className="w-fit text-muted transition-colors duration-150 ease-smooth hover:text-ink"
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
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
                  {`© ${new Date().getFullYear()} Sarvam Log. All rights reserved.`}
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

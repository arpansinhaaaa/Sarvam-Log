import { Link } from "react-router-dom";

import { useSeo } from "../components/Seo";
import { Wordmark } from "../components/Wordmark";

/** 404 route: marked noindex; navigation back to the knowledge base. */
export function NotFoundPage() {
  useSeo({
    title: "Page Not Found | Sarvam Log",
    description: "The page you requested does not exist on Sarvam Log.",
    path: "/404",
    noindex: true,
  });

  return (
    <div className="flex flex-col items-center py-24 text-center">
      <Wordmark size="lg" />
      <h1 className="mt-5 font-display text-4xl font-[460] lowercase tracking-tight text-ink sm:text-5xl">
        Page not found
      </h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
        The page you requested does not exist. Use the navigation to continue.
      </p>
      <Link
        to="/"
        className="btn-primary mt-6"
      >
        Back to Ask
      </Link>
    </div>
  );
}

import { lazy } from "react";
import { Route, Routes } from "react-router-dom";

import { AppLayout } from "./layouts/AppLayout";
import { AskPage } from "./pages/AskPage";

// The landing route (Ask) stays in the initial bundle; every other page is
// split into its own chunk so the first paint does not pay for the markdown
// renderer and list views. AppLayout wraps <Outlet /> in a Suspense boundary.
const UpdatesPage = lazy(() =>
  import("./pages/UpdatesPage").then((m) => ({ default: m.UpdatesPage })),
);
const ModelsPage = lazy(() =>
  import("./pages/ModelsPage").then((m) => ({ default: m.ModelsPage })),
);
const ApisPage = lazy(() => import("./pages/ApisPage").then((m) => ({ default: m.ApisPage })));
const ChangesPage = lazy(() =>
  import("./pages/ChangesPage").then((m) => ({ default: m.ChangesPage })),
);
const SourcesPage = lazy(() =>
  import("./pages/SourcesPage").then((m) => ({ default: m.SourcesPage })),
);
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));
const TermsPage = lazy(() => import("./pages/TermsPage").then((m) => ({ default: m.TermsPage })));
const CaseStudyPage = lazy(() =>
  import("./pages/CaseStudyPage").then((m) => ({ default: m.CaseStudyPage })),
);
const DeprecationsPage = lazy(() =>
  import("./pages/DeprecationsPage").then((m) => ({ default: m.DeprecationsPage })),
);
const DigestPage = lazy(() =>
  import("./pages/DigestPage").then((m) => ({ default: m.DigestPage })),
);
const ComparePage = lazy(() =>
  import("./pages/ComparePage").then((m) => ({ default: m.ComparePage })),
);
const PricingPage = lazy(() =>
  import("./pages/PricingPage").then((m) => ({ default: m.PricingPage })),
);
const ErrorCodesPage = lazy(() =>
  import("./pages/ErrorCodesPage").then((m) => ({ default: m.ErrorCodesPage })),
);
const PlaygroundPage = lazy(() =>
  import("./pages/PlaygroundPage").then((m) => ({ default: m.PlaygroundPage })),
);
const ExamplesPage = lazy(() =>
  import("./pages/ExamplesPage").then((m) => ({ default: m.ExamplesPage })),
);
const AdminFeedbackPage = lazy(() =>
  import("./pages/AdminFeedbackPage").then((m) => ({ default: m.AdminFeedbackPage })),
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<AskPage />} />
        <Route path="updates" element={<UpdatesPage />} />
        <Route path="models" element={<ModelsPage />} />
        <Route path="apis" element={<ApisPage />} />
        <Route path="changes" element={<ChangesPage />} />
        <Route path="sources" element={<SourcesPage />} />
        <Route path="case-study" element={<CaseStudyPage />} />
        <Route path="deprecations" element={<DeprecationsPage />} />
        <Route path="digest" element={<DigestPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="pricing" element={<PricingPage />} />
        <Route path="errors" element={<ErrorCodesPage />} />
        <Route path="playground" element={<PlaygroundPage />} />
        <Route path="examples" element={<ExamplesPage />} />
        <Route path="admin/feedback" element={<AdminFeedbackPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

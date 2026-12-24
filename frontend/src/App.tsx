import { Route, Routes } from "react-router-dom";

import { AppLayout } from "./layouts/AppLayout";
import { AboutPage } from "./pages/AboutPage";
import { ApisPage } from "./pages/ApisPage";
import { AskPage } from "./pages/AskPage";
import { ChangesPage } from "./pages/ChangesPage";
import { ModelsPage } from "./pages/ModelsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SourcesPage } from "./pages/SourcesPage";
import { TermsPage } from "./pages/TermsPage";
import { UpdatesPage } from "./pages/UpdatesPage";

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
        <Route path="about" element={<AboutPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

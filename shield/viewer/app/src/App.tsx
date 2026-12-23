import { BrowserRouter, Route, Routes } from "react-router-dom";
import { useApi } from "./api/client";
import { LiveProvider } from "./api/live";
import type { Index } from "./api/types";
import { DocumentPage } from "./pages/DocumentPage";
import { FeaturePage } from "./pages/FeaturePage";
import { HomePage } from "./pages/HomePage";
import { NotFound } from "./pages/NotFound";
import { PlanPage } from "./pages/PlanPage";
import { LoadFailed, Loading } from "./shell/LoadFailed";
import { NotLiveBanner } from "./shell/NotLiveBanner";
import { Sidebar } from "./shell/Sidebar";

/** Stands in for a page that is not built yet. */
function TitleOnly({ title }: { title: string }) {
  return (
    <>
      <title>{`${title} - Shield`}</title>
      <h1>{title}</h1>
    </>
  );
}

function Pages({ index }: { index: Index }) {
  return (
    <Routes>
      <Route path="/" element={<HomePage index={index} />} />
      <Route path="/feature/:id" element={<FeaturePage index={index} />} />
      <Route path="/feature/:id/plan" element={<PlanPage index={index} />} />
      <Route path="/doc/*" element={<DocumentPage index={index} />} />
      <Route path="/design-docs" element={<TitleOnly title="Design docs" />} />
      <Route path="/search" element={<TitleOnly title="Search" />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function Shell() {
  const { data: index, error } = useApi<Index>("/api/index");
  return (
    <div className="shell">
      <Sidebar index={index} />
      <main>
        <NotLiveBanner />
        {index ? <Pages index={index} />
          : error ? <LoadFailed title="The docs could not be loaded" error={error} />
          : <Loading />}
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <LiveProvider>
        <Shell />
      </LiveProvider>
    </BrowserRouter>
  );
}

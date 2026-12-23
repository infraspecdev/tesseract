import { BrowserRouter, Route, Routes } from "react-router-dom";
import { useApi, type ApiError } from "./api/client";
import { LiveProvider } from "./api/live";
import type { Index } from "./api/types";
import { HomePage } from "./pages/HomePage";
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

function LoadFailed({ error }: { error: ApiError }) {
  return (
    <>
      <TitleOnly title="The docs could not be loaded" />
      <p>
        {error.message} If it has stopped, start it again with <code>/shield serve</code>.
        This page tries again every few seconds.
      </p>
    </>
  );
}

function Pages({ index }: { index: Index }) {
  return (
    <Routes>
      <Route path="/" element={<HomePage index={index} />} />
      <Route path="/feature/:id" element={<TitleOnly title="Feature" />} />
      <Route path="/feature/:id/plan" element={<TitleOnly title="Plan" />} />
      <Route path="/doc/*" element={<TitleOnly title="Document" />} />
      <Route path="/design-docs" element={<TitleOnly title="Design docs" />} />
      <Route path="/search" element={<TitleOnly title="Search" />} />
      <Route path="*" element={<TitleOnly title="Page not found" />} />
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
          : error ? <LoadFailed error={error} />
          : <><title>Shield</title><p className="muted">Loading…</p></>}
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

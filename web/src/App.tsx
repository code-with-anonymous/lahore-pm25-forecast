import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import { Loading } from "./components/ui";
import Home from "./pages/Home";

const Explorer = lazy(() => import("./pages/Explorer"));
const Insights = lazy(() => import("./pages/Insights"));
const Performance = lazy(() => import("./pages/Performance"));
const Explainability = lazy(() => import("./pages/Explainability"));
const Uncertainty = lazy(() => import("./pages/Uncertainty"));
const Methodology = lazy(() => import("./pages/Methodology"));
const NotFound = lazy(() => import("./pages/NotFound"));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Loading label="Loading page…" className="min-h-[60vh]" />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="explorer" element={<Explorer />} />
            <Route path="insights" element={<Insights />} />
            <Route path="performance" element={<Performance />} />
            <Route path="explainability" element={<Explainability />} />
            <Route path="uncertainty" element={<Uncertainty />} />
            <Route path="methodology" element={<Methodology />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

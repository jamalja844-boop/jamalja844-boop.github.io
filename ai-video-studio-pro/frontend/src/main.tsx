import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import { AuthProvider, useAuth } from "./lib/auth";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Projects from "./pages/Projects";
import NewProject from "./pages/NewProject";
import ProjectDetail from "./pages/ProjectDetail";
import Jobs from "./pages/Jobs";
import Models from "./pages/Models";
import Gpu from "./pages/Gpu";
import Mcp from "./pages/Mcp";
import Admin from "./pages/Admin";
import Account from "./pages/Account";

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

function Guard() {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-8 text-muted">Laden…</p>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="projects" element={<Projects />} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="new" element={<NewProject />} />
        <Route path="jobs" element={<Jobs />} />
        <Route path="models" element={<Models />} />
        <Route path="gpu" element={<Gpu />} />
        <Route path="mcp" element={<Mcp />} />
        <Route path="admin" element={user.role === "admin" ? <Admin /> : <Navigate to="/" />} />
        <Route path="account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}

// HashRouter: works on any static host (incl. GitHub Pages) without server rewrites.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <HashRouter><Guard /></HashRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);

import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";

const NAV: { to: string; label: string; end?: boolean }[] = [
  { to: "/", label: "Overzicht", end: true },
  { to: "/projects", label: "Videoprojecten" },
  { to: "/new", label: "Nieuwe video" },
  { to: "/jobs", label: "Wachtrij" },
  { to: "/models", label: "AI-modellen" },
  { to: "/gpu", label: "GPU's" },
  { to: "/mcp", label: "MCP" },
];
const ADMIN: typeof NAV = [{ to: "/admin", label: "Beheer" }];

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const items = user?.role === "admin" ? [...NAV, ...ADMIN] : NAV;
  return (
    <div className="min-h-dvh md:flex">
      <header className="flex items-center justify-between border-b border-line bg-panel px-4 py-3 md:hidden">
        <Brand />
        <button className="btn btn-ghost" aria-expanded={open} aria-controls="nav" onClick={() => setOpen(!open)}>Menu</button>
      </header>
      <aside id="nav" className={`${open ? "block" : "hidden"} border-r border-line bg-panel md:sticky md:top-0 md:block md:h-dvh md:w-60 md:shrink-0`}>
        <div className="hidden px-5 pb-4 pt-6 md:block"><Brand /></div>
        <nav className="flex flex-col gap-0.5 px-3 py-2">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}
              className={({ isActive }) => `rounded-md px-3 py-2 text-sm ${isActive ? "bg-raised text-text" : "text-muted hover:bg-raised/60 hover:text-text"}`}>
              {({ isActive }) => <span className="flex items-center gap-2">{isActive && <span className="size-1.5 rounded-full bg-tally" />}{n.label}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-4 border-t border-line px-5 py-4 text-sm md:absolute md:bottom-0 md:w-full">
          <NavLink to="/account" className="block truncate text-muted hover:text-text" onClick={() => setOpen(false)}>{user?.email}</NavLink>
          <button className="mt-2 text-muted hover:text-text" onClick={logout}>Uitloggen</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-6xl"><Outlet /></div>
      </main>
    </div>
  );
}

function Brand() {
  return (
    <span className="flex items-center gap-2 font-cond text-lg font-semibold">
      <span className="size-3 rounded-full bg-tally shadow-[0_0_12px_var(--color-tally)]" aria-hidden />
      AI Video Studio Pro
    </span>
  );
}

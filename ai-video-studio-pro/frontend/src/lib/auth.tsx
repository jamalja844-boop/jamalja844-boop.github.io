import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, getToken, setToken } from "./api";
import type { User } from "./types";

interface AuthState { user: User | null; loading: boolean; login: (t: string, u: User) => void; logout: () => void }
const Ctx = createContext<AuthState>(null as unknown as AuthState);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  useEffect(() => {
    if (getToken()) api<User>("/api/auth/me").then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
    const onLogout = () => setUser(null);
    window.addEventListener("avs:logout", onLogout);
    return () => window.removeEventListener("avs:logout", onLogout);
  }, []);
  return (
    <Ctx.Provider value={{ user, loading, login: (t, u) => { setToken(t); setUser(u); }, logout: () => { setToken(null); setUser(null); } }}>
      {children}
    </Ctx.Provider>
  );
}
export const useAuth = () => useContext(Ctx);

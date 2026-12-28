"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, post } from "@/lib/api";
import { useApi } from "@/lib/session";
import { Btn, ErrorBox, Field, Input } from "@/components/ui";
export default function P() {
  const r = useRouter(), s = useSearchParams(), qc = useQueryClient(), st = useApi<any>("/auth/state"); const [email, se] = useState(""), [pw, sp] = useState(""), [code, sc] = useState(""), [two, s2] = useState(false), [err, sr] = useState<ApiError | null>(null), [busy, sb] = useState(false); useEffect(() => { if (st.data?.setupRequired) r.replace("/installatie"); }, [st.data, r]);
  const go = async () => { qc.clear(); const n = s.get("naar") ?? "/"; r.replace(n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/"); };
  const submit = async (e: React.FormEvent) => { e.preventDefault(); sb(true); sr(null); try { if (two) { await post("/auth/2fa", { code }); await go(); } else { const x = await post("/auth/login", { email, password: pw, kind: typeof (window as any).cleanDesktop !== "undefined" ? "desktop" : "web" }); if (x.need2fa) s2(true); else await go(); } } catch (x) { sr(x as ApiError); if (two && (x as ApiError).message.includes("opnieuw in")) s2(false); } finally { sb(false); } };
  return <form onSubmit={submit} className="space-y-4"><div><h1 className="text-[30px]">{two ? "Bevestig dat u het bent" : "Inloggen"}</h1><p className="mt-1 text-ink-2">{two ? "Vul de code uit uw authenticator-app in, of een herstelcode." : "CLEAN CRM PRO"}</p></div><ErrorBox error={err ?? st.error} />
    {two ? <Field label="Code"><Input autoFocus inputMode="text" autoComplete="one-time-code" value={code} onChange={(e) => sc(e.target.value)} required className="text-center text-[22px]! tracking-[.2em] num" /></Field> : <><Field label="E-mailadres"><Input type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => se(e.target.value)} /></Field><Field label="Wachtwoord"><Input type="password" autoComplete="current-password" required value={pw} onChange={(e) => sp(e.target.value)} /></Field></>}
    <Btn type="submit" v="primary" busy={busy} className="w-full">{two ? "Bevestigen" : "Inloggen"}</Btn>{two ? <Btn v="ghost" className="w-full" onClick={() => { s2(false); sr(null); }}>Terug</Btn> : <p className="text-center"><Link href="/wachtwoord" className="text-action-text underline-offset-2 hover:underline">Wachtwoord vergeten?</Link></p>}</form>;
}

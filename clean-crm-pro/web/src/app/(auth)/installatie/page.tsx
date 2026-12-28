"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, post } from "@/lib/api";
import { useApi } from "@/lib/session";
import { Btn, ErrorBox, Field, Input } from "@/components/ui";
export default function P() {
  const r = useRouter(), qc = useQueryClient(), st = useApi<any>("/auth/state"); const [f, sf] = useState({ name: "", email: "", password: "", setupToken: "" }), [err, se] = useState<ApiError | null>(null), [busy, sb] = useState(false); useEffect(() => { if (st.data && !st.data.setupRequired) r.replace("/login"); }, [st.data, r]); const i = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => sf({ ...f, [k]: e.target.value }), required: true });
  return <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); sb(true); se(null); try { await post("/auth/setup", { ...f, setupToken: f.setupToken || undefined }); qc.clear(); r.replace("/"); } catch (x) { se(x as ApiError); } finally { sb(false); } }}><div><h1 className="text-[30px]">Maak het eerste account</h1><p className="mt-1 text-ink-2">Dit account wordt beheerder en kan daarna andere gebruikers toevoegen.</p></div><ErrorBox error={err ?? st.error} />
    <Field label="Naam" error={err?.fields.name}><Input autoComplete="name" {...i("name")} /></Field><Field label="E-mailadres" error={err?.fields.email}><Input type="email" autoComplete="username" {...i("email")} /></Field><Field label="Wachtwoord" help="Minimaal 12 tekens, met een hoofdletter, kleine letter en cijfer" error={err?.fields.password}><Input type="password" autoComplete="new-password" minLength={12} {...i("password")} /></Field>{st.data?.tokenRequired && <Field label="Installatiecode" help="Deze staat in de uitvoer van het installatiescript op uw server"><Input {...i("setupToken")} /></Field>}<Btn type="submit" v="primary" busy={busy} className="w-full">Account maken en starten</Btn></form>;
}

"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, post } from "@/lib/api";
import { Btn, ErrorBox, Field, Input, Note, toast } from "@/components/ui";
export default function P() {
  const s = useSearchParams(), r = useRouter(), token = s.get("token"), nieuw = s.get("nieuw") === "1"; const [v, sv] = useState(""), [w, sw] = useState(""), [done, sd] = useState(false), [err, se] = useState<ApiError | null>(null), [busy, sb] = useState(false);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); se(null); if (token && v !== w) return se(new ApiError(0, "De wachtwoorden zijn niet gelijk")); sb(true); try { if (token) { await post("/auth/reset", { token, password: v }); toast("Uw wachtwoord is ingesteld"); r.replace("/login"); } else { await post("/auth/forgot", { email: v }); sd(true); } } catch (x) { se(x as ApiError); } finally { sb(false); } };
  return <form onSubmit={submit} className="space-y-4"><h1 className="text-[30px]">{token ? (nieuw ? "Welkom, kies uw wachtwoord" : "Nieuw wachtwoord") : "Wachtwoord vergeten"}</h1><ErrorBox error={err} />{done ? <Note tone="green">Is dit adres bij ons bekend, dan ontvangt u binnen enkele minuten een e-mail met een link.</Note> : token ? <><Field label="Wachtwoord" help="Minimaal 12 tekens, met een hoofdletter, kleine letter en cijfer"><Input type="password" autoComplete="new-password" minLength={12} required autoFocus value={v} onChange={(e) => sv(e.target.value)} /></Field><Field label="Herhaal wachtwoord"><Input type="password" autoComplete="new-password" required value={w} onChange={(e) => sw(e.target.value)} /></Field><Btn type="submit" v="primary" busy={busy} className="w-full">Wachtwoord opslaan</Btn></> : <><Field label="E-mailadres"><Input type="email" autoComplete="username" required autoFocus value={v} onChange={(e) => sv(e.target.value)} /></Field><Btn type="submit" v="primary" busy={busy} className="w-full">Herstellink sturen</Btn></>}<p className="text-center"><Link href="/login" className="text-action-text hover:underline">Terug naar inloggen</Link></p></form>;
}

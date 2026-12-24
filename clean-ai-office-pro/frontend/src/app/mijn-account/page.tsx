"use client";
import { useState } from "react";
import TwoFactor from "@/components/TwoFactor";
import { Field, Loading, PageHead, useToast } from "@/components/ui";
import { api, useApi } from "@/lib/api";

export default function MijnAccount() {
  const { data: me, error, reload } = useApi<any>("/auth/me");
  const [pw, setPw] = useState({ current: "", new: "" });
  const toast = useToast();
  if (!me) return <Loading error={error} />;
  const save = async () => { try { await api("/auth/password", { method: "POST", json: pw }); setPw({ current: "", new: "" }); toast("Wachtwoord gewijzigd"); } catch (e: any) { toast(e.message); } };
  return (
    <>
      <PageHead title="Mijn account" sub={`${me.name} · ${me.email}`} />
      {me.tweestaps_instellen && <div className="alert warn">Voor uw account is tweestapsverificatie verplicht. Zet die eerst aan; daarna kunt u verder.</div>}
      <div className="grid g2">
        <TwoFactor user={me} onDone={() => (me.tweestaps_instellen ? location.assign("/") : reload())} />
        <div className="card" style={{ maxWidth: 520 }}><h3>Wachtwoord wijzigen</h3>
          <Field label="Huidig wachtwoord"><input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="Nieuw wachtwoord (min. 10 tekens)"><input type="password" autoComplete="new-password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} /></Field>
          <button className="btn" disabled={!pw.current || pw.new.length < 10} onClick={save}>Wijzigen</button></div>
      </div>
    </>
  );
}

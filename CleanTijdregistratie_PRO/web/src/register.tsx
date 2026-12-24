// Registreren via NFC en de bevestiging na elke in- of uitklokactie. Een scan gaat altijd eerst in de wachtrij op het toestel en
// dan pas naar de server: valt de verbinding of de app weg, dan blijft de scan bewaard en wordt hij later verwerkt.
import React from "react";
import { fmtTime, uid } from "./common/format";
import { t, useLang } from "./common/i18n";
import { queueAdd } from "./common/offline";
import { notifyPhone, NfcTag } from "./nfc";

export type Done = { kind: "bezig" | "in" | "uit" | "dubbel" | "wacht" | "fout"; entry?: any; msg?: string; at?: string };

const read = (key: string) => { try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; } };
/** Een gedeelde telefoon: een bewaarde actie hoort bij wie toen was ingelogd en wordt nooit onder een andere naam verstuurd. */
export const myId = () => read("clean_user").person_id;
export const enqueue = (a: any) => queueAdd({ id: uid(), at: new Date().toISOString(), emp: myId(), ...a });

/** "2 uur en 30 minuten" in de taal van de medewerker. */
export function worked(min: number, lang: string): string {
  const loc = lang === "ar" ? "ar-u-nu-latn" : lang;
  const part = (n: number, unit: string) => new Intl.NumberFormat(loc, { style: "unit", unit, unitDisplay: "long" }).format(n);
  const h = Math.floor(min / 60), m = min % 60;
  return new Intl.ListFormat(loc, { type: "conjunction" }).format([...(h ? [part(h, "hour")] : []), ...(m || !h ? [part(m, "minute")] : [])]);
}

function rows(d: Done, lang: string): [string, string][] {
  const e = d.entry;
  if (!e) return d.at ? [[t("scan_time"), fmtTime(d.at)]] : [];
  return [[t("customer"), e.klant], ...(e.eind ? [] : [[t("location"), e.locatie] as [string, string]]), [t("begin_time"), fmtTime(e.start)],
    ...(e.eind ? [[t("end_time"), fmtTime(e.eind)], ...(e.gewerkt_min != null ? [[t("worked_time"), worked(e.gewerkt_min, lang)]] : [])] as [string, string][] : [])];
}
const TITLE = { bezig: "reg_busy", in: "reg_in", uit: "reg_out", dubbel: "reg_double", wacht: "reg_waiting", fout: "reg_failed" };

export function announce(d: Done, lang: string) {
  if (d.kind === "bezig") return;
  navigator.vibrate?.(d.kind === "in" || d.kind === "uit" ? [70, 60, 70] : 250);
  notifyPhone(t(TITLE[d.kind]), d.msg || rows(d, lang).map(([k, v]) => `${k}: ${v}`).join("\n"));
}

export function DoneCard({ done, onClose, children }: { done: Done; onClose: () => void; children?: React.ReactNode }) {
  const lang = useLang();
  const ok = done.kind === "in" || done.kind === "uit";
  return (
    <div className="done-bg" role="dialog" aria-modal="true" aria-label={t(TITLE[done.kind])}>
      <div className="done-box">
        <div className={`done-mark ${ok ? "ok" : done.kind}`}>
          {done.kind === "bezig" ? <div className="spinner" /> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ok ? "m5 12.5 4.5 4.500L19 7.500" : done.kind === "fout" ? "M7 7l10 10M17 7 7 17" : "M12 7v5.500l3.500 2"} /></svg>}
        </div>
        <div role="status"><h1>{t(TITLE[done.kind])}</h1></div>
        {done.kind === "dubbel" && <p className="muted">{t("reg_double_help")}</p>}
        {done.kind === "wacht" && <p className="muted">{t("saved_offline")}</p>}
        {done.msg && <p>{done.msg}</p>}
        <dl>{rows(done, lang).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {children}
        {done.kind !== "bezig" && <button className="primary done-close" autoFocus onClick={onClose}>{t("close")}</button>}
      </div>
    </div>
  );
}

/** Dezelfde tag twee keer uitgelezen terwijl de telefoon er nog tegenaan ligt: één keer melden. */
let last = { code: "", at: 0 };
export function isEcho(tag: Pick<NfcTag, "code">): boolean {
  const echo = tag.code === last.code && Date.now() - last.at < 8000;
  if (!echo) last = { code: tag.code, at: Date.now() };
  return echo;
}

const TAGS = "clean_tags", STATUS = "clean_status";
/** Onthoudt bij welke klant een tag hoort, zodat de bevestiging ook zonder bereik klopt. */
export function remember(code: string, e: any) {
  localStorage.setItem(TAGS, JSON.stringify({ ...read(TAGS), [code]: { klant: e.klant, locatie: e.locatie } }));
}
/** Zonder bereik beslist het toestel voorlopig zelf; de server beoordeelt de scan zodra er verbinding is. */
export function offlineGuess(code: string, at: string): Done {
  const st = read(STATUS), tag = read(TAGS)[code], cur = st.actief;
  if (!st.medewerker || !tag) return { kind: "wacht", at };
  const near = (x?: string | null) => !!x && Math.abs(Date.parse(at) - Date.parse(x)) < (st.nfc_dubbel_seconden ?? 60) * 1000;
  const same = (e: any) => e && e.klant === tag.klant && e.locatie === tag.locatie;
  if ((same(cur) && near(cur.start)) || (same(st.laatst) && near(st.laatst.eind))) return { kind: "dubbel", entry: same(cur) ? cur : st.laatst };
  if (cur && !same(cur)) return { kind: "wacht", at };
  const entry = cur ? { ...cur, eind: at } : { id: 0, ...tag, adres: "", start: at, eind: null, pauzes: [], op_pauze: false, checklist_items: [], checklist: {}, instructies: "" };
  localStorage.setItem(STATUS, JSON.stringify({ ...st, actief: cur ? null : entry, laatst: cur ? entry : st.laatst }));
  return { kind: "wacht", entry, at };
}

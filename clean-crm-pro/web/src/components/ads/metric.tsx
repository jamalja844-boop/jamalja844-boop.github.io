"use client";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, HelpCircle } from "lucide-react";
import { fmtV } from "@/components/charts";
import { clsx } from "@/components/ui";
export type Metric = { value: number | null; kind: "GEMETEN" | "GESCHAT" | "ONBEKEND"; note?: string; prev?: number | null };
export const fm = (m: Metric | undefined, f?: string) => (!m || m.value == null ? "Onbekend" : f === "x" ? `${fmtV(m.value)}×` : fmtV(m.value, f, m.value !== null && Math.abs(m.value) < 1000));
/** Gemeten staat gewoon in beeld, een schatting krijgt "geschat" erbij en onbekend is nooit nul. */
export function MetricTile({ label, m, f, down, big, href }: { label: string; m: Metric; f?: string; down?: boolean; big?: boolean; href?: string }) {
  const p = m.prev, d = m.value != null && p ? ((m.value - p) / p) * 100 : null, up = (d ?? 0) >= 0, good = d == null || Math.abs(d) < 0.5 ? null : down ? !up : up, I = up ? ArrowUpRight : ArrowDownRight;
  const b = <><div className="text-[14px] text-ink-2">{label}</div><div className={clsx("mt-0.5 font-display font-semibold num", m.value == null ? "text-[19px] text-ink-3" : big ? "text-[31px] leading-tight" : "text-[23px] leading-tight")}>{fm(m, f)}{m.kind === "GESCHAT" && <span className="ml-1.5 align-middle font-sans text-[12.5px] font-medium text-warn">geschat</span>}</div><div className="mt-1 text-[13px] text-ink-2">{d != null ? <span className={clsx("inline-flex items-center gap-0.5", good === true && "text-good", good === false && "text-bad")}><I size={14} aria-hidden />{fmtV(Math.abs(d), "pct")} {up ? "meer" : "minder"} dan ervoor</span> : m.note && m.value == null ? m.note : m.note && !big ? <span className="inline-flex items-start gap-1"><HelpCircle size={13} className="mt-0.5 shrink-0" aria-hidden />{m.note}</span> : null}</div></>;
  return href ? <Link href={href} className="group -m-2 block rounded-xl p-2 hover:bg-sunken">{b}</Link> : <div>{b}</div>;
}

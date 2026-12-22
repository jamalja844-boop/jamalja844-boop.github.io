"use client";
import { FormEvent, useState } from "react";
import { Badge, Field, Loading, PageHead, useToast } from "@/components/ui";
import { addDays, api, iso, useApi, weekStart } from "@/lib/api";

export default function Agenda() {
  const { data, reload } = useApi<any[]>("/calendar", 15000);
  const [form, setForm] = useState({ title: "", date: iso(new Date()), start: "10:00", end: "11:00", location: "", sync: false });
  const toast = useToast();
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const r = await api("/calendar", { method: "POST", json: { title: form.title, location: form.location, sync: form.sync,
      start: new Date(`${form.date}T${form.start}`).toISOString(), end: new Date(`${form.date}T${form.end}`).toISOString() } });
    toast(form.sync ? (r.sync?.gesynchroniseerd ? "Toegevoegd en gesynchroniseerd" : `Lokaal opgeslagen: ${r.sync?.reden}`) : "Afspraak toegevoegd");
    setForm({ ...form, title: "" });
    reload();
  };
  const ws = weekStart();
  const weeks = [0, 1, 2, 3, 4, 5].map((w) => addDays(ws, w * 7 - 7));
  return (
    <>
      <PageHead title="Agenda" sub="Afspraken, hercontroles, opvolging van offertes en vervaldata" />
      <form className="card" onSubmit={add} style={{ marginBottom: 16 }}>
        <div className="form-grid">
          <Field label="Titel"><input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Datum"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Van"><input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>
          <Field label="Tot"><input type="time" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></Field>
          <Field label="Locatie"><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
        </div>
        <label className="row" style={{ marginBottom: 8 }}><input type="checkbox" style={{ width: "auto" }} checked={form.sync} onChange={(e) => setForm({ ...form, sync: e.target.checked })} /> Ook in Google Calendar / Outlook zetten (indien gekoppeld)</label>
        <button className="btn primary">Toevoegen</button>
      </form>
      {!data ? <Loading /> : weeks.map((w) => (
        <div key={iso(w)} className="card" style={{ marginBottom: 10 }}>
          <h3>Week van {w.toLocaleDateString("nl-NL", { day: "numeric", month: "long" })}</h3>
          <div className="week">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const day = iso(addDays(w, i));
              const evs = data.filter((e) => String(e.start).slice(0, 10) === day);
              return (
                <div key={day} className="day" style={{ minHeight: 70, outline: day === iso(new Date()) ? "2px solid var(--brand-2)" : "none" }}>
                  <h4>{addDays(w, i).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric" })}</h4>
                  {evs.map((e) => <div key={e.id} className="shift" style={{ cursor: "default" }}><div className="t">{new Date(e.start).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}</div>{e.title} <Badge>{e.type}</Badge></div>)}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

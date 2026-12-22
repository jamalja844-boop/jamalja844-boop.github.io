"use client";
import { Avatar } from "@/components/Avatar";
import Chat from "@/components/Chat";
import { Loading, PageHead } from "@/components/ui";
import { useApi } from "@/lib/api";

export default function GroupChat() {
  const { data: agents } = useApi<any[]>("/agents", 5000);
  if (!agents) return <Loading />;
  return (
    <>
      <PageHead title="Groepschat" sub="Overleg met het hele AI-team. Berichten worden automatisch naar de juiste collega gerouteerd; gebruik @naam (bv. @pieter of @planner) om iemand direct aan te spreken." />
      <div className="row" style={{ marginBottom: 10 }}>
        {agents.map((a) => <a key={a.key} href={`/agenten/${a.key}`} title={`${a.name} · ${a.title}`}><Avatar k={a.key} color={a.color} size={36} status={a.status} /></a>)}
      </div>
      <Chat channel="groep" agents={agents} examples={["@pieter controleer dubbele afspraken", "@eva welke taken staan open?", "Welke facturen staan open?", "@ivo systeemcontrole", "@quinten terugkerende problemen"]} />
    </>
  );
}

"use client";
import { useState } from "react";
import { ApprovalCard } from "@/components/ApprovalCard";
import { Empty, Loading, PageHead, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";

export default function Approvals() {
  const [tab, setTab] = useState("in_afwachting");
  const { data, reload, error } = useApi<any[]>(`/approvals?status=${tab === "alles" ? "" : tab}`, 6000);
  return (
    <>
      <PageHead title="Goedkeuringscentrum" sub="Niets wordt verstuurd, gepubliceerd, verwijderd of definitief gewijzigd zonder uw akkoord." />
      <Tabs tabs={[["in_afwachting", "Wacht op u"], ["uitgevoerd", "Uitgevoerd"], ["afgewezen", "Afgewezen"], ["mislukt", "Mislukt"], ["alles", "Alles"]]} value={tab} onChange={setTab} />
      {!data ? <Loading error={error} /> : data.length === 0 ? <Empty>Niets in deze lijst. 👍</Empty> : (
        <div className="stack">
          {data.map((a) => (
            <ApprovalCard key={a.id} a={a} onDecided={reload} />
          ))}
        </div>
      )}
    </>
  );
}

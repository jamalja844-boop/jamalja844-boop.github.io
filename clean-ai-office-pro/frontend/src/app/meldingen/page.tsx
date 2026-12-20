"use client";
import { Badge, Empty, Loading, PageHead } from "@/components/ui";
import { api, dt, useApi } from "@/lib/api";

export default function Notifications() {
  const { data, reload } = useApi<any[]>("/notifications", 8000);
  const readAll = async () => { await api("/notifications/read", { method: "POST" }); reload(); };
  return (
    <>
      <PageHead title="Meldingen" sub="Signalen van uw AI-medewerkers"><button className="btn" onClick={readAll}>Alles gelezen</button></PageHead>
      {!data ? <Loading /> : data.length === 0 ? <Empty>Geen meldingen.</Empty> : (
        <div className="card"><table><tbody>
          {data.map((n) => (
            <tr key={n.id} style={{ fontWeight: n.read ? 400 : 600 }}>
              <td style={{ whiteSpace: "nowrap" }} className="small muted">{dt(n.ts)}</td>
              <td><Badge s={n.level} /></td>
              <td>{n.link ? <a href={n.link}>{n.title}</a> : n.title}<div className="small muted" style={{ fontWeight: 400 }}>{n.body}</div></td>
              <td className="small muted">{n.agent_key}</td>
            </tr>
          ))}
        </tbody></table></div>
      )}
    </>
  );
}

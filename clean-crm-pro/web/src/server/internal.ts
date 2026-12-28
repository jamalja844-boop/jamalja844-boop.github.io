import { Ctx, match, notFound, plain } from "./http";
/** Voert een API-opdracht uit met exact de rechten van de ingelogde gebruiker. Zo kan CLEAN AI nooit meer dan de gebruiker zelf. */
export async function callApi(c: Ctx, method: string, path: string, body?: unknown): Promise<any> {
  const url = new URL("http://intern/api/v1" + path); const m = match(method, url.pathname.replace(/^\/api\/v1/, "")); if (!m) throw notFound();
  const x = new Ctx(new Request(url, { method, ...(body !== undefined && { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) }), m.params, url, c.user, c.ip); if (m.r.perm !== "public" && m.r.perm !== "auth") x.need(m.r.perm); const r = await m.r.handler(x); return r instanceof Response ? null : plain(r);
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiFout, roep, type Vraag } from "./api";
import { bewaar, lees } from "./kluis";
import { useSessie } from "./sessie";
/** Leest gegevens en bewaart ze versleuteld. Zonder internet ziet u de laatst bekende stand; `sinds` zegt van wanneer die is. */
export function useApi<D = any>(pad: string | null, q: Vraag = {}, o: { elke?: number; houd?: boolean } = {}) {
  const { ik } = useSessie(), naam = `c:${ik?.user.id}:${pad}:${JSON.stringify(q)}`;
  const r = useQuery<{ d: D; sinds: number | null }, ApiFout>({ queryKey: [pad, q, ik?.user.id], enabled: !!pad && !!ik, refetchInterval: o.elke, placeholderData: o.houd ? (p) => p : undefined,
    queryFn: async ({ signal }) => { try { const d = await roep<D>("GET", pad!, { q, signal }); void bewaar(naam, { d, op: Date.now() }).catch(() => {}); return { d, sinds: null }; } catch (e) { if (e instanceof ApiFout && e.weg) { const c = await lees<{ d: D; op: number }>(naam); if (c) return { d: c.d, sinds: c.op }; } throw e; } } });
  return { data: r.data?.d, sinds: r.data?.sinds ?? null, fout: r.error, laadt: r.isPending && !!pad, ververst: r.isRefetching, ververs: () => r.refetch() };
}
export function useDoe<A = void, R = any>(f: (a: A) => Promise<R>, o: { klaar?: (r: R, a: A) => void; mis?: (e: Error) => void } = {}) { const qc = useQueryClient(); return useMutation<R, Error, A>({ mutationFn: f, networkMode: "always", onSuccess: (r, a) => { void qc.invalidateQueries(); o.klaar?.(r, a); }, onError: (e) => o.mis?.(e) }); }

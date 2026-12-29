import { clientIp } from "../dispatch";
import { enabled } from "./oauth";
const off = () => Response.json({ error: "temporarily_unavailable", error_description: "De koppeling met Claude staat uit" }, { status: 404, headers: { "cache-control": "no-store" } });
/** Openbare OAuth-adressen buiten de API om: die hebben een vaste vorm en vaste foutcodes. */
export const oauthPost = (f: (req: Request, ip: string) => Promise<Response>) => async (req: Request) => { if (!(await enabled())) return off(); try { return await f(req, clientIp(req)); } catch (e) { console.error("claude-aanmelding:", (e as Error).message); return Response.json({ error: "server_error", error_description: "Er ging iets mis op de server" }, { status: 500, headers: { "cache-control": "no-store" } }); } };
export const oauthInfo = (f: () => object) => async () => ((await enabled()) ? Response.json(f(), { headers: { "cache-control": "public, max-age=60", "access-control-allow-origin": "*" } }) : off());

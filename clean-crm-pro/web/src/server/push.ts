import { db } from "./db";
/** Pushmeldingen naar de mobiele app via de Expo Push-dienst. Zonder geregistreerd toestel gebeurt er niets. */
export async function pushToUser(userId: string, n: { title: string; body?: string; link?: string }) {
  try {
    const devices = await db.pushDevice.findMany({ where: { userId } }); if (!devices.length) return;
    const r = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify(devices.map((d) => ({ to: d.token, title: n.title, body: n.body ?? "", sound: "default", data: { link: n.link } }))) });
    const res = (await r.json()) as { data?: { status: string; details?: { error?: string } }[] };
    const dead = (res.data ?? []).flatMap((x, i) => x.details?.error === "DeviceNotRegistered" ? [devices[i].id] : []);
    if (dead.length) await db.pushDevice.deleteMany({ where: { id: { in: dead } } });
  } catch (e) { console.error("push", (e as Error).message); }
}

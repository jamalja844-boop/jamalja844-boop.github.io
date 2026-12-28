import { expect, type Locator, type Page } from "playwright/test";
export const PW = process.env.E2E_PASSWORD ?? "Testomgeving2026";
export const tag = () => Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
/** Logt in en bewaakt daarna console- en serverfouten. */
export async function login(p: Page, who: string, to = "/") {
  const errs: string[] = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("response", (r) => { if (r.status() >= 500) errs.push(`${r.status()} ${r.url()}`); });
const r = await p.request.post("/api/v1/auth/login", { data: { email: `${who}@test.local`, password: PW, kind: "web" } }); expect(r.status()).toBe(200); await p.goto(to); return errs;
}
/** Slepen met de muis in stappen, zoals een gebruiker dat doet. */
export async function drag(p: Page, a: Locator, b: Locator, at: { x?: number; y?: number } = {}) { await a.scrollIntoViewIfNeeded(); const s = (await a.boundingBox())!; await p.mouse.move(s.x + 40, s.y + 14); await p.mouse.down(); await p.mouse.move(s.x + 52, s.y + 24, { steps: 4 }); await p.waitForTimeout(150); const t = (await b.boundingBox())!; await p.mouse.move(t.x + (at.x ?? t.width / 2), t.y + (at.y ?? 60), { steps: 18 }); await p.waitForTimeout(250); await p.mouse.up(); }
export async function sign(p: Page) { const c = p.getByRole("img", { name: "Teken hier uw handtekening" }); await c.scrollIntoViewIfNeeded(); const b = (await c.boundingBox())!; await p.mouse.move(b.x + 40, b.y + 90); await p.mouse.down(); for (let i = 0; i < 30; i++) await p.mouse.move(b.x + 40 + i * 8, b.y + 90 + Math.sin(i / 2) * 35); await p.mouse.up(); }
export const toast = (p: Page, t: string | RegExp) => expect(p.getByText(t).first()).toBeVisible({ timeout: 15000 });
/** Wacht kort of iets zichtbaar wordt. */
export const seen = (l: Locator, timeout = 2500) => l.first().waitFor({ timeout }).then(() => true, () => false);

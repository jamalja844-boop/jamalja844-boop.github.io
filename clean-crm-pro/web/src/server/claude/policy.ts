// Wat Claude en ChatGPT via /mcp mogen. Dit is een toestemmingslijst: alles wat hier niet staat is dicht, ook adressen die later aan de API worden toegevoegd.
// De controle zit in callApi en in Ctx.can, dus op de server en niet in de uitleg aan de AI-app.
/** Herkomst van een opdracht die via een koppeling binnenkomt. `app`: Claude, ChatGPT, Claude Code of Codex. `money`: mag deze koppeling lonen en winst zien. */
export type Via = { kind: "claude"; app: string; linkId: string; money: boolean };
const id = "[^/]+";
const MAY: [string, RegExp][] = [
  ["GET", /^\/search$/], ["GET", new RegExp(`^/customers/${id}/(dossier|timeline)$`)], ["GET", /^\/events$/], ["GET", new RegExp(`^/reports/${id}$`)],
  ["GET", new RegExp(`^/ads/campaigns/${id}(/review)?$`)], ["GET", /^\/ads\/(dashboard|video-studio|assets|images|videos)$/], ["GET", new RegExp(`^/ads/videos/${id}(/quote)?$`)], ["GET", /^\/social\/(results|overview|times|posts)$/], ["GET", new RegExp(`^/social/posts/${id}$`)],
  // Concepten: er gaat niets online, er wordt niets verstuurd en er is altijd nog een goedkeuring in het CRM nodig.
  ["POST", /^\/ads\/campaigns$/], ["POST", new RegExp(`^/ads/campaigns/${id}/concepts$`)], ["POST", /^\/ads\/(pages|videos)$/], ["POST", /^\/social\/generate$/], ["PATCH", new RegExp(`^/social/posts/${id}$`)],
  ["POST", /^\/social\/posts$/], ["PATCH", new RegExp(`^/ads/(videos|items)/${id}$`)], ["POST", new RegExp(`^/ads/videos/${id}/render$`)],
  // Beeld in de beeldbank zetten mag. De gebruiksrechten bevestigt de gebruiker zelf, en zonder bevestiging komt het nergens in.
  ["POST", /^\/ads\/assets\/(link|upload-link)$/],
  // Een factuur als concept klaarzetten en bekijken. Definitief maken, versturen, crediteren en betalingen boeken doet de gebruiker zelf in het CRM.
  ["POST", /^\/invoices$/], ["GET", new RegExp(`^/invoices/${id}/preview$`)],
];
export const claudeMayCall = (method: string, path: string) => MAY.some(([m, r]) => m === method && r.test(path));
/** Rechten die een koppeling nooit meekrijgt, ook niet als de gebruiker ze zelf heeft: instellingen, sleutels, goedkeuren, versturen en verwijderen. */
const NEVER = /^(settings|keys|automations|website)\.|\.(delete|approve|send|codes)$/, MONEY = ["employees.wages", "quotes.margin"];
export const claudeMayUse = (via: Via, perm: string) => !NEVER.test(perm) && (via.money || !MONEY.includes(perm));

export type Role = "BEHEERDER" | "MANAGER" | "VERKOPER" | "PLANNER" | "BOEKHOUDER" | "MEDEWERKER" | "KLANT";

/** Rechten hebben de vorm "onderdeel.actie"; "onderdeel.*" en "*" zijn jokers. */
export const ROLE_PERMISSIONS: Record<Role, string[]> = {
  BEHEERDER: ["*"],
  MANAGER: ["dashboard.read", "customers.*", "deals.*", "quotes.*", "contracts.*", "invoices.*", "expenses.*", "tasks.*", "events.*", "employees.*", "time.*", "quality.*", "keys.*", "documents.*", "mail.*", "reports.*", "automations.*", "ai.use", "services.*", "ads.read", "ads.write", "self.*", "users.list"],
  VERKOPER: ["dashboard.read", "customers.read", "customers.write", "deals.*", "quotes.read", "quotes.write", "quotes.send", "contracts.read", "contracts.write", "tasks.*", "events.*", "documents.read", "documents.write", "mail.*", "reports.sales", "ai.use", "services.read", "ads.read", "self.*", "users.list"],
  PLANNER: ["dashboard.read", "customers.read", "events.*", "tasks.*", "employees.read", "employees.write", "time.*", "quality.*", "keys.*", "documents.read", "documents.write", "reports.staff", "ai.use", "self.*", "users.list"],
  BOEKHOUDER: ["customers.read", "invoices.*", "expenses.*", "contracts.read", "reports.finance", "self.account"],
  MEDEWERKER: ["self.*"],
  KLANT: ["portal.*", "self.account"],
};
export const PERMISSION_GROUPS: { key: string; label: string; actions: string[] }[] = [
  { key: "dashboard", label: "Dashboard", actions: ["read"] }, { key: "customers", label: "Klanten", actions: ["read", "write", "delete"] },
  { key: "deals", label: "Pipeline", actions: ["read", "write", "delete"] }, { key: "quotes", label: "Offertes", actions: ["read", "write", "delete", "send", "margin"] },
  { key: "contracts", label: "Contracten", actions: ["read", "write", "delete"] }, { key: "invoices", label: "Facturen", actions: ["read", "write", "delete"] },
  { key: "expenses", label: "Kosten", actions: ["read", "write", "delete"] }, { key: "tasks", label: "Taken", actions: ["read", "write", "delete"] },
  { key: "events", label: "Agenda", actions: ["read", "write", "delete"] }, { key: "employees", label: "Personeel", actions: ["read", "write", "delete", "wages"] },
  { key: "time", label: "Uren en verlof", actions: ["read", "write", "delete"] }, { key: "quality", label: "Kwaliteit en klachten", actions: ["read", "write", "delete"] },
  { key: "keys", label: "Sleutels", actions: ["read", "write", "delete", "codes"] }, { key: "documents", label: "Documenten", actions: ["read", "write", "delete"] },
  { key: "mail", label: "E-mail", actions: ["read", "write"] }, { key: "reports", label: "Rapportages", actions: ["sales", "finance", "staff"] },
  { key: "automations", label: "Automatiseringen", actions: ["read", "write"] }, { key: "ai", label: "CLEAN AI", actions: ["use"] },
  { key: "ads", label: "Marketing en advertenties", actions: ["read", "write", "approve"] },
  { key: "services", label: "Diensten en tarieven", actions: ["read", "write", "delete"] }, { key: "settings", label: "Instellingen", actions: ["read", "write"] },
];
export function allows(perms: readonly string[], perm: string): boolean {
  if (perms.includes("*") || perms.includes(perm)) return true;
  return perms.includes(`${perm.split(".")[0]}.*`);
}

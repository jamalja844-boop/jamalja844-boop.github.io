import { useSessie } from "./sessie";
/** Wie de app gebruikt bepaalt welke schermen er zijn: klant, medewerker in de uitvoering, of kantoor. */
export type Rol = "klant" | "ploeg" | "kantoor";
export const useRol = (): Rol => { const { ik, mag } = useSessie(); return ik?.user.role === "KLANT" ? "klant" : mag("dashboard.read") || mag("customers.read") ? "kantoor" : "ploeg"; };
export const useZelfWerk = () => { const { ik, mag } = useSessie(); return mag("self.work") && !!ik?.user.employeeId; };

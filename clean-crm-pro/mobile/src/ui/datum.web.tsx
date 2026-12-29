import { Veld } from "./basis";
/** Alleen voor de schermtests in een browser. */
export const Datum = ({ label, waarde, zet, uitleg }: { label: string; waarde: string; zet: (s: string) => void; vanaf?: string; leeg?: string; uitleg?: string }) => <Veld label={label} value={waarde} onChangeText={zet} placeholder="JJJJ-MM-DD" uitleg={uitleg} />;

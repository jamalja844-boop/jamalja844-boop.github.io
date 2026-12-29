import { useRol } from "@/lib/rol";
import { Kantoor } from "@/onderdelen/kantoor";
import { Klant } from "@/onderdelen/klant";
import { Ploeg } from "@/onderdelen/ploeg";
export default function Begin() { const r = useRol(); return r === "klant" ? <Klant /> : r === "ploeg" ? <Ploeg /> : <Kantoor />; }

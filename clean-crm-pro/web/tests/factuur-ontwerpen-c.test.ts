import { describe, expect, it } from "vitest";
import { CASES, check, KEYS } from "./factuur";
// Alle 40 ontwerpen plus het huidige. Verdeeld over drie bestanden, zodat ze tegelijk draaien.
describe.each("9% en 21%,creditfactuur,btw verlegd".split(","))("factuurontwerpen: %s", (name) => { it("kent deze proef en alle ontwerpen", () => { expect(CASES[name]).toBeTruthy(); expect(KEYS).toHaveLength(41); }); it.each(KEYS.map((k) => [`${k.layout}-${k.color}`, k] as const))("%s", (_, k) => check(name, k)); });

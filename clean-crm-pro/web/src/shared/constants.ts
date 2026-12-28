export const COMPANY = {
  name: "Clean Schoonmaakbedrijf B.V.", street: "Laan van Vollenhove 2081", postcode: "3706 GS", city: "Zeist",
  phone: "030-2378037", mobile: "06-17982220", email: "info@cleanschoonmaakbedrijf.nl", website: "www.cleanschoonmaakbedrijf.nl",
  kvk: "86104292", vat: "NL863862299B01", iban: "", signer: "Jamal Aarab",
};
export type Option = { value: string; label: string; tone?: Tone };
export type Tone = "blue" | "green" | "amber" | "red" | "grey" | "teal" | "violet";
export const o = (value: string, label: string, tone?: Tone): Option => ({ value, label, tone });

export type Stage = { key: string; label: string; probability: number; tone: Tone; kind: "open" | "won" | "lost" | "later" };
export const STAGES: Stage[] = [
  { key: "NIEUW", label: "Nieuwe lead", probability: 10, tone: "blue", kind: "open" },
  { key: "CONTACT", label: "Contact opgenomen", probability: 20, tone: "blue", kind: "open" },
  { key: "AFSPRAAK", label: "Afspraak ingepland", probability: 30, tone: "blue", kind: "open" },
  { key: "BEZICHTIGD", label: "Bezichtiging uitgevoerd", probability: 40, tone: "teal", kind: "open" },
  { key: "OPSTELLEN", label: "Offerte opstellen", probability: 45, tone: "teal", kind: "open" },
  { key: "VERZONDEN", label: "Offerte verzonden", probability: 50, tone: "amber", kind: "open" },
  { key: "WACHTEN", label: "Wachten op reactie", probability: 50, tone: "amber", kind: "open" },
  { key: "ONDERHANDELING", label: "Onderhandeling", probability: 65, tone: "amber", kind: "open" },
  { key: "AKKOORD", label: "Akkoord ontvangen", probability: 90, tone: "green", kind: "open" },
  { key: "CONTRACT", label: "Contract ondertekend", probability: 100, tone: "green", kind: "won" },
  { key: "ACTIEF", label: "Actieve klant", probability: 100, tone: "green", kind: "won" },
  { key: "AFGEWEZEN", label: "Afgewezen", probability: 0, tone: "red", kind: "lost" },
  { key: "LATER", label: "Later opvolgen", probability: 10, tone: "grey", kind: "later" },
];
export const stageOf = (k: string) => STAGES.find((s) => s.key === k) ?? STAGES[0];

export const OPTIONS = {
  customerType: [o("ZAKELIJK", "Zakelijk"), o("VVE", "VvE"), o("PARTICULIER", "Particulier"), o("ANDERS", "Anders")],
  customerStatus: [o("LEAD", "Lead", "blue"), o("ACTIEF", "Actief", "green"), o("INACTIEF", "Inactief", "grey"), o("VERLOREN", "Verloren", "red")],
  source: ["Website", "Telefoon", "E-mail", "Aanbeveling", "Google", "Social media", "AI Belassistent", "Beurs", "Bestaande klant", "Anders"].map((x) => o(x, x)),
  region: ["Utrecht", "Noord-Holland", "Zuid-Holland", "Gelderland", "Flevoland", "Noord-Brabant", "Overijssel", "Limburg", "Zeeland", "Friesland", "Groningen", "Drenthe"].map((x) => o(x, x)),
  service: ["Schoonmaak", "Glasbewassing", "Gevelreiniging", "Industriële reiniging", "VvE / trappenhuis", "Opleveringsschoonmaak", "Anders"].map((x) => o(x, x)),
  frequency: ["Dagelijks", "5 keer per week", "4 keer per week", "3 keer per week", "2 keer per week", "Wekelijks", "Elke 2 weken", "Elke 4 weken", "Maandelijks", "Per kwartaal", "Eenmalig", "Op afroep"].map((x) => o(x, x)),
  quoteStatus: [o("CONCEPT", "Concept", "grey"), o("VERZONDEN", "Verzonden", "amber"), o("BEKEKEN", "Bekeken", "blue"), o("GEACCEPTEERD", "Geaccepteerd", "green"), o("AFGEWEZEN", "Afgewezen", "red"), o("VERLOPEN", "Verlopen", "grey")],
  followUpStatus: [o("GEPLAND", "Gepland", "blue"), o("CONCEPT", "Wacht op controle", "amber"), o("UITGEVOERD", "Uitgevoerd", "green"), o("GESTOPT", "Gestopt", "grey"), o("OVERGESLAGEN", "Overgeslagen", "grey")],
  contractStatus: [o("CONCEPT", "Concept", "grey"), o("VERZONDEN", "Ter ondertekening", "amber"), o("ONDERTEKEND", "Ondertekend", "blue"), o("ACTIEF", "Actief", "green"), o("OPGEZEGD", "Opgezegd", "red"), o("BEEINDIGD", "Beëindigd", "grey")],
  materials: [o("OPDRACHTNEMER", "Clean levert, in de prijs"), o("OPDRACHTGEVER", "Klant levert"), o("OVERLEG", "Nog af te spreken")],
  invoiceStatus: [o("CONCEPT", "Concept", "grey"), o("OPEN", "Openstaand", "amber"), o("DEELS", "Deels betaald", "blue"), o("BETAALD", "Betaald", "green"), o("GECREDITEERD", "Gecrediteerd", "grey")],
  invoiceKind: [o("FACTUUR", "Factuur"), o("CREDIT", "Creditfactuur")],
  expenseCategory: [o("MATERIAAL", "Materiaal"), o("MACHINES", "Machines"), o("VERVOER", "Vervoer"), o("ONDERAANNEMING", "Onderaanneming"), o("PERSONEEL", "Personeel overig"), o("MARKETING", "Marketing"), o("KANTOOR", "Kantoor en software"), o("OVERIG", "Overig")],
  paymentMethod: [o("BANK", "Bank"), o("IDEAL", "iDEAL"), o("CONTANT", "Contant"), o("INCASSO", "Incasso"), o("VERREKEND", "Verrekend")],
  taskKind: [o("TAAK", "Taak"), o("BELLEN", "Terugbellen"), o("OPVOLGING", "Opvolging"), o("KLACHT", "Klacht"), o("PLANNING", "Planning")],
  taskStatus: [o("OPEN", "Open", "blue"), o("BEZIG", "Bezig", "amber"), o("KLAAR", "Klaar", "green")],
  priority: [o("LAAG", "Laag", "grey"), o("NORMAAL", "Normaal", "blue"), o("HOOG", "Hoog", "red")],
  eventType: [o("BEZICHTIGING", "Bezichtiging", "violet"), o("AFSPRAAK", "Klantafspraak", "blue"), o("TERUGBELLEN", "Terugbelverzoek", "amber"), o("SCHOONMAAK", "Schoonmaak", "teal"), o("INTERN", "Intern", "grey")],
  eventStatus: [o("AANGEVRAAGD", "Aangevraagd", "amber"), o("GEPLAND", "Gepland", "blue"), o("UITGEVOERD", "Uitgevoerd", "green"), o("GEANNULEERD", "Geannuleerd", "red")],
  timeStatus: [o("OPEN", "Loopt", "blue"), o("INGEDIEND", "Ingediend", "amber"), o("GOEDGEKEURD", "Goedgekeurd", "green"), o("AFGEKEURD", "Afgekeurd", "red")],
  timeSource: [o("APP", "App"), o("QR", "QR-code"), o("NFC", "NFC"), o("HANDMATIG", "Handmatig"), o("SYNC", "Clean Tijdregistratie")],
  leaveType: [o("VAKANTIE", "Vakantie"), o("ZIEK", "Ziek"), o("BIJZONDER", "Bijzonder verlof"), o("ONBETAALD", "Onbetaald verlof")],
  leaveStatus: [o("AANGEVRAAGD", "Aangevraagd", "amber"), o("GOEDGEKEURD", "Goedgekeurd", "green"), o("AFGEKEURD", "Afgekeurd", "red"), o("HERSTELD", "Hersteld", "grey")],
  complaintStatus: [o("NIEUW", "Nieuw", "red"), o("BEHANDELING", "In behandeling", "amber"), o("OPGELOST", "Opgelost", "green")],
  complaintSource: [o("INTERN", "Intern"), o("PORTAAL", "Klantenportaal"), o("EMAIL", "E-mail"), o("TELEFOON", "Telefoon")],
  keyKind: [o("SLEUTEL", "Sleutel"), o("PAS", "Toegangspas"), o("CODE", "Alarmcode"), o("TAG", "Tag / druppel")],
  keyStatus: [o("KANTOOR", "Op kantoor", "green"), o("UITGEGEVEN", "Uitgegeven", "amber"), o("RETOUR", "Terug bij klant", "grey"), o("KWIJT", "Kwijt", "red")],
  docCategory: [o("DOCUMENT", "Document"), o("FOTO", "Foto"), o("OFFERTE", "Offerte"), o("CONTRACT", "Contract"), o("FACTUUR", "Factuur"), o("KWALITEIT", "Kwaliteit")],
  serviceCategory: [o("SCHOONMAAK", "Schoonmaak"), o("GLAS", "Glasbewassing"), o("SPECIALISTISCH", "Specialistisch"), o("MATERIAAL", "Materiaal")],
  activityType: [o("NOTITIE", "Notitie", "grey"), o("TELEFOON", "Telefoongesprek", "teal"), o("EMAIL", "E-mail", "blue"), o("WHATSAPP", "WhatsApp", "green"), o("AFSPRAAK", "Afspraak", "violet"), o("FASE", "Pipeline", "blue"), o("OFFERTE", "Offerte", "amber"), o("CONTRACT", "Contract", "green"), o("FACTUUR", "Factuur", "blue"), o("BETALING", "Betaling", "green"), o("KLACHT", "Klacht", "red"), o("KWALITEIT", "Kwaliteitscontrole", "teal"), o("DOCUMENT", "Document", "grey"), o("SLEUTEL", "Sleutel", "grey"), o("TAAK", "Taak", "grey"), o("SYSTEEM", "Systeem", "grey")],
  mailProvider: [o("GMAIL", "Gmail / Google Workspace"), o("M365", "Microsoft 365 / Outlook"), o("IMAP", "IMAP + eigen SMTP-server"), o("CLEANSMTP", "CleanSMTP PRO")],
  role: [o("BEHEERDER", "Beheerder", "violet"), o("MANAGER", "Manager", "blue"), o("VERKOPER", "Verkoop", "teal"), o("PLANNER", "Planner", "amber"), o("BOEKHOUDER", "Boekhouder", "green"), o("MEDEWERKER", "Medewerker", "grey"), o("KLANT", "Klant (portaal)", "grey")],
} satisfies Record<string, Option[]>;
export type OptionKey = keyof typeof OPTIONS;
export const optLabel = (k: OptionKey, v?: string | null) => (OPTIONS[k] as Option[]).find((x) => x.value === v)?.label ?? v ?? "";

/** Aantal beurten per jaar bij een frequentie; null = niet af te leiden, dan moet de gebruiker het invullen. */
export const FREQ_VISITS: Record<string, number | null> = {
  "Dagelijks": null, "5 keer per week": 260, "4 keer per week": 208, "3 keer per week": 156, "2 keer per week": 104, "Wekelijks": 52,
  "Elke 2 weken": 26, "Elke 4 weken": 13, "Maandelijks": 12, "Per kwartaal": 4, "Eenmalig": 1, "Op afroep": null,
};

/** Eerlijke reclame: beeld dat met AI is gemaakt, mag nooit doorgaan voor een echt resultaat, een echte medewerker of een echt klantproject. */
const RESULT = /\bvoor[\s-]*(?:en|&|\/)[\s-]*na\b|\b(?:dit|het|ons|een) (?:echte? )?(?:eind)?resultaat\b|\bresultaat (?:bij|van|voor|na)\b|\bzo (?:zag|ziet) het er\b|\bbefore\b[^.]{0,12}\bafter\b/i;
const PROJECT = /\b(?:bij|voor) (?:onze|een (?:van onze|echte)) (?:klant|opdrachtgever)|\b(?:onze|deze) (?:klus|klant|opdrachtgever|opdracht)\b|\b(?:project|klus|opdracht) (?:in|bij|van)\b|\b(?:net|vandaag|gisteren|deze week) (?:hebben wij |schoon)?(?:schoongemaakt|opgeleverd|afgerond)\b/i;
const STAFF = /\bon(?:ze|s) (?:eigen |vaste |ervaren |vakkundige )*(?:medewerk\p{L}*|schoonm\p{L}*|glazenwasser\p{L}*|collega\p{L}*|team|mensen|vakmensen|vakman|vrouw|man)\b|\bmaak kennis met\b|\bontmoet\b/iu;
/** Wat er mis is als deze tekst bij AI-beeld staat. `people`: er staan of kunnen mensen in het AI-beeld staan. */
export function aiMislead(text: string, people = true): string | null {
  const t = text.replace(/\s+/g, " "), hit = (r: RegExp) => r.exec(t)?.[0].trim(); const a = hit(RESULT); if (a) return `“${a}” hoort bij een echt resultaat, maar dit beeld is met AI gemaakt. Kies een eigen foto of pas de tekst aan.`;
  const b = hit(PROJECT); if (b) return `“${b}” hoort bij een echte opdracht, maar dit beeld is met AI gemaakt. Kies een eigen foto of pas de tekst aan.`; const c = people ? hit(STAFF) : undefined; if (c) return `“${c}” gaat over uw echte mensen, maar dit beeld is met AI gemaakt. Kies een eigen foto, pas de tekst aan, of geef in de beeldbank aan dat er geen mensen op staan.`; return null;
}
/** Een opdracht voor een AI-foto die we niet doorgeven. */
export function promptBlock(p: string): string | null {
  if (RESULT.test(p)) return "Een voor-en-na-beeld moet echt zijn. Gebruik daarvoor uw eigen foto's."; if (/\b(logo|telefoonnummer|websiteadres|webadres|slogan|keurmerk|certificaat|diploma)\b/i.test(p) || /\b(?:met|de|als) (?:de )?tekst\b/i.test(p)) return "Laat tekst, logo's, telefoonnummers en keurmerken weg uit de beschrijving. Die zet het CRM er zelf overheen, zonder fouten.";
  if (/\b(?:foto|portret|gezicht) van (?:de heer|mevrouw|meneer)\b|\b(?:lijkt|lijkend|lijken) op\b/i.test(p)) return "Maak geen beeld van een bestaande persoon. Beschrijf iemand in het algemeen, of gebruik een eigen foto met toestemming."; return null;
}
export const PEOPLE = [{ value: "GEEN", label: "Nee, niemand herkenbaar" }, { value: "TOESTEMMING", label: "Ja, en die gaf toestemming" }, { value: "ZONDER", label: "Ja, maar zonder toestemming" }] as const;

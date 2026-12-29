// Zet het officiële logo en de lettertypen van de webapp klaar. Zo is er maar één bron voor de huisstijl.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const hier = join(dirname(fileURLToPath(import.meta.url)), ".."), web = join(hier, "..", "web"), uit = join(hier, "assets"); mkdirSync(uit, { recursive: true });
for (const [van, naar] of [["public/logo-wit.png", "logo-wit.png"], ["public/icon-192.png", "icon.png"], ["assets/fonts/bricolage-grotesque-latin-700-normal.woff", "titel.woff"], ["assets/fonts/instrument-sans-latin-500-normal.woff", "tekst.woff"], ["assets/fonts/instrument-sans-latin-700-normal.woff", "tekst-vet.woff"]]) copyFileSync(join(web, van), join(uit, naar));
if (!existsSync(join(uit, "icon.ico"))) throw new Error("assets/icon.ico ontbreekt");

import { MockVideo } from "../tests/mock-video";
/** Alleen voor browsertests: nagebootste ElevenLabs, Runway, Kling, Google en HeyGen op één poort. Start de CRM-server met de variabelen die hieronder worden getoond. */
const m = new MockVideo(); void m.start(4703).then(() => console.log("Nagebootste videodiensten klaar", m.url));

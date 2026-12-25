// Bedient de echte APK op een (gesimuleerde) Android-telefoon. Fictieve gegevens, eigen testserver.
// Gebruik: node android.js <tijd|ritten|smtp|business> <apk> <uitvoermap>
const { _android } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const [app, apk, uit] = process.argv.slice(2);
const A = {
  tijd: { pkg: "nl.cleanschoonmaakbedrijf.tijdregistratie", port: 8120 },
  ritten: { pkg: "nl.cleanschoonmaakbedrijf.rittenregistratie", port: 8130 },
  smtp: { pkg: "nl.cleanschoonmaakbedrijf.smtp", port: 8110 },
  business: { pkg: "nl.cleanschoonmaakbedrijf.office" },
}[app];
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8" });
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
const uitslag = [];
const ok = (naam, goed, extra = "") => { uitslag.push({ naam, goed: !!goed, extra }); console.log(`${goed ? "OK  " : "FOUT"} ${naam} ${extra}`); };
const base = `http://127.0.0.1:${A.port}`;
let owner;
const api = async (p, body, tok = owner, method) => {
  const r = await fetch(base + p, { method: method || (body ? "POST" : "GET"), headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${p}: ${r.status} ${JSON.stringify(j)}`);
  return j;
};
const gps = (lat, lon) => adb("emu", "geo", "fix", String(lon), String(lat));
const schermen = () => adb("shell", "dumpsys", "activity", "activities").includes(A.pkg);

(async () => {
  fs.mkdirSync(uit, { recursive: true });
  const [dev] = await _android.devices();
  const foto = async (n) => fs.writeFileSync(path.join(uit, `${app}-${n}.png`), await dev.screenshot());
  adb("install", "-r", apk);
  ok("Installeren", adb("shell", "pm", "list", "packages", A.pkg).includes(A.pkg));
  const start = () => adb("shell", "monkey", "-p", A.pkg, "-c", "android.intent.category.LAUNCHER", "1");
  adb("logcat", "-c");
  if (app === "tijd" || app === "ritten") for (const r of ["CAMERA", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"]) adb("shell", "pm", "grant", A.pkg, `android.permission.${r}`);
  start();
  await wacht(12000);
  await foto("1-start");

  if (app === "business") {
    ok("Starten", schermen());
    let xml = "";
    // de eerste keer zet Android de toegankelijkheidsinformatie van de webpagina pas aan
    for (let i = 0; i < 6 && !/EditText/.test(xml); i++) { await wacht(4000); try { adb("shell", "uiautomator", "dump", "/sdcard/ui.xml"); xml = adb("shell", "cat", "/sdcard/ui.xml"); } catch (e) { console.log(String(e).slice(0, 200)); } }
    console.log((xml.match(/(?:class|text|hint)="[^"]+"/g) || []).join(" ").slice(0, 1500));
    ok("Instelscherm voor serveradres", /server/i.test(xml) && /EditText/.test(xml));
  } else {
    owner = (await api("/api/auth/login", { email: "eigenaar@test.local", password: "Eigenaar-Test-123" }, null)).token;
    let mail = "eigenaar@test.local", pw = "Eigenaar-Test-123", loc, emp, tagUrl;
    const T = Date.now() % 100000;
    if (app === "tijd") {
      emp = await api("/api/employees", { name: "Piotr Fictief", personnel_number: `P${T}`, hourly_wage: 16 });
      mail = `piotr${T}@test.local`; pw = "Medewerker-Test-1";
      await api("/api/admin/users", { email: mail, name: emp.name, role: "medewerker", password: pw, person_id: emp.id });
      const c = await api("/api/customers", { name: "Testklant" });
      loc = await api("/api/locations", { customer_id: c.id, name: "Kantoor Testlaan", address: "Testlaan 1", city: "Teststad", lat: 52.09, lon: 5.23, checklist: ["Stofzuigen", "Sanitair"] });
      const tag = await api("/api/nfc-tags", { location_id: loc.id, label: "Voordeur" });
      tagUrl = (await api(`/api/nfc-tags/${tag.id}/program`, {})).url;
      await api("/api/admin/settings/registratie", { locatiecontrole: "waarschuwen", nfc_dubbele_scan_seconden: 5 }, owner, "PUT").catch((e) => console.log(String(e)));
    }
    if (app === "ritten") {
      const d = await api("/api/drivers", { name: "Chauffeur Fictief" });
      mail = `chauffeur${T}@test.local`; pw = "Chauffeur-Test-1";
      await api("/api/admin/users", { email: mail, name: d.name, role: "chauffeur", password: pw, person_id: d.id });
      await api("/api/vehicles", { plate: `T${String(T).slice(-2).padStart(2, "0")}XZB`, brand: "Testmerk", model: "Proef", start_km: 10000, ownership: "eigendom", available_from: "2024-01-01" });
    }
    let page = await (await dev.webView({ pkg: A.pkg })).page();
    page.on("pageerror", (e) => ok("Geen programmafout", false, String(e)));
    const f = page.locator("form input");
    await f.nth(0).fill(`http://10.0.2.2:${A.port}`);
    await page.locator('input[type="email"]').fill(mail);
    await page.locator('input[type="password"]').fill(pw);
    await page.locator("form button.primary").click();
    await wacht(4000);
    // een nieuw account moet eerst een eigen wachtwoord kiezen
    const pwv = page.locator('input[type="password"]');
    if ((await pwv.count()) === 3) {
      await foto("2-eigen-wachtwoord");
      await pwv.nth(0).fill(pw); pw = "Eigen-Wachtwoord-2";
      await pwv.nth(1).fill(pw); await pwv.nth(2).fill(pw);
      await page.locator("form button.primary").click();
    }
    await page.locator('input[type="password"]').first().waitFor({ state: "detached", timeout: 20000 });
    await wacht(3000);
    ok("Inloggen op de server vanaf de telefoon", true);
    await foto("2-ingelogd");
    const mij = async (p) => { const t = (await api("/api/auth/login", { email: mail, password: pw }, null)).token; return api(p, null, t); };
    if (app === "tijd") {
      const { url } = await api(`/api/locations/${loc.id}/codes`);
      execFileSync("python3", ["-c", "import qrcode,sys; qrcode.make(sys.argv[1], box_size=12, border=4).save(sys.argv[2])", url, path.join(uit, "qr.png")]);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=640x480:rate=15:duration=3", "-pix_fmt", "yuv420p", path.join(uit, "werk.mp4")]);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=640x480", "-frames:v", "1", path.join(uit, "werk.png")]);
      // NFC: Android geeft een gescande tag met deze opdracht door aan de app; alleen de chip zelf ontbreekt hier
      const tik = () => adb("shell", "am", "start", "-a", "android.nfc.action.NDEF_DISCOVERED", "-d", tagUrl, "-n", `${A.pkg}/.MainActivity`);
      gps(52.0901, 5.2301); await wacht(1500);
      tik(); await wacht(6000);
      let s = await mij("/api/me/status");
      ok("Inklokken na NFC-opdracht van Android", s.actief && s.actief.klant === "Testklant");
      await foto("3-ingeklokt-nfc");
      await page.evaluate(() => { const b = document.querySelector(".modal .close, .done button, .overlay button"); b && b.click(); });
      await wacht(6000); tik(); await wacht(6000);
      s = await mij("/api/me/status");
      ok("Uitklokken na tweede NFC-opdracht", !s.actief);
      await foto("4-uitgeklokt-nfc");
      // schoon beginnen, zoals na het heropenen van de app
      adb("shell", "am", "force-stop", A.pkg); start(); await wacht(8000);
      page = await (await dev.webView({ pkg: A.pkg })).page();
      ok("Nog ingelogd na opnieuw openen", (await page.locator('input[type="password"]').count()) === 0);
      // QR-scanner met de camera van de telefoon
      await page.locator(".qr-btn, button:has-text('QR')").first().click(); await wacht(1500);
      if (!(await page.locator("video").count())) await page.locator("button:has-text('QR')").first().click().catch(() => {});
      await wacht(5000);
      const v = await page.evaluate(() => { const e = document.querySelector("video"); return e && { w: e.videoWidth, t: e.currentTime }; });
      ok("Camera opent en geeft beeld", v && v.w > 0 && v.t > 0, JSON.stringify(v));
      await foto("5-camera");
      await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(path.join(uit, "qr.png"));
      await wacht(3000);
      await page.locator("button.clock-btn.in, button:has-text('INKLOKKEN')").first().click();
      await wacht(5000);
      s = await mij("/api/me/status");
      ok("QR-code lezen en inklokken", !!s.actief);
      await foto("6-ingeklokt-qr");
      page.reload(); await wacht(5000);
      await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles(path.join(uit, "werk.png"));
      await wacht(4000);
      await page.locator('input[type="file"][accept="video/*"]').first().setInputFiles(path.join(uit, "werk.mp4"));
      await wacht(6000);
      const e = await api(`/api/entries/${s.actief.id}`);
      ok("Foto uploaden", e.fotos.some((x) => x.mime.startsWith("image/")));
      ok("Video uploaden", e.fotos.some((x) => x.mime === "video/mp4"), JSON.stringify(e.fotos.map((x) => x.mime)));
      ok("Gps-afstand bij inklokken", e.start_distance_m != null && e.start_distance_m < 100, `${e.start_distance_m} m`);
      await foto("7-foto-video");
      // zonder bereik: scan wordt bewaard en later verzonden
      adb("shell", "cmd", "connectivity", "airplane-mode", "enable"); await wacht(5000);
      tik(); await wacht(6000); await foto("8-zonder-bereik");
      ok("Zonder bereik nog niet op de server", !!(await mij("/api/me/status")).actief);
      adb("shell", "cmd", "connectivity", "airplane-mode", "disable"); await wacht(20000);
      ok("Na herstel van bereik alsnog verzonden", !(await mij("/api/me/status")).actief);
      await foto("9-weer-bereik");
    }
    if (app === "ritten") {
      gps(52.09, 5.23);
      await page.locator("button.big-btn.green").click();
      await wacht(1500);
      await page.locator('input[type="checkbox"]').last().check();
      const velden = await page.locator("form input:not([type=checkbox]):not([type=file])").evaluateAll((l) => l.map((x) => ({ v: x.value, t: x.type, p: x.placeholder })));
      console.log(JSON.stringify(velden));
      const adres = page.locator("label:has-text('Vertrekadres') input, .field:has-text('Vertrekadres') input").first();
      await adres.fill("Testlaan 1, Teststad");
      await page.locator("form button:has-text('Start rit')").click(); await wacht(4000);
      let s = await mij("/api/me/status");
      ok("Rit starten met gps na eigen keuze", s.actief && s.actief.gps === true);
      for (let i = 1; i <= 20; i++) { gps(52.09 + i * 0.002, 5.23 + i * 0.002); await wacht(2200); }
      await foto("3-rit-gps");
      const oud = new Date(Date.now() - 864e5 * 2).toISOString().slice(0, 10);
      const rit = (await api(`/api/trips?d_from=${oud}&d_to=2100-01-01`));
      const l = Array.isArray(rit) ? rit : rit.ritten; const t = await api(`/api/trips/${l[0].id}`);
      const p = t.punten || t.points || t.route || [];
      ok("Gps-route komt op de server aan", p.length >= 5, `${p.length} punten`);
      await page.locator("button.big-btn.red").click(); await wacht(1500);
      ok("Stopscherm opent", await page.locator("form").count());
      await foto("4-rit-stoppen");
    }
    if (app === "smtp") ok("Overzicht zichtbaar", (await page.locator("body").innerText()).length > 100);
    ok("App draait nog", schermen());
  }
  const log = adb("logcat", "-d", "-b", "crash");
  ok("Geen crash in het logboek", !log.includes(A.pkg), log.slice(0, 500));
  fs.writeFileSync(path.join(uit, `${app}.json`), JSON.stringify(uitslag, null, 1));
  await dev.close();
  process.exit(uitslag.every((x) => x.goed) ? 0 : 1);
})().catch(async (e) => {
  console.error(e);
  try { fs.writeFileSync(path.join(uit, `${app}-fout.png`), execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 5e7 })); } catch {}
  process.exit(1);
});

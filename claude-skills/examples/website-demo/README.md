# Websitevoorbeeld: Zuiderzon Creatief (fictief)

Gemaakt met `website-developer/scripts/new-site.sh` en daarna aangepast: merknaam, koptekst en accentkleur `#f2c14e`.
Het contrast is gecontroleerd met `website-designer/scripts/contrast.mjs`: 11.4:1, AAA.

```bash
npm install
npm run dev                         # http://localhost:5173
npm run build                       # → dist/
node tools.mjs website-developer/scripts/audit.mjs --dir dist --screenshots shots/
```

Inhoud: een hero met lazy geladen Three.js, GSAP SplitText en scroll-reveals, parallax, een portfolio, een stappenplan en
een contactformulier met validatie, honeypot en toestemming. Verder SEO (meta, OG, JSON-LD, sitemap), CSP en ondersteuning voor reduced motion.
Auditresultaat: 35/35 geslaagd, axe WCAG 2.1 AA zonder overtredingen, CLS 0, initiële JS ~2.4 kB plus 47 kB GSAP (gzip).

Het formulier verstuurt pas iets als `VITE_FORM_ENDPOINT` in `.env` staat. Er wordt niets automatisch gepubliceerd.

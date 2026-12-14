# Componenten en motion: overdrachtschecklist

Per component: states (default, hover, focus-visible, active, disabled, loading, error), responsive gedrag,
toegankelijkheid (rol, label, toetsenbord), en motion (trigger, duur, easing, reduced-motion-variant).

- [ ] Header / navigatie (sticky, mobiel menu met focus-trap, skip-link)
- [ ] Hero (H1, lead, primaire + secundaire CTA, media/3D met fallback)
- [ ] Knoppen (primair, secundair, ghost, icoon met aria-label), min. 44x44 px
- [ ] Kaarten / features
- [ ] Portfolio / galerij (afbeeldingen met alt, width/height, lazy)
- [ ] Testimonials / logo's
- [ ] Stappenplan / tijdlijn
- [ ] Formulier (labels, fouttekst via aria-live, honeypot, toestemming)
- [ ] Footer (contact, juridisch, sociale links)
- [ ] Taalwisselaar (lang/hreflang, RTL-layout voor ar)

Motion-principes: reveals 600-900 ms `--ease-out`, micro-interacties 150-300 ms, staggers ≤ 120 ms,
geen beweging > 5 s zonder pauzeknop, geen flitsen > 3x per seconde.

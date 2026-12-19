# Ecom with Assia — website

Static, dependency-free website (HTML/CSS/JS). Served by GitHub Pages at `/ecomwithassia/`.

## Pages
`index.html` (landing), `programs.html`, `about.html`, `pricing.html`, `contact.html`, `privacy.html`, `terms.html`.

## Before launch
1. **Forms & checkout** — fill in `assets/js/config.js`:
   - `formEndpoint`: e.g. a Formspree / Make / n8n webhook URL (join, contact and newsletter forms POST JSON here).
   - `contactEmail`: public e-mail address (fallback + contact links).
   - `checkout.starter|pro|mentorship`: payment links. If set, plan buttons go straight to checkout; otherwise they open the application form.
2. **Testimonials** — the student stories on the homepage are layout examples (marked "Example"). Replace with real, approved results.
3. **Prices** — edit in `pricing.html` (`data-price-monthly` / `data-price-yearly`).
4. **Assia's photo & story** — replace the monogram in `index.html` and `about.html` with `<img src="assets/img/assia.jpg" alt="…">` and update the story text.
5. **Socials** — replace the `href="#"` social links in the footer and contact page.
6. **Legal pages** — complete company details and have them reviewed.

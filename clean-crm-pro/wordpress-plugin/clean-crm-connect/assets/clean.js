(function () {
  "use strict";
  var cfg = window.cleanCrm || {}, d = document, w = window, COOKIE = "clean_herkomst", CHOICE = "clean_toestemming", loaded = false, sent = false, start = Date.now();
  var each = function (l, f) { Array.prototype.forEach.call(l, f); };
  var getCookie = function (n) { var m = d.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : null; };
  var setCookie = function (n, v, days) { d.cookie = n + "=" + encodeURIComponent(v) + ";path=/;max-age=" + days * 86400 + ";samesite=lax" + (location.protocol === "https:" ? ";secure" : ""); };
  var id = function () { return w.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); };

  /* Toestemming: de cookiemelding van de website is leidend. Zonder antwoord geldt nee. */
  function consent() {
    try {
      if (typeof w.wp_has_consent === "function") return w.wp_has_consent("marketing");
      if (typeof w.cmplz_has_consent === "function") return w.cmplz_has_consent("marketing");
      if (typeof w.getCkyConsent === "function") { var c = w.getCkyConsent(); return !!(c && c.categories && c.categories.advertisement); }
      if (w.Cookiebot && w.Cookiebot.consent) return !!w.Cookiebot.consent.marketing;
    } catch (e) { return false; }
    return getCookie(CHOICE) === "alles";
  }

  function params() { var o = {}, q = new URLSearchParams(location.search); ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"].forEach(function (k) { var v = q.get(k); if (v) o[k] = v.slice(0, 280); }); return o; }
  function origin() { try { return JSON.parse(getCookie(COOKIE) || "null"); } catch (e) { return null; } }
  function remember() {
    var now = params(), old = origin(), has = Object.keys(now).length > 0;
    if (!old || has) { var ext = d.referrer && d.referrer.indexOf(location.origin) !== 0 ? d.referrer.slice(0, 280) : ""; old = Object.assign({ v: old && old.v ? old.v : id(), landing: (location.origin + location.pathname).slice(0, 280), referrer: ext }, now); }
    old.ok = 1; old.eid = old.eid || id(); setCookie(COOKIE, JSON.stringify(old), 90); return old;
  }
  function event(type) {
    if (!cfg.track || !cfg.event) return;
    var o = origin(), body = JSON.stringify({ type: type, page: location.href.slice(0, 900), visitor: o ? o.v : "" });
    if (navigator.sendBeacon) navigator.sendBeacon(cfg.event, new Blob([body], { type: "application/json" })); else fetch(cfg.event, { method: "POST", headers: { "content-type": "application/json" }, body: body, keepalive: true });
    if (type === "BEZOEK") return;
    if (consent()) { if (w.gtag) w.gtag("event", type === "BELLEN" ? "telefoon_klik" : "whatsapp_klik", { page_location: location.href }); if (w.fbq) w.fbq("track", "Contact"); if (w.ttq && w.ttq.track) w.ttq.track("Contact"); if (w.dataLayer) w.dataLayer.push({ event: "clean_" + type.toLowerCase() }); }
  }

  function script(src) { var s = d.createElement("script"); s.async = true; s.src = src; d.head.appendChild(s); }
  /* Externe metingen laden pas na toestemming, en niet als de website ze zelf al laadt. */
  function vendors() {
    if (loaded) return; loaded = true; w.dataLayer = w.dataLayer || [];
    if (cfg.gtm && !d.querySelector('script[src*="gtm.js"]')) { w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" }); script("https://www.googletagmanager.com/gtm.js?id=" + encodeURIComponent(cfg.gtm)); }
    if (cfg.ga4 && !d.querySelector('script[src*="gtag/js?id=' + cfg.ga4 + '"]')) { w.gtag = w.gtag || function () { w.dataLayer.push(arguments); }; w.gtag("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" }); w.gtag("js", new Date()); w.gtag("config", cfg.ga4); script("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(cfg.ga4)); }
    if (cfg.meta && !w.fbq) { var n = (w.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }); w._fbq = w._fbq || n; n.push = n; n.loaded = true; n.version = "2.0"; n.queue = []; script("https://connect.facebook.net/nl_NL/fbevents.js"); w.fbq("init", cfg.meta); w.fbq("track", "PageView"); }
    if (cfg.tiktok && !w.ttq) { w.TiktokAnalyticsObject = "ttq"; var t = (w.ttq = []); t.methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"]; t.setAndDefer = function (o, m) { o[m] = function () { o.push([m].concat(Array.prototype.slice.call(arguments, 0))); }; }; t.methods.forEach(function (m) { t.setAndDefer(t, m); }); t._i = {}; t._i[cfg.tiktok] = []; t._i[cfg.tiktok]._u = "https://analytics.tiktok.com/i18n/pixel/events.js"; t._t = {}; t._t[cfg.tiktok] = +new Date(); t._o = {}; t._o[cfg.tiktok] = {}; script("https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=" + encodeURIComponent(cfg.tiktok) + "&lib=ttq"); w.ttq.page(); }
    if (cfg.linkedin && !w._linkedin_data_partner_ids) { w._linkedin_partner_id = cfg.linkedin; w._linkedin_data_partner_ids = [cfg.linkedin]; w.lintrk = function (a, b) { w.lintrk.q.push([a, b]); }; w.lintrk.q = []; script("https://snap.licdn.com/li.lms-analytics/insight.min.js"); }
  }
  function lead(eid) {
    if (!consent()) return; var o = origin() || {}; eid = eid || o.eid;
    if (w.gtag) w.gtag("event", "generate_lead", { page_location: location.href }); if (w.fbq) w.fbq("track", "Lead", {}, eid ? { eventID: eid } : undefined); if (w.ttq && w.ttq.track) w.ttq.track("SubmitForm"); if (w.dataLayer) w.dataLayer.push({ event: "clean_aanvraag" });
    if (o.ok) { o.eid = id(); setCookie(COOKIE, JSON.stringify(o), 90); }
  }

  function apply() {
    if (!cfg.track) return;
    if (consent()) { remember(); vendors(); } else if (getCookie(COOKIE)) { d.cookie = COOKIE + "=;path=/;max-age=0"; }
    if (!sent && (cfg.landing || params().utm_campaign)) { sent = true; event("BEZOEK"); }
  }

  /* Eigen, eenvoudige cookiemelding. Weigeren is even makkelijk als toestaan. */
  function banner() {
    if (!cfg.banner || getCookie(CHOICE) || typeof w.wp_has_consent === "function" || typeof w.cmplz_has_consent === "function" || w.Cookiebot || w.getCkyConsent) return;
    var b = d.createElement("div"); b.className = "clean-cookie"; b.setAttribute("role", "region"); b.setAttribute("aria-label", "Cookies");
    b.innerHTML = '<p>Mogen wij meten welke advertenties en pagina’s goed werken? Daarvoor gebruiken wij cookies van onszelf en van advertentieplatformen. <a></a></p><div><button type="button" data-k="nodig">Alleen noodzakelijk</button><button type="button" data-k="alles">Toestaan</button></div>';
    var a = b.querySelector("a"); if (cfg.privacy) { a.href = cfg.privacy; a.textContent = "Meer uitleg"; } else a.remove();
    each(b.querySelectorAll("button"), function (x) { x.addEventListener("click", function () { setCookie(CHOICE, x.getAttribute("data-k"), 180); b.remove(); apply(); }); }); d.body.appendChild(b);
  }
  d.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]"); if (e.target.closest && e.target.closest("[data-clean-cookies]")) { e.preventDefault(); d.cookie = CHOICE + "=;path=/;max-age=0"; banner(); return; } if (!a) return; var h = a.getAttribute("href");
    if (/^tel:/i.test(h)) event("BELLEN"); else if (/^(https?:)?\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i.test(h) || /^whatsapp:/i.test(h)) event("WHATSAPP");
  }, true);
  ["wp_listen_for_consent_change", "cmplz_status_change", "cmplz_fire_categories", "cookieyes_consent_update"].forEach(function (n) { d.addEventListener(n, function () { setTimeout(apply, 50); }); }); ["CookiebotOnAccept", "CookiebotOnDecline"].forEach(function (n) { w.addEventListener(n, apply); });

  function forms() {
    each(d.querySelectorAll("form.clean-form"), function (f) {
      var err = f.querySelector(".clp-err"), btn = f.querySelector("button[type=submit]"), text = btn.textContent; f.noValidate = true;
      var fail = function (m, k) { err.textContent = m; err.hidden = false; each(f.elements, function (x) { x.removeAttribute("aria-invalid"); }); var x = k && f.elements[k]; if (x) { x.setAttribute("aria-invalid", "true"); x.focus(); } };
      f.addEventListener("submit", function (e) {
        e.preventDefault(); if (btn.disabled) return; f.elements.clean_tijd.value = Math.round((Date.now() - start) / 1000); f.elements.clean_pagina.value = location.href; err.hidden = true; btn.disabled = true; btn.textContent = "Bezig met versturen";
        var o = {}; new FormData(f).forEach(function (v, k) { o[k] = v; });
        fetch(f.getAttribute("data-rest"), { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(o) }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (r) {
          if (!r.ok) { fail(r.j.error || "Versturen is niet gelukt. Bel ons gerust.", r.j.field); return; }
          lead(r.j.eid); var t = f.parentNode.querySelector("template"), box = f.parentNode; var n = t.content.cloneNode(true); each(box.querySelectorAll("h2,.clp-form__s"), function (x) { x.remove(); }); f.remove(); box.appendChild(n); var done = box.querySelector(".clp-done"); if (done) done.focus();
        }).catch(function () { fail("Er is geen verbinding. Controleer uw internet en probeer het opnieuw."); }).finally(function () { btn.disabled = false; btn.textContent = text; });
      });
    });
    var bar = d.querySelector(".clp-bar"), form = d.querySelector(".clp-form"); if (bar && form && "IntersectionObserver" in w) new IntersectionObserver(function (l) { bar.classList.toggle("clp-bar--weg", l[0].isIntersecting); }, { rootMargin: "0px 0px -90px 0px" }).observe(form);
    if (w.jQuery) { w.jQuery(d).on("wpformsAjaxSubmitSuccess", function () { lead(); }); w.jQuery(d.body).on("fluentform_submission_success", function () { lead(); }); } d.addEventListener("wpcf7mailsent", function () { lead(); });
  }
  function go() { forms(); banner(); apply(); }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", go); else go();
})();

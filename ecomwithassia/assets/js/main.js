/* ==========================================================================
   Ecom with Assia — interactions
   ========================================================================== */
(() => {
  "use strict";

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const CFG = window.EWA_CONFIG || { formEndpoint: "", contactEmail: "", checkout: {} };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Header + sticky CTA ---------------------------------------------------- */
  const header = $(".site-header");
  const sticky = $(".sticky-cta");
  const onScroll = () => {
    const y = window.scrollY;
    header && header.classList.toggle("scrolled", y > 20);
    if (sticky) {
      const nearEnd = window.innerHeight + y > document.body.scrollHeight - 700;
      sticky.classList.toggle("show", y > 700 && !nearEnd);
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Mobile menu ------------------------------------------------------------ */
  const toggle = $(".nav-toggle");
  const closeMenu = () => {
    document.body.classList.remove("nav-open", "no-scroll");
    toggle && toggle.setAttribute("aria-expanded", "false");
  };
  if (toggle) {
    toggle.addEventListener("click", () => {
      const open = !document.body.classList.contains("nav-open");
      document.body.classList.toggle("nav-open", open);
      document.body.classList.toggle("no-scroll", open);
      toggle.setAttribute("aria-expanded", String(open));
    });
    $$(".mobile-menu a").forEach((a) => a.addEventListener("click", closeMenu));
    window.addEventListener("resize", () => window.innerWidth > 860 && closeMenu());
  }

  /* Split headline words ----------------------------------------------------- */
  $$(".split-words").forEach((el) => {
    let i = 0;
    const words = (text, cls) => {
      const frag = document.createDocumentFragment();
      text.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
        const w = document.createElement("span");
        w.className = "w";
        const inner = document.createElement("span");
        if (cls) inner.className = cls;
        inner.textContent = part;
        inner.style.setProperty("--i", i++);
        w.appendChild(inner);
        frag.appendChild(w);
      });
      return frag;
    };
    Array.from(el.childNodes).forEach((child) => {
      if (child.nodeType === 3) child.replaceWith(words(child.textContent, ""));
      else if (child.nodeType === 1 && child.tagName !== "BR") child.replaceWith(words(child.textContent, child.className));
    });
  });

  /* Reveal on scroll ----------------------------------------------------------- */
  const revealEls = $$(".reveal, .reveal-scale, .split-words, [data-observe]");
  const showEl = (el) => {
    el.classList.add("in-view");
    $$("[data-count]", el).forEach(runCounter);
    if (el.matches("[data-count]")) runCounter(el);
  };
  if ("IntersectionObserver" in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { showEl(e.target); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    revealEls.forEach((el) => io.observe(el));
  } else {
    revealEls.forEach(showEl);
  }

  /* Counters ------------------------------------------------------------------- */
  function runCounter(el) {
    if (el.dataset.counted) return;
    el.dataset.counted = "1";
    const target = parseFloat(el.dataset.count);
    const prefix = el.dataset.prefix || "";
    const suffix = el.dataset.suffix || "";
    const decimals = (el.dataset.count.split(".")[1] || "").length;
    if (reduceMotion) { el.textContent = prefix + target.toFixed(decimals) + suffix; return; }
    const dur = 1800;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min((now - start) / dur, 1);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = prefix + (target * eased).toFixed(decimals) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* Card spotlight ------------------------------------------------------------- */
  $$(".card").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });

  /* Marquee duplicate for seamless loop ----------------------------------------- */
  $$(".marquee-track").forEach((t) => {
    Array.from(t.children).forEach((c) => {
      const clone = c.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      t.appendChild(clone);
    });
  });

  /* Tabs (platform demo) ---------------------------------------------------------- */
  $$("[data-tabs]").forEach((wrap) => {
    const btns = $$('[role="tab"]', wrap);
    const panels = $$('[role="tabpanel"]', wrap);
    let idx = 0, timer = null;
    const activate = (i, focus = false) => {
      idx = (i + btns.length) % btns.length;
      btns.forEach((b, n) => {
        const on = n === idx;
        b.setAttribute("aria-selected", String(on));
        b.tabIndex = on ? 0 : -1;
        // restart progress animation
        const bar = $(".tab-progress", b);
        if (bar) { bar.style.animation = "none"; void bar.offsetWidth; bar.style.animation = ""; }
      });
      panels.forEach((p, n) => p.classList.toggle("active", n === idx));
      panels[idx] && $$("[data-observe]", panels[idx]).forEach((el) => el.classList.add("in-view"));
      if (focus) btns[idx].focus();
    };
    const schedule = () => {
      clearInterval(timer);
      if (!reduceMotion) timer = setInterval(() => !wrap.classList.contains("paused") && activate(idx + 1), 7000);
    };
    btns.forEach((b, n) => {
      b.addEventListener("click", () => { activate(n); schedule(); });
      b.addEventListener("keydown", (e) => {
        if (["ArrowDown", "ArrowRight"].includes(e.key)) { e.preventDefault(); activate(idx + 1, true); schedule(); }
        if (["ArrowUp", "ArrowLeft"].includes(e.key)) { e.preventDefault(); activate(idx - 1, true); schedule(); }
      });
    });
    wrap.addEventListener("mouseenter", () => wrap.classList.add("paused"));
    wrap.addEventListener("mouseleave", () => wrap.classList.remove("paused"));
    activate(0);
    schedule();
  });

  /* Testimonials slider ------------------------------------------------------------- */
  $$("[data-slider]").forEach((slider) => {
    const track = $(".t-track", slider);
    const cards = $$(".t-card", track);
    const dotsWrap = $(".t-dots", slider.parentElement) || $(".t-dots", slider);
    const prev = $("[data-prev]", slider.parentElement);
    const next = $("[data-next]", slider.parentElement);
    let page = 0, timer;
    const perView = () => (window.innerWidth <= 600 ? 1 : window.innerWidth <= 1080 ? 2 : 3);
    const pages = () => Math.max(1, cards.length - perView() + 1);
    const render = () => {
      page = Math.min(page, pages() - 1);
      const gap = 22;
      const w = cards[0].getBoundingClientRect().width + gap;
      track.style.transform = `translateX(${-page * w}px)`;
      if (dotsWrap) {
        dotsWrap.innerHTML = "";
        for (let i = 0; i < pages(); i++) {
          const d = document.createElement("button");
          d.type = "button";
          d.setAttribute("aria-label", `Go to slide ${i + 1}`);
          if (i === page) d.setAttribute("aria-current", "true");
          d.addEventListener("click", () => { page = i; render(); restart(); });
          dotsWrap.appendChild(d);
        }
      }
    };
    const go = (d) => { page = (page + d + pages()) % pages(); render(); };
    const restart = () => { clearInterval(timer); if (!reduceMotion) timer = setInterval(() => go(1), 6000); };
    prev && prev.addEventListener("click", () => { go(-1); restart(); });
    next && next.addEventListener("click", () => { go(1); restart(); });
    // swipe
    let sx = null;
    track.addEventListener("pointerdown", (e) => (sx = e.clientX));
    track.addEventListener("pointerup", (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 40) { go(dx < 0 ? 1 : -1); restart(); }
      sx = null;
    });
    slider.addEventListener("mouseenter", () => clearInterval(timer));
    slider.addEventListener("mouseleave", restart);
    window.addEventListener("resize", render);
    render();
    restart();
  });

  /* FAQ accordion ----------------------------------------------------------------- */
  $$(".faq-item").forEach((item, n) => {
    const q = $(".faq-q", item);
    const a = $(".faq-a", item);
    const id = `faq-a-${n}`;
    a.id = id;
    q.setAttribute("aria-controls", id);
    q.setAttribute("aria-expanded", String(item.classList.contains("open")));
    q.addEventListener("click", () => {
      const open = !item.classList.contains("open");
      const group = item.closest(".faq");
      group && $$(".faq-item.open", group).forEach((o) => { if (o !== item) { o.classList.remove("open"); $(".faq-q", o).setAttribute("aria-expanded", "false"); } });
      item.classList.toggle("open", open);
      q.setAttribute("aria-expanded", String(open));
    });
  });

  /* Billing toggle ------------------------------------------------------------------ */
  const billingBtns = $$("[data-billing]");
  billingBtns.forEach((b) => b.addEventListener("click", () => {
    const mode = b.dataset.billing;
    billingBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $$("[data-price-monthly]").forEach((el) => {
      const val = mode === "yearly" ? el.dataset.priceYearly : el.dataset.priceMonthly;
      el.style.opacity = "0";
      setTimeout(() => { el.textContent = val; el.style.opacity = "1"; }, 180);
    });
    $$("[data-note-monthly]").forEach((el) => {
      el.textContent = mode === "yearly" ? el.dataset.noteYearly : el.dataset.noteMonthly;
    });
  }));

  /* Program filter ------------------------------------------------------------------ */
  const filterBtns = $$("[data-filter]");
  filterBtns.forEach((b) => b.addEventListener("click", () => {
    const f = b.dataset.filter;
    filterBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $$("[data-level]").forEach((card) => {
      const show = f === "all" || card.dataset.level === f;
      card.classList.toggle("hidden", !show);
    });
  }));

  /* Modal (join / apply) --------------------------------------------------------------- */
  const modal = $("#join-modal");
  let lastFocus = null;
  const openModal = (plan) => {
    if (!modal) return;
    lastFocus = document.activeElement;
    const sel = $("select[name=plan]", modal);
    if (sel && plan) sel.value = plan;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("no-scroll");
    setTimeout(() => { const f = $("input:not(.hp input), select", modal); f && f.focus(); }, 80);
  };
  const closeModal = () => {
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("no-scroll");
    lastFocus && lastFocus.focus();
  };
  $$("[data-join]").forEach((btn) => btn.addEventListener("click", (e) => {
    const plan = btn.dataset.join || "";
    const link = plan && CFG.checkout && CFG.checkout[plan];
    if (link) { btn.setAttribute("href", link); return; } // go to checkout
    e.preventDefault();
    if (modal) openModal(plan);
    else window.location.href = `pricing.html${plan ? "#plans" : ""}`;
  }));
  if (modal) {
    $$("[data-close]", modal).forEach((b) => b.addEventListener("click", closeModal));
    document.addEventListener("keydown", (e) => {
      if (!modal.classList.contains("open")) return;
      if (e.key === "Escape") closeModal();
      if (e.key === "Tab") {
        const f = $$("button, a[href], input:not([tabindex='-1']), select, textarea", modal).filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  /* Forms ------------------------------------------------------------------------------ */
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const validateField = (field) => {
    const input = $("input, select, textarea", field);
    if (!input) return true;
    let ok = true;
    const v = (input.value || "").trim();
    if (input.required && !v) ok = false;
    if (ok && input.type === "email" && v && !emailRe.test(v)) ok = false;
    if (ok && input.type === "tel" && v && !/^[+()\d\s-]{7,}$/.test(v)) ok = false;
    field.classList.toggle("invalid", !ok);
    input.setAttribute("aria-invalid", String(!ok));
    return ok;
  };

  $$("form[data-form]").forEach((form) => {
    const status = $(".form-status", form);
    const fields = $$(".field", form);
    fields.forEach((f) => {
      const input = $("input, select, textarea", f);
      input && input.addEventListener("blur", () => validateField(f));
      input && input.addEventListener("input", () => f.classList.contains("invalid") && validateField(f));
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (status) { status.className = "form-status"; status.textContent = ""; }
      const hp = $(".hp input", form);
      if (hp && hp.value) return; // bot

      let valid = fields.map(validateField).every(Boolean);
      const consent = $("input[name=consent]", form);
      if (consent && !consent.checked) { valid = false; consent.closest(".check").style.color = "#f08a83"; }
      else if (consent) consent.closest(".check").style.color = "";
      if (!valid) {
        const first = $(".field.invalid input, .field.invalid select, .field.invalid textarea", form);
        first && first.focus();
        return;
      }

      const data = Object.fromEntries(new FormData(form).entries());
      delete data._gotcha;
      data._form = form.dataset.form;
      data._page = location.pathname;
      const btn = $("button[type=submit]", form);
      const label = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }

      const done = (ok, msg) => {
        if (btn) { btn.disabled = false; btn.innerHTML = label; }
        if (status) { status.className = `form-status ${ok ? "ok" : "err"}`; status.textContent = msg; }
        if (ok) form.reset();
      };

      if (CFG.formEndpoint) {
        try {
          const res = await fetch(CFG.formEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify(data),
          });
          if (!res.ok) throw new Error(String(res.status));
          done(true, form.dataset.success || "Thank you! We received your message and will get back to you soon.");
        } catch (err) {
          done(false, "Something went wrong while sending. Please try again in a moment.");
        }
        return;
      }

      if (CFG.contactEmail) {
        const subject = encodeURIComponent(`[Ecom with Assia] ${data._form}${data.plan ? " – " + data.plan : ""}`);
        const body = encodeURIComponent(Object.entries(data).filter(([k]) => !k.startsWith("_") && k !== "consent").map(([k, v]) => `${k}: ${v}`).join("\n"));
        window.location.href = `mailto:${CFG.contactEmail}?subject=${subject}&body=${body}`;
        done(true, "Your e-mail app has opened with your message — just press send.");
        return;
      }

      done(false, "This form is not connected yet. Please reach out via our social channels for now.");
    });
  });

  /* Contact e-mail links from config -------------------------------------------------------- */
  $$("[data-email]").forEach((el) => {
    if (CFG.contactEmail) { el.href = `mailto:${CFG.contactEmail}`; const t = $("[data-email-text]", el); t && (t.textContent = CFG.contactEmail); }
  });

  /* Year ------------------------------------------------------------------------------------ */
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
})();

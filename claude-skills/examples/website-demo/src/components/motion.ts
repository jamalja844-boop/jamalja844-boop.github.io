import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

export function initMotion(reduceMotion: boolean): void {
  if (reduceMotion) return; // inhoud is standaard zichtbaar; geen animatie nodig

  // Koptekst: letters schuiven omhoog
  document.querySelectorAll<HTMLElement>("[data-split]").forEach((el) => {
    const split = SplitText.create(el, { type: "words,chars", mask: "words" });
    gsap.from(split.chars, { yPercent: 110, duration: 1.1, ease: "expo.out", stagger: 0.018, delay: 0.15 });
  });

  // Elementen onthullen bij scrollen
  gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
    gsap.from(el, {
      y: 40, autoAlpha: 0, duration: 0.9, ease: "power3.out",
      scrollTrigger: { trigger: el, start: "top 88%", once: true },
    });
  });

  // Parallax-lagen
  gsap.utils.toArray<HTMLElement>(".parallax-layer").forEach((layer) => {
    const speed = Number(layer.dataset.speed ?? 0.2);
    gsap.to(layer, {
      yPercent: speed * 100, ease: "none",
      scrollTrigger: { trigger: layer.parentElement, start: "top bottom", end: "bottom top", scrub: true },
    });
  });
  gsap.from(".parallax-text", {
    scale: 0.85, autoAlpha: 0.3, ease: "none",
    scrollTrigger: { trigger: ".parallax-band", start: "top 80%", end: "center center", scrub: true },
  });
}

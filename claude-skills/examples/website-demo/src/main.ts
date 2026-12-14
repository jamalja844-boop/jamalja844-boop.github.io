import "./styles/main.css";
import { initMotion } from "./components/motion";
import { initForm } from "./components/form";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

document.querySelectorAll<HTMLElement>("[data-year]").forEach((el) => (el.textContent = String(new Date().getFullYear())));

// Header-achtergrond na scrollen
const header = document.querySelector<HTMLElement>("[data-header]");
const onScroll = () => header?.classList.toggle("is-scrolled", window.scrollY > 40);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

initMotion(reduceMotion);
initForm(document.querySelector<HTMLFormElement>("#contact-form"));

// Three.js pas laden als de hero zichtbaar is en beweging is toegestaan (sneller eerste laden)
const canvas = document.querySelector<HTMLCanvasElement>("#hero-3d");
if (canvas && !reduceMotion) {
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      import("./components/hero3d").then((m) => m.initHero3D(canvas)).catch((err) => console.warn("3D niet beschikbaar:", err));
    }
  });
  io.observe(canvas);
}

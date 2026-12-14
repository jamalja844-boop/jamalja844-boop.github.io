// Veilig contactformulier: validatie, honeypot, rate-limit in de client, geen geheimen in de browser.
// Server-side MOET dezelfde validatie plus spamcontrole opnieuw doen (vertrouw nooit de client).
const ENDPOINT = import.meta.env.VITE_FORM_ENDPOINT as string | undefined;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function initForm(form: HTMLFormElement | null): void {
  if (!form) return;
  const status = form.querySelector<HTMLElement>("#form-status");
  let lastSubmit = 0;

  const setStatus = (msg: string) => { if (status) status.textContent = msg; };
  const invalid = (el: HTMLInputElement | HTMLTextAreaElement, bad: boolean) => {
    el.setAttribute("aria-invalid", String(bad));
    return bad;
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    if (String(data.get("website") ?? "") !== "") return; // honeypot ingevuld -> bot
    const name = form.elements.namedItem("name") as HTMLInputElement;
    const email = form.elements.namedItem("email") as HTMLInputElement;
    const message = form.elements.namedItem("message") as HTMLTextAreaElement;
    const consent = form.elements.namedItem("consent") as HTMLInputElement;
    const errors = [
      invalid(name, name.value.trim().length < 2) && "Vul je naam in.",
      invalid(email, !EMAIL.test(email.value.trim())) && "Vul een geldig e-mailadres in.",
      invalid(message, message.value.trim().length < 10) && "Je bericht is te kort (minimaal 10 tekens).",
      !consent.checked && "Geef toestemming voor het verwerken van je gegevens.",
    ].filter(Boolean) as string[];
    if (errors.length) { setStatus(errors.join(" ")); (form.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus(); return; }
    if (Date.now() - lastSubmit < 15000) { setStatus("Even geduld, je bericht wordt al verwerkt."); return; }
    lastSubmit = Date.now();

    if (!ENDPOINT) { setStatus("Formulier staat in testmodus: stel VITE_FORM_ENDPOINT in om berichten te versturen."); return; }
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ name: name.value.trim(), email: email.value.trim(), message: message.value.trim() }),
      });
      if (!res.ok) throw new Error(String(res.status));
      form.reset();
      setStatus("Bedankt! We nemen binnen twee werkdagen contact op.");
    } catch {
      setStatus("Versturen is mislukt. Probeer het later opnieuw of mail ons direct.");
    }
  });
}

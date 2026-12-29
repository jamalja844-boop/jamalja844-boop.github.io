# Koppelingen: wat werkt en wat u zelf moet regelen

Alle koppelingen staan uit totdat u ze instelt. Sleutels bewaart het CRM versleuteld op uw eigen server. Zet ze nooit in de chat, in een e-mail of in GitHub.

"Echt getest" betekent: gebruikt met een echt account of de echte dienst. De andere koppelingen zijn getest met een nagebouwde server die antwoordt volgens de documentatie van de aanbieder. Probeer die eerst zelf met een klein voorbeeld.

| Koppeling | Waarvoor | Wat u nodig heeft | Echt getest |
| --- | --- | --- | --- |
| E-mail (IMAP en SMTP) | Mail lezen, offertes en facturen versturen | Mailadres, servergegevens en wachtwoord of app-wachtwoord | Ja, met een eigen testmailserver |
| Google en Microsoft 365 | Mail en agenda | Een app-registratie bij Google of Microsoft | Nee |
| Claude Code en Codex | Werken in het CRM vanuit deze programma's | Uw abonnement | Ja, tegen de testomgeving |
| Claude (claude.ai) en ChatGPT | Hetzelfde, vanuit de app | Uw abonnement en een CRM dat via https bereikbaar is | Nee |
| CLEAN AI in het CRM | Teksten en vragen in het CRM zelf | API-sleutel, of een eigen model op uw server | Nee |
| WordPress | Aanvragen van de website en landingspagina's | De plugin CLEAN CRM Connect en een applicatiewachtwoord | Ja, met een testwebsite. Niet op uw echte website |
| Meta (Facebook en Instagram) | Advertenties en berichten | Meta-app, toegangscode, advertentieaccount en pagina | Nee |
| Metricool | Berichten inplannen op sociale media | Abonnement met API-toegang en een sleutel | Nee |
| ElevenLabs | Stemmen bij video's | Betaald account en sleutel | Nee |
| HeyGen, Runway, Kling, Google | AI-presentator, bewegend beeld en foto's | Betaald account en sleutel | Nee |
| Jortt | Klanten en facturen in uw boekhouding | Jortt-account met API-toegang | Nee |
| WhatsApp Business | Berichten versturen | Meta-bedrijfsaccount en een apart telefoonnummer | Nee |
| Uren-app en Clean SMTP | Uw bestaande Clean-apps | Adres en sleutel van die apps | Nee |
| Betaal-QR | Klant betaalt met de bank-app | Alleen uw IBAN | De code is teruggelezen in de test. Niet met een echte bank-app |

## Nog niet gebouwd

- Adverteren via Google, YouTube, Microsoft, TikTok en LinkedIn.
- Google Search Console.
- "Sign in with ChatGPT" in het CRM. Dat mag pas na toestemming van OpenAI.
- Een Claude-abonnement gebruiken in het CRM zelf. Anthropic staat dat niet toe. Gebruik de koppeling bij [AI koppelen](ai-koppelen.md).
- Een betaalprovider zoals Mollie. Die komt er alleen als u daarom vraagt.

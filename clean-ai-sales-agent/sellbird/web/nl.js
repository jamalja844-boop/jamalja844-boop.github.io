// Clean AI Sales Agent: Dutch for the Sellbird dashboard.
// An overlay rather than a fork of app.js, so an upstream update keeps
// working: exact UI strings and a few patterns are translated in text
// nodes and in placeholder / aria-label / title attributes, also when
// app.js draws a screen later (MutationObserver). Text people wrote
// (emails, replies, notes) is never touched: only exact matches change.
// shortcut: long help paragraphs and newly added upstream strings stay
// English until they are added here; extend NL below when you see one.
(function () {
  const NL = {
    // Dock, places and screens
    'Today': 'Vandaag', 'Outbound': 'Uitgaand', 'Inbound': 'Inkomend', 'People': 'Personen',
    'Calendar': 'Agenda', 'Numbers': 'Cijfers', 'Set up': 'Instellen', 'Setup': 'Instellen',
    'Waiting for you': 'Wacht op u', 'Replies': 'Reacties', 'Campaigns': 'Campagnes',
    'Find businesses': 'Bedrijven zoeken', 'Signals': 'Signalen', 'Social': 'Social media',
    'Leads': 'Leads', 'Texts': 'Sms-berichten', 'Mentions': 'Vermeldingen', 'Companies': 'Bedrijven',
    'Overview': 'Overzicht', 'Model usage': 'AI-gebruik', 'Activity': 'Activiteit', 'Help': 'Help',
    'Your company': 'Uw bedrijf', 'Inboxes': 'Mailboxen', 'Sending and keys': 'Verzenden en sleutels',
    'Limits': 'Limieten', 'Limits and rules': 'Limieten en regels', 'Texting': 'Sms',
    'Engine': 'Motor', 'Your agent': 'Uw AI-assistent', 'Everything Sellbird does': 'Alles wat de agent doet',
    'Events and webhooks': 'Gebeurtenissen en webhooks', 'Email records': 'E-mail-DNS-records',
    'Never email': 'Nooit mailen', 'Texting and consent': 'Sms en toestemming',
    'Refresh this page': 'Deze pagina vernieuwen', 'Refresh': 'Vernieuwen',
    'Today, 1 waiting': 'Vandaag, 1 wacht', 'Next (right arrow)': 'Volgende (pijl rechts)',
    'Previous (left arrow)': 'Vorige (pijl links)', 'Today (T)': 'Vandaag (T)',

    'Conversations': 'Gesprekken', 'last 14 days ·': 'afgelopen 14 dagen ·', 'new in 14 days': 'nieuw in 14 dagen',
    'Avg erasure': 'AVG-verwijdering', 'People imported': 'Personen geïmporteerd', 'people imported': 'personen geïmporteerd',
    'Quote request': 'Offerteaanvraag', 'Nl basis recorded': 'Grondslag vastgelegd', 'avg erasure': 'AVG-verwijdering',
    'Open Inboxes': 'Mailboxen openen', 'Open Your company': 'Uw bedrijf openen', 'Open Find businesses': 'Bedrijven zoeken openen',
    'Open Sending and keys': 'Verzenden en sleutels openen', 'Change these in': 'Wijzig dit bij', 'Sellbird thinks with': 'De agent denkt met',
    'Sellbird reads': 'De agent leest', 'Where Sellbird looks': 'Waar de agent zoekt', 'Rules': 'Regels',
    'What it did': 'Wat hij deed', 'What it is': 'Wat het is', 'What we learned': 'Wat we leerden',
    'What they said or asked': 'Wat ze zeiden of vroegen', 'Where they came from': 'Waar ze vandaan komen', 'Who it\'s from': 'Van wie',
    'The list': 'De lijst', 'No numbers on the list': 'Geen nummers op de lijst', 'Add a number to do-not-contact': 'Nummer aan niet-benaderen toevoegen',
    'No one has said yes yet': 'Nog niemand heeft ja gezegd', 'You approve every text': 'U keurt elk sms-bericht goed',
    'Your Twilio account': 'Uw Twilio-account', 'Nothing sends while it is off.': 'Er gaat niets weg zolang dit uit staat.',
    'Turn it on with': 'Zet het aan met', 'Send more each day': 'Elke dag meer versturen', 'A new inbox ramps up to this.': 'Een nieuwe mailbox groeit hier geleidelijk naartoe.',
    'Across every inbox.': 'Over alle mailboxen samen.', 'Pick per campaign': 'Per campagne kiezen', 'Catch-all addresses': 'Catch-all-adressen',
    'Not sent to': 'Niet naar verzonden', 'and are never sent.': 'en worden nooit verzonden.', 'Suggest ideas': 'Ideeën voorstellen',
    'Read': 'Lezen', 'Range:': 'Periode:', 'Active:': 'Actief:', 'Search rank position': 'Positie in Google', 'Review rating': 'Beoordelingscijfer',
    'Number of reviews': 'Aantal beoordelingen', 'Site size': 'Omvang website', 'Likely the owner': 'Waarschijnlijk de eigenaar',
    'Named contact found': 'Contactpersoon met naam gevonden', 'Company email pattern': 'E-mailpatroon van het bedrijf',
    'Contact form available': 'Contactformulier aanwezig', 'No online booking/scheduling': 'Geen online afsprakenplanner',
    'No website at all': 'Geen website', 'Missing structured data': 'Geen gestructureerde gegevens', 'Content gone stale': 'Verouderde inhoud',
    'Running Google Ads': 'Adverteert op Google', 'Running Meta/Facebook Ads': 'Adverteert op Meta/Facebook',
    'Hiring for a relevant role': 'Werft voor een relevante functie', 'Open roles on their job board': 'Openstaande vacatures',
    'In the Google local 3-pack': 'In de lokale top 3 van Google', 'Google Maps rank position': 'Positie in Google Maps',
    'Unclaimed Google listing': 'Niet-geclaimde Google-vermelding', 'Decision-maker title': 'Functie van beslisser',
    'Discovered via search': 'Gevonden via zoeken', 'Confirmed in a public registry': 'Bevestigd in een openbaar register',
    'Website platform / tools': 'Websiteplatform / tools', 'Has a marketing/web agency': 'Heeft een marketing-/webbureau',
    'Blocks AI crawlers': 'Blokkeert AI-crawlers', 'Announced a funding round': 'Kondigde een investeringsronde aan',
    'Backed by Y Combinator': 'Gesteund door Y Combinator', 'Went through an accelerator': 'Deed mee aan een accelerator',
    'Email opt-outs count too': 'E-mailafmeldingen tellen ook', 'Ask for more': 'Meer vragen',
    'Approve or send an email or a text': 'Een e-mail of sms goedkeuren of versturen',
    'Approve or send an email, a reply or a text': 'Een e-mail, antwoord of sms goedkeuren of versturen',
    'Buy anything or start a paid search': 'Iets kopen of een betaalde zoekopdracht starten',
    'Confirm a signal or run a paid search': 'Een signaal bevestigen of betaald zoeken',
    'Draft a social post for you to approve': 'Een social-mediabericht opstellen voor uw goedkeuring',
    'Draft a text for you to approve': 'Een sms opstellen voor uw goedkeuring', 'Connect and permissions': 'Koppeling en rechten',
    'Sending mode and keys': 'Verzendmodus en sleutels', 'Texts in and out are listed here.': 'Ingaande en uitgaande sms-berichten staan hier.',
    'There are three things to do:': 'Er zijn drie dingen te doen:', 'Copy the address': 'Adres kopiëren',
    'Read leads, or add one': 'Leads lezen of toevoegen', 'Move a person\'s stage': 'De fase van een persoon wijzigen',
    'Propose an offer for you to confirm': 'Een aanbod voorstellen ter bevestiging',
    'Write a sample email for an offer': 'Een voorbeeldmail voor een aanbod schrijven',
    'Booking and the law': 'Afspraken en de wet', 'Anything your agent writes': 'Alles wat uw AI-assistent schrijft',
    // Today
    'Needs you': 'Wacht op u', 'Finish setting up': 'Installatie afronden',
    'What your agent did': 'Wat uw AI-assistent deed', 'Show all': 'Alles tonen',
    'What is waiting on you, and how the pipeline is moving.': 'Wat op u wacht, en hoe de pijplijn loopt.',
    'People found': 'Gevonden personen', 'Meetings booked': 'Geboekte afspraken', 'Emails sent': 'Verzonden e-mails',
    'Cold emails today': 'Acquisitiemails vandaag', 'cold emails sent today': 'acquisitiemails vandaag verzonden',
    'first emails waiting to go': 'eerste e-mails klaar om te versturen',
    'Nothing to approve': 'Niets goed te keuren', 'nothing to approve': 'niets goed te keuren',
    'Nothing to review': 'Niets te beoordelen', 'Nothing yet': 'Nog niets', 'Nothing sent yet': 'Nog niets verzonden',
    'Finish the steps on Today': 'Rond de stappen op Vandaag af', 'Get started': 'Beginnen',
    'Getting started': 'Aan de slag', 'From found to meeting': 'Van gevonden tot afspraak',
    'Recent': 'Recent', 'Recent events': 'Recente gebeurtenissen', 'Recent logs': 'Recente logregels',
    'Every line comes from a record: what your agent did through Sellbird, and what you decided.':
      'Elke regel komt uit een vastlegging: wat uw AI-assistent deed, en wat u besloot.',
    'Nothing new since yesterday. 1 thing needs you.': 'Niets nieuws sinds gisteren. 1 ding wacht op u.',
    'Sellbird is stopped. Open the engine controls.': 'De agent staat stil. Open de motorbediening.',
    'Today shows exactly what\'s done and what still needs to happen.': 'Vandaag toont precies wat klaar is en wat nog moet gebeuren.',
    'Warm up your mailbox': 'Mailbox opwarmen', 'Teach Sellbird your product': 'Leer de agent uw dienstverlening',
    'Tell Sellbird about your company': 'Vertel de agent over uw bedrijf', 'Connect your email': 'Koppel uw e-mail',
    'Start Sellbird': 'Agent starten', 'Review signals': 'Signalen beoordelen', 'Check addresses before sending.': 'Controleer adressen vóór verzending.',
    'Find more businesses.': 'Vind meer bedrijven.', 'Find the right person at each one.': 'Vind bij elk bedrijf de juiste persoon.',

    // Status, generic buttons and words
    'Checking…': 'Controleren…', 'Stopped': 'Gestopt', 'Running': 'Actief', 'sending': 'verzendt',
    'Sending is on': 'Verzenden staat aan', 'Pause all sending': 'Al het verzenden pauzeren',
    'Agent not connected': 'Assistent niet gekoppeld', 'Agent not connected. Open Your agent': 'Assistent niet gekoppeld. Open Uw AI-assistent',
    'Open': 'Openen', 'Save': 'Opslaan', 'Remove': 'Verwijderen', 'Confirm': 'Bevestigen', 'Skip': 'Overslaan',
    'Check': 'Controleren', 'Check again': 'Opnieuw controleren', 'Check now': 'Nu controleren', 'Test': 'Testen',
    'Run': 'Uitvoeren', 'Search': 'Zoeken', 'Show': 'Tonen', 'View': 'Bekijken', 'Views': 'Weergaven',
    'Connect': 'Koppelen', 'Connect an agent': 'Assistent koppelen', 'Export': 'Exporteren', 'Export all': 'Alles exporteren',
    'Export deliverable': 'Verzendbare exporteren', 'Export register': 'Register exporteren', 'Download': 'Downloaden',
    'Fix': 'Oplossen', 'To fix:': 'Oplossing:', 'Turn on': 'Aanzetten', 'Turned off': 'Uitgezet', 'On': 'Aan', 'Off': 'Uit',
    'All': 'Alle', 'New': 'Nieuw', 'Sent': 'Verzonden', 'Scheduled': 'Ingepland', 'scheduled': 'ingepland',
    'Bounced': 'Onbestelbaar', 'Opted out': 'Afgemeld', 'Complained': 'Klacht', 'Confirmed': 'Bevestigd',
    'Optional': 'Optioneel', 'optional': 'optioneel', 'Recommended': 'Aanbevolen', 'Strongly recommended': 'Sterk aanbevolen',
    'Free': 'Gratis', 'free': 'gratis', 'Free, no key.': 'Gratis, geen sleutel nodig.', 'Cost': 'Kosten',
    'Needs a key': 'Sleutel nodig', 'needs a key': 'sleutel nodig', 'get a key': 'sleutel aanvragen',
    'Not connected': 'Niet gekoppeld', 'not set': 'niet ingesteld', 'not set up': 'niet ingesteld',
    'Needs fixing': 'Moet worden opgelost', 'Needs setting up': 'Moet worden ingesteld', 'ready': 'gereed',
    'waiting': 'wacht', 'Waiting on you': 'Wacht op u', 'Never': 'Nooit', 'Always': 'Altijd', 'Allowed': 'Toegestaan',
    'Name': 'Naam', 'Email': 'E-mail', 'Phone': 'Telefoon', 'Phone number': 'Telefoonnummer', 'Role': 'Functie',
    'Source': 'Bron', 'Where': 'Waar', 'With': 'Met', 'For': 'Voor', 'and': 'en', 'or ask your agent': 'of vraag het uw AI-assistent',
    'ask your agent': 'vraag het uw AI-assistent', 'Ask your agent': 'Vraag het uw AI-assistent', 'you': 'u', 'Yours': 'Van u',
    'Only you': 'Alleen u', 'Added by you': 'Door u toegevoegd', 'Password': 'Wachtwoord', 'Username': 'Gebruikersnaam',
    'Port': 'Poort', 'Account': 'Account', 'Appearance': 'Weergave', 'Light': 'Licht', 'Dark': 'Donker',
    'Match your computer': 'Zoals uw computer', 'Match your computer, or pick light or dark': 'Zoals uw computer, of kies licht of donker',
    'Day': 'Dag', 'Week': 'Week', 'Month': 'Maand', 'Range': 'Periode', 'Series': 'Reeks', 'Breakdown': 'Uitsplitsing',
    'Break down by': 'Uitsplitsen naar', 'Over time': 'In de tijd', 'Last 7 Days': 'Afgelopen 7 dagen',
    'Last 30 Days': 'Afgelopen 30 dagen', '7 days': '7 dagen', '30 days': '30 dagen', '90 days': '90 dagen',
    'this week': 'deze week', 'Next week': 'Volgende week', 'Previous week': 'Vorige week',
    'By campaign': 'Per campagne', 'By inbox': 'Per mailbox', 'Per inbox, a day': 'Per mailbox, per dag',
    'calls': 'aanroepen', 'cached': 'uit cache', 'guess': 'gok', 'out': 'uit', 'in': 'in', 'to': 'naar',

    // Outbound
    'Every email Sellbird writes waits here until you approve it.': 'Elke e-mail die de agent schrijft wacht hier tot u hem goedkeurt.',
    'Every draft Sellbird writes lands here first. Approve one and it sends on schedule.':
      'Elk concept komt eerst hier. Keur het goed en het gaat volgens planning weg.',
    'Nothing is waiting for you. Claude adds drafts here as it writes them.': 'Er wacht niets op u. Nieuwe concepten verschijnen hier.',
    'Every reply to your outreach, and how Sellbird handled it. Drafted answers wait for you in the Outbox.':
      'Elke reactie op uw e-mails en hoe de agent die behandelde. Conceptantwoorden wachten op u bij Wacht op u.',
    'No conversations yet': 'Nog geen gesprekken', 'No campaigns yet': 'Nog geen campagnes',
    'A campaign shows here once Sellbird writes one.': 'Een campagne verschijnt hier zodra de agent er een schrijft.',
    'Email sequences Sellbird has written, and how far each one has got.': 'E-mailreeksen die de agent schreef, en hoe ver elke reeks is.',
    'Approve': 'Goedkeuren', 'Approve all': 'Alles goedkeuren', 'Reject': 'Afwijzen', 'Edit': 'Bewerken',
    'All approved': 'Alles goedgekeurd', 'All answered': 'Alles beantwoord', 'Preview an email': 'Voorbeeld van een e-mail',
    'Sending mode: Approval': 'Verzendmodus: goedkeuring', 'Approval': 'Goedkeuring', 'Approval mode': 'Goedkeuringsmodus',
    'Autopilot': 'Automatische piloot', 'Email autopilot': 'Automatische e-mail', 'About autopilot': 'Over de automatische piloot',
    'Turn on autopilot': 'Automatische piloot aanzetten', 'Turn on autopilot…': 'Automatische piloot aanzetten…',
    'Off. Every email, first, follow-up or reply, waits in the Outbox for you.':
      'Uit. Elke e-mail, eerste, opvolging of antwoord, wacht op uw goedkeuring.',
    'Nothing sends until you approve it, unless you turned on autopilot.': 'Er gaat niets weg zonder uw goedkeuring, tenzij u de automatische piloot aanzette.',
    'Choose how to find businesses and people': 'Kies hoe u bedrijven en personen vindt',
    'Choose who to look for': 'Kies naar wie u zoekt', 'Look for': 'Zoeken naar', 'Estimate cost': 'Kosten schatten',
    'Estimate first': 'Eerst schatten', 'Price a search (runs nothing)': 'Zoekopdracht prijzen (voert niets uit)',
    'Spend cap ($)': 'Uitgavenlimiet (€)', 'Search depth': 'Zoekdiepte', 'Results per query': 'Resultaten per zoekopdracht',
    'Cities': 'Plaatsen', 'Industries': 'Branches', 'Job titles': 'Functietitels', 'Company size': 'Bedrijfsgrootte',
    'Start free.': 'Begin gratis.', 'Web search': 'Zoeken op internet', 'Finding people': 'Personen vinden',
    'Verifiers': 'Adrescontrole', 'Email verification': 'E-mailverificatie',
    'Searches for businesses that fit, free from OpenStreetMap or from a paid source.':
      'Zoekt passende bedrijven, gratis via OpenStreetMap of via een betaalde bron.',
    'Free public map data. No signup, no key, no card. Try the whole pipeline for nothing before you pay anyone.':
      'Gratis openbare kaartgegevens. Geen account, geen sleutel, geen betaalkaart.',
    'Where Sellbird looks for companies, what each source costs, and a search you run':
      'Waar de agent bedrijven zoekt, wat elke bron kost, en een zoekopdracht die u start',
    'What makes a business worth writing to now. Nothing is collected until you confirm it.':
      'Wat een bedrijf nu interessant maakt. Er wordt niets verzameld tot u het bevestigt.',
    'Sellbird won\'t collect anything you haven\'t approved. Confirm which signals define a good prospect for you.':
      'De agent verzamelt niets wat u niet goedkeurde. Bevestig welke signalen een goede prospect kenmerken.',
    'Cohort builder': 'Doelgroepbouwer', 'Confirm some signals above and they become the building blocks here.':
      'Bevestig hierboven signalen; ze worden hier de bouwstenen.', 'Ask your agent to suggest signals': 'Vraag uw AI-assistent signalen voor te stellen',
    'Discovery: who exists': 'Ontdekken: wie er is', 'Profile: what they are': 'Profiel: wat ze zijn',
    'People: who decides': 'Personen: wie beslist', 'Contactability: can you reach them': 'Bereikbaarheid: kunt u ze bereiken',
    'Social posts': 'Social-mediaberichten', 'Playbooks': 'Draaiboeken',
    'Your agent can draft a post. Only you can approve one.': 'Uw AI-assistent kan een bericht opstellen. Alleen u keurt het goed.',

    // Inbound
    'No open leads': 'Geen open leads', 'Add lead': 'Lead toevoegen', 'Add a lead by hand': 'Lead handmatig toevoegen',
    'Or add a lead by hand': 'Of voeg handmatig een lead toe', 'Leads from your forms': 'Leads uit uw formulieren',
    'Set up leads from your website': 'Leads van uw website instellen', 'No texts yet': 'Nog geen sms-berichten',
    'Texting is off': 'Sms staat uit', 'Set up texting': 'Sms instellen', 'Brand mentions': 'Merkvermeldingen',
    'Set up brand mentions': 'Merkvermeldingen instellen', 'Nothing is being watched yet': 'Er wordt nog niets gevolgd',
    'What is watched': 'Wat wordt gevolgd', 'Watch': 'Volgen', 'Watching': 'Volgt', 'Watch something': 'Iets volgen',
    'A name or a phrase': 'Een naam of een zin', 'News articles': 'Nieuwsartikelen',

    // People and companies
    'No one here yet': 'Nog niemand', 'No companies yet': 'Nog geen bedrijven', 'Claude hasn\'t found anyone yet.': 'Er is nog niemand gevonden.',
    'Everyone by stage, with deal value, next step and history.': 'Iedereen per fase, met waarde, volgende stap en historie.',
    'Organizations Sellbird has researched, best fit first. Open one to see its people.':
      'Onderzochte organisaties, best passend eerst. Open er een om de personen te zien.',
    'Search the list': 'Zoeken in de lijst', 'Add someone': 'Iemand toevoegen', 'Never contact': 'Nooit benaderen',
    'Stages and deals': 'Fasen en deals', 'Meeting': 'Afspraak', 'Meetings': 'Afspraken',

    // Calendar and numbers
    'No meetings this week.': 'Geen afspraken deze week.', 'No meetings booked yet': 'Nog geen afspraken geboekt',
    'Record a booked meeting': 'Geboekte afspraak vastleggen', 'Booking': 'Boeken', 'Booking link': 'Boekingslink',
    'Your booking link': 'Uw boekingslink', 'Add a booking link': 'Boekingslink toevoegen', 'Save link': 'Link opslaan',
    'Show the numbers': 'Cijfers tonen', 'No usage recorded yet': 'Nog geen gebruik vastgelegd',
    'Contacts found per day, last 14 days': 'Gevonden contacten per dag, afgelopen 14 dagen',
    'Emails sent per day, last 14 days': 'Verzonden e-mails per dag, afgelopen 14 dagen',
    'New replies per day, last 14 days': 'Nieuwe reacties per dag, afgelopen 14 dagen',
    'Nothing went out in the last 30 days, so there is nothing to measure yet.': 'Er ging de afgelopen 30 dagen niets weg, dus er valt nog niets te meten.',
    'Nobody was found in the last 30 days, so there is no funnel yet.': 'De afgelopen 30 dagen is niemand gevonden, dus er is nog geen trechter.',
    'The people found in the last 30 days': 'De personen gevonden in de afgelopen 30 dagen',
    'None in the 30 days before either': 'Ook geen in de 30 dagen daarvoor', 'Claude Subscription Quota': 'Claude-abonnementsquotum',

    // Set up
    'Set up sections': 'Onderdelen instellen', 'Your offer': 'Uw aanbod', 'Save offer': 'Aanbod opslaan', 'Offer': 'Aanbod',
    'What every first email ends by offering': 'Wat elke eerste e-mail als aanbod noemt', 'Suggest offers': 'Aanbod voorstellen',
    'Product or service': 'Product of dienst', 'Pricing': 'Prijzen', 'Key benefits': 'Belangrijkste voordelen',
    'What you sell': 'Wat u verkoopt', 'Who you sell to': 'Aan wie u verkoopt', 'Postal address': 'Postadres',
    'Opt-out line': 'Afmeldregel', 'Sender name': 'Naam afzender', 'Tone': 'Toon', 'Objections and answers': 'Bezwaren en antwoorden',
    'Add an objection': 'Bezwaar toevoegen', 'When they say': 'Als ze zeggen', 'Answer with': 'Antwoord met',
    'How replies handle pushback': 'Hoe antwoorden omgaan met tegenwerpingen',
    'What you sell, who you sell to, the offer every first email ends with, your address':
      'Wat u verkoopt, aan wie, het aanbod in elke eerste e-mail, uw adres',
    'Add your own name first.': 'Vul eerst uw eigen naam in.', 'signed under every email': 'onder elke e-mail ondertekend',
    'Add inbox': 'Mailbox toevoegen', 'Main mailbox': 'Hoofdmailbox', 'Email provider': 'E-mailprovider',
    'Pause one inbox': 'Eén mailbox pauzeren', 'Sending from your inboxes': 'Verzenden vanaf uw mailboxen',
    'Protect your main address': 'Bescherm uw hoofdadres', 'Why add another inbox?': 'Waarom nog een mailbox?',
    'The addresses Sellbird sends from, and how much each has sent today': 'De adressen waarvandaan wordt verzonden, en hoeveel elk vandaag verzond',
    'Send a test': 'Test versturen', 'Save Gmail': 'Gmail opslaan', 'Save Microsoft 365': 'Microsoft 365 opslaan',
    'Save SMTP': 'SMTP opslaan', 'Save Instantly': 'Instantly opslaan', 'Save LinkedIn': 'LinkedIn opslaan',
    'Save Cloudflare': 'Cloudflare opslaan', 'Save verification keys': 'Verificatiesleutels opslaan',
    'Add a key': 'Sleutel toevoegen', 'Add the key': 'Sleutel toevoegen', 'Add your keys': 'Uw sleutels toevoegen',
    'Add a key for checking addresses': 'Sleutel voor adrescontrole toevoegen',
    'Approval or autopilot, your email provider, and the keys for checking addresses':
      'Goedkeuring of automatische piloot, uw e-mailprovider en de sleutels voor adrescontrole',
    'Enter password': 'Wachtwoord invoeren', 'Enter client secret': 'Client secret invoeren',
    'Enter password / app password': 'Wachtwoord / app-wachtwoord invoeren', 'Use the SMTP password for IMAP': 'SMTP-wachtwoord ook voor IMAP gebruiken',
    'Same as SMTP host': 'Zelfde als SMTP-host', 'Same as SMTP password': 'Zelfde als SMTP-wachtwoord', 'Same as SMTP username': 'Zelfde als SMTP-gebruikersnaam',
    'Sending': 'Verzenden', 'Sending hours': 'Verzendtijden', 'Quiet hours': 'Stille uren', 'Emails a day': 'E-mails per dag',
    'Email limits': 'E-maillimieten', 'Text limits': 'Sms-limieten', 'Bounce limit': 'Limiet onbestelbaar',
    'Rules in force': 'Geldende regels', 'What sends on its own': 'Wat vanzelf wordt verzonden',
    'Their local time, weekdays only.': 'Hun lokale tijd, alleen op werkdagen.',
    'Sellbird does nothing in these hours, Europe/Amsterdam.': 'In deze uren doet de agent niets (Europe/Amsterdam).',
    'Past this share of bounces, all sending pauses by itself.': 'Boven dit aandeel onbestelbare e-mails pauzeert al het verzenden vanzelf.',
    'The stop button, daily limits, quiet hours, and anything that sends without you':
      'De stopknop, daglimieten, stille uren en alles wat zonder u verzendt',
    'Turn sending back on after a pause': 'Verzenden na een pauze weer aanzetten',
    'Domains and email records': 'Domeinen en e-mailrecords', 'Email deliverability': 'Bezorgbaarheid',
    'Which servers may send as your domain': 'Welke servers namens uw domein mogen verzenden',
    'A signature that proves a message is yours': 'Een handtekening die bewijst dat een bericht van u is',
    'What receivers do when the other two fail': 'Wat ontvangers doen als de andere twee falen',
    'Where replies and bounces are delivered': 'Waar reacties en onbestelbare berichten aankomen',
    'Opt-outs and bounces': 'Afmeldingen en onbestelbaar', 'Never contact this number': 'Dit nummer nooit benaderen',
    'An address, or a whole domain': 'Een adres of een heel domein',
    'Everyone Sellbird will never email again, and why': 'Iedereen die nooit meer wordt gemaild, en waarom',
    'Everyone Sellbird will never email again, and why. This is the record to show if anyone asks.':
      'Iedereen die nooit meer wordt gemaild, en waarom. Dit is het overzicht als iemand ernaar vraagt.',
    'Only you can take someone off this list. Your agent cannot.': 'Alleen u kunt iemand van deze lijst halen. Uw AI-assistent niet.',
    'Consent records': 'Toestemmingen', 'Record a yes': 'Toestemming vastleggen', 'Record their yes': 'Hun toestemming vastleggen',
    'How they agreed': 'Hoe ze toestemden', 'In their words': 'In hun woorden', 'They took it back': 'Ze trokken het in',
    'Only to people who said yes': 'Alleen aan mensen die ja zeiden', 'STOP means stop': 'STOP betekent stop',
    'Your agent has access': 'Uw AI-assistent heeft toegang', 'What it may do': 'Wat hij mag doen',
    'What it can never do': 'Wat hij nooit kan doen', 'Your agent can\'t do this; only you can': 'Dit kan alleen u, niet uw AI-assistent',
    'Cut it off': 'Toegang afsluiten', 'What Claude did': 'Wat Claude deed', 'What Claude did here': 'Wat Claude hier deed',
    'What Claude can\'t do': 'Wat Claude niet kan', 'Ask your coding agent:': 'Vraag uw AI-assistent:',
    'Start and stop Sellbird\'s heartbeat loop, and watch what it is doing.': 'Start en stop de agent, en volg wat hij doet.',
    'Start and stop the loop that finds, writes and sends, and read its log': 'Start en stop de agent die zoekt, schrijft en verzendt, en lees het logboek',
    'Sellbird wakes every few minutes, does what needs doing, and sleeps.': 'De agent wordt elke paar minuten actief, doet wat nodig is en rust daarna.',
    'No logs yet. Start Sellbird to see activity.': 'Nog geen logregels. Start de agent om activiteit te zien.',
    'A running log of every action Sellbird\'s agents have taken.': 'Een doorlopend logboek van elke actie van de agent.',
    'Every action Sellbird took, newest first': 'Elke actie van de agent, nieuwste eerst',
    'What Sellbird is, how it works, and how to fix the usual problems.': 'Wat de agent is, hoe hij werkt, en oplossingen voor de bekende problemen.',
    'How it works, where files live, and fixes for the usual problems': 'Hoe het werkt, waar bestanden staan, en oplossingen voor de bekende problemen',
    'Common issues': 'Bekende problemen', 'Where everything lives': 'Waar alles staat', 'What is Sellbird?': 'Wat is deze agent?',
    'Getting your API keys': 'Uw API-sleutels verkrijgen', 'Install Sellbird': 'Agent installeren',
    'Where events go': 'Waar gebeurtenissen naartoe gaan', 'Add an endpoint': 'Adres toevoegen', 'No endpoint yet': 'Nog geen adres',
    'Send a test event': 'Testgebeurtenis versturen',
    'Send every reply, lead, booking and stage change to your other tools.': 'Stuur elke reactie, lead, afspraak en fasewijziging door naar uw andere software.',
    'Every part of the suite, what it does and whether it is set up. Set any of it up here, or ask your agent.':
      'Elk onderdeel, wat het doet en of het is ingesteld. Stel het hier in, of vraag het uw AI-assistent.',
    'See every feature, what it does and what is left to switch on': 'Bekijk elke functie, wat die doet en wat nog aan moet',
    'Your email and address-checking keys stay on this computer. Add them in Sending and keys.':
      'Uw e-mail- en verificatiesleutels blijven op deze computer. Voeg ze toe bij Verzenden en sleutels.',
    'Credentials are stored locally in': 'Inloggegevens worden lokaal opgeslagen in',
    'Writes every email and follow-up. Nothing sends without your yes.': 'Schrijft elke e-mail en opvolging. Er gaat niets weg zonder uw ja.',
    'Your own Gmail, Microsoft 365 or SMTP mailbox. Every email waits for your yes.': 'Uw eigen Gmail-, Microsoft 365- of SMTP-mailbox. Elke e-mail wacht op uw ja.',
    'Keeps your mailbox out of spam, and tells you when it is ready.': 'Houdt uw mailbox uit de spam, en meldt wanneer hij klaar is.',
    'Find customers': 'Klanten vinden', 'Campaigns and follow-ups': 'Campagnes en opvolging', 'Customer questions': 'Klantvragen',
    'Meetings and pipeline': 'Afspraken en pijplijn', 'Follow-ups': 'Opvolgingen', 'Warmup': 'Opwarmen',
    'Hosted forms': 'Gehoste formulieren', 'Coming with hosted Sellbird': 'Komt in een latere versie',
    'Phone line': 'Telefoonlijn', 'News and updates': 'Nieuws en updates', 'Finished work': 'Afgerond werk',
    'Local and seasonal': 'Lokaal en seizoensgebonden',
  };

  const MONTHS = {Jan: 'jan', Feb: 'feb', Mar: 'mrt', Apr: 'apr', May: 'mei', Jun: 'jun', Jul: 'jul',
                  Aug: 'aug', Sep: 'sep', Oct: 'okt', Nov: 'nov', Dec: 'dec'};
  const LONG_MONTHS = {January: 'januari', February: 'februari', March: 'maart', April: 'april', May: 'mei',
    June: 'juni', July: 'juli', August: 'augustus', September: 'september', October: 'oktober',
    November: 'november', December: 'december'};
  const DAYS = {Mon: 'ma', Tue: 'di', Wed: 'wo', Thu: 'do', Fri: 'vr', Sat: 'za', Sun: 'zo',
    Monday: 'maandag', Tuesday: 'dinsdag', Wednesday: 'woensdag', Thursday: 'donderdag', Friday: 'vrijdag',
    Saturday: 'zaterdag', Sunday: 'zondag'};
  const h24 = (h, m, ap) => { h = +h % 12 + (ap === 'PM' ? 12 : 0); return String(h).padStart(2, '0') + ':' + (m || '00'); };

  const PATTERNS = [
    [/^(\d+) need you$/, '$1 wachten op u'],
    [/^(\d+) of (\d+) done$/, '$1 van $2 klaar'],
    [/^(\d+) of (\d+) on$/, '$1 van $2 aan'],
    [/^(\d+) of (\d+) parts of the suite on$/, '$1 van $2 onderdelen aan'],
    [/^(\d+) signals to confirm$/, '$1 signalen te bevestigen'],
    [/^(\d+) signals waiting for your confirmation$/, '$1 signalen wachten op uw bevestiging'],
    [/^(\d+) to confirm$/, '$1 te bevestigen'], [/^(\d+) to finish$/, '$1 af te ronden'],
    [/^(\d+) to go$/, 'nog $1'], [/^(\d+) left to set up$/, 'nog $1 in te stellen'],
    [/^(\d+) more steps in Set up$/, 'nog $1 stappen bij Instellen'],
    [/^Confirm all (\d+)$/, 'Alle $1 bevestigen'], [/^Skip all (\d+)$/, 'Alle $1 overslaan'],
    [/^Review (\d+) signals$/, '$1 signalen beoordelen'],
    [/^(\d+) people$/, '$1 personen'], [/^(\d+) meetings$/, '$1 afspraken'], [/^(\d+) emails$/, '$1 e-mails'],
    [/^(\d+) reads$/, '$1 keer gelezen'], [/^(\d+)m ago$/, '$1 min'], [/^(\d+)h ago$/, '$1 uur'],
    [/^(\d+)d ago$/, '$1 dg'], [/^just now$/, 'zojuist'], [/^Today, (\d+) waiting$/, 'Vandaag, $1 wachten'],
    [/^(\d+)( new)? in 14 days$/, '$1 nieuw in 14 dagen'],
    [/^(\d{1,2}) (AM|PM)$/, (m, h, ap) => h24(h, '00', ap)],
    [/^(\d{1,2}):(\d{2}) (AM|PM)$/, (m, h, mi, ap) => h24(h, mi, ap)],
    [/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})$/, (m, mo, d) => d + ' ' + MONTHS[mo]],
    [/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}) to (\d{1,2}), (\d{4})$/,
      (m, mo, a, b, y) => a + ' t/m ' + b + ' ' + MONTHS[mo] + ' ' + y],
    [/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/, (m, d) => DAYS[d]],
    [/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\w+) (\d{1,2})$/,
      (m, d, mo, n) => DAYS[d] + ' ' + n + ' ' + (LONG_MONTHS[mo] || mo)],
    [/^(\d{2}:\d{2}) to (\d{2}:\d{2})$/, '$1 tot $2'],
    [/^New lead: (.+)$/, 'Nieuwe lead: $1'], [/^This address · (.+)$/, 'Dit adres · $1'],
    [/^(.+) · Sellbird$/, '$1 · Clean AI Sales Agent'],
  ];

  function tr(text) {
    const t = text.trim();
    if (!t) return null;
    let out = Object.prototype.hasOwnProperty.call(NL, t) ? NL[t] : null;
    if (out === null) {
      for (const [re, rep] of PATTERNS) {
        if (re.test(t)) { out = t.replace(re, rep); break; }
      }
    }
    if (out === null || out === t) return null;
    return text.replace(t, out);
  }

  const SKIP = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'KBD']);
  const ATTRS = ['placeholder', 'aria-label', 'title'];

  function walk(root) {
    if (root.nodeType === Node.TEXT_NODE) { node(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE || SKIP.has(root.tagName) || root.isContentEditable) return;
    attrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => n.nodeType === Node.ELEMENT_NODE && (SKIP.has(n.tagName) || n.isContentEditable)
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
    let n;
    while ((n = w.nextNode())) n.nodeType === Node.TEXT_NODE ? node(n) : attrs(n);
  }

  function node(n) {
    const p = n.parentElement;
    if (!p || SKIP.has(p.tagName) || p.closest('[data-no-nl], .msg-body, .email-body')) return;
    const out = tr(n.nodeValue);
    if (out !== null) n.nodeValue = out;
  }

  function attrs(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (!v) continue;
      const out = tr(v);
      if (out !== null) el.setAttribute(a, out);
    }
  }

  function title() {
    const out = tr(document.title);
    if (out !== null) document.title = out;
  }

  walk(document.body);
  title();
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') node(m.target);
      else if (m.type === 'attributes') attrs(m.target);
      else m.addedNodes.forEach(walk);
    }
    title();
  }).observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS});
  window.cleanTranslate = tr;   // for tests
})();

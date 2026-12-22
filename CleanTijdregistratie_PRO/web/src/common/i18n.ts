// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// Vertalingen. Nederlands is de standaard; ontbrekende teksten vallen terug op Nederlands.
import { useSyncExternalStore } from "react";

export type Lang = "nl" | "en" | "ar" | "tr" | "pl" | "fr";
export const LANGS: Record<Lang, string> = { nl: "Nederlands", en: "English", ar: "العربية", tr: "Türkçe", pl: "Polski", fr: "Français" };

type Dict = Record<string, string>;
const T: Record<Lang, Dict> = {
  nl: {
    login: "Inloggen", logout: "Uitloggen", email: "E-mailadres", password: "Wachtwoord", code: "Verificatiecode",
    remember: "Dit apparaat onthouden (snel inloggen met pincode of biometrie)", pin: "Pincode", pin_login: "Inloggen met pincode",
    bio_login: "Inloggen met vingerafdruk / gezicht", other_account: "Ander account", server: "Serveradres",
    save: "Opslaan", cancel: "Annuleren", close: "Sluiten", delete: "Verwijderen", edit: "Wijzigen", add: "Toevoegen",
    search: "Zoeken…", loading: "Bezig met laden…", none: "Geen gegevens", confirm: "Bevestigen", back: "Terug",
    export_pdf: "PDF", export_xlsx: "Excel", export_csv: "CSV", period: "Periode", day: "Dag", week: "Week",
    month: "Maand", fourweeks: "4 weken", quarter: "Kwartaal", year: "Jaar", custom: "Aangepast", from: "Van", to: "Tot",
    dashboard: "Dashboard", settings: "Instellingen", users: "Gebruikers", audit: "Logboek", backups: "Back-ups",
    apikeys: "API-sleutels", security: "Beveiliging", mail: "Uitgaande e-mail", privacy: "Privacy", about: "Over",
    dark: "Donker", light: "Licht", language: "Taal", hello: "Hallo", at_work: "aan het werk", more: "Meer", offline: "Offline – acties worden bewaard en later verzonden",
    synced: "Gesynchroniseerd", table_view: "Tabel", chart_view: "Grafiek", total: "Totaal", status: "Status",
    clock_in: "INKLOKKEN", clock_out: "UITKLOKKEN", break_start: "Pauze starten", break_end: "Pauze beëindigen",
    scan_qr: "Scan QR-code", working_since: "Aan het werk sinds", on_break: "Pauze", hours_today: "Uren vandaag",
    hours_week: "Uren deze week", my_hours: "Mijn uren", planning: "Planning", tasks: "Taken", leave: "Verlof",
    sick: "Ziek melden", weeksheet: "Weekbriefje", sign: "Ondertekenen", notifications: "Meldingen", remarks: "Opmerkingen",
    manual_hours: "Uren handmatig invoeren", photo: "Foto", checklist: "Checklist", home: "Start",
    start_trip: "RIT STARTEN", end_trip: "RIT BEËINDIGEN", trips: "Ritten", vehicles: "Voertuigen", drivers: "Bestuurders",
    costs: "Kosten", reports: "Rapportages", employees: "Medewerkers", customers: "Klanten", approvals: "Goedkeuren",
    payroll: "Loon", sent: "Verzonden", queue: "Wachtrij", contacts: "Contacten", templates: "Sjablonen",
    campaigns: "Campagnes", domains: "Domeinen", accounts: "SMTP-accounts",
  },
  en: {
    login: "Log in", logout: "Log out", email: "Email", password: "Password", code: "Verification code",
    remember: "Remember this device (quick login with PIN or biometrics)", pin: "PIN", pin_login: "Log in with PIN",
    bio_login: "Log in with fingerprint / face", other_account: "Other account", server: "Server address",
    save: "Save", cancel: "Cancel", close: "Close", delete: "Delete", edit: "Edit", add: "Add", search: "Search…",
    loading: "Loading…", none: "No data", confirm: "Confirm", back: "Back", period: "Period", day: "Day", week: "Week",
    month: "Month", fourweeks: "4 weeks", quarter: "Quarter", year: "Year", custom: "Custom", from: "From", to: "To",
    dashboard: "Dashboard", settings: "Settings", users: "Users", audit: "Activity log", backups: "Backups",
    apikeys: "API keys", security: "Security", mail: "Outgoing email", privacy: "Privacy", dark: "Dark", light: "Light",
    language: "Language", hello: "Hello", at_work: "working", more: "More", offline: "Offline – actions are stored and sent later", synced: "Synchronised",
    table_view: "Table", chart_view: "Chart", total: "Total", clock_in: "CLOCK IN", clock_out: "CLOCK OUT",
    break_start: "Start break", break_end: "End break", scan_qr: "Scan QR code", working_since: "Working since",
    on_break: "Break", hours_today: "Hours today", hours_week: "Hours this week", my_hours: "My hours", planning: "Schedule",
    tasks: "Tasks", leave: "Leave", sick: "Report sick", weeksheet: "Timesheet", sign: "Sign", notifications: "Notifications",
    remarks: "Remarks", manual_hours: "Enter hours manually", photo: "Photo", checklist: "Checklist", home: "Home",
    start_trip: "START TRIP", end_trip: "END TRIP", trips: "Trips", vehicles: "Vehicles", drivers: "Drivers", costs: "Costs",
    reports: "Reports", employees: "Employees", customers: "Customers", approvals: "Approvals", payroll: "Payroll",
  },
  ar: {
    login: "تسجيل الدخول", logout: "تسجيل الخروج", email: "البريد الإلكتروني", password: "كلمة المرور", code: "رمز التحقق",
    pin: "رمز PIN", pin_login: "الدخول برمز PIN", bio_login: "الدخول بالبصمة / الوجه", save: "حفظ", cancel: "إلغاء",
    close: "إغلاق", search: "بحث…", loading: "جارٍ التحميل…", back: "رجوع", period: "الفترة", week: "الأسبوع", month: "الشهر",
    dashboard: "لوحة التحكم", settings: "الإعدادات", language: "اللغة", hello: "مرحباً", at_work: "يعمل", more: "المزيد", offline: "غير متصل – تُحفظ الإجراءات وتُرسل لاحقاً",
    clock_in: "تسجيل الحضور", clock_out: "تسجيل الانصراف", break_start: "بدء الاستراحة", break_end: "إنهاء الاستراحة",
    scan_qr: "مسح رمز QR", working_since: "يعمل منذ", on_break: "استراحة", hours_today: "ساعات اليوم", hours_week: "ساعات الأسبوع",
    my_hours: "ساعاتي", planning: "الجدول", tasks: "المهام", leave: "إجازة", sick: "الإبلاغ عن مرض", weeksheet: "ورقة الأسبوع",
    sign: "توقيع", notifications: "الإشعارات", remarks: "ملاحظات", manual_hours: "إدخال الساعات يدوياً", photo: "صورة",
    checklist: "قائمة التحقق", home: "الرئيسية", start_trip: "بدء الرحلة", end_trip: "إنهاء الرحلة", trips: "الرحلات",
    vehicles: "المركبات", dark: "داكن", light: "فاتح", total: "المجموع",
  },
  tr: {
    login: "Giriş yap", logout: "Çıkış yap", email: "E-posta", password: "Şifre", code: "Doğrulama kodu", pin: "PIN",
    pin_login: "PIN ile giriş", bio_login: "Parmak izi / yüz ile giriş", save: "Kaydet", cancel: "İptal", close: "Kapat",
    search: "Ara…", loading: "Yükleniyor…", back: "Geri", period: "Dönem", week: "Hafta", month: "Ay", dashboard: "Kontrol paneli",
    settings: "Ayarlar", language: "Dil", hello: "Merhaba", at_work: "çalışıyor", more: "Daha fazla", offline: "Çevrimdışı – işlemler saklanır ve sonra gönderilir", clock_in: "GİRİŞ YAP",
    clock_out: "ÇIKIŞ YAP", break_start: "Molayı başlat", break_end: "Molayı bitir", scan_qr: "QR kodu tara",
    working_since: "Çalışıyor:", on_break: "Mola", hours_today: "Bugünkü saatler", hours_week: "Bu haftaki saatler",
    my_hours: "Saatlerim", planning: "Planlama", tasks: "Görevler", leave: "İzin", sick: "Hastalık bildir", weeksheet: "Haftalık föy",
    sign: "İmzala", notifications: "Bildirimler", remarks: "Notlar", manual_hours: "Saatleri elle gir", photo: "Fotoğraf",
    checklist: "Kontrol listesi", home: "Ana sayfa", start_trip: "SÜRÜŞÜ BAŞLAT", end_trip: "SÜRÜŞÜ BİTİR", trips: "Sürüşler",
    vehicles: "Araçlar", dark: "Koyu", light: "Açık", total: "Toplam",
  },
  pl: {
    login: "Zaloguj", logout: "Wyloguj", email: "E-mail", password: "Hasło", code: "Kod weryfikacyjny", pin: "PIN",
    pin_login: "Zaloguj PIN-em", bio_login: "Zaloguj odciskiem palca / twarzą", save: "Zapisz", cancel: "Anuluj", close: "Zamknij",
    search: "Szukaj…", loading: "Ładowanie…", back: "Wstecz", period: "Okres", week: "Tydzień", month: "Miesiąc",
    dashboard: "Pulpit", settings: "Ustawienia", language: "Język", hello: "Cześć", at_work: "w pracy", more: "Więcej", offline: "Offline – działania są zapisywane i wysyłane później",
    clock_in: "ROZPOCZNIJ PRACĘ", clock_out: "ZAKOŃCZ PRACĘ", break_start: "Rozpocznij przerwę", break_end: "Zakończ przerwę",
    scan_qr: "Skanuj kod QR", working_since: "Pracuje od", on_break: "Przerwa", hours_today: "Godziny dzisiaj",
    hours_week: "Godziny w tym tygodniu", my_hours: "Moje godziny", planning: "Grafik", tasks: "Zadania", leave: "Urlop",
    sick: "Zgłoś chorobę", weeksheet: "Karta tygodniowa", sign: "Podpisz", notifications: "Powiadomienia", remarks: "Uwagi",
    manual_hours: "Wpisz godziny ręcznie", photo: "Zdjęcie", checklist: "Lista kontrolna", home: "Start",
    start_trip: "ROZPOCZNIJ JAZDĘ", end_trip: "ZAKOŃCZ JAZDĘ", trips: "Przejazdy", vehicles: "Pojazdy", dark: "Ciemny", light: "Jasny", total: "Suma",
  },
  fr: {
    login: "Se connecter", logout: "Se déconnecter", email: "E-mail", password: "Mot de passe", code: "Code de vérification",
    pin: "Code PIN", pin_login: "Connexion par PIN", bio_login: "Connexion par empreinte / visage", save: "Enregistrer",
    cancel: "Annuler", close: "Fermer", search: "Rechercher…", loading: "Chargement…", back: "Retour", period: "Période",
    week: "Semaine", month: "Mois", dashboard: "Tableau de bord", settings: "Paramètres", language: "Langue", hello: "Bonjour", at_work: "au travail", more: "Plus",
    offline: "Hors ligne – les actions sont enregistrées et envoyées plus tard", clock_in: "POINTER L'ARRIVÉE",
    clock_out: "POINTER LE DÉPART", break_start: "Commencer la pause", break_end: "Terminer la pause", scan_qr: "Scanner le QR code",
    working_since: "Au travail depuis", on_break: "Pause", hours_today: "Heures aujourd'hui", hours_week: "Heures cette semaine",
    my_hours: "Mes heures", planning: "Planning", tasks: "Tâches", leave: "Congé", sick: "Déclarer une maladie",
    weeksheet: "Feuille de semaine", sign: "Signer", notifications: "Notifications", remarks: "Remarques",
    manual_hours: "Saisir des heures", photo: "Photo", checklist: "Liste de contrôle", home: "Accueil",
    start_trip: "DÉMARRER LE TRAJET", end_trip: "TERMINER LE TRAJET", trips: "Trajets", vehicles: "Véhicules",
    dark: "Sombre", light: "Clair", total: "Total",
  },
};

let lang: Lang = (localStorage.getItem("clean_lang") as Lang) || "nl";
const subs = new Set<() => void>();
function apply() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}
apply();
export function setLang(l: Lang) {
  lang = l;
  localStorage.setItem("clean_lang", l);
  apply();
  subs.forEach((f) => f());
}
export function getLang() {
  return lang;
}
export function t(key: string): string {
  return T[lang]?.[key] ?? T.nl[key] ?? key;
}
export function useLang(): Lang {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => lang);
}

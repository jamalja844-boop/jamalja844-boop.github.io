// AUTOMATISCH GEKOPIEERD uit CleanSuite_Common; wijzig het origineel en voer sync.py uit.
// Vertalingen. Nederlands is de standaard; ontbrekende teksten vallen terug op Nederlands.
import { useSyncExternalStore } from "react";

export type Lang = "nl" | "en" | "ar" | "tr" | "pl" | "fr";
export const LANGS: Record<Lang, string> = { nl: "Nederlands", en: "English", ar: "العربية", tr: "Türkçe", pl: "Polski", fr: "Français" };

type Dict = Record<string, string>;
const T: Record<Lang, Dict> = {
  nl: {
    qr_hint: "Tik om de camera te openen", qr_aim: "Richt de camera op de QR-code", qr_found: "QR-code herkend", qr_torch: "Zaklamp", qr_photo: "Foto van QR-code maken", qr_photo_none: "Geen QR-code gevonden op de foto. Houd de telefoon recht en dichterbij en probeer het opnieuw.", cam_start: "Camera wordt geopend…", cam_none: "De live camera werkt hier niet. Maak een foto van de QR-code.", cam_denied: "Geen toegang tot de camera. Sta cameratoegang toe, of maak een foto van de QR-code.",
    nfc_scan: "NFC-tag scannen", reg_busy: "Bezig met registreren…", reg_in: "Succesvol ingeklokt", reg_out: "Succesvol uitgeklokt", reg_double: "Al geregistreerd", reg_double_help: "U heeft deze tag net al gescand. Er is niets gewijzigd.", reg_waiting: "Scan opgeslagen", reg_failed: "Niet geregistreerd", reg_storage: "Uw telefoon kan de scan niet opslaan. Gebruik de knop Inklokken of Uitklokken.", scan_again: "Deze scan is te oud. Houd uw telefoon opnieuw tegen de tag.", scan_time: "Gescand om", customer: "Klant", location: "Locatie", begin_time: "Begintijd", end_time: "Eindtijd", worked_time: "Gewerkte tijd",
    worklist: "Werklijst", done: "gedaan", not_done: "Niet gedaan", all_done: "Alles gedaan", choose_location: "Locatie kiezen", scan_help: "Scan de QR-code of houd uw telefoon tegen de NFC-sticker.", scan_help_qr: "Scan de QR-code op de locatie.", nfc_enable: "NFC inschakelen", nfc_ready: "NFC staat aan. Houd uw telefoon tegen de sticker.", nfc_off: "Zet NFC aan in de instellingen van uw telefoon.", finish: "Werk afronden", today_planned: "Vandaag gepland", no_shifts: "Geen diensten gepland.", clocked_in: "Ingeklokt", clocked_out: "Uitgeklokt", unknown_code: "Dit is geen Clean-sticker", saved_offline: "Offline opgeslagen; wordt verzonden zodra er verbinding is", resume_hint: "Vink aan wat u heeft gedaan.",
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
    scan_qr: "QR-code scannen", working_since: "Aan het werk sinds", on_break: "Pauze", hours_today: "Uren vandaag",
    hours_week: "Uren deze week", my_hours: "Mijn uren", planning: "Planning", tasks: "Taken", leave: "Verlof",
    sick: "Ziek melden", weeksheet: "Weekbriefje", sign: "Ondertekenen", notifications: "Meldingen", remarks: "Opmerkingen",
    manual_hours: "Uren handmatig invoeren", photo: "Foto", video: "Video", checklist: "Checklist", home: "Start",
    start_trip: "RIT STARTEN", end_trip: "RIT BEËINDIGEN", trips: "Ritten", vehicles: "Voertuigen", drivers: "Bestuurders",
    costs: "Kosten", reports: "Rapportages", employees: "Medewerkers", customers: "Klanten", approvals: "Goedkeuren",
    payroll: "Loon", sent: "Verzonden", queue: "Wachtrij", contacts: "Contacten", templates: "Sjablonen",
    campaigns: "Campagnes", domains: "Domeinen", accounts: "SMTP-accounts",
  },
  en: {
    qr_hint: "Tap to open the camera", qr_aim: "Point the camera at the QR code", qr_found: "QR code recognised", qr_torch: "Flashlight", qr_photo: "Take a photo of the QR code", qr_photo_none: "No QR code found in the photo. Hold the phone straight and closer and try again.", cam_start: "Opening camera…", cam_none: "The live camera does not work here. Take a photo of the QR code.", cam_denied: "No access to the camera. Allow camera access, or take a photo of the QR code.",
    nfc_scan: "Scan NFC tag", reg_busy: "Registering…", reg_in: "Clocked in successfully", reg_out: "Clocked out successfully", reg_double: "Already registered", reg_double_help: "You just scanned this tag. Nothing has changed.", reg_waiting: "Scan saved", reg_failed: "Not registered", reg_storage: "Your phone cannot save the scan. Use the Clock in or Clock out button.", scan_again: "This scan is too old. Hold your phone against the tag again.", scan_time: "Scanned at", customer: "Customer", location: "Location", begin_time: "Start time", end_time: "End time", worked_time: "Time worked",
    worklist: "Work list", done: "done", not_done: "Not done", all_done: "All done", choose_location: "Choose location", scan_help: "Scan the QR code or hold your phone against the NFC sticker.", scan_help_qr: "Scan the QR code at the location.", nfc_enable: "Turn on NFC", nfc_ready: "NFC is on. Hold your phone against the sticker.", nfc_off: "Turn on NFC in your phone settings.", finish: "Finish work", today_planned: "Planned today", no_shifts: "No shifts planned.", clocked_in: "Clocked in", clocked_out: "Clocked out", unknown_code: "This is not a Clean sticker", saved_offline: "Saved offline; will be sent when you are connected", resume_hint: "Tick what you have done.",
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
    remarks: "Remarks", manual_hours: "Enter hours manually", photo: "Photo", video: "Video", checklist: "Checklist", home: "Home",
    start_trip: "START TRIP", end_trip: "END TRIP", trips: "Trips", vehicles: "Vehicles", drivers: "Drivers", costs: "Costs",
    reports: "Reports", employees: "Employees", customers: "Customers", approvals: "Approvals", payroll: "Payroll",
  },
  ar: {
    qr_hint: "اضغط لفتح الكاميرا", qr_aim: "وجّه الكاميرا نحو رمز QR", qr_found: "تم التعرف على رمز QR", qr_torch: "المصباح", qr_photo: "التقط صورة لرمز QR", qr_photo_none: "لم يتم العثور على رمز QR في الصورة. أمسك الهاتف بشكل مستقيم وأقرب ثم حاول مرة أخرى.", cam_start: "جارٍ فتح الكاميرا…", cam_none: "الكاميرا المباشرة لا تعمل هنا. التقط صورة لرمز QR.", cam_denied: "لا يمكن الوصول إلى الكاميرا. اسمح بالوصول إليها أو التقط صورة لرمز QR.",
    nfc_scan: "مسح ملصق NFC", reg_busy: "جارٍ التسجيل…", reg_in: "تم تسجيل الحضور بنجاح", reg_out: "تم تسجيل الانصراف بنجاح", reg_double: "مسجل بالفعل", reg_double_help: "لقد مسحت هذا الملصق للتو. لم يتغير شيء.", reg_waiting: "تم حفظ المسح", reg_failed: "لم يتم التسجيل", reg_storage: "لا يستطيع هاتفك حفظ المسح. استخدم زر تسجيل الحضور أو الانصراف.", scan_again: "هذا المسح قديم جدًا. قرّب هاتفك من الملصق مرة أخرى.", scan_time: "وقت المسح", customer: "العميل", location: "الموقع", begin_time: "وقت البدء", end_time: "وقت الانتهاء", worked_time: "مدة العمل",
    worklist: "قائمة العمل", done: "منجز", not_done: "لم يُنجز", all_done: "تم إنجاز كل شيء", choose_location: "اختيار الموقع", scan_help: "امسح رمز QR أو قرّب هاتفك من ملصق NFC.", scan_help_qr: "امسح رمز QR في الموقع.", nfc_enable: "تشغيل NFC", nfc_ready: "خاصية NFC مفعّلة. قرّب هاتفك من الملصق.", nfc_off: "فعّل NFC في إعدادات هاتفك.", finish: "إنهاء العمل", today_planned: "المخطط اليوم", no_shifts: "لا توجد نوبات مخططة.", clocked_in: "تم تسجيل الحضور", clocked_out: "تم تسجيل الانصراف", unknown_code: "هذا ليس ملصق Clean", saved_offline: "حُفظ دون اتصال وسيُرسل عند توفر الاتصال", resume_hint: "ضع علامة على ما أنجزته.",
    login: "تسجيل الدخول", logout: "تسجيل الخروج", email: "البريد الإلكتروني", password: "كلمة المرور", code: "رمز التحقق",
    pin: "رمز PIN", pin_login: "الدخول برمز PIN", bio_login: "الدخول بالبصمة / الوجه", save: "حفظ", cancel: "إلغاء",
    close: "إغلاق", search: "بحث…", loading: "جارٍ التحميل…", back: "رجوع", period: "الفترة", week: "الأسبوع", month: "الشهر",
    dashboard: "لوحة التحكم", settings: "الإعدادات", language: "اللغة", hello: "مرحباً", at_work: "يعمل", more: "المزيد", offline: "غير متصل – تُحفظ الإجراءات وتُرسل لاحقاً",
    clock_in: "تسجيل الحضور", clock_out: "تسجيل الانصراف", break_start: "بدء الاستراحة", break_end: "إنهاء الاستراحة",
    scan_qr: "مسح رمز QR", working_since: "يعمل منذ", on_break: "استراحة", hours_today: "ساعات اليوم", hours_week: "ساعات الأسبوع",
    my_hours: "ساعاتي", planning: "الجدول", tasks: "المهام", leave: "إجازة", sick: "الإبلاغ عن مرض", weeksheet: "ورقة الأسبوع",
    sign: "توقيع", notifications: "الإشعارات", remarks: "ملاحظات", manual_hours: "إدخال الساعات يدوياً", photo: "صورة", video: "فيديو",
    checklist: "قائمة التحقق", home: "الرئيسية", start_trip: "بدء الرحلة", end_trip: "إنهاء الرحلة", trips: "الرحلات",
    vehicles: "المركبات", dark: "داكن", light: "فاتح", total: "المجموع",
  },
  tr: {
    qr_hint: "Kamerayı açmak için dokunun", qr_aim: "Kamerayı QR koda doğrultun", qr_found: "QR kod tanındı", qr_torch: "El feneri", qr_photo: "QR kodun fotoğrafını çekin", qr_photo_none: "Fotoğrafta QR kod bulunamadı. Telefonu düz ve daha yakın tutup tekrar deneyin.", cam_start: "Kamera açılıyor…", cam_none: "Canlı kamera burada çalışmıyor. QR kodun fotoğrafını çekin.", cam_denied: "Kameraya erişim yok. Kamera erişimine izin verin veya QR kodun fotoğrafını çekin.",
    nfc_scan: "NFC etiketini okut", reg_busy: "Kaydediliyor…", reg_in: "Giriş başarıyla yapıldı", reg_out: "Çıkış başarıyla yapıldı", reg_double: "Zaten kaydedildi", reg_double_help: "Bu etiketi az önce okuttunuz. Hiçbir şey değişmedi.", reg_waiting: "Tarama kaydedildi", reg_failed: "Kaydedilmedi", reg_storage: "Telefonunuz taramayı kaydedemiyor. Giriş veya çıkış düğmesini kullanın.", scan_again: "Bu tarama çok eski. Telefonunuzu etikete tekrar yaklaştırın.", scan_time: "Tarama saati", customer: "Müşteri", location: "Konum", begin_time: "Başlangıç saati", end_time: "Bitiş saati", worked_time: "Çalışma süresi",
    worklist: "İş listesi", done: "tamamlandı", not_done: "Yapılmadı", all_done: "Hepsi tamamlandı", choose_location: "Konum seç", scan_help: "QR kodunu tarayın veya telefonunuzu NFC etiketine yaklaştırın.", scan_help_qr: "Konumdaki QR kodunu tarayın.", nfc_enable: "NFC'yi aç", nfc_ready: "NFC açık. Telefonunuzu etikete yaklaştırın.", nfc_off: "Telefon ayarlarından NFC'yi açın.", finish: "İşi bitir", today_planned: "Bugün planlanan", no_shifts: "Planlanmış vardiya yok.", clocked_in: "Giriş yapıldı", clocked_out: "Çıkış yapıldı", unknown_code: "Bu bir Clean etiketi değil", saved_offline: "Çevrimdışı kaydedildi; bağlantı olunca gönderilecek", resume_hint: "Yaptıklarınızı işaretleyin.",
    login: "Giriş yap", logout: "Çıkış yap", email: "E-posta", password: "Şifre", code: "Doğrulama kodu", pin: "PIN",
    pin_login: "PIN ile giriş", bio_login: "Parmak izi / yüz ile giriş", save: "Kaydet", cancel: "İptal", close: "Kapat",
    search: "Ara…", loading: "Yükleniyor…", back: "Geri", period: "Dönem", week: "Hafta", month: "Ay", dashboard: "Kontrol paneli",
    settings: "Ayarlar", language: "Dil", hello: "Merhaba", at_work: "çalışıyor", more: "Daha fazla", offline: "Çevrimdışı – işlemler saklanır ve sonra gönderilir", clock_in: "GİRİŞ YAP",
    clock_out: "ÇIKIŞ YAP", break_start: "Molayı başlat", break_end: "Molayı bitir", scan_qr: "QR kodu tara",
    working_since: "Çalışıyor:", on_break: "Mola", hours_today: "Bugünkü saatler", hours_week: "Bu haftaki saatler",
    my_hours: "Saatlerim", planning: "Planlama", tasks: "Görevler", leave: "İzin", sick: "Hastalık bildir", weeksheet: "Haftalık föy",
    sign: "İmzala", notifications: "Bildirimler", remarks: "Notlar", manual_hours: "Saatleri elle gir", photo: "Fotoğraf", video: "Video",
    checklist: "Kontrol listesi", home: "Ana sayfa", start_trip: "SÜRÜŞÜ BAŞLAT", end_trip: "SÜRÜŞÜ BİTİR", trips: "Sürüşler",
    vehicles: "Araçlar", dark: "Koyu", light: "Açık", total: "Toplam",
  },
  pl: {
    qr_hint: "Dotknij, aby otworzyć aparat", qr_aim: "Skieruj aparat na kod QR", qr_found: "Kod QR rozpoznany", qr_torch: "Latarka", qr_photo: "Zrób zdjęcie kodu QR", qr_photo_none: "Na zdjęciu nie znaleziono kodu QR. Trzymaj telefon prosto i bliżej, a następnie spróbuj ponownie.", cam_start: "Otwieranie aparatu…", cam_none: "Podgląd z aparatu tutaj nie działa. Zrób zdjęcie kodu QR.", cam_denied: "Brak dostępu do aparatu. Zezwól na dostęp lub zrób zdjęcie kodu QR.",
    nfc_scan: "Skanuj znacznik NFC", reg_busy: "Rejestrowanie…", reg_in: "Pomyślnie rozpoczęto pracę", reg_out: "Pomyślnie zakończono pracę", reg_double: "Już zarejestrowano", reg_double_help: "Ta naklejka została właśnie zeskanowana. Nic się nie zmieniło.", reg_waiting: "Skan zapisany", reg_failed: "Nie zarejestrowano", reg_storage: "Telefon nie może zapisać skanu. Użyj przycisku rozpoczęcia lub zakończenia pracy.", scan_again: "Ten skan jest zbyt stary. Przyłóż telefon do naklejki ponownie.", scan_time: "Zeskanowano o", customer: "Klient", location: "Lokalizacja", begin_time: "Godzina rozpoczęcia", end_time: "Godzina zakończenia", worked_time: "Czas pracy",
    worklist: "Lista prac", done: "zrobione", not_done: "Nie zrobiono", all_done: "Wszystko zrobione", choose_location: "Wybierz lokalizację", scan_help: "Zeskanuj kod QR lub przyłóż telefon do naklejki NFC.", scan_help_qr: "Zeskanuj kod QR w lokalizacji.", nfc_enable: "Włącz NFC", nfc_ready: "NFC jest włączone. Przyłóż telefon do naklejki.", nfc_off: "Włącz NFC w ustawieniach telefonu.", finish: "Zakończ prace", today_planned: "Plan na dziś", no_shifts: "Brak zaplanowanych zmian.", clocked_in: "Rozpoczęto pracę", clocked_out: "Zakończono pracę", unknown_code: "To nie jest naklejka Clean", saved_offline: "Zapisano offline; zostanie wysłane po połączeniu", resume_hint: "Zaznacz, co zostało zrobione.",
    login: "Zaloguj", logout: "Wyloguj", email: "E-mail", password: "Hasło", code: "Kod weryfikacyjny", pin: "PIN",
    pin_login: "Zaloguj PIN-em", bio_login: "Zaloguj odciskiem palca / twarzą", save: "Zapisz", cancel: "Anuluj", close: "Zamknij",
    search: "Szukaj…", loading: "Ładowanie…", back: "Wstecz", period: "Okres", week: "Tydzień", month: "Miesiąc",
    dashboard: "Pulpit", settings: "Ustawienia", language: "Język", hello: "Cześć", at_work: "w pracy", more: "Więcej", offline: "Offline – działania są zapisywane i wysyłane później",
    clock_in: "ROZPOCZNIJ PRACĘ", clock_out: "ZAKOŃCZ PRACĘ", break_start: "Rozpocznij przerwę", break_end: "Zakończ przerwę",
    scan_qr: "Skanuj kod QR", working_since: "Pracuje od", on_break: "Przerwa", hours_today: "Godziny dzisiaj",
    hours_week: "Godziny w tym tygodniu", my_hours: "Moje godziny", planning: "Grafik", tasks: "Zadania", leave: "Urlop",
    sick: "Zgłoś chorobę", weeksheet: "Karta tygodniowa", sign: "Podpisz", notifications: "Powiadomienia", remarks: "Uwagi",
    manual_hours: "Wpisz godziny ręcznie", photo: "Zdjęcie", video: "Wideo", checklist: "Lista kontrolna", home: "Start",
    start_trip: "ROZPOCZNIJ JAZDĘ", end_trip: "ZAKOŃCZ JAZDĘ", trips: "Przejazdy", vehicles: "Pojazdy", dark: "Ciemny", light: "Jasny", total: "Suma",
  },
  fr: {
    qr_hint: "Touchez pour ouvrir la caméra", qr_aim: "Pointez la caméra vers le QR code", qr_found: "QR code reconnu", qr_torch: "Lampe torche", qr_photo: "Prendre une photo du QR code", qr_photo_none: "Aucun QR code trouvé sur la photo. Tenez le téléphone droit et plus près, puis réessayez.", cam_start: "Ouverture de la caméra…", cam_none: "La caméra en direct ne fonctionne pas ici. Prenez une photo du QR code.", cam_denied: "Pas d'accès à la caméra. Autorisez l'accès ou prenez une photo du QR code.",
    nfc_scan: "Scanner l'étiquette NFC", reg_busy: "Enregistrement…", reg_in: "Arrivée enregistrée", reg_out: "Départ enregistré", reg_double: "Déjà enregistré", reg_double_help: "Vous venez de scanner cette étiquette. Rien n'a changé.", reg_waiting: "Scan enregistré", reg_failed: "Non enregistré", reg_storage: "Votre téléphone ne peut pas enregistrer le scan. Utilisez le bouton d'arrivée ou de départ.", scan_again: "Ce scan est trop ancien. Approchez à nouveau votre téléphone de l'étiquette.", scan_time: "Scanné à", customer: "Client", location: "Lieu", begin_time: "Heure de début", end_time: "Heure de fin", worked_time: "Temps travaillé",
    worklist: "Liste des travaux", done: "fait", not_done: "Non fait", all_done: "Tout est fait", choose_location: "Choisir le lieu", scan_help: "Scannez le QR code ou approchez votre téléphone de l'autocollant NFC.", scan_help_qr: "Scannez le QR code sur place.", nfc_enable: "Activer le NFC", nfc_ready: "Le NFC est activé. Approchez votre téléphone de l'autocollant.", nfc_off: "Activez le NFC dans les réglages du téléphone.", finish: "Terminer le travail", today_planned: "Prévu aujourd'hui", no_shifts: "Aucun service prévu.", clocked_in: "Arrivée pointée", clocked_out: "Départ pointé", unknown_code: "Ce n'est pas un autocollant Clean", saved_offline: "Enregistré hors ligne ; envoyé dès la connexion", resume_hint: "Cochez ce que vous avez fait.",
    login: "Se connecter", logout: "Se déconnecter", email: "E-mail", password: "Mot de passe", code: "Code de vérification",
    pin: "Code PIN", pin_login: "Connexion par PIN", bio_login: "Connexion par empreinte / visage", save: "Enregistrer",
    cancel: "Annuler", close: "Fermer", search: "Rechercher…", loading: "Chargement…", back: "Retour", period: "Période",
    week: "Semaine", month: "Mois", dashboard: "Tableau de bord", settings: "Paramètres", language: "Langue", hello: "Bonjour", at_work: "au travail", more: "Plus",
    offline: "Hors ligne – les actions sont enregistrées et envoyées plus tard", clock_in: "POINTER L'ARRIVÉE",
    clock_out: "POINTER LE DÉPART", break_start: "Commencer la pause", break_end: "Terminer la pause", scan_qr: "Scanner le QR code",
    working_since: "Au travail depuis", on_break: "Pause", hours_today: "Heures aujourd'hui", hours_week: "Heures cette semaine",
    my_hours: "Mes heures", planning: "Planning", tasks: "Tâches", leave: "Congé", sick: "Déclarer une maladie",
    weeksheet: "Feuille de semaine", sign: "Signer", notifications: "Notifications", remarks: "Remarques",
    manual_hours: "Saisir des heures", photo: "Photo", video: "Vidéo", checklist: "Liste de contrôle", home: "Accueil",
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

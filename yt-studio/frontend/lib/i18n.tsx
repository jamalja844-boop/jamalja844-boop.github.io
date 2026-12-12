"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "nl" | "en" | "ar";
export const LANGS: { code: Lang; label: string }[] = [
  { code: "nl", label: "Nederlands" },
  { code: "en", label: "English" },
  { code: "ar", label: "العربية" },
];

type Dict = Record<string, string>;
const nl: Dict = {
  app: "AI YouTube Studio", tagline: "Multi-agent productie voor YouTube",
  dashboard: "Dashboard", channels: "Kanalen", projects: "Projecten", approvals: "Goedkeuringen",
  settings: "AI-modellen & integraties", users: "Gebruikers", logout: "Uitloggen", language: "Taal",
  login: "Inloggen", email: "E-mailadres", password: "Wachtwoord", login_title: "Welkom terug",
  login_sub: "Log in om je kanalen en productie te beheren.", login_error: "Inloggen mislukt",
  overview: "Overzicht", month_cost: "Kosten deze maand", of_budget: "van budget", pending_approvals: "Open goedkeuringen",
  active_runs: "Actieve runs", total_projects: "Projecten", system: "Systeemstatus", recent_projects: "Recente projecten",
  new_channel: "Nieuw kanaal", new_project: "Nieuw project", edit: "Bewerken", delete: "Verwijderen", save: "Opslaan",
  cancel: "Annuleren", name: "Naam", niche: "Niche", description: "Beschrijving", target_audience: "Doelgroep",
  youtube_channel_id: "YouTube-kanaal-ID", connect_youtube: "Koppel YouTube", disconnect: "Ontkoppelen",
  connected: "Gekoppeld", not_connected: "Niet gekoppeld", stats: "Statistieken", subscribers: "Abonnees",
  views: "Weergaven", videos: "Video's", no_channels: "Nog geen kanalen. Voeg je eerste kanaal toe.",
  no_projects: "Nog geen projecten.", title: "Titel", topic: "Onderwerp", format: "Formaat", short: "Short (9:16)",
  long: "Lange video (16:9)", duration: "Doelduur (sec)", budget: "Budget (USD)", manual_script: "Eigen script (optioneel)",
  manual_script_hint: "Laat leeg om het script door de Script Writer Agent te laten schrijven (vereist een LLM).",
  models: "AI-modellen", model_auto: "Automatisch (eerste beschikbare, gratis waar mogelijk)", agents: "Agents",
  optional_agents: "Optionele agents", start_run: "Start productie", estimate: "Kostenschatting", status: "Status",
  progress: "Voortgang", spent: "Besteed", approved_budget: "Goedgekeurd", events: "Logboek", outputs: "Resultaten",
  artifacts: "Bestanden", retry: "Opnieuw proberen", cancel_run: "Run annuleren", approve: "Goedkeuren", reject: "Afwijzen",
  cost_approval: "Kostengoedkeuring", publish_approval: "Publicatiegoedkeuring", privacy: "Zichtbaarheid",
  private: "Privé", unlisted: "Verborgen", public: "Openbaar", confirm_public: "Ik bevestig dat deze video OPENBAAR wordt gepubliceerd",
  export_only: "Alleen exporteren (niet uploaden)", no_approvals: "Geen openstaande goedkeuringen.",
  estimated_cost: "Geschatte kosten", configured: "Geconfigureerd", not_configured: "Niet geconfigureerd",
  free: "Gratis", paid: "Betaald", check: "Live test", api_key: "API-sleutel", set_key: "Sleutel opslaan",
  key_hint: "Sleutels worden versleuteld opgeslagen en nooit teruggetoond. Waarden in .env hebben voorrang.",
  role: "Rol", active: "Actief", add_user: "Gebruiker toevoegen", audit: "Auditlog", download: "Downloaden",
  view_skill: "SKILL.md bekijken", waiting: "Wachten", running: "Bezig", completed: "Voltooid", failed: "Mislukt",
  skipped: "Overgeslagen", pending: "Gepland", awaiting_approval: "Wacht op goedkeuring", queued: "In wachtrij",
  cancelled: "Geannuleerd", draft: "Concept", published: "Gepubliceerd", approved: "Goedgekeurd", rejected: "Afgewezen",
  qc_report: "Kwaliteitsrapport", open: "Openen", video: "Video", thumbnail: "Thumbnail", images: "Scènebeelden",
  audio: "Voice-over", metadata: "Metadata", tags: "Tags", note: "Notitie", analytics: "Analytics", refresh: "Verversen",
  publish_warning: "Publiceren gebeurt pas na jouw goedkeuring. Standaard wordt een video privé geüpload.",
  cost_warning: "Deze run gebruikt betaalde API's. Er wordt niets uitgegeven zonder jouw goedkeuring.",
  saved: "Opgeslagen", error: "Er ging iets mis", all: "Alle", capability: "Capability", required: "Verplicht",
};
const en: Dict = {
  app: "AI YouTube Studio", tagline: "Multi-agent production for YouTube",
  dashboard: "Dashboard", channels: "Channels", projects: "Projects", approvals: "Approvals",
  settings: "AI models & integrations", users: "Users", logout: "Sign out", language: "Language",
  login: "Sign in", email: "Email", password: "Password", login_title: "Welcome back",
  login_sub: "Sign in to manage your channels and production.", login_error: "Sign-in failed",
  overview: "Overview", month_cost: "Cost this month", of_budget: "of budget", pending_approvals: "Pending approvals",
  active_runs: "Active runs", total_projects: "Projects", system: "System status", recent_projects: "Recent projects",
  new_channel: "New channel", new_project: "New project", edit: "Edit", delete: "Delete", save: "Save",
  cancel: "Cancel", name: "Name", niche: "Niche", description: "Description", target_audience: "Target audience",
  youtube_channel_id: "YouTube channel ID", connect_youtube: "Connect YouTube", disconnect: "Disconnect",
  connected: "Connected", not_connected: "Not connected", stats: "Statistics", subscribers: "Subscribers",
  views: "Views", videos: "Videos", no_channels: "No channels yet. Add your first channel.",
  no_projects: "No projects yet.", title: "Title", topic: "Topic", format: "Format", short: "Short (9:16)",
  long: "Long video (16:9)", duration: "Target duration (sec)", budget: "Budget (USD)", manual_script: "Own script (optional)",
  manual_script_hint: "Leave empty to let the Script Writer Agent write it (requires an LLM).",
  models: "AI models", model_auto: "Automatic (first available, free where possible)", agents: "Agents",
  optional_agents: "Optional agents", start_run: "Start production", estimate: "Cost estimate", status: "Status",
  progress: "Progress", spent: "Spent", approved_budget: "Approved", events: "Log", outputs: "Results",
  artifacts: "Files", retry: "Retry", cancel_run: "Cancel run", approve: "Approve", reject: "Reject",
  cost_approval: "Cost approval", publish_approval: "Publish approval", privacy: "Visibility",
  private: "Private", unlisted: "Unlisted", public: "Public", confirm_public: "I confirm this video will be published PUBLICLY",
  export_only: "Export only (do not upload)", no_approvals: "No pending approvals.",
  estimated_cost: "Estimated cost", configured: "Configured", not_configured: "Not configured",
  free: "Free", paid: "Paid", check: "Live test", api_key: "API key", set_key: "Save key",
  key_hint: "Keys are stored encrypted and never shown again. Values in .env take precedence.",
  role: "Role", active: "Active", add_user: "Add user", audit: "Audit log", download: "Download",
  view_skill: "View SKILL.md", waiting: "Waiting", running: "Running", completed: "Completed", failed: "Failed",
  skipped: "Skipped", pending: "Planned", awaiting_approval: "Awaiting approval", queued: "Queued",
  cancelled: "Cancelled", draft: "Draft", published: "Published", approved: "Approved", rejected: "Rejected",
  qc_report: "Quality report", open: "Open", video: "Video", thumbnail: "Thumbnail", images: "Scene images",
  audio: "Voice-over", metadata: "Metadata", tags: "Tags", note: "Note", analytics: "Analytics", refresh: "Refresh",
  publish_warning: "Publishing only happens after your approval. Videos upload as private by default.",
  cost_warning: "This run uses paid APIs. Nothing is spent without your approval.",
  saved: "Saved", error: "Something went wrong", all: "All", capability: "Capability", required: "Required",
};
const ar: Dict = {
  app: "استوديو يوتيوب بالذكاء الاصطناعي", tagline: "إنتاج متعدد الوكلاء ليوتيوب",
  dashboard: "لوحة التحكم", channels: "القنوات", projects: "المشاريع", approvals: "الموافقات",
  settings: "نماذج الذكاء الاصطناعي والتكاملات", users: "المستخدمون", logout: "تسجيل الخروج", language: "اللغة",
  login: "تسجيل الدخول", email: "البريد الإلكتروني", password: "كلمة المرور", login_title: "مرحبًا بعودتك",
  login_sub: "سجّل الدخول لإدارة قنواتك والإنتاج.", login_error: "فشل تسجيل الدخول",
  overview: "نظرة عامة", month_cost: "تكلفة هذا الشهر", of_budget: "من الميزانية", pending_approvals: "موافقات معلّقة",
  active_runs: "عمليات نشطة", total_projects: "المشاريع", system: "حالة النظام", recent_projects: "أحدث المشاريع",
  new_channel: "قناة جديدة", new_project: "مشروع جديد", edit: "تعديل", delete: "حذف", save: "حفظ",
  cancel: "إلغاء", name: "الاسم", niche: "المجال", description: "الوصف", target_audience: "الجمهور المستهدف",
  youtube_channel_id: "معرّف قناة يوتيوب", connect_youtube: "ربط يوتيوب", disconnect: "فصل",
  connected: "مرتبطة", not_connected: "غير مرتبطة", stats: "الإحصائيات", subscribers: "المشتركون",
  views: "المشاهدات", videos: "الفيديوهات", no_channels: "لا توجد قنوات بعد. أضف قناتك الأولى.",
  no_projects: "لا توجد مشاريع بعد.", title: "العنوان", topic: "الموضوع", format: "التنسيق", short: "قصير (9:16)",
  long: "فيديو طويل (16:9)", duration: "المدة المستهدفة (ثانية)", budget: "الميزانية (دولار)", manual_script: "نص خاص (اختياري)",
  manual_script_hint: "اتركه فارغًا ليكتبه وكيل كتابة النصوص (يتطلب نموذج لغة).",
  models: "نماذج الذكاء الاصطناعي", model_auto: "تلقائي (أول نموذج متاح، مجاني قدر الإمكان)", agents: "الوكلاء",
  optional_agents: "وكلاء اختياريون", start_run: "ابدأ الإنتاج", estimate: "تقدير التكلفة", status: "الحالة",
  progress: "التقدّم", spent: "المصروف", approved_budget: "المعتمد", events: "السجل", outputs: "النتائج",
  artifacts: "الملفات", retry: "إعادة المحاولة", cancel_run: "إلغاء العملية", approve: "موافقة", reject: "رفض",
  cost_approval: "موافقة على التكلفة", publish_approval: "موافقة على النشر", privacy: "الظهور",
  private: "خاص", unlisted: "غير مدرج", public: "عام", confirm_public: "أؤكد أن هذا الفيديو سيُنشر للعامة",
  export_only: "تصدير فقط (بدون رفع)", no_approvals: "لا توجد موافقات معلّقة.",
  estimated_cost: "التكلفة التقديرية", configured: "مُهيّأ", not_configured: "غير مُهيّأ",
  free: "مجاني", paid: "مدفوع", check: "اختبار مباشر", api_key: "مفتاح API", set_key: "حفظ المفتاح",
  key_hint: "تُخزَّن المفاتيح مشفّرة ولا تُعرض مرة أخرى. القيم في ‎.env لها الأولوية.",
  role: "الدور", active: "نشط", add_user: "إضافة مستخدم", audit: "سجل التدقيق", download: "تنزيل",
  view_skill: "عرض SKILL.md", waiting: "انتظار", running: "قيد التنفيذ", completed: "مكتمل", failed: "فشل",
  skipped: "تم التخطي", pending: "مجدول", awaiting_approval: "بانتظار الموافقة", queued: "في الطابور",
  cancelled: "ملغى", draft: "مسودة", published: "منشور", approved: "مقبول", rejected: "مرفوض",
  qc_report: "تقرير الجودة", open: "فتح", video: "الفيديو", thumbnail: "الصورة المصغرة", images: "صور المشاهد",
  audio: "التعليق الصوتي", metadata: "البيانات الوصفية", tags: "الوسوم", note: "ملاحظة", analytics: "التحليلات", refresh: "تحديث",
  publish_warning: "لا يتم النشر إلا بعد موافقتك. يُرفع الفيديو بشكل خاص افتراضيًا.",
  cost_warning: "تستخدم هذه العملية واجهات مدفوعة. لا يُصرف شيء دون موافقتك.",
  saved: "تم الحفظ", error: "حدث خطأ ما", all: "الكل", capability: "القدرة", required: "إلزامي",
};
const DICTS: Record<Lang, Dict> = { nl, en, ar };

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string; dir: "ltr" | "rtl" };
const I18nContext = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("nl");
  useEffect(() => {
    const saved = localStorage.getItem("lang") as Lang | null;
    if (saved && saved in DICTS) setLangState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  const setLang = useCallback((l: Lang) => { setLangState(l); localStorage.setItem("lang", l); }, []);
  const t = useCallback((k: string) => DICTS[lang][k] ?? DICTS.en[k] ?? k, [lang]);
  return <I18nContext.Provider value={{ lang, setLang, t, dir: lang === "ar" ? "rtl" : "ltr" }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const c = useContext(I18nContext);
  if (!c) throw new Error("useI18n buiten I18nProvider");
  return c;
}

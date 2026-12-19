/* ==========================================================================
   Ecom with Assia — site configuration
   Fill these in before launch. No other file needs editing for forms/links.
   ========================================================================== */
window.EWA_CONFIG = {
  // Where form submissions are sent (JSON POST). Works out of the box with
  // Formspree (https://formspree.io/f/xxxx), Basin, Getform, Make/Zapier/n8n webhooks.
  // Leave empty to fall back to opening the visitor's e-mail app (contactEmail).
  formEndpoint: "",

  // Public contact address, used for mailto fallback and contact links.
  contactEmail: "",

  // Checkout links per plan (Stripe Payment Links, Ostorya, Shopify, Whop, ...).
  // When a link is set, the plan button goes straight to checkout.
  // When empty, the button opens the application form instead.
  checkout: {
    starter: "",
    pro: "",
    mentorship: ""
  }
};

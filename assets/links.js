// ONE PLACE FOR ALL BOOKING AND PAYMENT LINKS.
// Filled 2026-12-08 (chat 3). Singles and groups pay inside Cal.com (Stripe app); plans and 5-pack use Stripe Payment Links.
// Any link on the site with data-link="key" gets its href from here.
// While a value is empty, the button points to the Contact page so nothing breaks.
window.MATHIFIED_LINKS = {
  assessment:      "book.html?e=assessment",  // on-site page with Cal.com embedded (free 15-min assessment)
  single30:        "https://buy.stripe.com/8x25kF6Mo1cUdj0eilfUQ06",  // Stripe: 30-Minute Session $35 -> 1 30-minute session (plink_1UlBblPIpUFhfgE7g8osmv6E)
  book30:          "book.html?e=member-session-30",  // book a prepaid 30-minute session
  single60:        "https://buy.stripe.com/dRm00lgmYbRy4Mub69fUQ05",  // Stripe: 55-Minute Session $55 -> 1 session credit (plink_1UlBLTPIpUFhfgE7V6dZlaVs)
  group:           "https://buy.stripe.com/fZu7sN1s4g7Odj0b69fUQ07",  // Stripe: Group seat $30 each, 1 to 4 seats -> group seats (plink_1UlBcPPIpUFhfgE75iCdoR0i)
  bookGroup:       "book.html?e=group",       // book a prepaid group seat (Cal.com seats, 2 to 4)
  pack5:           "https://buy.stripe.com/fZubJ3eeQbRydj0gqtfUQ00",  // Stripe Payment Link: 5-session pack, 55 min each ($250)
  planLite:        "https://buy.stripe.com/9B67sN9YA6xe6UC1vzfUQ01",  // Stripe Payment Link: Lite, 2 hrs/month ($105)
  planStandard:    "https://buy.stripe.com/6oU14p2w87Bi4Mua25fUQ02",  // Stripe Payment Link: Standard, 3 hrs/month ($155)
  planCore:        "https://buy.stripe.com/7sY14p2w81cU1AigqtfUQ03",  // Stripe Payment Link: Core, 4 hrs/month ($210)
  planIntensive:   "https://buy.stripe.com/eVqbJ36Mo9Jq5QydehfUQ04",  // Stripe Payment Link: Intensive, 6 hrs/month ($315)
  bookSubscriber:  "book.html?e=member-session",  // on-site page with Cal.com embedded (plan and pack holders)
  customerPortal:  "https://billing.stripe.com/p/login/fZubJ3eeQbRydj0gqtfUQ00"   // Stripe customer portal login link (manage/cancel plan)
};

(function () {
  var L = window.MATHIFIED_LINKS;
  document.querySelectorAll("[data-link]").forEach(function (a) {
    var url = L[a.getAttribute("data-link")];
    if (url) {
      // Signed-in parents: prefill their email at Stripe so they do not retype it.
      if (url.indexOf("https://buy.stripe.com/") === 0 || url.indexOf("https://billing.stripe.com/p/login/") === 0) {
        var em = null; try { em = localStorage.getItem("mm_email"); } catch (e) {}
        if (em) url += "?prefilled_email=" + encodeURIComponent(em);
        // Plans and packs need a sign-in first: signed-out visitors go to My Mathified, then on to Stripe.
        else if (url.indexOf("https://buy.stripe.com/") === 0) url = "my-mathified.html?next=" + encodeURIComponent(a.getAttribute("data-link"));
      }
      a.href = url; a.removeAttribute("target");
    }
    else { a.href = "contact.html"; }
  });
  var btn = document.querySelector(".menu-btn"), nav = document.querySelector("nav.main");
  if (btn && nav) btn.addEventListener("click", function () {
    var open = nav.classList.toggle("open"); btn.setAttribute("aria-expanded", open);
  });
  var y = document.getElementById("year"); if (y) y.textContent = new Date().getFullYear();
})();


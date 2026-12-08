// ONE PLACE FOR ALL BOOKING AND PAYMENT LINKS.
// Chat 3 (Payments and Booking) fills these in with the real Cal.com and Stripe URLs.
// Any link on the site with data-link="key" gets its href from here.
// While a value is empty, the button points to the Contact page so nothing breaks.
window.MATHIFIED_LINKS = {
  assessment:      "https://cal.com/mathified", // Cal.com: free 15-min assessment event (exact event URL set in chat 3)
  single30:        "",  // Stripe Payment Link: 30-min single session ($35)
  single60:        "",  // Stripe Payment Link: 55-min single session ($55)
  pack5:           "",  // Stripe Payment Link: 5-session pack, 55 min each ($250)
  group:           "",  // Cal.com/Stripe: group session, $30 per student, 2-4 students
  planLite:        "",  // Stripe Payment Link: Lite, 2 hrs/month ($105)
  planStandard:    "",  // Stripe Payment Link: Standard, 3 hrs/month ($155)
  planCore:        "",  // Stripe Payment Link: Core, 4 hrs/month ($210)
  planIntensive:   "",  // Stripe Payment Link: Intensive, 6 hrs/month ($315)
  bookSubscriber:  "",  // Cal.com: booking page for current subscribers
  customerPortal:  ""   // Stripe customer portal login link (manage/cancel plan)
};

(function () {
  var L = window.MATHIFIED_LINKS;
  document.querySelectorAll("[data-link]").forEach(function (a) {
    var url = L[a.getAttribute("data-link")];
    if (url) { a.href = url; if (/^https?:/.test(url)) { a.target = "_blank"; a.rel = "noopener"; } }
    else { a.href = "contact.html"; }
  });
  var btn = document.querySelector(".menu-btn"), nav = document.querySelector("nav.main");
  if (btn && nav) btn.addEventListener("click", function () {
    var open = nav.classList.toggle("open"); btn.setAttribute("aria-expanded", open);
  });
  var y = document.getElementById("year"); if (y) y.textContent = new Date().getFullYear();
})();

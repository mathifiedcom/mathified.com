#!/usr/bin/env python3
"""Builds the Mathified.com static site.
Edit page content below, then run:  python3 build.py
Output: one .html file per page in this folder (served by GitHub Pages).
Booking and payment URLs live in assets/links.js, not here."""
import pathlib

ROOT = pathlib.Path(__file__).parent
LOGO = (ROOT / "assets" / "logo-mark.svg").read_text().replace('<svg ', '<svg class="logo-svg" ', 1)
SITE = "Mathified"
BASE = "https://mathified.com/"
DESC = "Personalized one-on-one online K-12 math tutoring with experienced teachers. Free 15-minute math assessment."

NAV = [("index.html", "Home"), ("plans.html", "Monthly Tutoring"), ("single-sessions.html", "Single Sessions"), ("how-it-works.html", "How It Works"),
       ("about.html", "About"), ("faq.html", "FAQ"), ("contact.html", "Contact"), ("my-mathified.html", "My Mathified")]

def page_url(fname):
    return BASE + ("" if fname == "index.html" else fname)

def layout(fname, title, body, desc=DESC, scripts=""):
    nav = "".join(
        f'<li><a href="{h}"{" aria-current=page" if h == fname else ""}>{t}</a></li>' for h, t in NAV if h != "my-mathified.html")
    # Account link: gold-outlined "Create an account" button when signed out, plain "My Mathified" when signed in.
    # Signed out is the default; the inline script right after the header flips it before the page paints.
    cur = " aria-current=page" if fname == "my-mathified.html" else ""
    nav += f'<li><a id="nav-acct" class="nav-acct" href="my-mathified.html"{cur}>Create account or sign in</a></li>'
    full = f"{title} | {SITE}" if title != SITE else f"{SITE} | Online Math Tutoring K-12"
    robots = '\n<meta name="robots" content="noindex,nofollow">' if fname == "admin.html" else ""
    # Canonical = the one address Google should index (drops index.html and ?next= / ?e= variations).
    canon = "" if fname in ("admin.html", "404.html") else f'\n<link rel="canonical" href="{page_url(fname)}">'
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{full}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{full}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="website">
<link rel="icon" href="assets/logo-mark.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&family=Poppins:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/site.css?v=47">{canon}{robots}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="announce"><a data-link="assessment" href="contact.html">Get a FREE 15-Minute Math Assessment &rarr;</a></div>
<header class="site"><div class="wrap">
  <a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true">{LOGO}</span>Mathified</a>
  <button class="menu-btn" aria-label="Menu" aria-expanded="false">&#9776;</button>
  <nav class="main" aria-label="Main"><ul>{nav}</ul></nav>
</div>
<div class="lang-strip"><div class="wrap"><strong>Bilingual tutor: English and Spanish</strong><span class="sep"> &middot; </span><span class="es">Tutor&iacute;a de matem&aacute;ticas en ingl&eacute;s y espa&ntilde;ol</span></div></div></header>
<script>window.mmNavAcct=function(on){{var a=document.getElementById("nav-acct");if(!a)return;a.textContent=on?"My Mathified":"Create account or sign in";a.classList.toggle("nav-acct-in",!!on)}};try{{mmNavAcct(!!localStorage.getItem("sb-fijgmqeqgzhngewtsqhg-auth-token"))}}catch(e){{}}</script>
<main id="main">
{body}
</main>
<footer class="site"><div class="wrap">
  <div class="cols">
    <div>
      <h4>Mathified</h4>
      <p>Personalized one-on-one online math tutoring for grades K-12. Sessions run through Google Classroom.</p>
      <p><a href="mailto:support@mathified.com">support@mathified.com</a></p>
      <div class="social">
        <a href="https://www.facebook.com/mathified" target="_blank" rel="noopener" aria-label="Mathified on Facebook" title="Facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg></a>
        <a href="https://www.instagram.com/getmathified/" target="_blank" rel="noopener" aria-label="Mathified on Instagram" title="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg></a>
        <a href="https://www.youtube.com/@GetMathified" target="_blank" rel="noopener" aria-label="Mathified on YouTube" title="YouTube"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></a>
        <a href="https://www.tiktok.com/@getmathified" target="_blank" rel="noopener" aria-label="Mathified on TikTok" title="TikTok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg></a>
        <a href="https://x.com/mathified" target="_blank" rel="noopener" aria-label="Mathified on X" title="X"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg></a>
        <a href="https://www.linkedin.com/company/mathified/" target="_blank" rel="noopener" aria-label="Mathified on LinkedIn" title="LinkedIn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg></a>
      </div>
    </div>
    <div><h4>Tutoring</h4><ul>
      <li><a href="plans.html">Monthly Tutoring</a></li>
      <li><a href="single-sessions.html">Single Sessions</a></li>
      <li><a href="compare.html">Compare Options</a></li>
      <li><a data-link="assessment" href="contact.html">Free Assessment</a></li>
      <li><a data-link="customerPortal" href="contact.html">Manage My Plan</a></li>
    </ul></div>
    <div><h4>Company</h4><ul>
      <li><a href="about.html">About Us</a></li><li><a href="how-it-works.html">How It Works</a></li>
      <li><a href="faq.html">FAQ</a></li><li><a href="contact.html">Contact</a></li>
      <li><a href="privacy.html">Privacy Policy</a></li><li><a href="terms.html">Terms of Service</a></li>
      <li><a href="refund.html">Refund Policy</a></li><li><a href="data-deletion.html">Data Deletion</a></li>
    </ul></div>
  </div>
  <div class="legal">&copy; <span id="year">2026</span> Mathified Co. All rights reserved.</div>
</div></footer>
<script src="assets/links.js?v=14"></script>
{scripts}
</body>
</html>
"""

def page_head(h1, sub=""):
    s = f'<p class="sub" style="margin:0 auto">{sub}</p>' if sub else ""
    return f'<section class="page-head"><div class="wrap center"><h1>{h1}</h1>{s}</div></section>'

CTA = """<section class="cta"><div class="wrap">
<h2>Not sure where to start?</h2>
<p>Book a free 15-minute assessment. We review current schoolwork, find the gaps, and recommend next steps. No commitment.<br><strong>We offer free assessments every Friday, 4:30 to 6:00 PM Pacific.</strong></p>
<a class="btn btn-gold" data-link="assessment" href="contact.html">Book a Free 15-Minute Assessment</a>
</div></section>"""

PLANS = [
    ("planLite", "Mathified Lite", 105, 2, False,
     "Steady, consistent support for homework help, skill review and weekly check-ins.",
     ["Two 55-minute sessions every month", "Live, 1:1 sessions in Google Classroom", "Screen sharing and iPad writing tools", "Personalized lesson plans", "Parent progress updates after every session"]),
    ("planStandard", "Mathified Standard", 155, 3, False,
     "Regular weekly math help for deeper support and steady progress.",
     ["Three 55-minute sessions every month", "Live, 1:1 sessions in Google Classroom", "Screen sharing and iPad writing tools", "Personalized lesson plans", "Parent progress updates after every session"]),
    ("planCore", "Mathified Core", 210, 4, False,
     "Consistent weekly 55-minute support with personalized instruction.",
     ["Four 55-minute sessions every month", "Live, 1:1 sessions in Google Classroom", "Screen sharing and iPad writing tools", "Personalized lesson plans", "Parent progress updates after every session"]),
    ("planIntensive", "Mathified Intensive", 315, 6, False,
     "Strong, consistent support for struggling learners, test prep or accelerated growth.",
     ["Six 55-minute sessions every month", "Live, 1:1 sessions in Google Classroom", "Screen sharing and iPad writing tools", "Personalized lesson plans", "Parent progress updates after every session"]),
]

def plan_cards():
    out = []
    for key, name, price, hrs, feat, blurb, items in PLANS:
        badge = '<span class="badge">Most popular</span>' if feat else ""
        lis = "".join(f"<li>{i}</li>" for i in items)
        cls = "card featured" if feat else "card"
        btn = "btn-gold" if feat else "btn-navy"
        out.append(f"""<div class="{cls}">{badge}
<h3>{name}</h3>
<p class="price">${price}<small> / month</small></p>
<p class="per">{hrs} sessions per month</p>
<p>{blurb}</p>
<ul class="checks">{lis}</ul>
<p class="fine">Subscription renews automatically each month. Cancel anytime.</p>
<a class="btn {btn}" data-link="{key}" href="contact.html">Choose {name.split()[1]}</a>
</div>""")
    return "\n".join(out)

HOW_STEPS = """<div class="grid g3">
<div class="card"><div class="num">1</div><h3>Book a Free Assessment</h3><p>We start with a friendly 15-minute session to get to know your student, identify challenges, and understand what they need. We offer free assessments every Friday, 4:30 to 6:00 PM Pacific.</p></div>
<div class="card"><div class="num">2</div><h3>Start One-on-One Sessions</h3><p>Your student meets online with their tutor in their own Google Classroom. No commute, no stress, just clear and patient support.</p></div>
<div class="card"><div class="num">3</div><h3>Track Progress and Build Confidence</h3><p>We regularly assess improvement and help your student feel more capable and confident with math.</p></div>
</div>"""

SINGLE_CARDS = """    <div class="card">
      <h3>Free Math Assessment</h3><p class="price">$0<small> / 15 min</small></p>
      <p class="per">Every Friday, 4:30 to 6:00 PM Pacific</p>
      <p>A quick, friendly way to understand exactly where your student is in math and what support they may need.</p>
      <ul class="checks"><li>Review of recent homework, quizzes or classwork</li><li>Quick skill check to identify gaps</li><li>Short- and long-term learning goals</li><li>Personalized next-step recommendations</li><li>No commitment</li></ul>
      <a class="btn btn-gold" data-link="assessment" href="contact.html">Book Free Assessment</a>
    </div>
    <div class="card">
      <h3>30-Minute Session</h3><p class="price">$35<small> / session</small></p>
      <p>Quick support, targeted problem review and efficient practice. Ideal for busy schedules.</p>
      <ul class="checks"><li>Focused help on homework or upcoming tests</li><li>Live, 1:1 session in Google Classroom</li><li>Screen sharing and iPad writing tools</li><li>Tailored to the student's goals</li><li>Parent progress updates after every session</li></ul>
      <p class="fine">Pay online with card or Apple Pay, then pick your time.</p>
      <a class="btn btn-navy" data-link="single30" href="contact.html">Get 30 Minutes</a>
    </div>
    <div class="card">
      <h3>55-Minute Session</h3><p class="price">$55<small> / session</small></p>
      <p>Full, deep support with time for thorough explanations, guided practice and meaningful progress.</p>
      <ul class="checks"><li>Homework, concepts, quizzes and test prep</li><li>Live, 1:1 session in Google Classroom</li><li>Screen sharing and iPad writing tools</li><li>Practice problems with immediate feedback</li><li>Parent progress updates after every session</li></ul>
      <p class="fine">Pay online with card or Apple Pay, then pick your time.</p>
      <a class="btn btn-navy" data-link="single60" href="contact.html">Get 55 Minutes</a>
    </div>
    <div class="card">
      <h3>Group Session</h3><p class="price">$30<small> / person</small></p>
      <p class="per"><span class="min-pill">2 to 4 students</span> 55 minutes</p>
      <p>Learn together with siblings, friends or classmates. Join online or meet in person.</p>
      <ul class="checks"><li>55-minute session for 2 to 4 students</li><li>Online in Google Classroom or in person</li><li>Screen sharing and iPad writing tools</li><li>Homework help, test prep and review together</li><li>Parent progress updates after every session</li></ul>
      <p class="fine"><strong>Minimum 2 students.</strong> $30 per student. Get one seat per student online, then pick the time. If only one student books, it becomes a private session at $55, or you can cancel.</p>
      <a class="btn btn-navy" data-link="group" href="contact.html">Get Group Seats</a>
    </div>
    <div class="card featured"><span class="badge">Most popular</span>
      <h3>5-Session Pack</h3><p class="price">$250<small> / 5 sessions</small></p>
      <p class="per">$50 per 55-minute session (save $25)</p>
      <p>Five 55-minute 1:1 sessions to use on your schedule. No monthly commitment.</p>
      <ul class="checks"><li>Five 55-minute sessions to book as you like</li><li>Live, 1:1 sessions in Google Classroom</li><li>Screen sharing and iPad writing tools</li><li>Homework, concepts and test prep</li><li>Parent progress updates after every session</li></ul>
      <p class="fine">One-time payment. No subscription, nothing renews.</p>
      <a class="btn btn-gold" data-link="pack5" href="contact.html">Buy 5-Pack</a>
    </div>
"""

COMPARE = """<section class="dense" id="compare"><div class="wrap">
  <h2 class="center">Compare all options</h2>
  <p class="sub center">Every option is live tutoring in Google Classroom with parent progress updates after every session.</p>
  <div class="tbl-wrap"><table class="tbl cmp">
    <thead><tr><th>Option</th><th>Price</th><th>Sessions</th><th>Payment</th><th>Best for</th><th></th></tr></thead>
    <tbody>
    <tr class="cmp-h"><td colspan="6">Monthly tutoring (1:1, 55 minutes)</td></tr>
    <tr><td><strong>Lite</strong></td><td>$105 / month</td><td>2 a month</td><td>Renews monthly</td><td>Steady check-ins, homework help</td><td><a data-link="planLite" href="contact.html">Choose</a></td></tr>
    <tr><td><strong>Standard</strong></td><td>$155 / month</td><td>3 a month</td><td>Renews monthly</td><td>Regular weekly support</td><td><a data-link="planStandard" href="contact.html">Choose</a></td></tr>
    <tr><td><strong>Core</strong></td><td>$210 / month</td><td>4 a month</td><td>Renews monthly</td><td>One session every week</td><td><a data-link="planCore" href="contact.html">Choose</a></td></tr>
    <tr><td><strong>Intensive</strong></td><td>$315 / month</td><td>6 a month</td><td>Renews monthly</td><td>Catching up, test prep, acceleration</td><td><a data-link="planIntensive" href="contact.html">Choose</a></td></tr>
    <tr class="cmp-h"><td colspan="6">No subscription</td></tr>
    <tr class="cmp-pop"><td><strong>5-Session Pack</strong> <span class="min-pill">Most popular</span></td><td>$250 once</td><td>5 (use within 6 months)</td><td>One payment</td><td>Flexible schedule, no commitment</td><td><a data-link="pack5" href="contact.html">Buy</a></td></tr>
    <tr><td><strong>55-Minute Session</strong> (1:1)</td><td>$55</td><td>1</td><td>Online, then pick your time</td><td>Trying us out, one-off help</td><td><a data-link="single60" href="contact.html">Book</a></td></tr>
    <tr><td><strong>30-Minute Session</strong> (1:1)</td><td>$35</td><td>1 (30 min)</td><td>Online, then pick your time</td><td>A quick question before a test</td><td><a data-link="single30" href="contact.html">Book</a></td></tr>
    <tr><td><strong>Group Session</strong> (2 to 4 students)</td><td>$30 per student</td><td>1 seat per student</td><td>Online, then pick your time</td><td>Siblings, friends, study groups</td><td><a data-link="group" href="contact.html">Book</a></td></tr>
    <tr><td><strong>Free Math Assessment</strong></td><td>$0</td><td>1 (15 min, Fridays)</td><td>None</td><td>Finding where your student stands</td><td><a data-link="assessment" href="contact.html">Book</a></td></tr>
    </tbody></table></div>
  <p class="center small" style="margin-top:10px">Cancel or reschedule at least 24 hours before a session. Plans: cancel anytime; sessions reset each billing month.</p>
</div></section>"""

PAGES = {}

PAGES["index.html"] = ("Mathified", f"""
<section class="hero"><div class="wrap">
  <div>
    <h1>Personalized Online Math Tutoring That Builds Confidence</h1>
    <p class="lead">Math doesn't have to feel stressful. With personalized one-on-one online tutoring, your student gets the clarity and confidence they deserve.</p>
    <p class="lead" style="margin-top:-6px"><strong>Every session runs through Google Classroom</strong>, the platform students and parents already know.</p>
    <div class="btn-row">
      <a class="btn btn-gold" data-link="assessment" href="contact.html">Book a Free 15-Minute Assessment</a>
      <a class="btn btn-outline" href="#plans">See Plans and Prices</a>
    </div>
  </div>
  <div class="hero-mark">{LOGO}</div>
</div></section>
<section><div class="wrap center">
  <h2>How it works</h2>
  <p class="sub">Three simple steps from first call to real confidence.</p>
  {HOW_STEPS}
</div></section>
<section class="alt dense" id="plans"><div class="wrap center">
  <h2>Plans and prices</h2>
  <p class="sub">Monthly plans: a set number of 55-minute 1:1 sessions every month. Upgrade, downgrade or cancel anytime.</p>
  <div class="grid g4" style="text-align:left">{plan_cards()}</div>
  <h3 class="dense-sub">Single sessions, groups and the 5-pack <span>No subscription needed</span></h3>
  <div class="grid g4" style="text-align:left">{SINGLE_CARDS}</div>
</div></section>
<section><div class="wrap">
  <div class="grid g3">
    <div><h3>Grades K-12</h3><p>Sessions are tailored to each student's current level, classwork and goals.</p></div>
    <div><h3>Run through Google Classroom</h3><p>Every student gets their own Google Classroom. Live sessions use Google Meet with screen sharing and iPad writing tools for clear, step-by-step explanations.</p></div>
    <div><h3>Bring any homework</h3><p>Homework, test prep, class assignments and skill-building are all welcome in every session.</p></div>
  </div>
</div></section>
{CTA}
""")

PAGES["plans.html"] = ("Monthly Tutoring", f"""
{page_head("Monthly Tutoring", "Mathified Plus+ plans: a set number of live 1:1 55-minute sessions every month in Google Classroom. Cancel anytime.")}
<section class="dense"><div class="wrap">
  <p class="sub center">Sessions reset on your monthly billing date. Sibling discounts available; <a href="contact.html">contact us</a> for details.</p>
  <div class="grid g4">{plan_cards()}</div>
  <p class="center" style="margin-top:20px">No subscription? See <a href="single-sessions.html">single sessions, groups and the 5-pack</a>, or <a href="#compare">compare every option</a>.<br>Already a subscriber? <a data-link="bookSubscriber" href="contact.html">Book your included session</a> or <a data-link="customerPortal" href="contact.html">manage your plan</a>.</p>
</div></section>
{COMPARE}
<script>if (location.hash === "#single") location.replace("single-sessions.html");</script>
{CTA}
""")

PAGES["single-sessions.html"] = ("Single Sessions", f"""
{page_head("Single Sessions", "One-on-one sessions, group sessions and the 5-session pack. No subscription needed.")}
<section class="dense"><div class="wrap">
  <div class="grid g4">{SINGLE_CARDS}  </div>
  <p class="center" style="margin-top:8px">Want a set schedule? <a href="plans.html">Monthly tutoring</a> starts at $105 a month, or <a href="#compare">compare every option</a>.</p>
</div></section>
{COMPARE}
{CTA}
""")

PAGES["compare.html"] = ("Compare Options", f"""
{page_head("Compare Options", "Every Mathified option side by side.")}
{COMPARE}
{CTA}
""")

PAGES["how-it-works.html"] = ("How It Works", f"""
{page_head("How It Works")}
<section><div class="wrap">{HOW_STEPS}
<div class="prose" style="margin-top:40px">
<h2>What to expect</h2>
<ul>
<li>All sessions run through Google Classroom: live, private 1:1 with a Mathified tutor. Each student has their own Google Classroom, and the Join my session button on My Mathified opens the live session.</li>
<li>Have a stable internet connection, a working camera and microphone, and the schoolwork you want to cover.</li>
<li>Reschedule or cancel at least 24 hours before a session starts.</li>
</ul>
</div></div></section>
{CTA}
""")

PAGES["about.html"] = ("About Us", f"""
{page_head("About Us", "Every student learns best when they feel supported, understood and encouraged.")}
<section><div class="wrap">
<p class="prose" style="font-size:1.1rem">Mathified combines years of classroom experience, real-world leadership, and a passion for helping kids build confidence in math, one session at a time.</p>
<div class="team" style="margin-top:32px">
<div class="card">
<h3>Grace, Lead Math Educator</h3>
<p>Grace is a lifelong "math nerd" with a Master's in Education from the University of Nevada, Las Vegas (UNLV), a Bachelor of Science in Biology from Hawaii Pacific University, and several years of classroom teaching experience. She homeschooled her children during the pandemic and understands how to break down difficult concepts into simple, supportive steps.</p>
<p>Before becoming a teacher, Grace spent over a decade in leadership roles for national brands like Gap and Starbucks, and later served as General Manager for a regional restaurant chain. She ran her own restaurant and catering business for 15 years, bringing the same commitment, discipline, and heart to Mathified that she brought to her teams.</p>
<p><strong>Grace is bilingual in English and Spanish and also speaks Portuguese.</strong> She has lived abroad with her family in Portugal and works with Mathified families around the world, so she is comfortable teaching students across time zones, cultures, and languages. Parents who prefer to communicate in Spanish or Portuguese are always welcome, and students can ask questions in whichever language feels most natural.</p>
<p>Her mix of academic expertise, teaching experience, and real-world leadership makes her an exceptional mentor for students who need clarity, confidence, and consistency in math.</p>
</div>
</div></div></section>
{CTA}
""")

FAQ = [
 ("What ages and grade levels does Mathified support?", "<p>Grades K-12. Sessions are tailored to each student's current math level, classwork, and goals.</p>"),
 ("How does the 15-minute free assessment work?", "<p>We offer free assessments every Friday, 4:30 to 6:00 PM Pacific. You meet your tutor live for a quick diagnostic. We review:</p><ul><li>Current math classwork</li><li>Areas of strength</li><li>Any challenges</li><li>Your goals for support</li></ul>"),
 ("Do I get to choose my tutor?", "<p>Right now every student works with Grace, our lead math educator. As we add tutors, we will pair each student by grade level, schedule, and teaching style.</p>"),
 ("How do monthly subscriptions work?", "<p>Each subscription includes a set number of tutoring sessions per month. Each session is one full 55-minute meeting and can't be split into shorter pieces. Sessions reset monthly. 30-minute sessions are available separately as single sessions.</p>"),
 ("How do I schedule sessions?", "<p>After signing up you get access to the booking calendar and can choose any available time slot that fits your schedule.</p>"),
 ("What platform do sessions use?", "<p>All tutoring runs through Google Classroom. Each student gets their own Google Classroom, and live sessions use Google Meet inside it. You open your session from the Join my session button on My Mathified, or from the link in your booking confirmation.</p>"),
 ("Is homework support included?", "<p>Yes. Students can bring homework, test prep, class assignments, and skill-building questions to any session.</p>"),
 ("Can I cancel or reschedule a session?", "<p>Yes. You may cancel or reschedule up to 24 hours before the session start time. Cancellations with less than 24 hours' notice count as a used session.</p>"),
 ("Do unused sessions roll over?", "<p>Not at this time. Sessions renew on your monthly billing date.</p>"),
 ("Can I change my subscription plan later?", "<p>Yes. Upgrade or downgrade anytime through your account or by contacting support.</p>"),
 ("Do you offer sibling discounts?", "<p>Yes. Additional students receive discounted monthly subscriptions. <a href=\"contact.html\">Contact us</a> for details.</p>"),
 ("Can I book a single session instead of a subscription?", "<p>Yes. Single 30-minute and 55-minute sessions, group sessions (2 to 4 students) and a 5-session pack are available without a subscription. Pay online, then pick your time. See <a href=\"single-sessions.html\">single sessions</a>.</p>"),
]
PAGES["faq.html"] = ("FAQ", page_head("Frequently Asked Questions") +
    '<section><div class="wrap prose faq">' +
    "".join(f"<details><summary>{q}</summary>{a}</details>" for q, a in FAQ) +
    "</div></section>" + CTA)

PAGES["contact.html"] = ("Contact", f"""
{page_head("Contact Us", "Questions about plans, scheduling or your account? We're here to help.")}
<section><div class="wrap"><div class="grid g3">
<div class="card"><h3>Email</h3><p>The fastest way to reach us. We reply within one business day.</p><a class="btn btn-navy" href="mailto:support@mathified.com">support@mathified.com</a></div>
<div class="card"><h3>Free assessment</h3><p>Pick a time for a free 15-minute live session. We offer free assessments every Friday, 4:30 to 6:00 PM Pacific.</p><a class="btn btn-gold" data-link="assessment" href="contact.html">Book Free Assessment</a></div>
<div class="card"><h3>Current subscribers</h3><p>Book an included session, or update payment details, change or cancel your plan.</p>
<a class="btn btn-outline" data-link="bookSubscriber" href="contact.html" style="margin-bottom:10px">Book a Session</a>
<a class="btn btn-outline" data-link="customerPortal" href="contact.html">Manage My Plan</a></div>
</div></div></section>
""")

PAGES["terms.html"] = ("Terms of Service", page_head("Terms of Service") + """
<section><div class="wrap prose">
<p>Welcome to Mathified.com. By using our website, booking services, or purchasing a subscription, you agree to the following Terms of Service. Please read them carefully.</p>
<h2>1. Overview</h2>
<p>Mathified.com ("Mathified," "we," "our," "us") provides online math tutoring services for K-12 students. All tutoring sessions are delivered virtually through Google Classroom and Google Meet.</p>
<p>By accessing or using our services, you confirm that you are at least 18 years old, or that a parent or guardian has given permission for you to use the services and make purchases.</p>
<h2>2. Tutoring Services</h2>
<p>Mathified provides:</p>
<ul><li>1-on-1 online tutoring sessions</li><li>Multi-session packs</li><li>Free 15-minute assessments</li><li>Monthly subscription plans with a set number of tutoring sessions</li><li>Single-session bookings</li></ul>
<p>Tutoring results may vary depending on student engagement, attendance, and participation.</p>
<h2>3. Payments &amp; Subscriptions</h2>
<h3>3.1 Subscription Billing</h3>
<p>Subscription plans are billed monthly on a recurring basis through our secure payment processor, Stripe.</p>
<p>By subscribing, you authorize Mathified to automatically charge your payment method on your billing date unless the subscription is canceled in advance.</p>
<h3>3.2 Non-Renewal / Cancellation</h3>
<p>You may cancel your subscription at any time. Cancellation prevents future charges but does not refund already-paid months.</p>
<h3>3.3 Refunds</h3>
<p>See our <a href="refund.html">Refund Policy</a>.</p>
<h2>4. Session Scheduling &amp; Rescheduling</h2>
<h3>4.1 Booking Sessions</h3>
<p>All tutoring sessions must be booked online through the Mathified booking system.</p>
<h3>4.2 Rescheduling</h3>
<p>Sessions may be canceled or rescheduled up to 24 hours before the session start time, subject to tutor availability. Sessions canceled with less than 24 hours' notice are non-refundable and count as used.</p>
<h3>4.3 Missed Sessions / No-Shows</h3>
<p>If a student misses a session or arrives more than 10 minutes late, the session may be considered completed. Missed sessions are not refundable and do not roll over.</p>
<h2>5. Monthly Sessions</h2>
<p>Each subscription plan includes a fixed number of tutoring sessions per month.</p>
<ul><li>Sessions do not roll over to the next month</li><li>Sessions reset on the billing date</li><li>Each session is one full 55-minute meeting and can't be split into shorter pieces. 30-minute sessions are sold only as single sessions and are not part of any plan.</li></ul>
<h2>6. Technology Requirements</h2>
<p>Students are responsible for having a stable internet connection, a working camera and microphone, access to Google Classroom and Google Meet, and any schoolwork or materials needed for the session. Mathified is not responsible for technical issues on the customer's side.</p>
<h2>7. Student Safety &amp; Conduct</h2>
<p>Mathified tutors maintain a professional learning environment. We reserve the right to pause or discontinue services if a student or parent behaves inappropriately, disrupts sessions, or violates safety policies.</p>
<h2>8. Content Ownership</h2>
<p>All materials, branding, videos, graphics, and written content on Mathified.com remain the intellectual property of Mathified and may not be copied, shared, or reproduced without permission.</p>
<h2>9. Privacy</h2>
<p>Personal information is used solely to provide tutoring services and manage your account. See our <a href="privacy.html">Privacy Policy</a>.</p>
<h2>10. Changes to These Terms</h2>
<p>We may update these Terms of Service at any time. Updates will be posted on this page. Continued use of our website or services after changes indicates acceptance of the updated terms.</p>
<h2>11. Contact Us</h2>
<p><a href="mailto:support@mathified.com">support@mathified.com</a></p>
</div></section>""")

PAGES["refund.html"] = ("Refund Policy", page_head("Refund &amp; Cancellation Policy") + """
<section><div class="wrap prose">
<p>At Mathified, your child's success matters to us. We keep our refund and cancellation process simple and fair.</p>
<h2>Single Tutoring Sessions</h2>
<p>Cancellations must be made at least 24 hours before the scheduled session for a full refund. Sessions canceled with less than 24 hours' notice are non-refundable.</p>
<p>If a tutor must cancel for any reason, you will receive either a full refund or the session rescheduled at no cost.</p>
<h2>Monthly Subscription Plans</h2>
<p>Payments already processed are non-refundable. Your subscription remains active until the end of the current billing cycle. Subscriptions can be canceled any time, but unused sessions do not roll over to the next month.</p>
<h2>Missed Sessions / No-Shows</h2>
<p>If your student does not attend a scheduled session and no notice is given, the session is counted as used.</p>
<h2>Technical Issues</h2>
<p>If a session is affected by technical problems on Mathified's side (our systems, tutor connectivity, or platform issues), we will reschedule at no charge or credit the time back to your account.</p>
<h2>Questions?</h2>
<p>Contact us anytime at <a href="mailto:support@mathified.com">support@mathified.com</a>.</p>
</div></section>""")

PAGES["privacy.html"] = ("Privacy Policy", page_head("Privacy Policy", "Last updated: December 8, 2026") + """
<section><div class="wrap prose">
<p>Mathified Co ("Mathified," "we," "us") provides online K-12 math tutoring at mathified.com. This policy explains what personal information we collect, how we use it, and your choices.</p>
<h2>Information we collect</h2>
<ul>
<li><strong>Contact details:</strong> parent or guardian name, email address, and phone number.</li>
<li><strong>Student details:</strong> student first name, grade level, and the schoolwork or goals you share with us for tutoring.</li>
<li><strong>Booking details:</strong> session dates, times and notes you provide when scheduling.</li>
<li><strong>Payment details:</strong> payments are processed by Stripe. We do not see or store your full card number.</li>
<li><strong>Communications:</strong> messages you send us by email or through our booking tools.</li>
<li><strong>Basic site data:</strong> standard technical information such as browser type and pages visited, collected by our hosting provider.</li>
</ul>
<h2>How we use it</h2>
<ul>
<li>To schedule and deliver tutoring sessions and send confirmations and reminders.</li>
<li>To process payments and manage subscriptions.</li>
<li>To share progress updates with parents and guardians.</li>
<li>To answer questions and provide support.</li>
<li>To meet legal, tax and accounting obligations.</li>
</ul>
<p>We do not sell personal information, and we do not use it for targeted advertising.</p>
<h2>Service providers</h2>
<p>We share information only with the providers that help us run the service: Stripe (payments), Cal.com (scheduling), Google Workspace, Google Classroom and Google Meet (email, classrooms and video sessions), and GitHub Pages (website hosting). Each processes data under its own privacy terms.</p>
<h2>Children's information</h2>
<p>Accounts are created and managed by parents or guardians. We collect only the student information needed to tutor effectively, and a parent or guardian may review or delete it at any time by contacting us.</p>
<h2>Retention and security</h2>
<p>We keep information only as long as needed to provide services and meet legal obligations, and we use reasonable safeguards to protect it. No method of transmission or storage is completely secure.</p>
<h2>Your rights</h2>
<p>You may ask to access, correct, or delete your personal information, or to stop receiving non-essential emails. See our <a href="data-deletion.html">Data Deletion</a> page or email us. We will not discriminate against you for exercising these rights.</p>
<h2>International visitors</h2>
<p>We are based in the United States and serve families in the U.S. and abroad. Information may be processed in the United States.</p>
<h2>Changes</h2>
<p>We may update this policy and will post the new version here with a new date.</p>
<h2>Contact</h2>
<p>Mathified Co, Las Vegas, Nevada. <a href="mailto:support@mathified.com">support@mathified.com</a></p>
</div></section>""")

PAGES["data-deletion.html"] = ("Data Deletion Policy", page_head("Data Deletion Policy") + """
<section><div class="wrap prose">
<p>To request deletion of your personal data from Mathified, email <a href="mailto:support@mathified.com?subject=Data%20deletion%20request">support@mathified.com</a> with the subject "Data deletion request" and the email address on your account.</p>
<p>We will confirm and delete your information from our systems, including data received through Facebook or Instagram (Meta) login or messaging, except records we must keep for legal, tax or accounting purposes.</p>
</div></section>""")

PAGES["book.html"] = ("Book a Session", page_head("Book a Session", "Pick a time below. You stay right here on Mathified.").replace('class="page-head"','class="page-head compact"') + """
<section><div class="wrap">
  <div id="cal-note" class="center small" style="margin-bottom:8px"></div>
  <div id="cal-embed" style="width:100%;min-height:680px"></div>
  <p class="center small" style="margin-top:8px"><a href="my-mathified.html"><strong>&larr; Back to My Mathified</strong></a> &nbsp;&middot;&nbsp; Trouble with the calendar? <a href="contact.html">Contact us</a> and we will book it for you.</p>
</div></section>
""", '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>\n<script src="https://accounts.google.com/gsi/client" async></script>\n<script src="assets/progress.js?v=2"></script>\n<script src="assets/book.js?v=30"></script>')

PAGES["my-mathified.html"] = ("My Mathified", """<section class="page-head compact"><div class="wrap center"><h1>My Mathified</h1><p class="sub" id="mm-sub" style="margin:0 auto">For parents and students. Sign in or create your account to book and manage sessions.</p></div></section>
<section><div class="wrap" style="max-width:760px">
<div id="mm-offline" class="card center signin-card" style="padding:18px 20px;border:2px solid var(--gold)" hidden><h3 style="margin:0 0 4px">Paying in person?</h3><p style="margin:0">Sign in, add your student and fill in your details. No payment now. Your sessions are added to your account as soon as your payment is received.</p></div>
<div id="mm-next" class="card center signin-card" style="padding:18px 20px" hidden><h3 style="margin:0 0 4px">One quick step before checkout</h3><p style="margin:0">Sign in with Google first so your sessions land in your account. You go straight on to secure checkout after.</p></div>
<div id="mm-paid" class="card center signin-card" style="padding:26px 24px" hidden><h3 style="margin:0 0 6px">Thank you! You are all set.</h3><p style="margin:0">Your sessions appear below in a moment. Next, press <strong>Book a Session</strong> to pick your time. Sign in with the same Google account you used at checkout.</p></div>
<div id="mm-loading" class="card"><p>Loading&hellip;</p></div>

<div id="mm-signed-out" class="card center signin-card" hidden>
  <h2>Sign in or create your account</h2>
  <p class="signin-lead">Parents and students both sign in with Google. Use the account you want us to email about sessions.</p>
  <div id="mm-google" style="display:flex;justify-content:center;margin:26px 0 8px"></div>
  <p class="small" style="margin:6px 0 0"><a href="#" id="mm-google-redirect" class="g-redirect">Google window not opening? Sign in here instead</a></p>
  <p class="signin-help">No Google account? <a href="https://accounts.google.com/signup" target="_blank" rel="noopener">Create one here</a>, then come back and sign in.</p>
  <p class="small" style="margin-top:18px">New here? Signing in creates your account. See our <a href="privacy.html">Privacy Policy</a>.</p>
</div>

<div id="mm-signed-in" hidden>
  <div class="card mm-top">
    <div class="mm-top-l">
      <h3>Welcome, <span id="mm-name"></span></h3>
      <p id="mm-email" class="small"></p>
      <div class="btn-row">
        <a class="btn btn-gold btn-sm2" data-link="bookSubscriber" href="contact.html">Book a Session</a>
        <a class="btn btn-outline btn-sm2" id="mm-manage" data-link="customerPortal" href="contact.html">Manage My Plan</a>
        <a id="mm-admin" class="btn btn-navy btn-sm2" href="admin.html" hidden>Open Admin</a>
        <button id="mm-signout" class="btn btn-outline btn-sm2" type="button">Sign Out</button>
      </div>
      <p id="mm-manage-msg" class="small" role="status" style="margin:6px 0 0"></p>
    </div>
    <div class="mm-count"><span id="mm-credits">0</span><small>sessions left</small></div>
    <p id="mm-other" class="small" style="flex-basis:100%;margin:8px 0 0" hidden></p>
  </div>

  <div class="card mm-steps" id="mm-steps" hidden>
    <h3>Getting ready</h3>
    <div class="mm-steps-body"></div>
  </div>

  <div class="card" id="mm-upcoming" hidden>
    <h3>Upcoming sessions</h3>
    <div class="mm-up-wrap"><ul id="mm-up-list" class="mm-up"></ul><div id="mm-cal"></div></div>
    <p class="small" style="margin:6px 0 0">Cancel or reschedule at least 24 hours ahead and your session is returned or kept. Closer than that, the session is used.</p>
  </div>

  <div class="card">
    <h3>Your students</h3>
    <div id="mm-msg" role="status" aria-live="polite"></div>
    <ul id="mm-students"></ul>
    <button id="mm-add-toggle" class="btn btn-outline btn-sm2" type="button" hidden>+ Add a student</button>
    <form id="mm-add" class="mm-form" hidden>
      <label class="mm-terms"><input type="checkbox" id="mm-self"> <span><strong>This student is me</strong> (I'm signing up for myself)</span></label>
      <div class="mm-row">
        <label>Student name <input name="name" required></label>
        <label>Grade <input name="grade" placeholder="e.g. 7"></label>
        <label>Student phone (optional) <input name="phone" type="tel" placeholder="(555) 555-5555"></label>
      </div>
      <div class="warn-note" role="note"><strong><span class="warn-icon" aria-hidden="true">\u26a0\ufe0f</span>Use a personal Google account, not a school account.</strong> Accounts issued by your child\u2019s school are managed by the school, which blocks outside invitations, so we can\u2019t set up Google Classroom or the session room for them. A Gmail address works, or any Google account you created yourself.</div>
      <div class="gacct-callout" id="mm-gacct">
        <p class="gacct-q">Does your student have their own Google account?</p>
        <p class="small" style="margin:0 0 10px">They need one for Google Classroom and their session room. It's free and takes about 2 minutes.</p>
        <a class="btn btn-gold gacct-btn" href="https://accounts.google.com/signup" target="_blank" rel="noopener">Create a free Google account for your student</a>
        <p class="small" style="margin:10px 0 0">Under 13? Create a parent-managed account through <a href="https://families.google/familylink/" target="_blank" rel="noopener">Google Family Link</a>.</p>
      </div>
      <label>Student's personal Google email (for Google Classroom) <input name="google_email" type="email" placeholder="student@gmail.com"></label>
      <p class="parent-email-note" id="mm-parent-note" hidden>That's your own Google email. That's OK: your student will join Google Classroom with your Google account, and every message comes to your inbox, one copy each.</p>
      <div class="mm-save"><button class="btn btn-navy btn-sm2" type="submit">Add Student</button> <button class="btn btn-outline btn-sm2" type="button" id="mm-add-cancel">Cancel</button></div>
    </form>
  </div>

  <div class="card" id="mm-profile-card">
    <h3>Your details</h3>
    <div id="mm-profile-view" hidden><span class="mm-check" aria-hidden="true">&#10003;</span> <span id="mm-profile-line"></span> <a href="#" id="mm-profile-edit" class="small">Edit</a></div>
    <p id="mm-profile-hint" class="small" hidden><strong>Please add your phone number</strong> so Grace can reach you if a session changes.</p>
    <form id="mm-profile" class="mm-form">
      <div class="mm-row">
        <label>Your name (parent or adult student) <input name="name" required autocomplete="name"></label>
        <label>Your phone <input name="phone" type="tel" placeholder="(555) 555-5555" autocomplete="tel"></label>
      </div>
      <label class="mm-terms"><input type="checkbox" name="terms" required> <span>I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms of Service</a>. I am 18 or older, or a parent or guardian has given permission.</span></label>
      <div class="mm-save"><button class="btn btn-navy btn-sm2" type="submit">Save my details</button> <span id="mm-profile-msg" class="small" role="status"></span></div>
    </form>
  </div>
</div>
</div></section>
""", '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>\n<script src="https://accounts.google.com/gsi/client" async></script>\n<script src="assets/cal-month.js?v=3"></script>\n<script src="assets/progress.js?v=2"></script>\n<script src="assets/portal.js?v=35"></script>\n<script>if(/[?&]paid=1/.test(location.search)){var pd=document.getElementById(\"mm-paid\");if(pd)pd.hidden=false}</script>')

PAGES["admin.html"] = ("Admin", """
<section style="padding-top:36px"><div class="wrap admin-wrap">
<div id="ad-loading" class="card"><p>Loading&hellip;</p></div>
<div id="ad-signed-out" class="card center" hidden>
  <h3>Mathified Admin</h3><p>Sign in with your Mathified Google account.</p>
  <div id="ad-google" style="display:flex;justify-content:center"></div>
  <p class="small" style="margin:10px 0 0;text-align:center"><a href="#" id="ad-google-redirect" class="g-redirect">Google window not opening? Sign in here instead</a></p>
</div>
<div id="ad-denied" class="card center" hidden>
  <h3>No admin access</h3><p><span id="ad-who"></span> is not an admin. <a href="my-mathified.html">Go to My Mathified</a></p>
</div>
<div id="ad-main" hidden>
  <div class="ad-bar"><h1 style="margin:0;font-size:2rem">Admin</h1>
    <div class="btn-row"><span class="small" id="ad-me" style="align-self:center"></span>
      <a class="btn-sm" href="https://claude.ai/artifact/EGk65x3zVNYtxr3rUFFPd8" target="_blank" rel="noopener" style="text-decoration:none">Handbook</a>
      <button class="btn-sm" id="ad-refresh" type="button">Refresh</button>
      <button class="btn-sm" id="ad-signout" type="button">Sign out</button></div></div>
  <p id="ad-msg" class="small" role="status"></p>
  <nav class="ad-tabs" role="tablist" aria-label="Admin sections"><button type="button" role="tab" data-tab="home" aria-selected="true">Dashboard</button><button type="button" role="tab" data-tab="families" aria-selected="false">Students</button><button type="button" role="tab" data-tab="activity" aria-selected="false">Activity</button><button type="button" role="tab" data-tab="timeoff" aria-selected="false">Time off</button><button type="button" role="tab" data-tab="money" aria-selected="false">Stripe</button>
      <button type="button" role="tab" data-tab="cal" aria-selected="false">Cal.com</button>
      <button type="button" role="tab" data-tab="promo" aria-selected="false">Promo codes</button></nav>
  <div data-panel="home" role="tabpanel">
  <div class="card"><h3 style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:baseline;gap:10px">Upcoming sessions<a class="small" href="https://app.cal.com/bookings/upcoming" target="_blank" rel="noopener" style="font-weight:400">Open Cal.com bookings</a></h3><div class="ad-cal-wrap"><div id="ad-cal"></div><div class="ad-up-list"><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>When (PT)</th><th>Session</th><th>Family</th><th>Booked by</th><th></th></tr></thead><tbody id="ad-upcoming"></tbody></table></div><p class="small" id="ad-cal-hint" style="margin:6px 0 0">Tap a day on the calendar to highlight its sessions. The list shows the next 6 weeks.</p><p class="mmcal-legend"><i style="background:#fde4e4;border:1px solid #9b2c2c"></i>Off all day <i style="background:#fff;border-bottom:3px solid #d98a1f"></i>Special hours <i style="background:#fff;border:1px solid #c9ced6"></i>Grey: no open times</p></div></div></div>
  <div class="tiles" id="ad-tiles"></div>
  <div class="card" id="ad-holds-card" hidden><h3>Unpaid holds</h3><p class="small" style="margin:0 0 8px">Bookings still waiting for payment. They block the time until released. Release one when a family says a time shows booked, then have them book again.</p><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>When (PT)</th><th>Session</th><th>Who</th><th>Started</th><th></th></tr></thead><tbody id="ad-holds"></tbody></table></div><p class="small" id="ad-holds-msg" role="status" style="margin:6px 0 0"></p></div>
  <div class="card"><h3>Needs attention</h3><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>When (PT)</th><th>Session</th><th>Family</th><th>Issue</th></tr></thead><tbody id="ad-flags"></tbody></table></div></div>
  </div>
  <div data-panel="families" role="tabpanel" hidden>
  <div class="card"><h3>Families</h3><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>Parent</th><th>Students</th><th>Sessions left</th><th></th></tr></thead><tbody id="ad-families"></tbody></table></div></div>
  <div class="btn-row" style="margin:8px 0 24px"><button class="btn-sm" id="ad-newclass" type="button">Put ticked students in a shared class</button>
    <button class="btn-sm" id="ad-joined" type="button">Check who joined Classroom</button></div>
  <div class="card"><h3>Paid but not signed in yet</h3><p class="small">Their sessions move to their account automatically the first time they sign in to My Mathified with the same email.</p>
    <div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>Email</th><th>Sessions</th><th>Type</th><th>Paid</th></tr></thead><tbody id="ad-pending"></tbody></table></div></div>
  </div>
  <div data-panel="activity" role="tabpanel" hidden>
  <div class="card"><h3>Past 2 weeks: mark completed or no-show</h3><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>When (PT)</th><th>Session</th><th>Family</th><th>Status</th></tr></thead><tbody id="ad-recent"></tbody></table></div></div>

  <div class="card"><h3>Recent session activity</h3><div class="tbl-wrap"><table class="tbl">
    <thead><tr><th>Date</th><th>Family</th><th>Change</th><th>Type</th><th>Note</th></tr></thead><tbody id="ad-ledger"></tbody></table></div></div>
  </div>
  <div data-panel="timeoff" role="tabpanel" hidden>
  <div class="card" id="ad-block-card"><h3>Days off and special hours</h3>
    <p class="small" style="margin:0 0 8px">Change your availability for specific dates. Families cannot book what you block. Pacific time.</p>
    <div class="bl-form">
      <div class="bl-step"><span class="bl-n">1</span><div><strong>Which day?</strong><div class="bl-row">
        <label class="small">Day<br><input type="date" id="ad-bl-from"></label>
        <label class="small">Through (optional, for several days)<br><input type="date" id="ad-bl-to"></label></div></div></div>
      <div class="bl-step"><span class="bl-n">2</span><div><strong>What kind of change?</strong><div class="bl-row" role="radiogroup">
        <label class="bl-pick"><input type="radio" name="ad-bl-mode" value="off" checked> Off all day</label>
        <label class="bl-pick"><input type="radio" name="ad-bl-mode" value="block"> Off for part of the day</label>
        <label class="bl-pick"><input type="radio" name="ad-bl-mode" value="only"> Working different hours</label></div></div></div>
      <div class="bl-step" id="ad-bl-times" style="display:none"><span class="bl-n">3</span><div><strong id="ad-bl-tlabel">Off from</strong><div class="bl-row" style="align-items:center">
        <select id="ad-bl-start"><option value="06:00">6:00 AM</option><option value="06:30">6:30 AM</option><option value="07:00">7:00 AM</option><option value="07:30">7:30 AM</option><option value="08:00">8:00 AM</option><option value="08:30">8:30 AM</option><option value="09:00">9:00 AM</option><option value="09:30">9:30 AM</option><option value="10:00">10:00 AM</option><option value="10:30">10:30 AM</option><option value="11:00">11:00 AM</option><option value="11:30">11:30 AM</option><option value="12:00">12:00 PM</option><option value="12:30">12:30 PM</option><option value="13:00">1:00 PM</option><option value="13:30">1:30 PM</option><option value="14:00">2:00 PM</option><option value="14:30">2:30 PM</option><option value="15:00">3:00 PM</option><option value="15:30">3:30 PM</option><option value="16:00">4:00 PM</option><option value="16:30">4:30 PM</option><option value="17:00">5:00 PM</option><option value="17:30">5:30 PM</option><option value="18:00">6:00 PM</option><option value="18:30">6:30 PM</option><option value="19:00">7:00 PM</option><option value="19:30">7:30 PM</option><option value="20:00">8:00 PM</option><option value="20:30">8:30 PM</option><option value="21:00">9:00 PM</option><option value="21:30">9:30 PM</option><option value="22:00">10:00 PM</option></select><span>to</span><select id="ad-bl-end"><option value="06:00">6:00 AM</option><option value="06:30">6:30 AM</option><option value="07:00">7:00 AM</option><option value="07:30">7:30 AM</option><option value="08:00">8:00 AM</option><option value="08:30">8:30 AM</option><option value="09:00">9:00 AM</option><option value="09:30">9:30 AM</option><option value="10:00">10:00 AM</option><option value="10:30">10:30 AM</option><option value="11:00">11:00 AM</option><option value="11:30">11:30 AM</option><option value="12:00">12:00 PM</option><option value="12:30">12:30 PM</option><option value="13:00">1:00 PM</option><option value="13:30">1:30 PM</option><option value="14:00">2:00 PM</option><option value="14:30">2:30 PM</option><option value="15:00">3:00 PM</option><option value="15:30">3:30 PM</option><option value="16:00">4:00 PM</option><option value="16:30">4:30 PM</option><option value="17:00">5:00 PM</option><option value="17:30">5:30 PM</option><option value="18:00">6:00 PM</option><option value="18:30">6:30 PM</option><option value="19:00">7:00 PM</option><option value="19:30">7:30 PM</option><option value="20:00">8:00 PM</option><option value="20:30">8:30 PM</option><option value="21:00">9:00 PM</option><option value="21:30">9:30 PM</option><option value="22:00">10:00 PM</option></select></div></div></div>
      <p id="ad-bl-sum" class="bl-sum"></p>
      <div><button class="btn btn-navy btn-sm2" id="ad-bl-add" type="button">Save</button></div>
    </div>
    <p class="small" id="ad-bl-msg" role="status" style="margin:8px 0 6px"></p>
    <div id="ad-bl-list" style="display:flex;flex-wrap:wrap;gap:8px"></div></div>
  </div>
  <div data-panel="money" role="tabpanel" hidden>
  <div class="card"><h3>Stripe</h3><p class="small" style="margin:0 0 12px">These open Stripe in a new tab. Sign in once as stripe@mathified.com and that browser stays signed in.</p>
    <div class="btn-row" style="flex-wrap:wrap;gap:10px">
      <a class="btn btn-navy btn-sm2" href="https://dashboard.stripe.com/payments" target="_blank" rel="noopener">Payments and refunds</a>
      <a class="btn btn-outline btn-sm2" href="https://dashboard.stripe.com/subscriptions" target="_blank" rel="noopener">Monthly plans</a>
      <a class="btn btn-outline btn-sm2" href="https://dashboard.stripe.com/customers" target="_blank" rel="noopener">Customers</a>
      <a class="btn btn-outline btn-sm2" href="https://dashboard.stripe.com/payouts" target="_blank" rel="noopener">Payouts to bank</a>
    </div></div>
  <div class="card"><h3 style="display:flex;justify-content:space-between;align-items:baseline;gap:10px">Recent payments<button class="btn-sm" id="ad-pay-refresh" type="button">Refresh</button></h3>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Who</th><th>What</th><th>Amount</th><th>Status</th></tr></thead><tbody id="ad-pay"><tr><td colspan="5">Open this tab to load.</td></tr></tbody></table></div></div>
  </div>
  <div data-panel="promo" role="tabpanel" hidden>
  <div class="card"><h3>Promo codes</h3>
    <p style="margin:0 0 6px"><strong>MATHCASH</strong> (active): takes the price to $0 so the family pays you in person, at the lesson.</p>
    <ul class="small" style="margin:0 0 6px;padding-left:18px"><li>Works only on the 55-minute session, the 30-minute session and group seats. Never on the 5-pack or monthly plans.</li><li>Each use shows under Needs attention with the amount to collect.</li><li>Limited to 10 uses, then it stops. Only give it to families you know.</li></ul>
    <p class="small" id="ad-promo-uses" style="margin:0"></p></div>
    <p class="small" style="margin:10px 0 0">MATHTEST100 is an internal test code for Tyne. Do not give it out; it is removed before launch.</p>
  </div>
  <div data-panel="cal" role="tabpanel" hidden>
  <div class="card"><h3>Cal.com</h3><p class="small" style="margin:0 0 12px">These open Cal.com in a new tab. Sign in once as cal@mathified.com and that browser stays signed in. Cancelling a booking there updates Mathified on its own, and sessions 24+ hours out go back to the family.</p>
    <div class="btn-row" style="flex-wrap:wrap;gap:10px">
      <a class="btn btn-navy btn-sm2" href="https://app.cal.com/bookings/upcoming" target="_blank" rel="noopener">Upcoming bookings</a>
      <a class="btn btn-outline btn-sm2" href="https://app.cal.com/bookings/unconfirmed" target="_blank" rel="noopener">Unconfirmed</a>
      <a class="btn btn-outline btn-sm2" href="https://app.cal.com/bookings/past" target="_blank" rel="noopener">Past</a>
      <a class="btn btn-outline btn-sm2" href="https://app.cal.com/bookings/cancelled" target="_blank" rel="noopener">Cancelled</a>
      <a class="btn btn-outline btn-sm2" href="https://app.cal.com/availability" target="_blank" rel="noopener">Weekly hours</a>
      <a class="btn btn-outline btn-sm2" href="https://app.cal.com/event-types" target="_blank" rel="noopener">Session types</a>
    </div>
    <p class="small" style="margin:12px 0 0">To cancel: open Upcoming bookings, press the three dots on the booking, then Cancel event. For one seat in a group, use Remove seats instead.</p></div>
  </div>
</div>

<dialog id="adj-dialog"><form id="adj-form" style="display:grid;gap:12px">
  <h3 style="margin:0">Adjust sessions</h3><p id="adj-who" class="small" style="margin:0"></p>
  <div class="dlg-row"><label>Add or remove (e.g. 2 or -1) <input name="delta" type="number" step="1" required></label>
  <label>Expires (optional) <input name="expires" type="date"></label></div>
  <label>Reason <input name="note" placeholder="e.g. Upgrade mid-month, make-up session"></label>
  <div class="btn-row"><button class="btn btn-navy" type="submit">Save</button><button class="btn btn-outline" type="button" id="adj-cancel">Cancel</button></div>
</form></dialog>
<dialog id="msg-dialog"><form id="msg-form" style="display:grid;gap:10px">
  <h3 style="margin:0" id="msg-title">Communicate</h3><p id="msg-who" class="small" style="margin:0"></p>
  <div class="msg-row"><label>Type <select name="kind"><option value="session_update">Session update</option><option value="message">Message</option></select></label>
  <label>Send to <select name="to"><option value="parent">Parent (email)</option><option value="student">Student (Google Classroom)</option><option value="both">Both</option></select></label></div>
  <div id="msg-boxes" style="display:grid;gap:8px">
    <label>What we covered <textarea name="covered" rows="2" placeholder="e.g. Solving two-step equations"></textarea></label>
    <label>One win <textarea name="win" rows="2" placeholder="e.g. Solved 5 in a row without help"></textarea></label>
    <label>Practice before next time <textarea name="practice" rows="2" placeholder="e.g. Worksheet problems 1 to 10"></textarea></label>
    <div class="btn-row"><button class="btn-sm" type="button" id="msg-draft">Make draft</button></div>
  </div>
  <label id="msg-subj-l">Subject <input name="subject"></label>
  <label>Message <textarea name="body" rows="9" required></textarea></label>
  <p id="msg-status" class="small" role="status" style="margin:0;min-height:1.2em"></p>
  <div class="btn-row"><button class="btn btn-navy" type="submit" id="msg-send">Send</button><button class="btn btn-outline" type="button" id="msg-cancel">Close</button></div>
</form></dialog>
<dialog id="bk-dialog"><form id="bk-form" style="display:grid;gap:12px">
  <h3 style="margin:0">Book sessions for a family</h3><p id="bk-who" class="small" style="margin:0"></p>
  <div class="dlg-row"><label>Student <select name="student"></select></label>
  <label>Session <select name="type"><option value="member-session">55 minutes</option><option value="member-session-30">30 minutes</option></select></label></div>
  <div class="dlg-row"><label>First date <input name="date" type="date" required></label>
  <label id="bk-time-l">Time (Pacific) <select name="time" required><option value="">Pick a date first</option></select></label></div>
  <label><input name="override" type="checkbox"> Book outside normal hours (a day off, a greyed-out date, or short notice)</label>
  <p id="bk-ovr-note" class="small" style="margin:0;background:var(--gold-soft);border-radius:8px;padding:8px 10px" hidden>Cal.com opens just this one time, books it, then closes it right back up. Nobody else ever sees it open. The family still gets the normal Cal.com confirmation and reminder emails, and can reschedule or cancel it like any other session.</p>
  <label>Repeat <select name="weeks"><option value="1">Just this date</option><option value="2">Every week, 2 weeks</option><option value="3">Every week, 3 weeks</option><option value="4">Every week, 4 weeks</option><option value="5">Every week, 5 weeks</option><option value="6">Every week, 6 weeks</option><option value="8">Every week, 8 weeks</option><option value="12">Every week, 12 weeks</option></select></label>
  <p id="bk-plan" class="small" role="status" style="margin:0;min-height:1.2em"></p>
  <div class="btn-row"><button class="btn btn-navy" type="submit" id="bk-go" disabled>Book</button><button class="btn btn-outline" type="button" id="bk-cancel">Close</button></div>
</form></dialog>
</div></section>
""", '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>\n<script src="https://accounts.google.com/gsi/client" async></script>\n<script src="assets/cal-month.js?v=3"></script>\n<script src="assets/admin.js?v=31"></script>')

PAGES["404.html"] = ("Page Not Found", page_head("Page not found", "That page moved when we rebuilt the site.") +
    '<section><div class="wrap center"><div class="btn-row" style="justify-content:center"><a class="btn btn-navy" href="index.html">Go to Home</a><a class="btn btn-outline" href="plans.html">See Monthly Tutoring</a></div></div></section>')

if __name__ == "__main__":
    for fname, page in PAGES.items():
        title, body = page[0], page[1]
        scripts = page[2] if len(page) > 2 else ""
        html = layout(fname, title, body, scripts=scripts)
        if fname == "404.html":
            # GitHub serves this page at whatever bad address was typed (e.g. /cart/add), so links and
            # styles must resolve from the site root. <base> would send the skip link to Home, so it focuses main instead.
            html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="/">', 1)
            html = html.replace('href="#main"', 'href="#main" onclick="var m=document.getElementById(\'main\');m.tabIndex=-1;m.focus();return false"', 1)
        (ROOT / fname).write_text(html, encoding="utf-8")
        print("built", fname)

# Old Shopify URLs -> new pages (keeps Google results and bookmarks working after cutover)
REDIRECTS = {
    "pages/about-us": "about.html", "pages/how-it-works": "how-it-works.html",
    "pages/contact": "contact.html", "pages/faq": "faq.html",
    "pages/data-deletion-policy": "data-deletion.html",
    "pages/tutoring-plans": "plans.html", "pages/data-sharing-opt-out": "privacy.html",
    "policies/privacy-policy": "privacy.html", "policies/terms-of-service": "terms.html",
    "policies/refund-policy": "refund.html",
    "collections": "plans.html", "collections/all": "plans.html",
    "collections/tutoring-plans": "plans.html", "collections/mathified-single-sessions": "single-sessions.html",
    "products/free-15-minute-math-assessment": "single-sessions.html",
    "products/30-minute-online-tutoring-session-single-1": "single-sessions.html",
    "products/60-min-online-tutoring-session-single-1": "single-sessions.html",
    "products/mathified-light-2-hours-per-month": "plans.html",
    "products/mathified-standard-plan-3-hours-per-month": "plans.html",
    "products/mathified-core-plan-4-hours-per-month": "plans.html",
    "products/mathified-intensive-plan-6-hours-per-month": "plans.html",
    "products/book-your-30-minute-tutoring-session-subscribers-only": "contact.html",
    "products/book-your-60-minute-tutoring-session-subscribers-only": "contact.html",
    "cart": "plans.html", "account": "my-mathified.html",
}
if __name__ == "__main__":
    for old, new in REDIRECTS.items():
        up = "../" * (old.count("/") + 1)
        d = ROOT / old; d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(
            f'<!doctype html><meta charset="utf-8"><title>Moved</title>'
            f'<link rel="canonical" href="{up}{new}"><meta http-equiv="refresh" content="0; url={up}{new}">'
            f'<a href="{up}{new}">This page moved.</a>', encoding="utf-8")
    print("redirects", len(REDIRECTS))

# sitemap.xml: public pages only (submitted in Google Search Console)
NOT_IN_SITEMAP = {"admin.html", "404.html", "my-mathified.html"}
if __name__ == "__main__":
    urls = [page_url(f) for f in PAGES if f not in NOT_IN_SITEMAP]
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n", encoding="utf-8")
    print("sitemap", len(urls))

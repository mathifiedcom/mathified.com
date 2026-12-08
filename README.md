# Mathified.com website

Static site for Mathified.com, hosted on GitHub Pages.

- Edit page text in `build.py`, then run `python3 build.py` to regenerate the .html files.
- All booking (Cal.com) and payment (Stripe) URLs live in `assets/links.js`. Fill them in there; every button picks them up.
- Styles: `assets/site.css`. Logo: `assets/logo-mark.svg`.
- Old Shopify URLs (/pages/..., /collections/..., /products/...) redirect to the new pages.
- This GitHub repo is the source of truth. If a local copy differs, pull from here before editing.

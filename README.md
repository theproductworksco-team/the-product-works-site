# The Product Works: website

Landing page for **The Product Works** (*Tools that make work better.*). Static HTML/CSS/JS with a tiny Node build step and **no npm dependencies**. It deploys to GitHub Pages, under a project sub-path or a custom domain.

## Commands

| Command | What it does |
| --- | --- |
| `npm run build` | Generates `dist/` from `src/` + `content/site.json` + `public/` |
| `npm run dev` | Builds and serves `dist/` at http://localhost:4173/the-product-works-site/ (same sub-path as GitHub Pages) |
| `npm run check` | Builds and runs static checks (anchors, asset paths, headings, alt text, placeholder text) |
| `node scripts/audit.mjs` | With the server running: headless-Chrome audit at 4 viewports (overflow, console errors, LCP, CLS, tabs, calculator, menu, FAQ). Screenshots go to `.lighthouse/` |
| `npm run assets` | Regenerates logo, favicon and OG image from `brand-source/` (needs Python + Pillow + NumPy + SciPy) |

## Where things live

- `content/site.json`: **all business facts**: product status, purchase link, price, social links, contact, legal pages, analytics. Only put verified information here.
- `src/index.html`: page structure and copy. `{{tokens}}` and `{{block:...}}` are filled by `build.mjs`.
- `src/styles.css`, `src/main.js`: design system and progressive enhancements (the page works without JS).
- `brand-source/`: untouched copies of the official logo files. `public/assets/brand/` holds web versions with the flat background removed; the artwork's geometry and color are unchanged.

## Launching the product (when the sales page exists)

In `content/site.json`, on the product:

```json
"status": "available",
"buyUrl": "https://your-store/your-product",
"price": "US$12"
```

Rebuild. Every primary CTA (nav, hero, product section, final section) switches from "Explore the Profit Tracker" to "Get the Profit Tracker · price" and links to the store with outbound tracking. The "In final testing" notice disappears.

## Analytics

Nothing is loaded by default. Every CTA, nav link, product link, store link, demo tab, calculator use and FAQ opened calls `tpwTrack()`, which pushes to `window.dataLayer` and fires a `tpw:track` DOM event. To send the events to a provider, set `analytics.provider` to `"plausible"` (id = your domain) or `"ga4"` (id = `G-XXXX`). Events: `cta_click`, `nav_click`, `store_outbound`, `product_click`, `social_click`, `demo_tab`, `demo_interaction`, `faq_open`. On localhost they are also logged to the console.

## Publish on GitHub Pages

1. Create a repository (for example `the-product-works-site`) and push this folder to its `main` branch.
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The workflow `.github/workflows/deploy.yml` builds, checks and deploys on every push to `main`. It sets `SITE_URL` from the real Pages URL, so canonical, Open Graph, sitemap and robots URLs are correct.
4. Custom domain (later): Settings → Pages → Custom domain, then configure the DNS records GitHub shows. No code change is needed; the next deploy picks up the new URL.

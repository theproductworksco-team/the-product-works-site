// Static build for The Product Works site. No dependencies: Node 18+ only.
// Reads content/site.json and src/*.html, writes a ready-to-host site to dist/.
//
//   node build.mjs                      -> dist/ using site.url from site.json
//   SITE_URL=https://example.com/ node build.mjs   -> overrides the public URL
//
// All asset and page links are relative, so the output works under any
// GitHub Pages base path (user.github.io/repo/) and on a custom domain.

import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, "dist");
const data = JSON.parse(readFileSync(join(ROOT, "content", "site.json"), "utf8"));

let siteUrl = (process.env.SITE_URL || data.site.url || "").trim();
if (siteUrl && !siteUrl.endsWith("/")) siteUrl += "/";
data.site.url = siteUrl;
data.site.basePath = siteUrl ? new URL(siteUrl).pathname : "/";

const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const featured = data.products.find((p) => p.featured) || data.products[0];
const isAvailable = (p) => p && p.status === "available" && p.buyUrl;

// ---------- reusable fragments ----------

function cta(location) {
  if (isAvailable(featured)) {
    const label = `Get the Profit Tracker${featured.price ? ` · ${esc(featured.price)}` : ""}`;
    return `<a class="btn btn-primary" href="${esc(featured.buyUrl)}" rel="noopener" data-track="store_outbound" data-location="${location}" data-product="${featured.id}">${label}<span class="btn-arrow" aria-hidden="true">→</span></a>`;
  }
  return `<a class="btn btn-primary" href="#product" data-track="cta_click" data-location="${location}" data-product="${featured.id}">Explore the Profit Tracker<span class="btn-arrow" aria-hidden="true">→</span></a>`;
}

function productStatus(p) {
  if (isAvailable(p)) {
    return `
      <div class="buy">
        ${p.price ? `<p class="buy-price"><span class="buy-price-value">${esc(p.price)}</span> <span class="buy-price-note">one-time purchase</span></p>` : ""}
        <a class="btn btn-primary btn-lg" href="${esc(p.buyUrl)}" rel="noopener" data-track="store_outbound" data-location="product_section" data-product="${p.id}">Get the ${esc(p.name)}<span class="btn-arrow" aria-hidden="true">→</span></a>
        ${p.demoUrl ? `<a class="btn btn-ghost" href="${esc(p.demoUrl)}" rel="noopener" data-track="product_click" data-location="product_demo" data-product="${p.id}">View the Example Store</a>` : ""}
      </div>`;
  }
  return `
      <div class="status" role="note">
        <p class="status-pill"><span class="status-dot" aria-hidden="true"></span>In final testing</p>
        <p class="status-text">We are testing version ${esc(p.version)} with real sellers before it goes on sale. The purchase link will appear right here at launch.</p>
        ${p.demoUrl ? `<a class="btn btn-ghost" href="${esc(p.demoUrl)}" rel="noopener" data-track="product_click" data-location="product_demo" data-product="${p.id}">View the Example Store</a>` : ""}
      </div>`;
}

function footerLinks() {
  const groups = [];
  const social = (data.social.links || []).filter((l) => l.url);
  if (social.length) {
    groups.push(`<div class="footer-col"><h3 class="footer-h">Follow</h3><ul>${social.map((l) =>
      `<li><a href="${esc(l.url)}" rel="noopener" data-track="social_click" data-location="${esc(l.label)}">${esc(l.label)}</a></li>`).join("")}</ul></div>`);
  }
  const legal = (data.legal.links || []).filter((l) => l.url);
  if (legal.length) {
    groups.push(`<div class="footer-col"><h3 class="footer-h">Legal</h3><ul>${legal.map((l) =>
      `<li><a href="${esc(l.url)}">${esc(l.label)}</a></li>`).join("")}</ul></div>`);
  }
  if (data.contact.email) {
    groups.push(`<div class="footer-col"><h3 class="footer-h">Contact</h3><ul><li><a href="mailto:${esc(data.contact.email)}" data-track="contact_click">${esc(data.contact.email)}</a></li></ul></div>`);
  }
  return groups.join("\n");
}

function analyticsTag() {
  const { provider, id } = data.analytics;
  if (provider === "plausible" && id) {
    return `<script defer data-domain="${esc(id)}" src="https://plausible.io/js/script.js"></script>`;
  }
  if (provider === "ga4" && id) {
    return `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(id)}"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${esc(id)}");</script>`;
  }
  return "<!-- analytics: none configured (see content/site.json) -->";
}

function jsonLd() {
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: data.site.name,
    slogan: data.site.tagline,
    description: data.site.description,
    url: siteUrl || undefined,
    logo: siteUrl ? `${siteUrl}icon-512.png` : undefined,
    sameAs: (data.social.links || []).map((l) => l.url).filter(Boolean),
  };
  if (!org.sameAs.length) delete org.sameAs;
  return `<script type="application/ld+json">${JSON.stringify(org)}</script>`;
}

const blocks = {
  cta_hero: () => cta("hero"),
  cta_nav: () => cta("nav").replace("btn btn-primary", "btn btn-primary btn-sm"),
  cta_final: () => cta("final"),
  cta_problem: () => cta("problem"),
  product_status: () => productStatus(featured),
  footer_links: footerLinks,
  analytics: analyticsTag,
  json_ld: jsonLd,
  og_image: () => (siteUrl ? `${siteUrl}assets/og-image.png` : "assets/og-image.png"),
};

function lookup(path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), { ...data, product: featured });
}

function render(template) {
  return template.replace(/{{\s*([\w.:-]+)\s*}}/g, (_, key) => {
    if (key.startsWith("block:")) {
      const fn = blocks[key.slice(6)];
      if (!fn) throw new Error(`Unknown block: ${key}`);
      return fn();
    }
    const value = lookup(key);
    if (value === undefined) throw new Error(`Unknown token: {{${key}}}`);
    return esc(value);
  });
}

// ---------- build ----------

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, "public"), DIST, { recursive: true });

for (const file of ["styles.css", "main.js"]) {
  cpSync(join(ROOT, "src", file), join(DIST, file));
}
for (const page of readdirSync(join(ROOT, "src")).filter((f) => f.endsWith(".html"))) {
  writeFileSync(join(DIST, page), render(readFileSync(join(ROOT, "src", page), "utf8")));
}

writeFileSync(join(DIST, ".nojekyll"), "");
const today = new Date().toISOString().slice(0, 10);
if (siteUrl) {
  writeFileSync(join(DIST, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}</loc><lastmod>${today}</lastmod></url>\n</urlset>\n`);
}
writeFileSync(join(DIST, "robots.txt"),
  `User-agent: *\nAllow: /\n${siteUrl ? `Sitemap: ${siteUrl}sitemap.xml\n` : ""}`);
writeFileSync(join(DIST, "site.webmanifest"), JSON.stringify({
  name: data.site.name, short_name: data.site.shortName, start_url: "./", display: "browser",
  background_color: data.site.themeColor, theme_color: data.site.themeColor,
  icons: [{ src: "icon-192.png", sizes: "192x192", type: "image/png" }, { src: "icon-512.png", sizes: "512x512", type: "image/png" }],
}, null, 2));

const size = (dir) => readdirSync(dir).reduce((t, f) => {
  const p = join(dir, f); const s = statSync(p);
  return t + (s.isDirectory() ? size(p) : s.size);
}, 0);
console.log(`Built dist/ for ${siteUrl || "(no URL)"} · featured product: ${featured.name} (${featured.status}) · ${(size(DIST) / 1024).toFixed(0)} KB total`);

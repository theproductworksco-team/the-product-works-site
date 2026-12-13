// Static checks on dist/: internal anchors, local asset paths, headings, image alt text,
// duplicate ids, unresolved template tokens, and placeholder/fake-content markers.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const errors = [];
const warn = [];

for (const page of ["index.html", "404.html"]) {
  const html = readFileSync(join(DIST, page), "utf8");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) errors.push(`${page}: duplicate ids ${[...new Set(dupes)].join(", ")}`);

  for (const [, href] of html.matchAll(/href="#([^"]*)"/g)) {
    if (href && !ids.includes(href)) errors.push(`${page}: anchor #${href} has no target`);
  }
  for (const [, attr] of html.matchAll(/aria-(?:controls|labelledby)="([^"]+)"/g)) {
    for (const id of attr.split(/\s+/)) if (!ids.includes(id)) errors.push(`${page}: aria reference ${id} missing`);
  }
  if (page === "index.html") {
    const refs = [...html.matchAll(/(?:src|href|srcset)="([^"#][^"]*)"/g)].flatMap((m) => m[1].split(",").map((s) => s.trim().split(" ")[0]));
    for (const ref of refs) {
      if (/^(https?:|mailto:|data:)/.test(ref)) continue;
      if (ref.startsWith("/")) errors.push(`${page}: root-absolute path breaks under a Pages sub-path: ${ref}`);
      else if (!existsSync(join(DIST, ref.split("?")[0]))) errors.push(`${page}: missing file ${ref}`);
    }
    const css = readFileSync(join(DIST, "styles.css"), "utf8");
    for (const [, u] of css.matchAll(/url\("([^"]+)"\)/g)) {
      if (!u.startsWith("data:") && !existsSync(join(DIST, u))) errors.push(`styles.css: missing ${u}`);
    }
    const h = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
    if (h.filter((n) => n === 1).length !== 1) errors.push(`${page}: expected exactly one h1`);
    h.forEach((n, i) => { if (i && n > h[i - 1] + 1) errors.push(`${page}: heading jumps from h${h[i - 1]} to h${n}`); });
  }
  for (const [img] of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\salt="/.test(img)) errors.push(`${page}: img without alt: ${img.slice(0, 80)}`);
    if (!/\swidth="/.test(img) || !/\sheight="/.test(img)) warn.push(`${page}: img without width/height (CLS risk)`);
  }
  if (/{{|}}/.test(html)) errors.push(`${page}: unresolved template token`);
  if (/lorem|placeholder|TODO|\[link\]/i.test(html.replace(/placeholder=/g, ""))) errors.push(`${page}: placeholder text found`);
  if (/testimonial|★|5 stars|customers love|\bbestsell/i.test(html)) errors.push(`${page}: unverified social-proof wording found`);
}

for (const f of ["robots.txt", "site.webmanifest", ".nojekyll", "favicon.ico", "apple-touch-icon.png", "assets/og-image.png"]) {
  if (!existsSync(join(DIST, f))) errors.push(`missing ${f}`);
}

warn.forEach((w) => console.warn("warn:", w));
if (errors.length) { errors.forEach((e) => console.error("FAIL:", e)); process.exit(1); }
console.log("All static checks passed.");

// Rendered-page audit with headless Chrome (DevTools protocol, no npm packages; Node 22+).
// Emulates each viewport, captures a full-page screenshot, and reports console errors,
// failed requests, horizontal overflow, small tap targets, LCP and CLS.
//
//   node scripts/audit.mjs [url] [outDir]
//   CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" node scripts/audit.mjs
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL_ = process.argv[2] || "http://localhost:4173/the-product-works-site/";
const OUT = process.argv[3] || ".lighthouse";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PORT = 9333;
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, mobile: false, dpr: 1 },
  { name: "tablet", width: 820, height: 1180, mobile: true, dpr: 1 },
  { name: "mobile", width: 390, height: 844, mobile: true, dpr: 2 },
  { name: "small", width: 320, height: 640, mobile: true, dpr: 2 },
];
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, "--disable-gpu", "--no-first-run",
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "tpw-audit-"))}`, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = list.find((t) => t.type === "page")?.webSocketDebuggerUrl;
  } catch { await sleep(200); }
}
if (!wsUrl) { chrome.kill(); throw new Error("Chrome did not start"); }

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else listeners.forEach((l) => l(msg));
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});

const problems = [];
listeners.push((m) => {
  if (m.method === "Runtime.exceptionThrown") problems.push(`JS exception: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
  if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) problems.push(`console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(" ")}`);
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error") problems.push(`log: ${m.params.entry.text} ${m.params.entry.url || ""}`);
  if (m.method === "Network.loadingFailed") problems.push(`request failed: ${m.params.errorText}`);
  if (m.method === "Network.responseReceived" && m.params.response.status >= 400) problems.push(`HTTP ${m.params.response.status}: ${m.params.response.url}`);
});
await send("Page.enable"); await send("Runtime.enable"); await send("Log.enable"); await send("Network.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `
  window.__lcp = 0; window.__cls = 0;
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
` });

const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;
const report = [];

for (const vp of VIEWPORTS) {
  await send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: vp.dpr, mobile: vp.mobile });
  await send("Emulation.setTouchEmulationEnabled", { enabled: vp.mobile });
  const loaded = new Promise((r) => listeners.push((m) => m.method === "Page.loadEventFired" && r()));
  await send("Page.navigate", { url: URL_ });
  await loaded; await sleep(1500);
  const metrics = await evaluate(`(async () => {
    const doc = document.documentElement;
    const overflowX = doc.scrollWidth - window.innerWidth;
    const wide = [...document.querySelectorAll('body *')].filter(el => {
      const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      if (s.position === 'fixed' || r.width === 0) return false;
      let p = el.parentElement; while (p) { const ps = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(ps.overflowX) && p !== document.body) return false; p = p.parentElement; }
      return r.right > window.innerWidth + 1;
    }).slice(0, 5).map(el => el.tagName.toLowerCase() + '.' + [...el.classList].join('.'));
    const small = [...document.querySelectorAll('a, button, summary, input')].filter(el => {
      const r = el.getBoundingClientRect(); return r.width > 0 && el.offsetParent !== null && (r.height < 24 || r.width < 24);
    }).map(el => (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 40));
    return { overflowX, wide, small, lcp: Math.round(window.__lcp), cls: +window.__cls.toFixed(4), height: doc.scrollHeight };
  })()`);
  if (vp.name === "desktop") {
    metrics.interactions = await evaluate(`(async () => {
      const r = {};
      document.getElementById('tab-calc').click();
      r.calcVisible = !document.getElementById('view-calc').hidden && document.getElementById('view-dash').hidden;
      const price = document.getElementById('calc-price'); price.value = '34.99'; price.dispatchEvent(new Event('input', { bubbles: true }));
      const o = k => document.querySelector('[data-out="' + k + '"]').textContent;
      // Expected values read from the Example Store Profit Calculator row (Posture Corrector, 34.99, CPA 10).
      r.calcMatchesSheet = o('profit') === '21.99' && o('margin') === '62.8%' && o('maxcpa') === '11.49' && o('minprice') === '18.57' && o('after') === '11.99';
      r.calcValues = [o('profit'), o('margin'), o('maxcpa'), o('minprice'), o('after')].join(' | ');
      const tab = document.getElementById('tab-calc'); tab.focus();
      tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      r.keyboardHome = document.activeElement.id === 'tab-dash' && !document.getElementById('view-dash').hidden;
      const d = document.querySelectorAll('[data-faq] details'); d[0].open = true; await new Promise(x => setTimeout(x, 50)); d[1].open = true; await new Promise(x => setTimeout(x, 50));
      r.faqSingleOpen = !d[0].open && d[1].open;
      r.trackedEvents = (window.dataLayer || []).map(e => e.event).join(',');
      return r;
    })()`);
  }
  if (vp.name === "mobile") {
    metrics.interactions = await evaluate(`(async () => {
      const t = document.querySelector('[data-nav-toggle]'); t.click(); await new Promise(x => setTimeout(x, 100));
      const menu = document.getElementById('nav-menu'); const open = getComputedStyle(menu).display !== 'none' && t.getAttribute('aria-expanded') === 'true';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await new Promise(x => setTimeout(x, 100));
      return { menuOpens: open, escapeCloses: getComputedStyle(menu).display === 'none' };
    })()`);
    await evaluate("window.scrollTo(0, 0)");
  }
  // Reveal everything that animates on scroll before the full-page capture.
  await evaluate(`document.querySelectorAll('[data-reveal]').forEach(e => e.classList.add('is-in'))`);
  await sleep(900);
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: vp.width, height: metrics.height, scale: 1 } });
  writeFileSync(join(OUT, `${vp.name}.png`), Buffer.from(shot.data, "base64"));
  report.push({ viewport: `${vp.name} ${vp.width}x${vp.height}`, ...metrics });
}

console.log(JSON.stringify(report, null, 2));
console.log(problems.length ? `Problems:\n- ${[...new Set(problems)].join("\n- ")}` : "No console errors, exceptions or failed requests.");
ws.close(); chrome.kill();

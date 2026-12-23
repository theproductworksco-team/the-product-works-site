/* The Product Works: progressive enhancements. The page is fully readable without this file. */
(function () {
  "use strict";

  /* ---------- Analytics integration point ----------
     Every interaction marked with data-track calls track(). Events always go to
     window.dataLayer and a "tpw:track" DOM event; if Plausible or GA4 is loaded
     (configured in content/site.json) they are forwarded there too. */
  function track(event, props) {
    props = props || {};
    var payload = Object.assign({ event: "tpw_" + event }, props);
    (window.dataLayer = window.dataLayer || []).push(payload);
    if (typeof window.plausible === "function") window.plausible(event, { props: props });
    if (typeof window.gtag === "function") window.gtag("event", event, props);
    document.dispatchEvent(new CustomEvent("tpw:track", { detail: payload }));
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /debug-analytics/.test(location.search)) {
      console.info("[track]", payload);
    }
  }
  window.tpwTrack = track;

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-track]");
    if (!el) return;
    var props = { location: el.getAttribute("data-location") || "" };
    if (el.dataset.product) props.product = el.dataset.product;
    if (el.href) props.href = el.getAttribute("href");
    track(el.getAttribute("data-track"), props);
  });

  /* ---------- Header ---------- */
  var header = document.querySelector("[data-header]");
  var toggle = document.querySelector("[data-nav-toggle]");
  var menu = document.querySelector("[data-nav-menu]");

  function onScroll() { header.classList.toggle("is-scrolled", window.scrollY > 12); }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  function setMenu(open) {
    toggle.setAttribute("aria-expanded", String(open));
    header.classList.toggle("is-open", open);
  }
  toggle.addEventListener("click", function () { setMenu(toggle.getAttribute("aria-expanded") !== "true"); });
  menu.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && header.classList.contains("is-open")) { setMenu(false); toggle.focus(); }
  });
  document.addEventListener("click", function (e) {
    if (header.classList.contains("is-open") && !header.contains(e.target)) setMenu(false);
  });
  window.matchMedia("(min-width: 921px)").addEventListener("change", function (m) { if (m.matches) setMenu(false); });

  /* ---------- Hero waterfall: draw once fonts and layout are ready ---------- */
  var heroVisual = document.querySelector(".hero-visual");
  requestAnimationFrame(function () { requestAnimationFrame(function () { heroVisual.classList.add("is-ready"); }); });

  /* ---------- Reveal on scroll (only added when JS runs, so nothing hides without it) ---------- */
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !reduce) {
    var targets = document.querySelectorAll(".section-head, .questions li, .problem-proof, .flow-step, .product-side, .tabs, .details li, .standards-list > div, .final-inner");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add("is-in"); io.unobserve(entry.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    targets.forEach(function (t) {
      var r = t.getBoundingClientRect();
      if (r.top < window.innerHeight) return; // already visible: never hide it
      t.setAttribute("data-reveal", "");
      io.observe(t);
    });
  }

  /* ---------- Tabs (WAI-ARIA tabs pattern, automatic activation) ---------- */
  document.querySelectorAll("[data-tabs]").forEach(function (root) {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    function select(tab, focus) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      if (focus) tab.focus();
      tab.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () { select(tab, false); });
      tab.addEventListener("keydown", function (e) {
        var next = null;
        if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
        else if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (e.key === "Home") next = tabs[0];
        else if (e.key === "End") next = tabs[tabs.length - 1];
        if (next) { e.preventDefault(); select(next, true); track("demo_tab", { location: next.getAttribute("data-location") }); }
      });
    });
  });

  /* ---------- Profit Calculator demo ----------
     Same formulas as the tracker's Profit Calculator sheet (v1.5, VAT 0%, one unit per order):
     expected revenue = price x (1 - discounts and refunds %);
     variable cost = costs + expected revenue x platform fee %;
     profit before ads = expected revenue - variable cost; break-even CPA = profit before ads;
     max CPA at target = profit before ads - expected revenue x target margin;
     minimum price = costs / ((1 - discounts and refunds %) x (1 - target margin - platform fee %)). */
  var calc = document.querySelector("[data-calc]");
  if (calc) {
    var COST = 8.0, SHIPPING = 4.0, OTHER = 1.0, TARGET = 0.3, FEE = 0.06, LOST = 0.05;
    var priceIn = calc.querySelector('[data-in="price"]');
    var cpaIn = calc.querySelector('[data-in="cpa"]');
    var verdict = document.querySelector("[data-calc-verdict]");
    var keyBox = calc.querySelector(".calc-r-key");
    var out = function (k) { return calc.querySelector('[data-out="' + k + '"]'); };
    var fmt = function (n) { return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    var pct = function (n) { return (n * 100).toFixed(1) + "%"; };
    var reported = false;

    function fill(input) {
      var p = (input.value - input.min) / (input.max - input.min) * 100;
      input.style.setProperty("--fill", p + "%");
    }

    function update(fromUser) {
      var price = parseFloat(priceIn.value);
      var cpa = parseFloat(cpaIn.value);
      var expected = price * (1 - LOST);
      var variable = COST + SHIPPING + OTHER + expected * FEE;
      var profit = expected - variable;
      var maxCpa = Math.max(0, profit - expected * TARGET);
      var minPrice = (COST + SHIPPING + OTHER) / ((1 - LOST) * (1 - TARGET - FEE));
      var after = profit - cpa;

      out("price").textContent = fmt(price);
      out("cpa").textContent = fmt(cpa);
      out("profit").textContent = fmt(profit);
      out("margin").textContent = pct(profit / expected);
      out("becpa").textContent = fmt(Math.max(0, profit));
      out("maxcpa").textContent = fmt(maxCpa);
      out("minprice").textContent = fmt(minPrice);
      out("after").textContent = fmt(after);
      keyBox.classList.toggle("is-bad", after < 0);
      fill(priceIn); fill(cpaIn);

      var msg;
      if (after < 0) {
        msg = "each sale loses " + fmt(-after) + ". The ad cost is higher than the " + fmt(Math.max(0, profit)) + " break-even CPA.";
      } else if (cpa > maxCpa) {
        msg = "each sale keeps " + fmt(after) + ", but the ad cost is above the " + fmt(maxCpa) + " maximum for a 30% margin, so the product misses its target.";
      } else {
        msg = "each sale keeps " + fmt(after) + " (" + pct(after / expected) + " after ads), within the 30% target margin.";
      }
      verdict.innerHTML = "<strong>What it tells you:</strong> at " + fmt(price) + " with a " + fmt(cpa) + " CPA, " + msg;

      if (fromUser && !reported) { reported = true; track("demo_interaction", { location: "price_calculator" }); }
    }
    priceIn.addEventListener("input", function () { update(true); });
    cpaIn.addEventListener("input", function () { update(true); });
    update(false);
  }

  /* ---------- FAQ: one open at a time, tracked ---------- */
  document.querySelectorAll("[data-faq] details").forEach(function (d, _, all) {
    d.addEventListener("toggle", function () {
      if (!d.open) return;
      track("faq_open", { location: d.querySelector("summary").textContent.trim() });
      all.forEach(function (o) { if (o !== d) o.open = false; });
    });
  });
})();

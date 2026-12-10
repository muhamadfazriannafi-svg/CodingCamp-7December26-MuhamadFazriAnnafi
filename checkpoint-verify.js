/* ============================================================
   Dev-only checkpoint verification (Task 13).
   - Static checks: CSS brace balance, JS-referenced element
     IDs exist in index.html, single local CSS/JS asset.
   - Functional DOM simulation via jsdom: full user flows
     (onboarding, budget edit, add/validate/delete, categories,
     chart + offline fallback, monthly nav, theme persistence,
     corrupt storage fallback).
   NOT loaded by the page. Run: node checkpoint-verify.js
   ============================================================ */
"use strict";

const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = __dirname;
let failures = 0;
const failLog = [];
function check(label, cond) {
  console.log((cond ? "PASS" : "FAIL") + " - " + label);
  if (!cond) { failures++; failLog.push(label); }
}

/* ---------- 1. Static checks ---------- */

const rawHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const appJs = fs.readFileSync(path.join(ROOT, "js/app.js"), "utf8");

(function staticChecks() {
  const css = fs.readFileSync(path.join(ROOT, "css/style.css"), "utf8");
  let open = 0, close = 0, inS = false, inD = false, inC = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i], next = css[i + 1];
    if (!inS && !inD && !inC && ch === "/" && next === "*") { inC = true; i++; continue; }
    if (inC && ch === "*" && next === "/") { inC = false; i++; continue; }
    if (inC) continue;
    if (!inD && ch === "'") inS = !inS;
    else if (!inS && ch === '"') inD = !inD;
    else if (!inS && !inD) {
      if (ch === "{") open++;
      if (ch === "}") close++;
    }
  }
  check("css: braces balanced", inC === false && inS === false && inD === false && open === close && open > 0);
  check("css: has dark theme tokens", /\[data-theme="dark"\]/.test(css));
  check("css: no gradients used", !/gradient\s*\(/.test(css));

  const jsIds = new Set();
  for (const m of appJs.matchAll(/\$\("([a-zA-Z][\w-]*)"\)/g)) jsIds.add(m[1]);
  for (const m of appJs.matchAll(/getElementById\("([a-zA-Z][\w-]*)"\)/g)) jsIds.add(m[1]);
  const htmlIds = new Set();
  for (const m of rawHtml.matchAll(/id="([^"]+)"/g)) htmlIds.add(m[1]);
  const missing = [...jsIds].filter((id) => !htmlIds.has(id));
  check("html: all " + jsIds.size + " JS-referenced ids exist" +
    (missing.length ? " (missing: " + missing.join(", ") + ")" : ""),
    missing.length === 0);

  check("structure: exactly one local stylesheet in css/",
    (rawHtml.match(/href="css\//g) || []).length === 1);
  check("structure: exactly one local script in js/",
    (rawHtml.match(/src="js\//g) || []).length === 1);
  check("structure: app script deferred",
    /<script src="js\/app\.js" defer/.test(rawHtml));
})();

/* ---------- 2. DOM simulation helpers ---------- */

if (appJs.includes("</script")) throw new Error("app.js contains </script - cannot inline");

function makeHtml(withChart) {
  const fakeChart = withChart ? `
    <script>
    window.__chartInstances = [];
    window.Chart = class Chart {
      constructor(canvas, config) {
        this.canvas = canvas; this.config = config;
        this.data = config.data; this.options = config.options;
        this.updateCount = 0;
        window.__chartInstances.push(this);
      }
      update() { this.updateCount++; }
      destroy() {}
    };
    </script>` : "";
  return rawHtml
    .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js@4"><\/script>/, fakeChart)
    .replace(/<script src="js\/app\.js" defer="defer"><\/script>/,
      "<script>\n" + appJs + "\n</script>");
}

function quietConsole(collected) {
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => collected.push("jsdomError: " + e.message));
  vc.on("error", (...a) => collected.push("console.error: " + a.join(" ")));
  return vc;
}

async function boot(withChart, seedStorage) {
  const errors = [];
  const dom = new JSDOM(makeHtml(withChart), {
    url: "http://localhost/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: quietConsole(errors),
    beforeParse(window) {
      if (seedStorage !== undefined) {
        try {
          window.localStorage.setItem("ebv.state.v1", seedStorage);
        } catch (e) { errors.push("seed failed: " + e.message); }
      }
    }
  });
  // jsdom fires DOMContentLoaded/load asynchronously
  await new Promise((resolve) => {
    const t = setTimeout(resolve, 3000);
    dom.window.addEventListener("load", () => { clearTimeout(t); resolve(); });
  });
  return { dom, errors };
}

function submit(win, form) {
  form.dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
}

const IDR = (n) => new Intl.NumberFormat("id-ID", {
  style: "currency", currency: "IDR",
  minimumFractionDigits: 0, maximumFractionDigits: 0
}).format(n);

/* ---------- 3. Load A: CDN-offline (no Chart.js) ---------- */

async function loadA() {
  const { dom, errors } = await boot(false);
  const { window } = dom;
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  const EBV = window.EBV;

  check("offline: no console/jsdom errors at load", errors.length === 0);
  check("offline: init ran (month label rendered)",
    $("current-month-label").textContent !== "Loading\u2026");
  check("offline: onboarding modal shown when no budget (Req 4.1)",
    $("onboarding-modal").hidden === false);

  // Invalid budget rejected (Req 4.4)
  $("budget-amount").value = "-5";
  submit(window, $("budget-form"));
  check("offline: negative budget rejected, modal stays open",
    $("onboarding-modal").hidden === false && !$("budget-amount-error").hidden &&
    EBV.AppState.budget === null);
  $("budget-amount").value = "abc";
  submit(window, $("budget-form"));
  check("offline: non-numeric budget rejected", EBV.AppState.budget === null);

  // Valid budget (Req 4.2)
  $("budget-amount").value = "500000";
  submit(window, $("budget-form"));
  check("offline: valid budget stored, modal closed",
    EBV.AppState.budget === 500000 && $("onboarding-modal").hidden === true);
  check("offline: balance shows IDR", $("balance-amount").textContent.includes("500.000"));

  // Add transactions (Req 1.2) + list (Req 2.1-2.4)
  $("expense-name").value = "Nasi goreng";
  $("expense-amount").value = "25000";
  $("expense-category").value = "food";
  submit(window, $("expense-form"));
  $("expense-name").value = "Bus ride";
  $("expense-amount").value = "5000";
  $("expense-category").value = "transport";
  submit(window, $("expense-form"));
  const rows = doc.querySelectorAll("#transaction-list .transaction-item");
  check("offline: two transactions listed", rows.length === 2);
  check("offline: row shows name/amount/category",
    rows[0].textContent.includes("Bus ride") &&
    rows[0].textContent.includes(IDR(5000)) &&
    rows[0].textContent.includes("Transport"));
  check("offline: balance auto-updates (Req 3.2)",
    $("balance-amount").textContent.includes(IDR(500000 - 30000)));

  // Chart fallback table active (offline degradation)
  check("offline: fallback table visible with data",
    $("chart-fallback-table").hidden === false);
  check("offline: fallback table has category rows + total",
    doc.querySelectorAll("#chart-fallback-table tbody tr").length === 3);
  check("offline: canvas hidden while fallback active", $("chart-canvas").hidden === true);

  // Over-budget state (Req 3.5)
  $("expense-name").value = "Big spend";
  $("expense-amount").value = "800000";
  submit(window, $("expense-form"));
  check("offline: over-budget class applied",
    $("balance-summary").classList.contains("over-budget"));
  check("offline: over-budget warning text", !$("balance-over-warning").hidden);

  // Delete (Req 2.3, 3.3)
  const bigId = [...doc.querySelectorAll(".transaction-item")]
    .find((li) => li.textContent.includes("Big spend"))
    .querySelector('[data-action="delete"]').getAttribute("data-id");
  doc.querySelector('[data-id="' + bigId + '"][data-action="delete"]').click();
  check("offline: delete removes row and restores balance",
    doc.querySelectorAll("#transaction-list .transaction-item").length === 2 &&
    !$("balance-summary").classList.contains("over-budget") &&
    $("balance-amount").textContent.includes(IDR(470000)));

  // Theme toggle (Req 9.1-9.3)
  $("theme-toggle").click();
  check("offline: theme flips to dark immediately",
    doc.documentElement.getAttribute("data-theme") === "dark");
  const persisted = JSON.parse(window.localStorage.getItem("ebv.state.v1"));
  check("offline: theme persisted", persisted.theme === "dark");
  check("offline: no errors after interactions", errors.length === 0);
}

/* ---------- 4. Load B: Chart available, full flows ---------- */

let persistedFromB;
async function loadB() {
  const { dom, errors } = await boot(true);
  const { window } = dom;
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  const EBV = window.EBV;

  check("chart: no console/jsdom errors at load", errors.length === 0);
  check("chart: onboarding modal shown", $("onboarding-modal").hidden === false);

  // Budget onboarding
  $("budget-amount").value = "1000000";
  submit(window, $("budget-form"));
  check("chart: budget set", EBV.AppState.budget === 1000000);

  // Budget edit (Req 4.3)
  $("edit-budget").click();
  check("chart: edit modal opens with current budget",
    $("onboarding-modal").hidden === false &&
    $("budget-amount").value === "1000000" &&
    /Edit Your Budget/.test($("onboarding-heading").textContent));
  $("budget-amount").value = "2000000";
  submit(window, $("budget-form"));
  check("chart: budget edited to 2000000", EBV.AppState.budget === 2000000);

  // Invalid expense submissions (Req 1.3, 1.4)
  submit(window, $("expense-form"));
  check("chart: empty form rejected with field errors",
    !$("expense-name-error").hidden && !$("expense-amount-error").hidden &&
    EBV.AppState.transactions.length === 0);
  $("expense-name").value = "Zero";
  $("expense-amount").value = "0";
  submit(window, $("expense-form"));
  check("chart: zero amount rejected",
    !$("expense-amount-error").hidden && EBV.AppState.transactions.length === 0);
  $("expense-amount").value = "-100";
  submit(window, $("expense-form"));
  check("chart: negative amount rejected",
    !$("expense-amount-error").hidden && EBV.AppState.transactions.length === 0);

  // Valid expenses; category select keeps selection (Req 1.5, 1.6)
  $("expense-category").value = "food";
  $("expense-name").value = "Nasi goreng";
  $("expense-amount").value = "25000";
  submit(window, $("expense-form"));
  check("chart: form resets name/amount, keeps category (Req 1.5)",
    $("expense-name").value === "" && $("expense-amount").value === "" &&
    $("expense-category").value === "food");
  $("expense-name").value = "MRT";
  $("expense-amount").value = "15000";
  $("expense-category").value = "transport";
  submit(window, $("expense-form"));
  check("chart: category selection changeable (Req 1.6)",
    [...$("expense-category").options].some((o) => o.value === "transport"));
  check("chart: two transactions", EBV.AppState.transactions.length === 2);

  // Sorting: inject older-dated tx directly, then force re-render via UI (Req 2.4)
  EBV.Store.addTransaction({ name: "Old month item", amount: 10000, categoryId: "fun", date: "2026-01-05" });
  $("expense-name").value = "Fresh";
  $("expense-amount").value = "3000";
  submit(window, $("expense-form"));
  const names = [...doc.querySelectorAll(".transaction-item__name")].map((e) => e.textContent);
  check("chart: newest transaction first (Req 2.4)",
    names[0] === "Fresh" && names[names.length - 1] === "Old month item");

  // Pie chart updates (Req 5.1-5.3)
  const chart = window.__chartInstances[0];
  check("chart: single instance, updated in place",
    window.__chartInstances.length === 1 && chart.updateCount > 0);
  check("chart: labels are category display names",
    chart.data.labels.includes("Food") && chart.data.labels.includes("Transport"));
  check("chart: data matches groupByCategory totals",
    chart.data.datasets[0].data.length === chart.data.labels.length &&
    chart.data.datasets[0].data.reduce((a, b) => a + b, 0) === 25000 + 15000 + 10000 + 3000);
  check("chart: distinct accent colors, black 2px borders",
    new Set(chart.data.datasets[0].backgroundColor).size === chart.data.labels.length &&
    chart.data.datasets[0].borderColor === "#000000" &&
    chart.data.datasets[0].borderWidth === 2);
  check("chart: canvas visible, empty-state hidden",
    $("chart-canvas").hidden === false && $("chart-empty").hidden === true);

  // Custom categories (Req 7.1-7.4)
  $("new-category-name").value = "Coffee";
  submit(window, $("category-form"));
  check("cat: custom added and listed (Req 7.1)",
    [...doc.querySelectorAll("#category-list li")].some((li) => li.textContent.includes("Coffee")));
  check("cat: custom in form select (Req 7.2)",
    [...$("expense-category").options].some((o) => o.textContent === "Coffee"));
  $("new-category-name").value = "coffee";
  submit(window, $("category-form"));
  check("cat: duplicate (case-insensitive) rejected (Req 7.3)",
    !$("new-category-error").hidden &&
    EBV.Store.getCategories().filter((c) => c.name.toLowerCase() === "coffee").length === 1);
  $("new-category-name").value = "   ";
  submit(window, $("category-form"));
  check("cat: empty name rejected (Req 7.3)",
    !$("new-category-error").hidden);

  // Used category delete blocked (Req 7.4)
  $("new-category-name").value = "Books";
  submit(window, $("category-form"));
  $("expense-name").value = "Novel";
  $("expense-amount").value = "12000";
  $("expense-category").value = "coffee";
  submit(window, $("expense-form"));
  const coffeeDel = [...doc.querySelectorAll('[data-action="delete-category"]')]
    .find((b) => b.getAttribute("data-id") === "coffee");
  const booksDel = [...doc.querySelectorAll('[data-action="delete-category"]')]
    .find((b) => b.getAttribute("data-id") === "books");
  coffeeDel.click();
  check("cat: used category delete blocked (Req 7.4)",
    EBV.Store.getCategories().some((c) => c.id === "coffee") &&
    /used by existing transactions/i.test($("message-area").textContent));
  booksDel.click();
  check("cat: unused category delete succeeds (Req 7.4)",
    !EBV.Store.getCategories().some((c) => c.id === "books"));

  check("cat: chart includes custom category slice",
    chart.data.labels.includes("Coffee"));

  // Monthly summary (Req 8.1-8.3)
  const now = new Date();
  const curYm = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  $("prev-month").click();
  check("monthly: prev navigates and re-renders (Req 8.2)",
    $("current-month-label").textContent.length > 0);
  check("monthly: empty month shows message (Req 8.3)",
    !$("monthly-empty").hidden);
  $("next-month").click();
  check("monthly: back to current month has data (Req 8.1, 8.2)",
    $("monthly-empty").hidden === true &&
    $("monthly-total").textContent.includes(IDR(25000 + 15000 + 3000 + 12000)));
  check("monthly: per-category totals rendered",
    doc.querySelectorAll("#monthly-per-category li").length >= 2);
  const jan = EBV.monthlySummary(EBV.AppState.transactions, "2026-01", EBV.Store.getCategories());
  check("monthly: Jan-2026 summary has old item only",
    !jan.isEmpty && jan.total === 10000);
  check("monthly: shiftMonth year rollover",
    EBV.shiftMonth("2026-01", -1) === "2025-12" &&
    EBV.shiftMonth("2025-12", 1) === "2026-01");
  check("monthly: current month matches local date",
    EBV.currentMonth() === curYm);

  // Balance math incl. over-budget (Req 3.1, 3.4)
  $("edit-budget").click();
  $("budget-amount").value = "20000";
  submit(window, $("budget-form"));
  check("balance: over-budget when spent > budget (Req 3.5)",
    $("balance-summary").classList.contains("over-budget") &&
    !$("balance-over-warning").hidden);
  const b = EBV.computeBalance(EBV.AppState.budget, EBV.AppState.transactions);
  check("balance: spent/remaining shown (Req 3.4)",
    $("total-spent").textContent.includes(IDR(b.spent)) &&
    $("remaining-budget").textContent.includes(IDR(b.remaining)));

  // Theme toggle + persistence for reload test (Req 9.2, 9.3)
  $("theme-toggle").click();
  check("theme: toggled to dark, applied without reload (Req 9.2)",
    doc.documentElement.getAttribute("data-theme") === "dark" &&
    $("theme-toggle").getAttribute("aria-pressed") === "true");
  persistedFromB = window.localStorage.getItem("ebv.state.v1");
  check("theme: persisted state includes dark theme (Req 9.3)",
    persistedFromB && JSON.parse(persistedFromB).theme === "dark");
  check("chart: no errors after full flow", errors.length === 0);
}

/* ---------- 5. Reload simulation: persisted state restored ---------- */

async function reloadTest() {
  const { dom, errors } = await boot(true, persistedFromB);
  const { window } = dom;
  const doc = window.document;
  const $ = (id) => doc.getElementById(id);
  const EBV = window.EBV;

  check("reload: theme restored to dark (Req 9.3)",
    doc.documentElement.getAttribute("data-theme") === "dark");
  check("reload: transactions restored (Req 6.2)",
    EBV.AppState.transactions.length > 0);
  check("reload: budget restored (Req 6.2)",
    EBV.AppState.budget === 20000);
  check("reload: onboarding NOT shown (budget persisted)",
    $("onboarding-modal").hidden === true);
  check("reload: transaction list rendered from storage",
    doc.querySelectorAll("#transaction-list .transaction-item").length ===
    EBV.AppState.transactions.length);
  check("reload: theme toggle label reflects active theme",
    $("theme-toggle-label").textContent === "Light mode");
  check("reload: chart instance has data on load",
    window.__chartInstances[0].data.labels.length > 0);
  check("reload: no errors", errors.length === 0);
}

/* ---------- 6. Corrupt localStorage fallback ---------- */

async function corruptTest() {
  const { dom, errors } = await boot(true, "{corrupt!!!");
  const $ = (id) => dom.window.document.getElementById(id);
  const EBV = dom.window.EBV;
  check("corrupt: app loads with defaults, no crash",
    EBV.AppState.budget === null && EBV.AppState.transactions.length === 0);
  check("corrupt: onboarding re-shown", $("onboarding-modal").hidden === false);
  check("corrupt: no errors", errors.length === 0);
}

/* ---------- 7. Empty state on fresh load ---------- */

async function emptyStateTest() {
  const { dom, errors } = await boot(true,
    JSON.stringify({ budget: 100000, transactions: [], customCategories: [], theme: "light" }));
  const $ = (id) => dom.window.document.getElementById(id);
  check("empty: chart empty-state message shown (Req 5.4)",
    !$("chart-empty").hidden && $("chart-canvas").hidden === true);
  check("empty: transaction list empty message (Req 2.1)",
    !$("transaction-list-empty").hidden);
  check("empty: monthly empty message (Req 8.3)",
    !$("monthly-empty").hidden);
  check("empty: balance shows full budget",
    $("balance-amount").textContent.includes(IDR(100000)));
  check("empty: no errors", errors.length === 0);
}

/* ---------- 8. Pure function spot checks ---------- */

async function pureChecks() {
  const { dom } = await boot(false);
  const E = dom.window.EBV;
  const cats = E.BUILTIN_CATEGORIES;

  check("pure: validateTransaction rejects missing everything",
    E.validateTransaction({}, cats).errors.length === 3);
  check("pure: validateTransaction accepts valid",
    E.validateTransaction({ name: "x", amount: "100", categoryId: "food" }, cats).ok === true);
  check("pure: validateTransaction rejects unknown category",
    !E.validateTransaction({ name: "x", amount: 1, categoryId: "nope" }, cats).ok);
  check("pure: validateTransaction rejects non-numeric amount",
    !E.validateTransaction({ name: "x", amount: "12abc", categoryId: "food" }, cats).ok);
  check("pure: validateBudget rejects 0/empty/text",
    !E.validateBudget(0).ok && !E.validateBudget("").ok && !E.validateBudget("abc").ok);
  check("pure: validateBudget accepts 5000",
    E.validateBudget("5000").ok && E.validateBudget(5000).ok);
  const dup = E.validateCategoryName("food", cats);
  check("pure: validateCategoryName duplicate rejected",
    !dup.ok && /already exists/.test(dup.errors[0]));
  check("pure: validateCategoryName empty rejected",
    !E.validateCategoryName("  ", cats).ok);
  check("pure: computeBalance over-budget negative",
    E.computeBalance(100, [{ amount: 250 }, { amount: 50 }]).balance === -200);
  const groups = E.groupByCategory([
    { categoryId: "food", amount: 10 }, { categoryId: "food", amount: 5 },
    { categoryId: "transport", amount: 20 }
  ], cats);
  check("pure: groupByCategory aggregates and sorts desc",
    groups[0].label === "Transport" && groups[1].total === 15 && groups[1].count === 2);
  check("pure: formatIDR formats with dots",
    E.formatIDR(1250000).includes("1.250.000"));
  check("pure: isCategoryUsed",
    E.isCategoryUsed([{ categoryId: "food" }], "food") === true &&
    E.isCategoryUsed([{ categoryId: "food" }], "fun") === false);
  const ms = E.monthlySummary(
    [{ date: "2026-01-05", amount: 10, categoryId: "food" },
     { date: "2026-01-20", amount: 5, categoryId: "fun" },
     { date: "2026-02-01", amount: 99, categoryId: "fun" }],
    "2026-01", cats);
  check("pure: monthlySummary groups by month",
    ms.total === 15 && !ms.isEmpty && ms.perCategory.length === 2);
  check("pure: monthlySummary empty month",
    E.monthlySummary([], "2026-01", cats).isEmpty === true);
}

/* ---------- Main ---------- */

(async function main() {
  await loadA();
  await loadB();
  await reloadTest();
  await corruptTest();
  await emptyStateTest();
  await pureChecks();

  console.log("");
  if (failures === 0) {
    console.log("ALL CHECKS PASSED");
  } else {
    console.log(failures + " FAILURES:");
    failLog.forEach((f) => console.log("  - " + f));
  }
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error("HARNESS ERROR:", e);
  process.exit(1);
});

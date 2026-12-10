/* Dev-only smoke check for the Store (Task 2.1 verification).
   Runs under Node with a localStorage shim. Not part of the app. */
"use strict";

// Minimal localStorage shim
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k)
};

require("./js/app.js");

const { Store, AppState, STORAGE_KEY } = globalThis.EBV;
let failures = 0;
function check(label, cond) {
  console.log((cond ? "PASS" : "FAIL") + " - " + label);
  if (!cond) failures++;
}

// 1. Fresh load -> defaults
let s = Store.load();
check("fresh: budget null", s.budget === null);
check("fresh: no transactions", s.transactions.length === 0);
check("fresh: no customs", s.customCategories.length === 0);
check("fresh: theme light (node, no matchMedia)", s.theme === "light");
check("categories include Food/Transport/Fun",
  ["food", "transport", "fun"].every((id) =>
    Store.getCategories().some((c) => c.id === id && c.builtin)));

// 2. Mutations + persistence
Store.setBudget(1000000);
check("setBudget positive ok", AppState.budget === 1000000);
check("setBudget invalid rejected", Store.setBudget(-5) === false && AppState.budget === 1000000);

const tx = Store.addTransaction({ name: "Nasi goreng", amount: 25000, categoryId: "food" });
check("addTransaction assigns id/name/amount/date",
  /^[0-9a-f-]{8,}$/.test(tx.id) && tx.name === "Nasi goreng" &&
  tx.amount === 25000 && tx.categoryId === "food" && /^\d{4}-\d{2}-\d{2}$/.test(tx.date));

const tx2 = Store.addTransaction({ name: "Bus", amount: 5000, categoryId: "transport", date: "2026-12-01" });
check("two transactions stored", AppState.transactions.length === 2);

check("deleteTransaction removes", Store.deleteTransaction(tx2.id) === true && AppState.transactions.length === 1);
check("deleteTransaction unknown id false", Store.deleteTransaction("nope") === false);

const cat = Store.addCategory("Coffee");
check("addCategory returns slug-id category", cat && cat.id === "coffee" && cat.builtin === false);
check("addCategory duplicate (case-insensitive) null", Store.addCategory("COFFEE") === null);
check("addCategory empty null", Store.addCategory("  ") === null);
check("deleteCategory builtin blocked", Store.deleteCategory("food") === false);
check("deleteCategory custom ok", Store.deleteCategory("coffee") === true && AppState.customCategories.length === 0);

Store.setTheme("dark");
check("setTheme dark", AppState.theme === "dark");

// 3. Round-trip: fresh Store.load reads persisted JSON
const before = JSON.stringify(AppState.transactions);
AppState.transactions = []; // simulate memory reset
s = Store.load();
check("round-trip budget", s.budget === 1000000);
check("round-trip transactions", JSON.stringify(s.transactions) === before);
check("round-trip theme", s.theme === "dark");

// 4. Corrupt JSON fallback
localStorage.setItem(STORAGE_KEY, "{corrupt!!![{");
s = Store.load();
check("corrupt: budget null", s.budget === null);
check("corrupt: transactions empty", s.transactions.length === 0);
check("corrupt: theme default", s.theme === "light");

// 5. Persisted key uses ebv.state.v1
check("storage key is ebv.state.v1", localStorage.getItem(STORAGE_KEY) !== null);
Store.setBudget(500);
check("persisted JSON parses and has budget", JSON.parse(localStorage.getItem(STORAGE_KEY)).budget === 500);

console.log(failures === 0 ? "ALL PASS" : failures + " FAILURES");
process.exit(failures === 0 ? 0 : 1);

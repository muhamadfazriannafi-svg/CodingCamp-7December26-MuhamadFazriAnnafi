/* ============================================================
   Expense & Budget Visualizer - application entry point.
   Layers: constants, Store (state + persistence, Task 2.1),
   pure logic (validation, Task 3.1), views (later tasks).
   ============================================================ */

(function (global) {
  "use strict";

  /* ============================================================
     Constants
     ============================================================ */

  var STORAGE_KEY = "ebv.state.v1";

  var BUILTIN_CATEGORIES = [
    { id: "food", name: "Food", builtin: true },
    { id: "transport", name: "Transport", builtin: true },
    { id: "fun", name: "Fun", builtin: true }
  ];

  /* ============================================================
     Shared helpers
     ============================================================ */

  function slugify(name) {
    return String(name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function makeId() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return global.crypto.randomUUID();
    }
    return "tx-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 10);
  }

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  /**
   * Parses a user-entered IDR amount into a Number.
   * Accepts Numbers, plain digit strings ("10000"), and strings
   * grouped with Indonesian thousand separators ("10.000",
   * "1.000.000", "Rp 25.000"). Dots and spaces are treated as
   * thousand separators, a comma as a decimal separator.
   * Returns NaN when the input cannot be parsed as an amount.
   */
  function parseAmount(raw) {
    if (typeof raw === "number") {
      return raw;
    }
    if (typeof raw !== "string") {
      return NaN;
    }
    var cleaned = raw
      .trim()
      .replace(/^rp\.?\s*/i, "")
      .replace(/\s+/g, "")
      .replace(/\./g, "")
      .replace(",", ".");
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
      return NaN;
    }
    return Number(cleaned);
  }

  /**
   * Formats raw input for an amount field with Indonesian thousand
   * separators, e.g. "10000" -> "10.000". Keeps an optional leading
   * minus sign so invalid negative amounts can still be rejected by
   * validation instead of silently becoming positive.
   */
  function formatAmountInput(value) {
    var raw = String(value == null ? "" : value);
    var negative = /^\s*-/.test(raw);
    var cleaned = raw.replace(/[^\d,]/g, "");
    var parts = cleaned.split(",");
    var digits = parts[0].replace(/^0+(?=\d)/, "");
    var decimals = parts.length > 1 ? parts.slice(1).join("").slice(0, 2) : "";
    if (!digits && !decimals) {
      return negative ? "-" : "";
    }
    var grouped = (digits || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    var formatted = parts.length > 1 ? grouped + "," + decimals : grouped;
    return negative ? "-" + formatted : formatted;
  }

  /**
   * Live-formats an amount input as the user types, so "10000"
   * becomes "10.000". The caret stays after the same digit.
   */
  function attachAmountFormatter(input) {
    if (!input) return;
    input.addEventListener("input", function () {
      var caret =
        typeof input.selectionStart === "number"
          ? input.selectionStart
          : input.value.length;
      var digitsBefore = (input.value.slice(0, caret).match(/\d/g) || []).length;
      var formatted = formatAmountInput(input.value);
      if (formatted === input.value) return;
      input.value = formatted;
      if (typeof input.setSelectionRange !== "function") return;
      var pos = 0;
      var seen = 0;
      while (pos < formatted.length && seen < digitsBefore) {
        if (/\d/.test(formatted.charAt(pos))) seen++;
        pos++;
      }
      if (seen === digitsBefore) {
        try {
          input.setSelectionRange(pos, pos);
        } catch (e) { /* input type may not support selection */ }
      }
    });
  }

  function defaultTheme() {
    try {
      if (global.matchMedia &&
          global.matchMedia("(prefers-color-scheme: dark)").matches) {
        return "dark";
      }
    } catch (e) { /* non-browser environment */ }
    return "light";
  }

  function defaultState() {
    return {
      budget: null,
      transactions: [],
      customCategories: [],
      theme: defaultTheme()
    };
  }

  function allCategories(state) {
    return BUILTIN_CATEGORIES.concat(state.customCategories);
  }

  /* ============================================================
     THEME - early application (Task 11.1)
     Runs at script-evaluation time (deferred script, before
     DOMContentLoaded / first app render) so the persisted or
     prefers-color-scheme theme is on <html> as early as
     possible, avoiding a light-mode flash (Req 9.3). It only
     touches the DOM attribute; AppState is still initialized by
     Store.load() in init().
     ============================================================ */

  (function applyEarlyTheme() {
    if (typeof document === "undefined") return;
    var theme = null;
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" &&
            (parsed.theme === "dark" || parsed.theme === "light")) {
          theme = parsed.theme;
        }
      }
    } catch (e) {
      theme = null; // absent or corrupt: fall back below
    }
    if (!theme) {
      theme = defaultTheme(); // prefers-color-scheme on first visit
    }
    document.documentElement.setAttribute("data-theme", theme);
  })();

  /* ============================================================
     STATE: the single in-memory source of truth (Task 2.1)
     ============================================================ */

  var AppState = {
    budget: null,            // Number (positive, IDR) or null before onboarding
    transactions: [],        // Transaction[] (newest last internally)
    customCategories: [],    // Category[] (user-added only)
    theme: "light"          // "light" | "dark"
  };

  /* ============================================================
     STORE: every mutation goes through persist so localStorage
     and memory never diverge (Task 2.1)
     ============================================================ */

  var Store = {

    /** Reads persisted state; falls back to defaults on absent
        or corrupt data. Returns AppState. */
    load: function () {
      var raw = null;
      try {
        raw = global.localStorage.getItem(STORAGE_KEY);
      } catch (e) {
        raw = null;
      }
      if (!raw) {
        var fresh = defaultState();
        AppState.budget = fresh.budget;
        AppState.transactions = fresh.transactions;
        AppState.customCategories = fresh.customCategories;
        AppState.theme = fresh.theme;
        return AppState;
      }

      try {
        var parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") {
          throw new Error("state is not an object");
        }
        AppState.budget =
          (typeof parsed.budget === "number" && parsed.budget > 0)
            ? parsed.budget
            : null;
        AppState.transactions = Array.isArray(parsed.transactions)
          ? parsed.transactions.filter(function (t) {
              return t && typeof t === "object" &&
                typeof t.id === "string" &&
                typeof t.name === "string" && t.name.trim() !== "" &&
                typeof t.amount === "number" && t.amount > 0 &&
                typeof t.categoryId === "string" &&
                typeof t.date === "string";
            })
          : [];
        AppState.customCategories = Array.isArray(parsed.customCategories)
          ? parsed.customCategories.filter(function (c) {
              return c && typeof c === "object" &&
                typeof c.id === "string" &&
                typeof c.name === "string";
            })
          : [];
        AppState.theme = parsed.theme === "dark" ? "dark" : "light";
      } catch (e) {
        // Corrupt JSON (or shape mismatch): reset to defaults.
        var fallback = defaultState();
        AppState.budget = fallback.budget;
        AppState.transactions = fallback.transactions;
        AppState.customCategories = fallback.customCategories;
        AppState.theme = fallback.theme;
      }
      return AppState;
    },

    /** Serializes the whole state under one key. */
    persist: function () {
      try {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify({
          budget: AppState.budget,
          transactions: AppState.transactions,
          customCategories: AppState.customCategories,
          theme: AppState.theme
        }));
      } catch (e) {
        // Storage unavailable (private mode/quota): memory stays
        // the source of truth; app keeps working for this session.
      }
    },

    /** Adds a transaction. tx: {name, amount, categoryId};
        id and date are assigned here (date overridable).
        Returns the stored transaction record. */
    addTransaction: function (tx) {
      var record = {
        id: makeId(),
        name: String(tx.name).trim(),
        amount: Number(tx.amount),
        categoryId: tx.categoryId,
        date: tx.date ? tx.date : todayISO()
      };
      AppState.transactions.push(record);
      this.persist();
      return record;
    },

    /** Removes a transaction by id. Returns true if removed. */
    deleteTransaction: function (id) {
      var len = AppState.transactions.length;
      AppState.transactions = AppState.transactions.filter(function (t) {
        return t.id !== id;
      });
      if (AppState.transactions.length !== len) {
        this.persist();
        return true;
      }
      return false;
    },

    /** Sets the budget (positive number) and persists. */
    setBudget: function (amount) {
      var value = Number(amount);
      if (!isFinite(value) || value <= 0) {
        return false;
      }
      AppState.budget = value;
      this.persist();
      return true;
    },

    /** Adds a custom category from a display name.
        id = slug of name, uniqueness (case-insensitive) enforced.
        Returns the category or null. */
    addCategory: function (name) {
      var trimmed = String(name).trim();
      if (trimmed === "") {
        return null;
      }
      var id = slugify(trimmed);
      if (id === "") {
        return null;
      }
      var exists = allCategories(AppState).some(function (c) {
        return c.name.toLowerCase() === trimmed.toLowerCase() ||
          c.id === id;
      });
      if (exists) {
        return null;
      }
      var category = { id: id, name: trimmed, builtin: false };
      AppState.customCategories.push(category);
      this.persist();
      return category;
    },

    /** Deletes a custom category by id.
        Builtin categories are undeletable. Returns true if deleted. */
    deleteCategory: function (id) {
      var isBuiltin = BUILTIN_CATEGORIES.some(function (c) {
        return c.id === id;
      });
      if (isBuiltin) {
        return false;
      }
      var len = AppState.customCategories.length;
      AppState.customCategories = AppState.customCategories.filter(function (c) {
        return c.id !== id;
      });
      if (AppState.customCategories.length !== len) {
        this.persist();
        return true;
      }
      return false;
    },

    /** Sets the theme ("light" | "dark") and persists. */
    setTheme: function (theme) {
      AppState.theme = theme === "dark" ? "dark" : "light";
      this.persist();
      return AppState.theme;
    },

    /** Read-only accessors for views. */
    getState: function () {
      return AppState;
    },
    getCategories: function () {
      return allCategories(AppState);
    }
  };

  /* ============================================================
     PURE LOGIC - VALIDATION (Task 3.1)
     No DOM access, no side effects. Each function returns
     { ok: Boolean, errors: String[] } (isCategoryUsed returns
     a Boolean).
     ============================================================ */

  /**
   * Validate a transaction before adding it to the store.
   * - name: required, non-empty after trimming
   * - amount: required, numeric (finite Number), strictly > 0
   * - categoryId: must exist among the provided categories
   *
   * Accepts either raw form values (strings) or Numbers for amount.
   *
   * @param {{name: string, amount: *, categoryId: string}} candidate
   * @param {Array<{id: string, name: string}>} categories all known categories
   * @returns {{ok: boolean, errors: string[]}}
   */
  function validateTransaction(candidate, categories) {
    var errors = [];
    candidate = candidate || {};
    categories = Array.isArray(categories) ? categories : [];

    var name = typeof candidate.name === "string" ? candidate.name.trim() : "";
    if (!name) {
      errors.push("Item name is required.");
    }

    var rawAmount = candidate.amount;
    var amountText =
      typeof rawAmount === "string" ? rawAmount.trim() : rawAmount;
    if (amountText === "" || amountText === null || amountText === undefined) {
      errors.push("Amount is required.");
    } else {
      var amount = parseAmount(amountText);
      if (!isFinite(amount)) {
        errors.push("Amount must be a valid number.");
      } else if (amount <= 0) {
        errors.push("Amount must be greater than zero.");
      }
    }

    var categoryId = candidate.categoryId;
    var categoryExists = categories.some(function (c) {
      return c && c.id === categoryId;
    });
    if (!categoryId) {
      errors.push("Category is required.");
    } else if (!categoryExists) {
      errors.push("Selected category does not exist.");
    }

    return { ok: errors.length === 0, errors: errors };
  }

  /**
   * Validate a budget value.
   * - numeric (Number or numeric string) and strictly > 0
   *
   * @param {*} value
   * @returns {{ok: boolean, errors: string[]}}
   */
  function validateBudget(value) {
    var errors = [];
    var raw = typeof value === "string" ? value.trim() : value;

    if (raw === "" || raw === null || raw === undefined) {
      errors.push("Budget amount is required.");
    } else {
      var amount = parseAmount(raw);
      if (!isFinite(amount)) {
        errors.push("Budget must be a valid number.");
      } else if (amount <= 0) {
        errors.push("Budget must be greater than zero.");
      }
    }

    return { ok: errors.length === 0, errors: errors };
  }

  /**
   * Validate a proposed custom category name.
   * - non-empty after trimming
   * - not a duplicate of any existing category (case-insensitive)
   *
   * @param {string} name
   * @param {Array<{id: string, name: string}>} existing all known categories
   * @returns {{ok: boolean, errors: string[]}}
   */
  function validateCategoryName(name, existing) {
    var errors = [];
    existing = Array.isArray(existing) ? existing : [];

    var trimmed = typeof name === "string" ? name.trim() : "";
    if (!trimmed) {
      errors.push("Category name is required.");
    } else {
      var duplicate = existing.some(function (c) {
        return (
          c &&
          typeof c.name === "string" &&
          c.name.trim().toLowerCase() === trimmed.toLowerCase()
        );
      });
      if (duplicate) {
        errors.push('Category "' + trimmed + '" already exists.');
      }
    }

    return { ok: errors.length === 0, errors: errors };
  }

  /**
   * Check whether any transaction references the given category id.
   *
   * @param {Array<{categoryId: string}>} transactions
   * @param {string} categoryId
   * @returns {boolean} true if at least one transaction uses the category
   */
  function isCategoryUsed(transactions, categoryId) {
    if (!Array.isArray(transactions) || !categoryId) {
      return false;
    }
    return transactions.some(function (tx) {
      return tx && tx.categoryId === categoryId;
    });
  }

  /* ============================================================
     PURE LOGIC - COMPUTATIONS (Task 3.2)
     - computeBalance(budget, transactions) -> {balance, spent, remaining}
     - groupByCategory(transactions, categories) -> [{id, label, total, count}]
     - monthlySummary(transactions, yearMonth, categories) -> {yearMonth, total, perCategory, isEmpty}
     - shiftMonth(yearMonth, delta) -> "YYYY-MM"  (month navigation helper)
     - currentMonth() -> "YYYY-MM" (local current month)
     - formatIDR(value) -> "Rp 1.250.000" (Intl with fallback)
     ============================================================ */

  /**
   * Total balance = budget minus the sum of all transaction amounts.
   * Also returns the total spent and remaining budget. (Req 3.1, 3.4)
   */
  function computeBalance(budget, transactions) {
    var txs = Array.isArray(transactions) ? transactions : [];
    var spent = 0;
    for (var i = 0; i < txs.length; i++) {
      var a = txs[i] && txs[i].amount;
      if (typeof a === "number" && isFinite(a)) {
        spent += a;
      }
    }
    var bud = typeof budget === "number" && isFinite(budget) ? budget : 0;
    return { balance: bud - spent, spent: spent, remaining: bud - spent };
  }

  /**
   * Total spent per category, for the pie chart. (Req 5.1, 5.3)
   * `categories` is an optional array of {id, name}: when given,
   * labels use display names; otherwise the raw categoryId is the
   * label. Categories with no transactions are omitted; results
   * are sorted by total descending.
   */
  function groupByCategory(transactions, categories) {
    var txs = Array.isArray(transactions) ? transactions : [];
    var cats = Array.isArray(categories) ? categories : [];
    var nameById = {};
    for (var c = 0; c < cats.length; c++) {
      if (cats[c] && cats[c].id) {
        nameById[cats[c].id] = cats[c].name || cats[c].id;
      }
    }

    var totals = {};
    for (var i = 0; i < txs.length; i++) {
      var tx = txs[i];
      if (!tx) continue;
      var id = tx.categoryId || "unknown";
      if (!totals[id]) {
        totals[id] = { id: id, label: nameById[id] || id, total: 0, count: 0 };
      }
      var a = typeof tx.amount === "number" && isFinite(tx.amount) ? tx.amount : 0;
      totals[id].total += a;
      totals[id].count += 1;
    }

    return Object.keys(totals)
      .map(function (key) { return totals[key]; })
      .sort(function (x, y) { return y.total - x.total; });
  }

  /**
   * Monthly summary for a "YYYY-MM" month. (Req 8.1, 8.2, 8.3)
   * `perCategory` is groupByCategory over that month's transactions
   * only; `isEmpty` is true when the month has no transactions.
   */
  function monthlySummary(transactions, yearMonth, categories) {
    var txs = Array.isArray(transactions) ? transactions : [];
    var monthTxs = [];
    for (var i = 0; i < txs.length; i++) {
      var tx = txs[i];
      if (tx && typeof tx.date === "string" && tx.date.slice(0, 7) === yearMonth) {
        monthTxs.push(tx);
      }
    }
    var total = 0;
    for (var j = 0; j < monthTxs.length; j++) {
      var a = monthTxs[j].amount;
      if (typeof a === "number" && isFinite(a)) total += a;
    }
    return {
      yearMonth: yearMonth,
      total: total,
      perCategory: groupByCategory(monthTxs, categories),
      isEmpty: monthTxs.length === 0
    };
  }

  /**
   * Month navigation helper: shiftMonth("2026-01", -1) -> "2025-12".
   * `delta` is a month count (positive or negative); handles year
   * rollover in both directions.
   */
  function shiftMonth(yearMonth, delta) {
    var match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth));
    if (!match) return String(yearMonth);
    var year = parseInt(match[1], 10);
    var month = parseInt(match[2], 10); // 1-12
    var zeroBased = (month - 1) + (delta || 0);
    var newYear = year + Math.floor(zeroBased / 12);
    var newMonth = ((zeroBased % 12) + 12) % 12; // 0-11
    var mm = String(newMonth + 1);
    if (mm.length < 2) mm = "0" + mm;
    return newYear + "-" + mm;
  }

  /** Current local month as "YYYY-MM" (default selection). */
  function currentMonth() {
    var now = new Date();
    var mm = String(now.getMonth() + 1);
    if (mm.length < 2) mm = "0" + mm;
    return now.getFullYear() + "-" + mm;
  }

  /**
   * Format a number as Indonesian Rupiah, e.g. "Rp 1.250.000".
   * (Req 3.1, 8.1) Uses Intl.NumberFormat with a manual fallback.
   */
  function formatIDR(value) {
    var n = typeof value === "number" && isFinite(value) ? value : 0;
    try {
      return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
      }).format(n);
    } catch (err) {
      var sign = n < 0 ? "-" : "";
      var digits = String(Math.abs(Math.round(n))).replace(
        /\B(?=(\d{3})+(?!\d))/g,
        "."
      );
      return sign + "Rp " + digits;
    }
  }

  /* ============================================================
     VIEWS & CONTROLLERS - Budget onboarding and editing (4.1)
     Depends on: Store (2.1), validateBudget / computeBalance /
     formatIDR (3.1, 3.2).
     ============================================================ */

  function $(id) {
    return document.getElementById(id);
  }

  /**
   * Global inline message helper (design: showMessage(text, kind)).
   * kind: "info" | "success" | "error". Rendered in #message-area,
   * never alert().
   */
  var messageTimer = null;
  function showMessage(text, kind) {
    var area = $("message-area");
    if (!area) return;
    area.textContent = text;
    area.className = "message-area message--" + (kind || "info");
    if (messageTimer) {
      clearTimeout(messageTimer);
    }
    messageTimer = setTimeout(function () {
      area.textContent = "";
      area.className = "message-area";
    }, 5000);
  }

  /** Renders the balance summary region from AppState. (Req 3.1, 3.2, 3.3, 3.4, 3.5)
      Called from renderAll on every add/delete/budget change, so the
      balance, spent, and remaining figures always reflect current state.
      Before onboarding (budget === null) figures show a dash and the
      card gets .balance-summary--unset instead of an over-budget state. */
  function renderBalance() {
    var b = computeBalance(AppState.budget, AppState.transactions);
    var budgetSet = AppState.budget !== null;

    var amountEl = $("balance-amount");
    var spentEl = $("total-spent");
    var remainingEl = $("remaining-budget");

    if (amountEl) {
      amountEl.textContent = budgetSet ? formatIDR(b.balance) : "—";
    }
    if (spentEl) {
      spentEl.textContent = budgetSet ? formatIDR(b.spent) : "—";
    }
    if (remainingEl) {
      remainingEl.textContent = budgetSet ? formatIDR(b.remaining) : "—";
    }

    var over = budgetSet && b.balance < 0;

    var section = $("balance-summary");
    if (section) {
      if (!budgetSet) {
        section.classList.add("balance-summary--unset");
        section.classList.remove("over-budget");
      } else {
        section.classList.remove("balance-summary--unset");
        if (over) {
          section.classList.add("over-budget");
        } else {
          section.classList.remove("over-budget");
        }
      }
    }

    var warning = $("balance-over-warning");
    if (warning) {
      warning.hidden = !over;
      if (over) {
        warning.textContent =
          "Budget exceeded! You are " +
          formatIDR(Math.abs(b.balance)) +
          " over your budget.";
      }
    }
  }

  /**
   * Full re-render entry point. Budget/balance wiring lives here
   * now; later tasks (list, chart, monthly, theme) append their
   * render calls. Each later renderer is guarded so missing
   * (not-yet-implemented) functions never crash the app.
   */
  function renderAll() {
    renderTheme();
    renderBalance();
    renderForm();
    if (typeof renderTransactions === "function") {
      renderTransactions();
    }
    if (typeof renderChart === "function") {
      renderChart();
    }
    if (typeof renderMonthly === "function") {
      renderMonthly();
    }
    if (typeof renderCategories === "function") {
      renderCategories();
    }
  }

  /* ---------- Budget modal (onboarding + edit variants) ---------- */

  /** Sets the modal's copy for the given mode: "onboarding" | "edit". */
  function configureBudgetModal(mode) {
    var heading = $("onboarding-heading");
    var text = $("onboarding-text");
    var submit = $("budget-submit");
    if (mode === "edit") {
      if (heading) heading.textContent = "Edit Your Budget";
      if (text) {
        text.textContent =
          "Current budget: " +
          (AppState.budget === null ? "not set" : formatIDR(AppState.budget)) +
          ". Enter a new amount (IDR).";
      }
      if (submit) submit.textContent = "Save Budget";
    } else {
      if (heading) heading.textContent = "Set Your Starting Budget";
      if (text) {
        text.textContent =
          "Enter the amount of money you have available for this period (IDR).";
      }
      if (submit) submit.textContent = "Save Budget";
    }
  }

  var budgetModalMode = "onboarding";

  /**
   * Opens the budget modal.
   * mode "onboarding": gates the app (main content inert, no
   * cancel) until a valid budget is entered (Req 4.1).
   * mode "edit": opened from the header control; main stays
   * interactive and Escape closes it (Req 4.3).
   */
  function openBudgetModal(mode) {
    budgetModalMode = mode;
    configureBudgetModal(mode);

    var modal = $("onboarding-modal");
    var input = $("budget-amount");
    var errorEl = $("budget-amount-error");
    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
    if (input) {
      input.value =
        mode === "edit" && AppState.budget !== null ? String(AppState.budget) : "";
    }
    if (modal) {
      modal.hidden = false;
    }

    var main = document.querySelector(".app-main");
    if (main) {
      if (typeof main.inert === "boolean" || "inert" in main) {
        main.inert = true; // gate the main UI behind the dialog
      }
      main.setAttribute("aria-hidden", "true");
    }

    if (input) {
      input.focus();
    }
  }

  function closeBudgetModal() {
    var modal = $("onboarding-modal");
    if (modal) {
      modal.hidden = true;
    }
    var main = document.querySelector(".app-main");
    if (main) {
      if ("inert" in main) {
        main.inert = false;
      }
      main.removeAttribute("aria-hidden");
    }
  }

  /**
   * Handles the budget form submit. Validation via validateBudget;
   * invalid input keeps the previous budget and shows an inline
   * error (Req 4.4). Valid input persists via Store.setBudget,
   * re-renders the balance, and closes the modal (Req 4.2, 4.3).
   */
  function handleBudgetSubmit(event) {
    event.preventDefault();
    var input = $("budget-amount");
    var errorEl = $("budget-amount-error");
    var raw = input ? input.value : "";

    var result = validateBudget(raw);
    if (!result.ok) {
      if (errorEl) {
        errorEl.textContent = result.errors.join(" ");
        errorEl.hidden = false;
      }
      if (input) {
        input.focus();
      }
      // Keep the modal open and the previous budget untouched.
      return;
    }

    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }

    var saved = Store.setBudget(parseAmount(raw));
    if (!saved) {
      // Defensive: validateBudget passed but setBudget refused.
      if (errorEl) {
        errorEl.textContent = "Budget must be greater than zero.";
        errorEl.hidden = false;
      }
      return;
    }

    closeBudgetModal();
    renderAll();
    showMessage("Budget set to " + formatIDR(AppState.budget) + ".", "success");
  }

  /** Wires DOM events for the budget modal and edit control. */
  function initBudgetUI() {
    var form = $("budget-form");
    if (form) {
      form.addEventListener("submit", handleBudgetSubmit);
    }
    // Match the expense form: group digits while typing.
    attachAmountFormatter($("budget-amount"));

    var editBtn = $("edit-budget");
    if (editBtn) {
      editBtn.addEventListener("click", function () {
        openBudgetModal("edit");
      });
    }

    // Escape closes the modal only in edit mode; onboarding must
    // be completed before the app is usable (Req 4.1).
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      var modal = $("onboarding-modal");
      if (!modal || modal.hidden) return;
      if (budgetModalMode === "edit") {
        closeBudgetModal();
      }
    });

    // Clicking the overlay backdrop in edit mode closes it.
    var modal = $("onboarding-modal");
    if (modal) {
      modal.addEventListener("click", function (event) {
        if (event.target === modal && budgetModalMode === "edit") {
          closeBudgetModal();
        }
      });
    }
  }

  /* ============================================================
     EXPENSE INPUT FORM (Task 5.1)
     Depends on: Store (2.1), validateTransaction (3.1),
     renderBalance / renderAll (4.1).
     Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6
     ============================================================ */

  /** Shows/clears one inline field-error slot. */
  function setFieldError(errorId, message) {
    var el = $(errorId);
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.hidden = true;
    }
  }

  function clearFormErrors() {
    setFieldError("expense-name-error", "");
    setFieldError("expense-amount-error", "");
    setFieldError("expense-category-error", "");
  }

  /** Maps a validateTransaction error to its field's error slot. */
  function showFormErrors(errors) {
    var nameMsg = [];
    var amountMsg = [];
    var categoryMsg = [];
    (errors || []).forEach(function (msg) {
      if (/item name/i.test(msg)) {
        nameMsg.push(msg);
      } else if (/amount/i.test(msg)) {
        amountMsg.push(msg);
      } else if (/categor/i.test(msg)) {
        categoryMsg.push(msg);
      }
    });
    setFieldError("expense-name-error", nameMsg.join(" "));
    setFieldError("expense-amount-error", amountMsg.join(" "));
    setFieldError("expense-category-error", categoryMsg.join(" "));
  }

  /**
   * Populates the Category select from builtin + custom categories
   * (Req 1.6), preserving the current selection across re-renders.
   * Called on load and whenever categories change (renderAll).
   */
  function renderForm() {
    var select = $("expense-category");
    if (!select) return;

    var categories = Store.getCategories();
    var previous = select.value; // may be "" on first render

    select.innerHTML = "";
    categories.forEach(function (cat) {
      var option = document.createElement("option");
      option.value = cat.id;
      option.textContent = cat.name;
      select.appendChild(option);
    });

    // Restore selection if still valid; otherwise default to the
    // first category (the builtins are always present).
    var stillExists = categories.some(function (cat) {
      return cat.id === previous;
    });
    select.value = stillExists ? previous : (categories[0] ? categories[0].id : "");
  }

  /**
   * Submit handler for #expense-form.
   * - Validates with validateTransaction (Req 1.3, 1.4): missing
   *   or invalid fields get inline messages; nothing is added.
   * - On valid input, adds via Store.addTransaction with the
   *   current date (Req 1.2), re-renders everything, resets Item
   *   Name and Amount while keeping the selected Category
   *   (Req 1.5), and shows a success message.
   */
  function handleExpenseSubmit(event) {
    event.preventDefault();

    var nameInput = $("expense-name");
    var amountInput = $("expense-amount");
    var categorySelect = $("expense-category");

    var candidate = {
      name: nameInput ? nameInput.value : "",
      amount: amountInput ? amountInput.value : "",
      categoryId: categorySelect ? categorySelect.value : ""
    };

    var result = validateTransaction(candidate, Store.getCategories());
    if (!result.ok) {
      clearFormErrors();
      showFormErrors(result.errors);
      // Focus the first offending field for quick correction.
      if (/item name/i.test(result.errors.join(" ")) && nameInput) {
        nameInput.focus();
      } else if (amountInput) {
        amountInput.focus();
      }
      showMessage("Please fix the highlighted fields.", "error");
      return;
    }

    clearFormErrors();
    Store.addTransaction({
      name: candidate.name,
      amount: parseAmount(candidate.amount),
      categoryId: candidate.categoryId
    });

    renderAll();

    // Reset Item Name and Amount, keep the selected Category (Req 1.5).
    if (nameInput) nameInput.value = "";
    if (amountInput) amountInput.value = "";
    if (nameInput) nameInput.focus();

    showMessage("Expense added successfully.", "success");
  }

  /** Wires the expense form submit event. */
  function initExpenseForm() {
    var form = $("expense-form");
    if (form) {
      form.addEventListener("submit", handleExpenseSubmit);
    }
    // Clear a field's inline error as soon as the user edits it.
    ["expense-name", "expense-amount", "expense-category"].forEach(
      function (inputId) {
        var input = $(inputId);
        if (input) {
          input.addEventListener("input", function () {
            setFieldError(inputId + "-error", "");
          });
        }
      }
    );
    // Show thousand separators while typing (10.000, not 10000).
    attachAmountFormatter($("expense-amount"));
  }

  /* ============================================================
     TRANSACTION LIST (Task 6.1)
     Depends on: Store (2.1), formatIDR (3.2), renderAll.
     Requirements: 2.1, 2.2, 2.3, 2.4
     ============================================================ */

  /** Neo-brutalism accent classes, cycled by category position. */
  var CATEGORY_ACCENTS = [
    "yellow", "cyan", "pink", "lime"
  ];

  /** Accent class for a categoryId, stable across renders. */
  function categoryAccent(categoryId) {
    var categories = Store.getCategories();
    var idx = -1;
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === categoryId) {
        idx = i;
        break;
      }
    }
    var accent = idx >= 0
      ? CATEGORY_ACCENTS[idx % CATEGORY_ACCENTS.length]
      : null;
    return accent ? " cat-badge--" + accent : "";
  }

  /** Display name for a categoryId (falls back to the raw id). */
  function categoryLabel(categoryId) {
    var categories = Store.getCategories();
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === categoryId) {
        return categories[i].name;
      }
    }
    return categoryId || "Unknown";
  }

  /**
   * Builds one transaction row <li>. The delete button carries
   * the transaction id in data-id (Req 2.2, 2.3).
   */
  function buildTransactionRow(tx, index) {
    var li = document.createElement("li");
    li.className = "transaction-item";
    li.setAttribute("data-tx-id", tx.id);

    var main = document.createElement("div");
    main.className = "transaction-item__main";

    var nameEl = document.createElement("span");
    nameEl.className = "transaction-item__name";
    nameEl.textContent = tx.name;
    main.appendChild(nameEl);

    var badge = document.createElement("span");
    badge.className = "cat-badge" + categoryAccent(tx.categoryId);
    badge.textContent = categoryLabel(tx.categoryId);
    main.appendChild(badge);

    var meta = document.createElement("div");
    meta.className = "transaction-item__meta";

    var amountEl = document.createElement("span");
    amountEl.className = "transaction-item__amount";
    amountEl.textContent = formatIDR(tx.amount);
    meta.appendChild(amountEl);

    var dateEl = document.createElement("span");
    dateEl.className = "transaction-item__date";
    dateEl.textContent = tx.date;
    meta.appendChild(dateEl);

    var del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn--danger transaction-item__delete";
    del.setAttribute("data-action", "delete");
    del.setAttribute("data-id", tx.id);
    del.setAttribute("aria-label", "Delete " + tx.name);
    del.textContent = "Delete";
    meta.appendChild(del);

    li.appendChild(main);
    li.appendChild(meta);
    return li;
  }

  /**
   * Renders #transaction-list from AppState, newest first
   * (Req 2.4). Sort key: date descending, then insertion
   * order descending (transactions are stored oldest first).
   * Shows #transaction-list-empty when there are none (Req 2.1).
   */
  function renderTransactions() {
    var list = $("transaction-list");
    var empty = $("transaction-list-empty");
    if (!list) return;

    var rows = AppState.transactions
      .map(function (tx, index) { return { tx: tx, index: index }; })
      .sort(function (a, b) {
        var dateDiff = String(b.tx.date).localeCompare(String(a.tx.date));
        if (dateDiff !== 0) return dateDiff;
        return b.index - a.index; // newer insertion first
      });

    list.innerHTML = "";
    rows.forEach(function (entry) {
      list.appendChild(buildTransactionRow(entry.tx, entry.index));
    });

    if (empty) {
      empty.hidden = rows.length !== 0;
    }
  }

  /**
   * Delete handler: removes the transaction from Store (and
   * localStorage) then re-renders everything (Req 2.2, 2.3).
   */
  function handleDeleteTransaction(id) {
    var removed = Store.deleteTransaction(id);
    if (removed) {
      renderAll();
      showMessage("Transaction deleted.", "success");
    }
  }

  /**
   * Wires the list. One delegated click listener handles every
   * delete button, including rows added by later re-renders.
   */
  function initTransactionList() {
    var list = $("transaction-list");
    if (!list) return;
    list.addEventListener("click", function (event) {
      var target = event.target;
      if (!(target instanceof HTMLElement)) return;
      var btn = target.closest
        ? target.closest('[data-action="delete"]')
        : null;
      if (btn && list.contains(btn)) {
        handleDeleteTransaction(btn.getAttribute("data-id"));
      }
    });
  }

  /* ============================================================
     PIE CHART (Task 8.1)
     Depends on: Store (2.1), groupByCategory (3.2), renderAll.
     Requirements: 5.1, 5.2, 5.3, 5.4
     - One Chart.js v4 pie instance, created once in initChart,
       then UPDATED in place (never recreated) by renderChart.
     - Neo-brutalism accents (yellow, cyan, pink, lime) as slice
       fills, black 2px slice borders, theme-aware ink/legend.
     - Empty state when there are no transactions (Req 5.4).
     - Offline/CDN failure: #chart-fallback-table takes over.
     ============================================================ */

  /** The four flat neo-brutalism accents, as slice colors. */
  var CHART_ACCENT_COLORS = ["#ffd93d", "#4dd8e6", "#ff6ec7", "#b8f23c"];

  /** The single chart instance (created once in initChart). */
  var pieChart = null;

  /** True when the Chart.js CDN script did not load. */
  var chartUnavailable = false;

  function isDarkTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  /** Theme-aware ink color for chart legend/labels. */
  function chartInk() {
    return isDarkTheme() ? "#f5f5f5" : "#111111";
  }

  /**
   * Accent color for a category, indexed by its position in the
   * full category list (builtin + custom) so colors stay stable
   * and consistent with the list badges (Req 5.3).
   */
  function categoryAccentColor(categoryId) {
    var categories = Store.getCategories();
    var idx = 0;
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === categoryId) {
        idx = i;
        break;
      }
    }
    return CHART_ACCENT_COLORS[idx % CHART_ACCENT_COLORS.length];
  }

  /**
   * Creates the single pie chart instance (once, at init).
   * When Chart.js failed to load (window.Chart undefined), the
   * chart region degrades to the fallback table and the rest
   * of the app keeps working.
   */
  function initChart() {
    var canvas = $("chart-canvas");
    if (!canvas) {
      return;
    }
    if (typeof global.Chart !== "function") {
      chartUnavailable = true;
      return;
    }
    pieChart = new global.Chart(canvas, {
      type: "pie",
      data: {
        labels: [],
        datasets: [
          {
            data: [],
            backgroundColor: [],
            borderColor: "#000000",  // black 2px slice borders
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              color: chartInk(),
              font: { weight: "700" },
              boxWidth: 16,
              padding: 12
            }
          }
        }
      }
    });

    // Theme switch: chart colors are re-applied by updating the
    // legend/label options and calling chart.update() (design:
    // Chart theming). The <html data-theme> attribute flips
    // before this fires, so chartInk() already sees the new theme.
    if (typeof MutationObserver === "function") {
      var observer = new MutationObserver(function () {
        if (pieChart) {
          pieChart.options.plugins.legend.labels.color = chartInk();
          pieChart.update();
        }
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"]
      });
    }
  }

  /**
   * Renders the #chart-fallback-table (offline degradation):
   * a plain per-category totals table built from
   * groupByCategory, with the total row appended.
   */
  function renderChartFallback(groups) {
    var table = $("chart-fallback-table");
    if (!table) {
      return;
    }
    var body = table.querySelector("tbody");
    if (!body) {
      return;
    }
    body.innerHTML = "";
    var grandTotal = 0;
    groups.forEach(function (group) {
      grandTotal += group.total;
      var tr = document.createElement("tr");
      var nameTd = document.createElement("th");
      nameTd.setAttribute("scope", "row");
      nameTd.textContent = group.label;
      var totalTd = document.createElement("td");
      totalTd.textContent = formatIDR(group.total);
      tr.appendChild(nameTd);
      tr.appendChild(totalTd);
      body.appendChild(tr);
    });
    var totalTr = document.createElement("tr");
    var totalTh = document.createElement("th");
    totalTh.setAttribute("scope", "row");
    totalTh.textContent = "Total";
    var totalTd = document.createElement("td");
    totalTd.textContent = formatIDR(grandTotal);
    totalTr.appendChild(totalTh);
    totalTr.appendChild(totalTd);
    body.appendChild(totalTr);
    table.hidden = false;
  }

  /**
   * Updates the pie chart in place from AppState (Req 5.1, 5.2,
   * 5.3, 5.4). Called from renderAll on every add/delete, so
   * the chart always reflects current state. The instance is
   * updated (labels/data/colors + chart.update()), never
   * recreated.
   */
  function renderChart() {
    var canvas = $("chart-canvas");
    var empty = $("chart-empty");
    var fallback = $("chart-fallback-table");

    var groups = groupByCategory(AppState.transactions, Store.getCategories());
    var hasData = AppState.transactions.length > 0;

    // Hide the fallback table unless it is the active view.
    if (fallback) {
      fallback.hidden = true;
    }

    // CDN failure: degrade to the plain totals table.
    if (chartUnavailable || !pieChart) {
      if (canvas) {
        canvas.hidden = hasData; // canvas is useless without Chart.js
      }
      if (empty) {
        empty.hidden = hasData; // no data -> empty-state message (Req 5.4)
      }
      if (fallback) {
        fallback.hidden = !hasData; // data but no chart -> table
        if (hasData) {
          renderChartFallback(groups);
        }
      }
      return;
    }

    if (!hasData) {
      // Empty state: hide the canvas, show the message (Req 5.4),
      // and clear the chart data in place.
      if (canvas) {
        canvas.hidden = true;
      }
      if (empty) {
        empty.hidden = false;
      }
      pieChart.data.labels = [];
      pieChart.data.datasets[0].data = [];
      pieChart.data.datasets[0].backgroundColor = [];
      pieChart.update();
      return;
    }

    if (canvas) {
      canvas.hidden = false;
    }
    if (empty) {
      empty.hidden = true;
    }

    // Update the existing instance: labels, values, and accent
    // colors keyed by category position (Req 5.2, 5.3).
    pieChart.data.labels = groups.map(function (g) { return g.label; });
    pieChart.data.datasets[0].data = groups.map(function (g) { return g.total; });
    pieChart.data.datasets[0].backgroundColor = groups.map(function (g) {
      return categoryAccentColor(g.id);
    });
    pieChart.options.plugins.legend.labels.color = chartInk();
    pieChart.update();
  }

  /* ============================================================
     CUSTOM CATEGORY MANAGEMENT (Task 9.1)
     Depends on: Store (2.1), validateCategoryName /
     isCategoryUsed (3.1), renderAll (keeps form select, chart,
     and list in sync), categoryAccent badges (6.1 module).
     Requirements: 7.1, 7.2, 7.3, 7.4
     ============================================================ */

  /**
   * Renders #category-list from builtin + custom categories.
   * Builtins are marked undeletable; customs get a delete
   * button carrying the category id in data-id (Req 7.4).
   */
  function renderCategories() {
    var list = $("category-list");
    if (!list) return;

    var categories = Store.getCategories();
    list.innerHTML = "";

    categories.forEach(function (cat, index) {
      var li = document.createElement("li");
      li.className = "category-item" + (cat.builtin ? " category-item--builtin" : "");
      li.setAttribute("data-cat-id", cat.id);

      var badge = document.createElement("span");
      badge.className = "cat-badge" + categoryAccent(cat.id);
      badge.textContent = cat.name;
      li.appendChild(badge);

      var tag = document.createElement("span");
      tag.className = "category-item__tag";
      if (cat.builtin) {
        tag.textContent = "Default";
        li.appendChild(tag);
      } else {
        var used = isCategoryUsed(AppState.transactions, cat.id);
        var tagText = used ? "Used by transactions" : "Custom";
        tag.textContent = tagText;
        li.appendChild(tag);

        var del = document.createElement("button");
        del.type = "button";
        del.className = "btn category-item__delete";
        del.setAttribute("data-action", "delete-category");
        del.setAttribute("data-id", cat.id);
        del.setAttribute("aria-label", "Delete category " + cat.name);
        del.textContent = "Delete";
        li.appendChild(del);
      }

      list.appendChild(li);
    });
  }

  /**
   * Submit handler for #category-form.
   * - Validates with validateCategoryName (Req 7.3): empty or
   *   duplicate (case-insensitive, builtin or custom) names are
   *   rejected with an inline message; nothing is added.
   * - On valid input, Store.addCategory persists it (Req 7.1),
   *   then renderAll refreshes the form's Category select and
   *   the chart (Req 7.2), plus this list.
   */
  function handleCategorySubmit(event) {
    event.preventDefault();

    var input = $("new-category-name");
    var errorEl = $("new-category-error");
    var raw = input ? input.value : "";

    var result = validateCategoryName(raw, Store.getCategories());
    if (!result.ok) {
      if (errorEl) {
        errorEl.textContent = result.errors.join(" ");
        errorEl.hidden = false;
      }
      if (input) {
        input.focus();
      }
      showMessage("Category not added. " + result.errors.join(" "), "error");
      return;
    }

    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }

    var category = Store.addCategory(raw);
    if (!category) {
      // Defensive: validateCategoryName passed but Store refused
      // (e.g. the name slugs to an id that already exists).
      if (errorEl) {
        errorEl.textContent = 'Category "' + raw.trim() + '" already exists.';
        errorEl.hidden = false;
      }
      showMessage("Category not added: name conflicts with an existing category.", "error");
      return;
    }

    renderAll();
    if (input) {
      input.value = "";
      input.focus();
    }
    showMessage('Category "' + category.name + '" added.', "success");
  }

  /**
   * Delete handler for a custom category.
   * - Builtin categories are undeletable (no button is rendered,
   *   but a guard keeps the rule airtight).
   * - A custom category used by any transaction is blocked with
   *   an explanatory message (Req 7.4).
   * - Otherwise Store.deleteCategory, then renderAll refreshes
   *   the form select, chart, and list.
   */
  function handleDeleteCategory(id) {
    var categories = Store.getCategories();
    var target = null;
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === id) {
        target = categories[i];
        break;
      }
    }
    if (!target) return;

    if (target.builtin) {
      showMessage(
        '"' + target.name + '" is a default category and cannot be deleted.',
        "error"
      );
      return;
    }

    if (isCategoryUsed(AppState.transactions, id)) {
      showMessage(
        'Cannot delete "' + target.name + '": it is used by existing ' +
        "transactions. Delete or reassign those transactions first.",
        "error"
      );
      return;
    }

    var removed = Store.deleteCategory(id);
    if (removed) {
      renderAll();
      showMessage('Category "' + target.name + '" deleted.', "success");
    }
  }

  /**
   * Wires the category form and list. One delegated click
   * listener handles every delete button, including rows
   * added by later re-renders.
   */
  function initCategoryManager() {
    var form = $("category-form");
    if (form) {
      form.addEventListener("submit", handleCategorySubmit);
    }

    var input = $("new-category-name");
    if (input) {
      input.addEventListener("input", function () {
        setFieldError("new-category-error", "");
      });
    }

    var list = $("category-list");
    if (list) {
      list.addEventListener("click", function (event) {
        var target = event.target;
        if (!(target instanceof HTMLElement)) return;
        var btn = target.closest
          ? target.closest('[data-action="delete-category"]')
          : null;
        if (btn && list.contains(btn)) {
          handleDeleteCategory(btn.getAttribute("data-id"));
        }
      });
    }
  }

  /* ============================================================
     MONTHLY SUMMARY (Task 10.1)
     Depends on: Store (2.1), monthlySummary / shiftMonth /
     currentMonth / formatIDR (3.2), categoryAccent /
     categoryLabel (6.1), renderAll guard.
     Requirements: 8.1, 8.2, 8.3
     - Selected month is in-memory only (module variable),
       defaulting to the current local month.
     - Prev/next navigation via shiftMonth with year rollover;
       renderMonthly re-renders on navigation and via
       renderAll (so add/delete updates the totals too).
     - Empty state when the selected month has no transactions.
     ============================================================ */

  /** Selected "YYYY-MM" (in-memory only, not persisted). */
  var selectedMonth = currentMonth();

  /** Month label like "Desember 2026"; manual fallback map. */
  var MONTH_NAMES_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  function formatMonthLabel(yearMonth) {
    var match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth));
    if (!match) return String(yearMonth);
    var year = parseInt(match[1], 10);
    var month = parseInt(match[2], 10);
    try {
      return new Intl.DateTimeFormat("id-ID", {
        month: "long",
        year: "numeric"
      }).format(new Date(year, month - 1, 1));
    } catch (err) {
      return MONTH_NAMES_ID[month - 1] + " " + year;
    }
  }

  /**
   * Renders the #monthly-summary region for selectedMonth.
   * - Month label, e.g. "Desember 2026" (Req 8.1).
   * - Total spent for the selected month (Req 8.1).
   * - Per-category totals with accent category badges (Req 8.1).
   * - Empty-state message when the month has no transactions
   *   (Req 8.3).
   * Called from renderAll on every state change, and directly
   * on month navigation (Req 8.2).
   */
  function renderMonthly() {
    var label = $("current-month-label");
    var totalEl = $("monthly-total");
    var list = $("monthly-per-category");
    var emptyEl = $("monthly-empty");
    if (!label && !totalEl && !list) return;

    var summary = monthlySummary(
      AppState.transactions,
      selectedMonth,
      Store.getCategories()
    );

    if (label) {
      label.textContent = formatMonthLabel(selectedMonth);
    }

    var totalText =
      "Total spent (" + formatMonthLabel(selectedMonth) + "): " +
      (summary.isEmpty ? "—" : formatIDR(summary.total));
    if (totalEl) {
      totalEl.textContent = totalText;
    }

    if (list) {
      list.innerHTML = "";
      if (!summary.isEmpty) {
        summary.perCategory.forEach(function (group) {
          var li = document.createElement("li");
          li.className = "monthly-summary__item";

          var badge = document.createElement("span");
          badge.className = "cat-badge" + categoryAccent(group.id);
          badge.textContent = categoryLabel(group.id);
          li.appendChild(badge);

          var amount = document.createElement("span");
          amount.className = "monthly-summary__amount";
          amount.textContent =
            formatIDR(group.total) + " (" + group.count + " tx)";
          li.appendChild(amount);

          list.appendChild(li);
        });
      }
    }

    if (emptyEl) {
      emptyEl.textContent =
        "No transactions for " + formatMonthLabel(selectedMonth) + ".";
      emptyEl.hidden = !summary.isEmpty;
    }
  }

  /** Month navigation: shift selectedMonth and re-render (Req 8.2). */
  function navigateMonth(delta) {
    selectedMonth = shiftMonth(selectedMonth, delta);
    renderMonthly();
  }

  /** Wires the prev/next month controls. */
  function initMonthlySummary() {
    var prev = $("prev-month");
    var next = $("next-month");
    if (prev) {
      prev.addEventListener("click", function () {
        navigateMonth(-1);
      });
    }
    if (next) {
      next.addEventListener("click", function () {
        navigateMonth(1);
      });
    }
  }

  /* ============================================================
     THEME VIEW & TOGGLE (Task 11.1)
     Depends on: Store.setTheme (2.1), the chart's data-theme
     MutationObserver (8.1) re-themes the pie chart.
     Requirements: 9.1, 9.2, 9.3
     - <html data-theme> attribute switching, applied
       immediately without reload (Req 9.2).
     - Persisted via Store.setTheme so the next open restores
       it (Req 9.3); the persisted-or-system theme was already
       applied at script load (applyEarlyTheme above) before
       the first render.
     - The toggle's label, title, and aria-pressed always
       reflect the current theme (Req 9.1).
     ============================================================ */

  /** Applies a theme to <html> and syncs the toggle UI. */
  function applyTheme(theme) {
    var next = theme === "dark" ? "dark" : "light";
    AppState.theme = next;
    document.documentElement.setAttribute("data-theme", next);
    syncThemeToggle();
  }

  /** Syncs the toggle button's label, title, and aria-pressed
      to the current AppState.theme. */
  function syncThemeToggle() {
    var btn = $("theme-toggle");
    var label = $("theme-toggle-label");
    var dark = AppState.theme === "dark";

    if (btn) {
      // aria-pressed reflects the ACTIVE theme (dark = pressed)
      btn.setAttribute("aria-pressed", dark ? "true" : "false");
      btn.setAttribute("aria-label",
        dark ? "Switch to light mode" : "Switch to dark mode");
      btn.title = dark ? "Switch to light mode" : "Switch to dark mode";
    }
    if (label) {
      // The label names the theme you would switch TO
      label.textContent = dark ? "Light mode" : "Dark mode";
    }
  }

  /** View renderer (design: renderTheme -> <html data-theme>). */
  function renderTheme() {
    applyTheme(AppState.theme);
  }

  /**
   * Toggle handler: flips light <-> dark, persists through
   * Store.setTheme (Req 9.3), and applies the new theme
   * immediately by flipping the <html data-theme> attribute —
   * no page reload (Req 9.2). The CSS custom properties
   * restyle everything; the chart's MutationObserver re-themes
   * the pie chart in the same frame.
   */
  function handleThemeToggle() {
    var next = AppState.theme === "dark" ? "light" : "dark";
    Store.setTheme(next);  // persist (Req 9.3)
    applyTheme(next);      // immediate, no reload (Req 9.2)
    showMessage(
      next === "dark" ? "Dark mode enabled." : "Light mode enabled.",
      "info"
    );
  }

  /** Wires the header toggle button (Req 9.1). */
  function initThemeUI() {
    var btn = $("theme-toggle");
    if (btn) {
      btn.addEventListener("click", handleThemeToggle);
    }
  }

  /* ============================================================
     Entry point
     ============================================================ */

  function init() {
    Store.load();
    renderTheme();  // apply persisted theme before first render
    initChart();   // create the single pie instance before first render
    renderAll();
    initBudgetUI();
    initExpenseForm();
    initTransactionList();
    initCategoryManager();
    initMonthlySummary();
    initThemeUI();

    // First use: no persisted budget -> gate the app behind the
    // onboarding modal until a valid budget is entered (Req 4.1).
    if (AppState.budget === null) {
      openBudgetModal("onboarding");
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", init);
  }

  /* ============================================================
     Namespace exposure for dev-only smoke checks (Tasks 2.2,
     3.3) and console debugging. Guarded so the file also loads
     under Node (smoke checks) where `window` is undefined.
     ============================================================ */

  global.EBV = global.EBV || {};
  global.EBV.Store = Store;
  global.EBV.AppState = AppState;
  global.EBV.BUILTIN_CATEGORIES = BUILTIN_CATEGORIES;
  global.EBV.STORAGE_KEY = STORAGE_KEY;
  global.EBV.slugify = slugify;
  global.EBV.computeBalance = computeBalance;
  global.EBV.groupByCategory = groupByCategory;
  global.EBV.monthlySummary = monthlySummary;
  global.EBV.shiftMonth = shiftMonth;
  global.EBV.currentMonth = currentMonth;
  global.EBV.formatIDR = formatIDR;
  global.EBV.parseAmount = parseAmount;
  global.EBV.formatAmountInput = formatAmountInput;
  global.EBV.validateTransaction = validateTransaction;
  global.EBV.validateBudget = validateBudget;
  global.EBV.validateCategoryName = validateCategoryName;
  global.EBV.isCategoryUsed = isCategoryUsed;

})(typeof window !== "undefined" ? window : globalThis);

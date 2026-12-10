# Design Document

## Introduction

This design translates the requirements for the Expense & Budget Visualizer into a concrete client-side architecture. The app is a static site: one `index.html` at the repository root, one stylesheet at `css/style.css`, and one script at `js/app.js`, written in vanilla JavaScript. Chart.js is loaded via CDN. All data lives in `localStorage`.

## Overview

The app is organized as a layered single-page application:

- **State layer**: an in-memory `AppState` object (budget, transactions, custom categories, theme) that is the single source of truth. Every mutation goes through `loadState`/`persistState` so `localStorage` and memory never diverge.
- **Logic layer**: pure functions (validation, balance computation, monthly aggregation) with no DOM access, so they are independently testable.
- **View layer**: `render` functions that re-render sections of the DOM from `AppState`. A simple `renderAll()` call after every state change keeps the UI consistent.
- **Chart layer**: a Chart.js pie chart instance that is updated (not recreated) from aggregated state.

Rationale: with no framework, the classic "single state object + render functions" pattern is the simplest way to avoid DOM/state drift bugs and keep the code readable for review.

## Architecture

```mermaid
flowchart LR
    UI[DOM events: form submit, delete, category add, theme toggle, month nav] --> Handlers[Event handlers]
    Handlers --> Logic[Pure functions: validate, computeBalance, groupByCategory, monthlySummary]
    Handlers --> Store[Store: loadState, persistState, mutations]
    Store <--> LS[(localStorage)]
    Store --> Views[Render functions]
    Logic --> Views
    Views --> DOM[DOM sections]
    Views --> Chart[Chart.js pie update]
    Chart <--> CDN[Chart.js CDN]
```

**Rendering model**: the app does not use a virtual DOM. Each UI region (balance summary, transaction list, category selects, chart, monthly summary) has a render function; `renderAll()` invokes them all. Mutations are cheap and the dataset is small, so full regional re-render is fast enough (well under a frame) and removes a whole class of partial-update bugs.

**Theme model**: themes are implemented with CSS custom properties on `:root` and a `data-theme="dark"` attribute on `<html>`. Both themes follow the neo-brutalism visual language (see the Visual Design Language section): light mode is off-white with near-black ink, dark mode flips background/surface/ink while keeping the same flat saturated accents, hard borders, and offset shadows. Toggling flips the attribute; no reload. Chart colors are re-applied on theme change by updating Chart.js options and calling `chart.update()`.

**First-use flow**: on `DOMContentLoaded`, `store.load()` reads `localStorage`. If no budget is persisted, an onboarding modal (not `prompt()`) asks for the starting budget; the main UI is disabled behind it until a valid budget is entered. This satisfies Requirement 4.1 without blocking-the-page browser dialogs.

## Components and Interfaces

All code lives in `js/app.js`, organized into modules-by-comment (IIFE or plain top-level functions with `defer` on the script tag). No ES modules, keeping GitHub Pages serving trivial.

### Store

```js
const Store = {
  load() -> AppState,        // reads localStorage, falls back to defaults
  persist(state),            // writes whole state (single key, JSON)
  addTransaction(tx), deleteTransaction(id),
  setBudget(amount),
  addCategory(name), deleteCategory(name),
  setTheme(theme)
}
```

- `persist` serializes the whole state under one key, `ebv.state.v1`. Single-key writes are atomic with respect to app logic and simplify migration later.

### Pure logic (no DOM)

```js
validateTransaction({name, amount, categoryId}) -> {ok, errors}
validateBudget(value) -> {ok, errors}
validateCategoryName(name, existing) -> {ok, errors}
computeBalance(budget, transactions) -> {balance, spent, remaining}
groupByCategory(transactions) -> [{label, total, count}]
monthlySummary(transactions, yearMonth) -> {total, perCategory, isEmpty}
isCategoryUsed(transactions, categoryId) -> bool
formatIDR(value) -> string      // "Rp 1.250.000"
```

- These are pure: same input, same output, no side effects. They form the testable core.
- `formatIDR` uses `Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR'})` with a fallback to manual `toLocaleString` formatting.

### Views

| View | DOM region | Responsibility |
|---|---|---|
| `renderBudgetSetup` | `#onboarding-modal` | First-use budget prompt, budget edit |
| `renderBalance` | `#balance-summary` | Balance, spent, remaining, over-budget warning (Req 3.5) |
| `renderForm` | `#expense-form` | Item, amount, category select (defaults + customs), validation messages |
| `renderTransactions` | `#transaction-list` | Scrollable list, newest first, delete buttons |
| `renderChart` | `#chart-canvas` + empty state | Pie chart via Chart.js |
| `renderCategories` | `#category-manager` | Add/delete custom categories |
| `renderMonthly` | `#monthly-summary` | Month navigation, totals per category, empty-state |
| `renderTheme` | `<html data-theme>` | Applies persisted theme |

### Chart integration

- Chart.js v4 via CDN (`https://cdn.jsdelivr.net/npm/chart.js`), pinned major version.
- One `pie` chart instance, created once, then updated via `chart.data.labels/datasets` + `chart.update()` on every state change (Req 5.2).
- **Category colors**: the neo-brutalism accent palette (yellow, cyan, pink, lime) indexed by category position; border/legend text color switches with theme (dark mode uses bright ink). Flat saturated slices with black 2px slice borders.
- Empty state: when `transactions.length === 0`, hide the canvas and show a styled empty-state element (Req 5.4).

## Data Models

### AppState (in memory / serialized)

```js
AppState = {
  budget: Number,                 // positive, IDR
  transactions: Transaction[],     // newest last internally, sorted at render
  customCategories: Category[],    // user-added only
  theme: "light" | "dark"
}

Transaction = {
  id: String,        // crypto.randomUUID() with fallback
  name: String,      // non-empty
  amount: Number,    // > 0, IDR
  categoryId: String, // "food" | "transport" | "fun" | custom id
  date: String       // ISO date "YYYY-MM-DD", set at creation
}

Category = {
  id: String,        // slug of name, uniqueness enforced
  name: String,      // trimmed, non-empty, case-insensitive unique
  builtin: Boolean   // true for the three defaults (undeletable)
}
```

### LocalStorage schema

Single key `ebv.state.v1`, value is JSON of `AppState`:

```json
{
  "budget": 1000000,
  "transactions": [
    {"id":"a1b2","name":"Nasi goreng","amount":25000,"categoryId":"food","date":"2026-12-08"}
  ],
  "customCategories": [{"id":"coffee","name":"Coffee","builtin":false}],
  "theme": "dark"
}
```

- Defaults applied when the key is absent: budget `null` (triggers onboarding), categories Food/Transport/Fun (derived, not stored), theme resolved from `prefers-color-scheme` on first visit.
- Corrupt JSON: `load()` catches parse errors and falls back to defaults rather than crashing (Req: app must keep working).

## Error Handling


| Situation | Behavior |
|---|---|
| Empty/invalid form fields (Req 1.3, 1.4) | Inline validation messages under fields; no transaction added |
| Invalid budget (Req 4.4) | Message in budget modal; previous budget kept |
| Duplicate/empty category (Req 7.3) | Message in category manager; category not added |
| Deleting a used category (Req 7.4) | Explanatory message; deletion blocked |
| Deleting a builtin category | Blocked with message (builtin flag) |
| Negative balance (Req 3.5) | Balance summary gets `.over-budget` class (red styling + warning icon) |
| Corrupt localStorage | Reset to defaults with data-loss notice |
| Missing CDN (offline) | Chart region degrades to a category table fallback; rest of app works |
| Month with no transactions (Req 8.3) | Empty-state message in monthly summary |

All user-facing messages use one `showMessage(text, kind)` helper (inline, not `alert()`), which is also styled per theme.

## Testing Strategy

No automated test runner is allowed/available under the assignment constraints, so the strategy is:

1. **Pure-function smoke tests (dev-only)**: a `#dev-tests` hidden section or console function exercising `validateTransaction`, `computeBalance`, `groupByCategory`, `monthlySummary` with representative examples: empty name, zero amount, negative budget, duplicate category, empty month, over-budget balance.
2. **Manual browser checklist** executed in Chrome, Firefox, Edge, and Safari covering: first-use onboarding, add/validate/delete transactions, balance auto-update, chart update, category add/duplicate/used-delete, month navigation, theme toggle + persistence across reload, 320px viewport usability.
3. **Persistence checks**: reload, close/reopen browser, verify state intact; clear site data and verify onboarding reappears.
4. **Deployment check**: after GitHub Pages publish, run the manual checklist on the public URL (Req 12.2).

## Visual Design Language: Neo-Brutalism

The app's visual style is **neo-brutalism**: raw, high-contrast, flat, and tactile. This is encoded entirely in `css/style.css` via CSS custom properties and shared utility classes; it must not change DOM structure, class names, region layout, or the store/logic architecture.

### Tokens (CSS custom properties on `:root`)

```css
:root {
  /* surfaces */
  --nb-bg: #f5f0e8;            /* off-white paper background */
  --nb-surface: #ffffff;       /* card surface */
  --nb-ink: #111111;           /* near-black text and borders */

  /* saturated flat accents (no gradients) */
  --nb-yellow: #ffd93d;
  --nb-cyan:   #4dd8e6;
  --nb-pink:   #ff6ec7;
  --nb-lime:   #b8f23c;

  /* structural tokens */
  --nb-border-w: 3px;          /* 2–4px on all cards and controls */
  --nb-radius: 2px;            /* 0–4px; small or none */
  --nb-shadow: 4px 4px 0 #000;  /* hard offset, zero blur */
  --nb-shadow-pressed: 0 0 0 #000;

  /* semantic aliases */
  --accent-primary: var(--nb-yellow);
  --accent-secondary: var(--nb-cyan);
  --accent-tertiary: var(--nb-pink);
  --accent-quaternary: var(--nb-lime);
}

[data-theme="dark"] {
  --nb-bg: #141414;
  --nb-surface: #1f1f1f;
  --nb-ink: #f5f5f5;
  --nb-shadow: 4px 4px 0 #000;
  /* accents stay the same saturated flats (all four are light-value, so black text on accent chips remains readable); ink flips to bright */
}
```

Dark mode keeps the same hard borders and offset shadows (in near-black), the same flat accent hues, and bright text on the dark background. Only surface, background, and ink tokens flip.

### Component styling rules

- **Cards and regions** (`balance-summary`, `expense-form`, `transaction-list`, `chart` panel, `monthly-summary`, `category-manager`, modal): `background: var(--nb-surface); border: var(--nb-border-w) solid var(--nb-ink); border-radius: var(--nb-radius); box-shadow: var(--nb-shadow);`
- **Buttons**: high-contrast — flat accent background, 2–3px black border, hard offset shadow, bold uppercase label. Interaction is tactile: on `:hover` translate `-2px,-2px` with a `6px 6px 0` shadow; on `:active` translate `4px,4px` and the shadow collapses to `0 0 0 #000` so the button visually "presses down".
- **Inputs and selects**: white/dark surface, 2–3px black border, 0–2px radius, `box-shadow: inset 2px 2px 0 rgba(0,0,0,.08)` at most (no soft outer shadow); 2px focus offset outline in `--nb-ink`.
- **Focus visibility**: every interactive element gets `:focus-visible { outline: 3px solid var(--nb-ink); outline-offset: 2px; }`. This is mandatory for accessibility (Req 11.4).
- **Typography**: a single heavy sans-serif stack (e.g. `Archivo Black`/`Arial Black` for display headings, `Space Grotesk`/system sans for body). Big bold display sizes for section titles and the balance number; generous weight contrast; near-black text on off-white.
- **Category accent mapping**: the four category accents double as chart slice colors and category badges; badges are flat accent chips with black borders.
- **Over-budget state**: `.over-budget` keeps the structural tokens but swaps the balance card background to `var(--nb-pink)` (or a red variant) with black text and the warning icon — still flat, still hard-bordered.
- **Forbidden**: gradients, blurred/soft box-shadows, large border radii, pastels, translucency, drop shadows with color other than black.

### Chart theming

Chart.js slice colors come from the same four flat accents; in dark mode the palette is unchanged but legend/border colors switch to bright ink and the chart background stays transparent over the dark surface. Theme toggle updates chart options and calls `chart.update()` as before.

### Accessibility and mobile

- Contrast: near-black on off-white, and off-white on dark, both well above WCAG AA; accent chips use black text on yellow/cyan/lime/pink (all light-value enough for black text).
- Touch targets: buttons and controls remain ≥ 44×44px; borders add visual affordance without shrinking hit areas.
- At 320px the hard borders and shadows add ~8px per card edge — padding budgets in the mobile layout account for this (single-column, cards full-width with 12px page gutters).
- `prefers-reduced-motion`: the press-down hover/active translations are disabled under this media query.

## Design Decisions

- **Single localStorage key** over per-entity keys: simpler, atomic, one version string for future migration.
- **Re-render regions instead of granular updates**: dataset is small; correctness and simplicity beat micro-optimization.
- **Onboarding modal over `prompt()`**: `prompt` is blocking, unstyleable, and inconsistent across browsers; a modal satisfies "prompt the user" cleanly.
- **Category ids as slugs**: stable references in transactions even if display names change later.
- **Chart.js pinned via CDN**: satisfies the assignment's pie-chart requirement with zero build tooling.
- **CSS custom properties for theming**: one `data-theme` attribute switch restyles everything, including chart legend/border colors via a chart update, without reload.
- **Neo-brutalism as a token system**: the entire visual language (borders, hard shadows, accents, radii, press-down buttons, focus outlines) is expressed through the `--nb-*` custom properties and shared utility rules, so it applies uniformly to all regions and both themes without touching DOM structure or class names.
- **Dates stored as ISO `YYYY-MM-DD`**: locale-independent month grouping (`date.slice(0,7)`).

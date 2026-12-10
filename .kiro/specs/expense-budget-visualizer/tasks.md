# Implementation Plan: Expense & Budget Visualizer

## Overview

Build the static client-side app defined in requirements.md and design.md: `index.html` at the repo root, `css/style.css`, and `js/app.js` (vanilla JavaScript, Chart.js via CDN, localStorage persistence, IDR currency). Tasks progress from project scaffolding, through state/logic layers, to views, chart, monthly summary, theming, and finally a GitHub Pages deployment checkpoint.

## Tasks

- [x] 1. Scaffold project structure and HTML skeleton
  - Create `index.html` at repository root linking `css/style.css` and `js/app.js` (with `defer`), and loading Chart.js via CDN
  - Create semantic layout: header (title, theme toggle, edit-budget control), balance summary section, expense form, category manager, transaction list, chart section, monthly summary section, onboarding modal markup, and a message area
  - _Requirements: 1.1, 10.1, 11.3_

- [x] 2. Implement state store and persistence
  - [x] 2.1 Implement `AppState` and `Store` (load/persist with key `ebv.state.v1`, addTransaction, deleteTransaction, setBudget, addCategory, deleteCategory, setTheme)
    - Handle corrupt JSON by falling back to defaults; apply default categories (Food, Transport, Fun) and `prefers-color-scheme` theme on first load
    - _Requirements: 6.1, 6.2, 6.3, 7.1_

  - [x] 2.2 Write dev-only smoke checks for Store round-trip
    - Console function saving/loading state, verifying transactions, categories, budget, theme survive serialization
    - _Requirements: 6.1, 6.2_

- [x] 3. Implement pure logic functions
  - [x] 3.1 Implement validation functions (`validateTransaction`, `validateBudget`, `validateCategoryName`, `isCategoryUsed`)
    - Reject empty name, non-numeric/non-positive amount, non-positive budget, empty/duplicate category; duplicates case-insensitive
    - _Requirements: 1.3, 1.4, 4.4, 7.3, 7.4_

  - [x] 3.2 Implement computation functions (`computeBalance`, `groupByCategory`, `monthlySummary`, `formatIDR`)
    - Balance = budget − total spent; monthly grouping via ISO date prefix `YYYY-MM`; IDR formatting via `Intl.NumberFormat`
    - _Requirements: 3.1, 3.4, 5.1, 8.1_

  - [ ]* 3.3 Write dev-only smoke checks for pure functions
    - Example cases: empty/zero/negative amounts, over-budget balance, empty month, duplicate category, grouping counts
    - _Requirements: 1.3, 1.4, 3.5, 7.3, 8.3_

- [x] 4. Implement budget onboarding and editing
  - [x] 4.1 First-use budget modal and budget edit control
    - Show modal when no persisted budget; validate positive numeric; keep previous budget on invalid input; visible edit control updates budget and balance
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [x] 5. Implement expense input form
  - [x] 5.1 Form handling with validation and reset behavior
    - Populate category select from defaults + customs; add transaction with current date; inline validation messages; reset name/amount, keep category selection
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 6. Implement transaction list
  - [x] 6.1 Render scrollable list, newest first, with delete
    - Each row shows name, amount (IDR), category, date; delete removes from list and persisted data; list re-renders on change
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 7. Implement balance summary
  - [x] 7.1 Render balance, spent, remaining; auto-update on add/delete; over-budget styling
    - Negative balance triggers `.over-budget` visual state (flat pink/red accent card, black text, hard border, warning icon — no gradients)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 8. Implement pie chart
  - [x] 8.1 Create Chart.js pie instance and update logic
    - Aggregate via `groupByCategory`; distinct neo-brutalism accent (yellow, cyan, pink, lime) per category with black 2px slice borders; update (not recreate) on add/delete; empty-state message when no transactions; chart colors adapt to theme
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 9. Implement custom category management
  - [x] 9.1 Add/delete custom categories with validation
    - Add persists and refreshes form select and chart; reject empty/duplicate names; block deletion when used by transactions or when builtin; explanatory messages
    - _Requirements: 7.1, 7.2, 7.3, 7.4_

- [x] 10. Implement monthly summary view
  - [x] 10.1 Month navigation and per-category totals
    - Prev/next month controls; total spent and per-category totals for the selected month; empty-state message when the month has no transactions
    - _Requirements: 8.1, 8.2, 8.3_

- [x] 11. Implement dark/light theme
  - [x] 11.1 Theme toggle with CSS custom properties and persistence
    - `<html data-theme>` attribute switching; apply immediately without reload; persist and restore on open; theme-aware chart colors; both themes follow the neo-brutalism token set (light: off-white/near-black; dark: dark surfaces, same accents, hard borders/shadows)
    - _Requirements: 9.1, 9.2, 9.3_

- [x] 12. Responsive styling and polish
  - [x] 12.1 Complete `css/style.css` with neo-brutalism styling and mobile-first layout
    - Implement the `--nb-*` custom property token set for light and dark themes from design.md (off-white/near-black light theme; dark surfaces with same flat accents; hard 2–4px black borders, `4px 4px 0 #000` offset shadows, 0–4px radii, no gradients or soft shadows)
    - Style cards/regions, form controls, buttons, modal, category badges, and over-budget state per the Visual Design Language section; buttons press down on `:active` (translate + shadow collapse); visible `:focus-visible` outlines (3px black)
    - Heavy sans-serif display typography for titles and the balance number; category accents (yellow, cyan, pink, lime) double as badges and chart slices
    - Usable at 320px viewport and desktop; ≥44px touch targets; `prefers-reduced-motion` disables press animations
    - _Requirements: 10.1, 10.2, 11.4_

- [x] 13. Checkpoint - Cross-browser and persistence verification
  - Ensure all dev smoke checks pass, ask the user if questions arise.
  - Verify add/validate/delete flows, chart updates, category rules, month navigation, theme persistence across reload in Chrome, Firefox, Edge, and Safari
  - _Requirements: 11.2, 6.2_

- [x] 14. Deploy to GitHub Pages
  - [x] 14.1 Configure static deployment and verify published URL
    - Enable GitHub Pages on the repository root; verify the published site is fully functional with client-side data (no repo code changes beyond deployment settings/documentation)
    - _Requirements: 12.1, 12.2_

- [ ] 15. Final checkpoint - Full manual checklist on published URL
  - Ensure all tests pass, ask the user if questions arise.
  - Run the manual browser checklist from design.md Testing Strategy on the GitHub Pages URL
  - _Requirements: 12.2_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific acceptance criteria for traceability
- No property-based tests: the design omits Correctness Properties (UI/CRUD/localStorage app, no test framework permitted by assignment constraints)
- All application code lives in exactly three files: `index.html`, `css/style.css`, `js/app.js`

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.2"] },
    { "id": 2, "tasks": ["2.2", "3.3", "4.1"] },
    { "id": 3, "tasks": ["5.1"] },
    { "id": 4, "tasks": ["6.1", "7.1", "8.1", "9.1"] },
    { "id": 5, "tasks": ["10.1", "11.1", "12.1"] },
    { "id": 6, "tasks": ["13"] },
    { "id": 7, "tasks": ["14.1"] },
    { "id": 8, "tasks": ["15"] }
  ]
}
```

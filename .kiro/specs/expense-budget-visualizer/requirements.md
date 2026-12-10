# Requirements Document

## Introduction

This document specifies the requirements for the Expense & Budget Visualizer, a mobile-friendly, client-only web app that helps users track daily spending. The app is built with plain HTML, CSS, and vanilla JavaScript (no frameworks, no backend), stores all data in the browser's Local Storage, and is deployed as a static site via GitHub Pages.

The app lets a user set a budget, log expenses into categories, review a scrollable transaction history, see a total balance that updates automatically, and view a pie chart of spending distribution by category. It also includes three optional challenge features: custom categories, a monthly summary view, and a dark/light mode toggle.

## Glossary

- **App**: The Expense & Budget Visualizer web application running entirely in the browser.
- **Transaction**: A single recorded expense consisting of an item name, an amount, a category, and a date.
- **Category**: A label grouping expenses. Default categories are Food, Transport, and Fun. Users may create additional categories.
- **Budget**: The amount of money the user declares as available for the tracked period, in IDR (Indonesian Rupiah).
- **Total Balance**: The Budget minus the sum of all transaction amounts.
- **Local Storage**: The browser's `localStorage` API used to persist data client-side.
- **Monthly Summary**: A view aggregating transactions per calendar month (total spent and per-category totals).
- **Theme**: The visual color scheme of the App, either light mode or dark mode.

## Requirements

### Requirement 1: Input Form

**User Story:** As a user, I want to add an expense quickly, so that I can keep track of my spending without friction.

#### Acceptance Criteria

- 1.1 THE App SHALL display an input form containing fields for Item Name, Amount, and Category.
- 1.2 WHEN the user submits the form with all fields filled, THE App SHALL add a new transaction to the transaction list with the entered name, amount, category, and current date.
- 1.3 IF the user submits the form with any field empty, THEN THE App SHALL not add a transaction and SHALL show a validation message identifying the missing fields.
- 1.4 IF the user enters a non-numeric or non-positive value in the Amount field, THEN THE App SHALL reject the submission and show a validation message.
- 1.5 WHEN the user submits a valid transaction, THE App SHALL reset the Item Name and Amount fields while keeping the previously selected Category.
- 1.6 THE Category field SHALL offer the default categories Food, Transport, and Fun, plus any custom categories the user has created.

### Requirement 2: Transaction List

**User Story:** As a user, I want to see and manage all my recorded expenses, so that I can review and correct my spending history.

#### Acceptance Criteria

- 2.1 THE App SHALL display a scrollable list of all added transactions.
- 2.2 THE App SHALL show, for each transaction, its item name, amount, and category.
- 2.3 WHEN the user activates the delete control on a transaction, THE App SHALL remove that transaction from the list and from persisted data.
- 2.4 THE App SHALL sort transactions in the transaction list with the most recent first.

### Requirement 3: Total Balance

**User Story:** As a user, I want to see how much of my budget remains, so that I know my current financial position at a glance.

#### Acceptance Criteria

- 3.1 THE App SHALL display the total balance at the top of the page, computed as Budget minus the sum of all transaction amounts, formatted as IDR.
- 3.2 WHEN a transaction is added, THE App SHALL update the total balance automatically.
- 3.3 WHEN a transaction is deleted, THE App SHALL update the total balance automatically.
- 3.4 THE App SHALL also display the total amount spent and the remaining budget alongside the balance.
- 3.5 IF the total balance becomes negative, THEN THE App SHALL visually indicate that the budget is exceeded.

### Requirement 4: Budget Setup

**User Story:** As a user, I want to declare my budget amount, so that the balance reflects my actual available money.

#### Acceptance Criteria

- 4.1 WHEN the user opens the App for the first time (no persisted data), THE App SHALL prompt the user to enter a starting budget before use.
- 4.2 WHEN the user enters a valid positive budget amount, THE App SHALL store it and display the balance.
- 4.3 THE App SHALL let the user edit the budget at any time through a visible control.
- 4.4 IF the user enters a non-positive or non-numeric budget, THEN THE App SHALL show a validation message and keep the previous budget.

### Requirement 5: Visual Chart

**User Story:** As a user, I want a chart of my spending by category, so that I can see where my money goes.

#### Acceptance Criteria

- 5.1 THE App SHALL display a pie chart showing the spending distribution by category (using Chart.js or an equivalent simple chart library).
- 5.2 WHEN a transaction is added or deleted, THE App SHALL update the pie chart automatically.
- 5.3 THE App SHALL render categories with distinct colors in the pie chart.
- 5.4 IF no transactions exist, THEN THE App SHALL show an empty-state message in place of the chart data.

### Requirement 6: Data Persistence

**User Story:** As a user, I want my data to survive page reloads and browser restarts, so that I never lose my expense history.

#### Acceptance Criteria

- 6.1 THE App SHALL persist all transactions, custom categories, budget, and theme in Local Storage.
- 6.2 WHEN the App is reopened, THE App SHALL load and display the persisted data.
- 6.3 THE App SHALL NOT require any backend server; all data stays client-side.

### Requirement 7: Custom Categories

**User Story:** As a user, I want to create my own categories, so that I can organize expenses beyond the defaults.

#### Acceptance Criteria

- 7.1 WHEN the user submits a new category name, THE App SHALL add that category to the category list and persist it.
- 7.2 THE App SHALL make custom categories available in the input form's Category field and in the pie chart.
- 7.3 IF the user submits an empty category name or a duplicate of an existing category, THEN THE App SHALL show a validation message and not add the category.
- 7.4 WHEN a category is used by existing transactions, THE App SHALL still allow deleting the custom category only if no transactions use it; otherwise it SHALL show an explanatory message.

### Requirement 8: Monthly Summary

**User Story:** As a user, I want a per-month view of my spending, so that I can compare my expenses across months.

#### Acceptance Criteria

- 8.1 THE App SHALL provide a monthly summary view showing, for a selected month, the total spent and the total per category.
- 8.2 WHEN the user navigates between months, THE App SHALL update the summary to reflect the selected month's transactions.
- 8.3 IF the selected month has no transactions, THEN THE App SHALL display a message stating there are no transactions for that month.

### Requirement 9: Dark/Light Mode

**User Story:** As a user, I want to switch between light and dark themes, so that the App is comfortable to use in any lighting.

#### Acceptance Criteria

- 9.1 THE App SHALL provide a toggle to switch between light mode and dark mode.
- 9.2 WHEN the user toggles the theme, THE App SHALL apply the new theme immediately without a page reload.
- 9.3 THE App SHALL persist the selected theme in Local Storage and apply it on the next open.

### Requirement 10: Layout and Responsiveness

**User Story:** As a user on a phone, I want the App to fit my screen, so that I can use it comfortably on mobile.

#### Acceptance Criteria

- 10.1 THE App SHALL use a clean, minimal layout with readable typography and a clear visual hierarchy.
- 10.2 THE App SHALL render and remain fully usable on mobile-sized viewports (roughly 320px and wider) as well as desktop.

### Requirement 11: Compatibility and Structure

**User Story:** As a developer, I want the App built to the assignment's constraints, so that it passes the bootcamp review.

#### Acceptance Criteria

- 11.1 THE App SHALL be implemented with HTML, CSS, and vanilla JavaScript only, with no frameworks.
- 11.2 THE App SHALL work in modern versions of Chrome, Firefox, Edge, and Safari.
- 11.3 THE App SHALL place all styles in exactly one CSS file inside `css/` and all JavaScript in exactly one JavaScript file inside `js/`.
- 11.4 THE App SHALL load quickly and respond to interactions without noticeable lag.

### Requirement 12: Deployment

**User Story:** As a user, I want to access the App via a public URL, so that I can use it anywhere.

#### Acceptance Criteria

- 12.1 THE App SHALL be deployable as a static site on GitHub Pages from the project repository.
- 12.2 WHEN deployed, THE App SHALL be fully functional from the published GitHub Pages URL with all data stored client-side.

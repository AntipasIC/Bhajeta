# Bhajeta Product Requirements

This document is the working product and engineering reference for Bhajeta. Keep it aligned with implemented behavior and consult it before extending the app.

## Product

Bhajeta is an offline-first, minimal mobile budget tracker for groceries and other events. The name comes from the Shona word for budget. The MVP helps a person set the amount of money available, record purchases, and see the resulting balance.

## MVP behavior

### Budget and spending

- A new budget starts at **0**. The user enters their starting budget; do not assume or seed a default amount.
- The displayed total budget is clickable and opens an editor for the desired total. Saving replaces the total directly; users never need to calculate a difference to add funds.
- The budget editor offers an explicit reset-to-zero action. Resetting changes only the budget total; it does not delete purchases. Remaining balance may therefore become negative.
- The header displays the remaining amount and total budget. Total spent is shown at the bottom of the budget screen.
- Adding a budget amount increases the total budget. It is also possible to raise the budget after spending.
- Purchases are never blocked because the balance is zero or negative. A negative remaining balance is valid and must be displayed as over budget.
- Remaining amount is `budget - sum(unit cost × quantity)`, using integer minor currency units.
- Use green when more than 50% remains, ember when 5% through 50% remains, red below 5%, and a distinct red over-budget state when remaining is negative. At a zero budget, show a neutral prompt to set the budget rather than divide by zero.
- Deleting or changing an item immediately recalculates the total spent and remaining balance.

### Items

- The **Add item** action opens a keyboard-friendly form.
- The user can select a suggested item or type a custom name, enter its unit cost, and enter or adjust its quantity.
- Show the calculated line total (`unit cost × quantity`) in the form before saving.
- Saving adds the item to the current budget and immediately updates the budget summary.
- Each saved item shows its unit cost, quantity, and line total; users can increase/decrease quantity or delete the item.
- Keep previously used item names and unit prices in local history, filtered by currency, so users can add an item again without retyping it.
- Store item prices as integer cents (or the currency's equivalent minor unit), never floating-point money.
- Include common grocery quick-add suggestions and starter event templates such as Groceries, Wedding essentials, Party, and Car service essentials. Template selection changes the event context and relevant suggested items; it must not silently add priced purchases.

### Saved budgets and history

- The top action on the active budget screen saves a snapshot of the current event, budget amount, currency, spent total, save date, and item lines.
- The History screen shows saved budget snapshots and the existing item history. A saved snapshot can be expanded to view its item names, quantities, unit prices, and line totals.
- Saving a snapshot does not change or clear the active budget. Saved snapshots persist locally and remain available after changing currency.
- Resume and delete actions are deferred; this MVP only saves and views snapshots.

### Currency

- Support **ZiG (ZWG)** and **US dollars (USD)** in the MVP.
- Currency is selected for a budget and used consistently to format its budget, item prices, and totals.
- Use `Intl.NumberFormat` where supported, with an explicit readable fallback if a runtime lacks the ZWG locale/currency data.
- Do not convert between currencies or imply an exchange rate. A budget and its items always use the same selected currency.
- Changing currency requires confirmation and starts a fresh active budget: set the total to 0, clear active purchases and item history, and restore the event name to Groceries. Keep the user's theme preference.

### Appearance and interaction

- Use the approved minimal, rounded, high-contrast budget screen, with Facebook Blue `#4267B2` as the primary action accent.
- Use the supplied Bhajeta cart mark for native app icons and the supplied wordmark/tagline in the app header, with a high-contrast light/dark variant.
- Support light and dark themes. Keep the theme selection in a shared theme context/provider so future screens use the same palette.
- The item form and list must remain usable while the keyboard is open. Use keyboard avoidance and a scrollable form/list.
- Include a visible item history/re-add affordance and template/quick-add entry points as MVP-appropriate.

## Data, privacy, and architecture

- React Native + Expo + TypeScript; use Expo Router for routes and NativeWind/Tailwind styling.
- Local-first persistence with SQLite. The core budget, item, currency, and appearance experience must work offline and survive app restarts.
- V1 makes no network requests and submits no pricing data.
- Community pricing contribution is a future opt-in feature. Before any collection is introduced, show a clear first-use consent prompt and provide a Settings toggle. Never collect personally identifying information as part of pricing submissions.
- A future contribution flow needs a user-approved way to associate prices with the shop where they were observed. Prefer letting the user select or enter a store/branch and general locality. Request precise device location only as a separate, explicit opt-in; do not collect location in the background or without pricing-contribution consent.
- Redux Toolkit and RTK Query, network detection, queued synchronization, and server APIs are roadmap items, not prerequisites for the local-only MVP. Add them when sync is implemented rather than introducing a nonfunctional network layer.
- Future sync may use Supabase/PostgreSQL and a queued, online-only submission flow. Price points require an independent-user consensus threshold and an agreed margin before becoming a community average; they are not published immediately.

## Roadmap

1. **MVP:** budget entry/increase, multi-currency display, categorized balance states, add/edit quantity/delete items, quick-add suggestions/templates, theme switching, SQLite persistence, and saving/viewing budget snapshots.
2. **Sync:** consent and contribution settings, online detection, resilient local submission queue, and anonymized API integration.
3. **Shop context and analytics:** optionally attach a user-selected shop/branch and coarse locality to a contribution, then calculate validated price consensus and comparative averages.

## Build and release

- The installed app is offline-first and does not require an application server or cloud backend for budgets, purchases, or saved snapshots.
- Publishing source code to GitHub and creating release binaries require internet access. This project has EAS Build profiles for Android APKs and iOS builds; EAS requires an Expo account and online build access.
- The Android APK can be downloaded and sideloaded. An iOS store-signed IPA can be hosted as a release asset, but installing it requires Apple's distribution process; direct ad hoc installation is limited to devices included in its provisioning profile.
- Build commands: `npm run build:android` and `npm run build:ios`. Build signing credentials must be configured through Expo/Apple; never commit signing keys or credentials.

## Decisions and constraints

- Starting budget: zero; users supply the initial amount.
- Overspending: allowed; negative remaining balance is informative and does not prevent purchases.
- Currency conversion: out of scope until the user-facing conversion and exchange-rate policy is defined.
- Saved budgets are local snapshots. Saving and viewing saved snapshots are in the MVP; resuming and deleting snapshots are deferred.
- Use SDK-versioned Expo documentation and SDK-compatible package versions when changing Expo APIs or dependencies.

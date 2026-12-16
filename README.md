# Bhajeta

Bhajeta is an offline-first mobile budget tracker for planning events and everyday purchases. It supports the Zimbabwe Gold (ZWG) and US Dollar (USD), with local storage for budgets, items, history, templates, and saved plans.

## Features

- Set and update an event budget
- Switch between ZWG and USD
- Add items with quantities and unit prices
- Track remaining and overspent amounts
- Use grocery, wedding, party, and car service templates
- Reuse items from purchase history
- Save and revisit completed or planned budgets
- Switch between light and dark themes
- Store data locally on the device

## Built with

- Expo SDK 58
- React 19
- React Native 0.88
- Expo Router
- Expo SQLite
- TypeScript

## Getting started

### Prerequisites

- Node.js 20 or later
- npm

### Installation

```powershell
npm install
```

### Run the app

```powershell
npm start
```

Then choose Android, iOS, or web from the Expo development server menu. You can also use a platform shortcut:

```powershell
npm run android
npm run ios
npm run web
```

## Testing

Run the budget utility tests:

```powershell
npm run test:budget
```

Run Expo linting and a TypeScript check:

```powershell
npx expo lint
npx tsc --noEmit
```

## Data storage

Bhajeta uses an on-device SQLite database named `bhajeta.db`. Budgets, settings, item history, and saved plans remain local to the installed app and are not uploaded to a server.

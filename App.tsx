import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SQLite from 'expo-sqlite';
import { ThemeProvider, useTheme, type ThemeColors } from './src/theme/ThemeContext';
import {
 formatMoney,
 getBalanceStatus,
 parseMoneyCents,
 type Currency,
} from './src/utils/budget';

type BudgetItem = {
  id: number;
  name: string;
  unitCostCents: number;
  quantity: number;
};
type AppSettings = {
  budgetCents: number;
  currency: Currency;
  eventName: string;
  darkMode: boolean;
};
type HistoryItem = {
  id: number;
  name: string;
  unitCostCents: number;
};
type SavedBudgetItem = {
  id: number;
  name: string;
  unitCostCents: number;
  quantity: number;
};
type SavedBudget = {
  id: number;
  eventName: string;
  budgetCents: number;
  currency: Currency;
  spentCents: number;
  itemCount: number;
  savedAt: string;
  items: SavedBudgetItem[];
};
type ItemSuggestion = {
  name: string;
  items: string[];
};
type ConfirmationAction = {
  label: string;
  kind: 'cancel' | 'destructive' | 'primary';
  onPress: () => void;
};
type Confirmation = {
  title: string;
  message: string;
  actions: ConfirmationAction[];
};
const ACCENT = '#4267B2';
const GREEN = '#23845D';
const EMBER = '#C57B24';
const RED = '#C74646';
const SUGGESTIONS = ['Milk', 'Bread', 'Eggs', 'Rice', 'Tomatoes', 'Cooking oil'];
const TEMPLATES: ItemSuggestion[] = [
  { name: 'Groceries', items: SUGGESTIONS },
  { name: 'Wedding essentials', items: ['Venue', 'Catering', 'Flowers', 'Decor'] },
  { name: 'Party', items: ['Snacks', 'Drinks', 'Cups', 'Decor'] },
  {
    name: 'Car service essentials',
    items: ['Engine oil', 'Oil filter', 'Air filter', 'Brake pads', 'Wiper blades'],
  },
];

const DEFAULT_SETTINGS: AppSettings = {
  budgetCents: 0,
  currency: 'ZWG',
  eventName: 'Groceries',
  darkMode: false,
};

async function initializeDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS app_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      budget_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'ZWG',
      event_name TEXT NOT NULL DEFAULT 'Groceries',
      dark_mode INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS budget_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
      quantity INTEGER NOT NULL CHECK (quantity >= 1),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS item_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
      currency TEXT NOT NULL,
      last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS saved_budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_name TEXT NOT NULL,
      budget_cents INTEGER NOT NULL CHECK (budget_cents >= 0),
      currency TEXT NOT NULL,
      spent_cents INTEGER NOT NULL CHECK (spent_cents >= 0),
      item_count INTEGER NOT NULL CHECK (item_count >= 0),
      saved_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS saved_budget_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      saved_budget_id INTEGER NOT NULL REFERENCES saved_budgets(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
      quantity INTEGER NOT NULL CHECK (quantity >= 1)
    );
    INSERT OR IGNORE INTO app_settings (id, budget_cents, currency, event_name, dark_mode)
    VALUES (1, 0, 'ZWG', 'Groceries', 0);
    UPDATE app_settings
    SET event_name = CASE event_name
      WHEN 'Weekly groceries' THEN 'Groceries'
      WHEN 'Office party' THEN 'Party'
      ELSE event_name
    END
    WHERE event_name IN ('Weekly groceries', 'Office party');
  `);
}

function AppContent() {
  const { darkMode, colors, setDarkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const [db, setDb] = useState<SQLite.SQLiteDatabase | null>(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [savedBudgets, setSavedBudgets] = useState<SavedBudget[]>([]);
  const [expandedSavedBudgetId, setExpandedSavedBudgetId] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [modal, setModal] = useState<
    'item' | 'budget' | 'currency' | 'currency-confirm' | 'templates' | 'history' | 'confirmation' | null
  >(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [confirmationReturnModal, setConfirmationReturnModal] = useState<
    'item' | 'budget' | 'currency' | 'currency-confirm' | 'templates' | 'history' | null
  >(null);
  const [pendingCurrency, setPendingCurrency] = useState<Currency | null>(null);
  const [itemName, setItemName] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [budgetInput, setBudgetInput] = useState('');
  const [error, setError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');

  useEffect(() => {
    let active = true;
    let database: SQLite.SQLiteDatabase;

    async function load(): Promise<void> {
      try {
        database = await SQLite.openDatabaseAsync('bhajeta.db');
        await initializeDatabase(database);
        const savedSettings = await database.getFirstAsync<{
          budget_cents: number;
          currency: Currency;
          event_name: string;
          dark_mode: number;
        }>('SELECT budget_cents, currency, event_name, dark_mode FROM app_settings WHERE id = 1');
        const savedItems = await database.getAllAsync<{
          id: number;
          name: string;
          unit_cost_cents: number;
          quantity: number;
        }>('SELECT id, name, unit_cost_cents, quantity FROM budget_items ORDER BY id DESC');
        const savedHistory = await database.getAllAsync<{
          id: number;
          name: string;
          unit_cost_cents: number;
        }>(
          'SELECT id, name, unit_cost_cents FROM item_history WHERE currency = ? ORDER BY last_used_at DESC, id DESC',
          savedSettings?.currency ?? DEFAULT_SETTINGS.currency,
        );
        const savedBudgetRows = await database.getAllAsync<{
          id: number;
          event_name: string;
          budget_cents: number;
          currency: Currency;
          spent_cents: number;
          item_count: number;
          saved_at: string;
        }>('SELECT id, event_name, budget_cents, currency, spent_cents, item_count, saved_at FROM saved_budgets ORDER BY saved_at DESC, id DESC');
        const savedBudgetItems = await database.getAllAsync<{
          id: number;
          saved_budget_id: number;
          name: string;
          unit_cost_cents: number;
          quantity: number;
        }>('SELECT id, saved_budget_id, name, unit_cost_cents, quantity FROM saved_budget_items ORDER BY id');
        const savedItemsByBudget = new Map<number, SavedBudgetItem[]>();
        for (const item of savedBudgetItems) {
          const budgetItems = savedItemsByBudget.get(item.saved_budget_id) ?? [];
          budgetItems.push({
            id: item.id,
            name: item.name,
            unitCostCents: item.unit_cost_cents,
            quantity: item.quantity,
          });
          savedItemsByBudget.set(item.saved_budget_id, budgetItems);
        }
        if (!active) return;
        if (savedSettings) {
          setDarkMode(savedSettings.dark_mode === 1);
          setSettings({
            budgetCents: savedSettings.budget_cents,
            currency: savedSettings.currency,
            eventName: savedSettings.event_name,
            darkMode: savedSettings.dark_mode === 1,
          });
        }
        setItems(savedItems.map((item) => ({
          id: item.id,
          name: item.name,
          unitCostCents: item.unit_cost_cents,
          quantity: item.quantity,
        })));
        setHistory(savedHistory.map((item) => ({
          id: item.id,
          name: item.name,
          unitCostCents: item.unit_cost_cents,
        })));
        setSavedBudgets(savedBudgetRows.map((budget) => ({
          id: budget.id,
          eventName: budget.event_name,
          budgetCents: budget.budget_cents,
          currency: budget.currency,
          spentCents: budget.spent_cents,
          itemCount: budget.item_count,
          savedAt: budget.saved_at,
          items: savedItemsByBudget.get(budget.id) ?? [],
        })));
        setDb(database);
        setReady(true);
      } catch {
        if (active) setError('Bhajeta could not open its local budget storage. Restart the app and try again.');
      }
    }

    void load();
    return () => {
      active = false;
      if (database) void database.closeAsync();
    };
  }, []);

  const spentCents = useMemo(
    () => items.reduce((total, item) => total + item.unitCostCents * item.quantity, 0),
    [items],
  );
  const remainingCents = settings.budgetCents - spentCents;
  const remainingPercent = settings.budgetCents > 0
    ? (remainingCents / settings.budgetCents) * 100
    : null;
  const balanceStatus = getBalanceStatus(settings.budgetCents, remainingCents);
  const balanceColor = balanceStatus === 'over-budget' || balanceStatus === 'low'
    ? RED
    : balanceStatus === 'caution'
      ? EMBER
      : balanceStatus === 'healthy'
        ? GREEN
        : ACCENT;
  const lineTotalCandidate = (parseMoneyCents(unitCost) ?? 0) * (Number(quantity) || 0);
  const lineTotalCents = Number.isSafeInteger(lineTotalCandidate) ? lineTotalCandidate : 0;
  const activeTemplate = TEMPLATES.find((template) => template.name === settings.eventName);
  const visibleSuggestions = activeTemplate?.items ?? SUGGESTIONS;
  function showError(message: string): void {
    setError(message);
    Alert.alert('Could not save changes', message);
  }

  function requestConfirmation(title: string, message: string, actions: ConfirmationAction[]): void {
    Keyboard.dismiss();
    setConfirmation({ title, message, actions });
    setConfirmationReturnModal(modal === 'confirmation' ? null : modal);
    setModal('confirmation');
  }

  function chooseConfirmationAction(action: ConfirmationAction): void {
    setModal(confirmationReturnModal);
    setConfirmationReturnModal(null);
    setConfirmation(null);
    action.onPress();
  }

  async function saveSettings(next: AppSettings): Promise<boolean> {
    if (!db) {
      showError('Local storage is not ready yet.');
      return false;
    }
    try {
      await db.runAsync(
        'UPDATE app_settings SET budget_cents = ?, currency = ?, event_name = ?, dark_mode = ? WHERE id = 1',
        next.budgetCents,
        next.currency,
        next.eventName,
        next.darkMode ? 1 : 0,
      );
      setSettings(next);
      setDarkMode(next.darkMode);
      setError('');
      return true;
    } catch {
      showError('Your settings could not be saved to local storage.');
      return false;
    }
  }

  async function saveCurrentBudget(): Promise<boolean> {
    if (!db) {
      showError('Local storage is not ready yet.');
      return false;
    }

    const savedAt = new Date().toISOString();
    let savedBudgetId: number | null = null;
    try {
      await db.withTransactionAsync(async () => {
        const result = await db.runAsync(
          `INSERT INTO saved_budgets
            (event_name, budget_cents, currency, spent_cents, item_count, saved_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          settings.eventName,
          settings.budgetCents,
          settings.currency,
          spentCents,
          items.length,
          savedAt,
        );
        for (const item of items) {
          await db.runAsync(
            `INSERT INTO saved_budget_items
              (saved_budget_id, name, unit_cost_cents, quantity)
             VALUES (?, ?, ?, ?)`,
            result.lastInsertRowId,
            item.name,
            item.unitCostCents,
            item.quantity,
          );
        }
        savedBudgetId = result.lastInsertRowId;
      });
      if (savedBudgetId === null) throw new Error('The saved budget record was not created.');
      const savedSnapshot: SavedBudget = {
        id: savedBudgetId,
        eventName: settings.eventName,
        budgetCents: settings.budgetCents,
        currency: settings.currency,
        spentCents,
        itemCount: items.length,
        savedAt,
        items: items.map((item) => ({ ...item })),
      };
      setSavedBudgets((current) => [savedSnapshot, ...current]);
      setSaveMessage('Budget saved. Find it in History.');
      setError('');
      return true;
    } catch {
      showError('This budget could not be saved.');
      return false;
    }
  }

  async function addItem(): Promise<void> {
    const name = itemName.trim();
    const costCents = parseMoneyCents(unitCost);
    const count = Number(quantity);
    if (!name) return showError('Enter an item name or choose a suggestion.');
    if (costCents === null) return showError('Enter a valid unit cost with up to two decimal places.');
    if (!Number.isSafeInteger(count) || count < 1) return showError('Quantity must be a whole number of at least 1.');
    if (!Number.isSafeInteger(costCents * count)) return showError('That item total is too large to calculate safely.');
    if (!Number.isSafeInteger(spentCents + costCents * count)) return showError('Adding this item would make the budget total too large to calculate safely.');
    if (!db) return showError('Local storage is not ready yet.');

    try {
      await db.runAsync(
        'INSERT INTO budget_items (name, unit_cost_cents, quantity) VALUES (?, ?, ?)',
        name,
        costCents,
        count,
      );
      await db.runAsync(
        `INSERT INTO item_history (name, unit_cost_cents, currency, last_used_at)
         VALUES (?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(name) DO UPDATE SET
           unit_cost_cents = excluded.unit_cost_cents,
           currency = excluded.currency,
           last_used_at = CURRENT_TIMESTAMP`,
        name,
        costCents,
        settings.currency,
      );
      const saved = await db.getFirstAsync<{
        id: number;
        name: string;
        unit_cost_cents: number;
        quantity: number;
      }>('SELECT id, name, unit_cost_cents, quantity FROM budget_items ORDER BY id DESC LIMIT 1');
      if (saved) {
        setItems((current) => [{
          id: saved.id,
          name: saved.name,
          unitCostCents: saved.unit_cost_cents,
          quantity: saved.quantity,
        }, ...current]);
      }
      const savedHistory = await db.getAllAsync<{
        id: number;
        name: string;
        unit_cost_cents: number;
      }>(
        'SELECT id, name, unit_cost_cents FROM item_history WHERE currency = ? ORDER BY last_used_at DESC, id DESC',
        settings.currency,
      );
      setHistory(savedHistory.map((entry) => ({
        id: entry.id,
        name: entry.name,
        unitCostCents: entry.unit_cost_cents,
      })));
      setError('');
      closeModal();
    } catch {
      showError('This item could not be added to your budget.');
    }
  }

  async function changeQuantity(item: BudgetItem, delta: number): Promise<void> {
    const nextQuantity = item.quantity + delta;
    if (!db || nextQuantity < 1) return;
    if (!Number.isSafeInteger(item.unitCostCents * nextQuantity)
      || !Number.isSafeInteger(spentCents + item.unitCostCents * delta)) {
      return showError(`Quantity for ${item.name} cannot be increased further safely.`);
    }
    try {
      await db.runAsync('UPDATE budget_items SET quantity = ? WHERE id = ?', nextQuantity, item.id);
      setItems((current) => current.map((entry) => (
        entry.id === item.id ? { ...entry, quantity: nextQuantity } : entry
      )));
    } catch {
      showError(`Quantity for ${item.name} could not be changed.`);
    }
  }

  async function deleteItem(item: BudgetItem): Promise<void> {
    if (!db) return showError('Local storage is not ready yet.');
    try {
      await db.runAsync('DELETE FROM budget_items WHERE id = ?', item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch {
      showError(`${item.name} could not be removed.`);
    }
  }

  async function deleteSavedBudget(budget: SavedBudget): Promise<void> {
    if (!db) return showError('Local storage is not ready yet.');
    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM saved_budget_items WHERE saved_budget_id = ?', budget.id);
        await db.runAsync('DELETE FROM saved_budgets WHERE id = ?', budget.id);
      });
      setSavedBudgets((current) => current.filter((entry) => entry.id !== budget.id));
      setExpandedSavedBudgetId((current) => current === budget.id ? null : current);
      setError('');
    } catch {
      showError(`${budget.eventName} could not be deleted from saved budgets.`);
    }
  }

  function confirmDeleteSavedBudget(budget: SavedBudget): void {
    requestConfirmation(
      'Delete saved budget?',
      `“${budget.eventName}” and its saved items will be permanently deleted.`,
      [
        { label: 'Cancel', kind: 'cancel', onPress: () => {} },
        { label: 'Delete', kind: 'destructive', onPress: () => void deleteSavedBudget(budget) },
      ],
    );
  }

  async function deleteHistoryItem(item: HistoryItem): Promise<void> {
    if (!db) return showError('Local storage is not ready yet.');
    try {
      await db.runAsync('DELETE FROM item_history WHERE id = ?', item.id);
      setHistory((current) => current.filter((entry) => entry.id !== item.id));
      setError('');
    } catch {
      showError(`${item.name} could not be deleted from item history.`);
    }
  }

  function confirmDeleteHistoryItem(item: HistoryItem): void {
    requestConfirmation(
      'Delete item from history?',
      `${item.name} will no longer appear in your saved items.`,
      [
        { label: 'Cancel', kind: 'cancel', onPress: () => {} },
        { label: 'Delete', kind: 'destructive', onPress: () => void deleteHistoryItem(item) },
      ],
    );
  }

  async function clearCurrentBudget(saveFirst: boolean, eventName = settings.eventName): Promise<void> {
    if (saveFirst && !(await saveCurrentBudget())) return;
    if (!db) return showError('Local storage is not ready yet.');
    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM budget_items');
        await db.runAsync(
          'UPDATE app_settings SET budget_cents = 0, event_name = ? WHERE id = 1',
          eventName,
        );
      });
      setItems([]);
      setSettings((current) => ({ ...current, budgetCents: 0, eventName }));
      setSaveMessage(saveFirst ? 'Budget saved and cleared.' : 'Budget cleared.');
      setError('');
      closeModal();
    } catch {
      showError('The current budget could not be cleared.');
    }
  }

  function confirmClearBudget(): void {
    requestConfirmation(
      'Clear current budget?',
      'This removes all current items and resets the total to zero. You can save a copy first.',
      [
        { label: 'Cancel', kind: 'cancel', onPress: () => {} },
        { label: 'Discard & clear', kind: 'destructive', onPress: () => void clearCurrentBudget(false) },
        { label: 'Save & clear', kind: 'primary', onPress: () => void clearCurrentBudget(true) },
      ],
    );
  }

  async function restoreSavedBudget(budget: SavedBudget, saveCurrent: boolean): Promise<void> {
    if (saveCurrent && !(await saveCurrentBudget())) return;
    if (!db) return showError('Local storage is not ready yet.');
    try {
      let restoredItems: {
        id: number;
        name: string;
        unit_cost_cents: number;
        quantity: number;
      }[] = [];
      let restoredHistory: {
        id: number;
        name: string;
        unit_cost_cents: number;
      }[] = [];
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM budget_items');
        for (const item of [...budget.items].reverse()) {
          await db.runAsync(
            'INSERT INTO budget_items (name, unit_cost_cents, quantity) VALUES (?, ?, ?)',
            item.name,
            item.unitCostCents,
            item.quantity,
          );
        }
        await db.runAsync(
          'UPDATE app_settings SET budget_cents = ?, currency = ?, event_name = ? WHERE id = 1',
          budget.budgetCents,
          budget.currency,
          budget.eventName,
        );
        restoredItems = await db.getAllAsync<{
          id: number;
          name: string;
          unit_cost_cents: number;
          quantity: number;
        }>('SELECT id, name, unit_cost_cents, quantity FROM budget_items ORDER BY id DESC');
        restoredHistory = await db.getAllAsync<{
          id: number;
          name: string;
          unit_cost_cents: number;
        }>(
          'SELECT id, name, unit_cost_cents FROM item_history WHERE currency = ? ORDER BY last_used_at DESC, id DESC',
          budget.currency,
        );
      });
      setItems(restoredItems.map((item) => ({
        id: item.id,
        name: item.name,
        unitCostCents: item.unit_cost_cents,
        quantity: item.quantity,
      })));
      setHistory(restoredHistory.map((item) => ({
        id: item.id,
        name: item.name,
        unitCostCents: item.unit_cost_cents,
      })));
      setSettings((current) => ({
        ...current,
        budgetCents: budget.budgetCents,
        currency: budget.currency,
        eventName: budget.eventName,
      }));
      setSaveMessage('');
      setError('');
      closeModal();
    } catch {
      showError(`“${budget.eventName}” could not be resumed.`);
    }
  }

  function confirmRestoreSavedBudget(budget: SavedBudget): void {
    if (settings.budgetCents === 0 && items.length === 0) {
      void restoreSavedBudget(budget, false);
      return;
    }
    requestConfirmation(
      `Resume “${budget.eventName}”?`,
      'Choose whether to save your current budget before replacing it with this saved one.',
      [
        { label: 'Cancel', kind: 'cancel', onPress: () => {} },
        {
          label: 'Discard & resume',
          kind: 'destructive',
          onPress: () => void restoreSavedBudget(budget, false),
        },
        { label: 'Save & resume', kind: 'primary', onPress: () => void restoreSavedBudget(budget, true) },
      ],
    );
  }

  function closeModal(): void {
    Keyboard.dismiss();
    setModal(null);
    setConfirmation(null);
    setConfirmationReturnModal(null);
    setPendingCurrency(null);
    setItemName('');
    setUnitCost('');
    setQuantity('1');
    setBudgetInput('');
  }

  function openItem(name = ''): void {
    setItemName(name);
    setUnitCost('');
    setQuantity('1');
    setModal('item');
  }

  function openBudgetEditor(): void {
    setBudgetInput(settings.budgetCents > 0 ? (settings.budgetCents / 100).toFixed(2) : '');
    setModal('budget');
  }

  async function saveBudget(): Promise<void> {
    const amount = parseMoneyCents(budgetInput);
    if (amount === null) {
      return showError('Enter a valid budget amount with up to two decimal places.');
    }
    if (!Number.isSafeInteger(amount)) return showError('That budget amount is too large.');
    if (await saveSettings({ ...settings, budgetCents: amount })) closeModal();
  }

  async function resetBudget(): Promise<void> {
    if (await saveSettings({ ...settings, budgetCents: 0 })) closeModal();
  }

  async function chooseTemplate(template: ItemSuggestion): Promise<void> {
    if (template.name === settings.eventName) {
      closeModal();
      return;
    }
    if (settings.budgetCents > 0 || items.length > 0) {
      requestConfirmation(
        `Switch to ${template.name}?`,
        'Choose whether to save your current budget before clearing it and switching templates.',
        [
          { label: 'Cancel', kind: 'cancel', onPress: () => {} },
          {
            label: 'Discard & switch',
            kind: 'destructive',
            onPress: () => void clearCurrentBudget(false, template.name),
          },
          {
            label: 'Save & switch',
            kind: 'primary',
            onPress: () => void clearCurrentBudget(true, template.name),
          },
        ],
      );
      return;
    }
    if (await saveSettings({ ...settings, eventName: template.name })) closeModal();
  }

  async function chooseCurrency(currency: Currency): Promise<void> {
    if (currency === settings.currency) {
      closeModal();
      return;
    }
    setPendingCurrency(currency);
    setModal('currency-confirm');
  }

  async function confirmCurrencyChange(): Promise<void> {
    if (!db || !pendingCurrency) {
      showError('Choose a currency before starting a fresh budget.');
      return;
    }

    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM budget_items');
        await db.runAsync('DELETE FROM item_history');
        await db.runAsync(
          "UPDATE app_settings SET budget_cents = 0, currency = ?, event_name = 'Groceries' WHERE id = 1",
          pendingCurrency,
        );
      });
      setItems([]);
      setHistory([]);
      setSettings({
        ...settings,
        budgetCents: 0,
        currency: pendingCurrency,
        eventName: 'Groceries',
      });
      setError('');
      closeModal();
    } catch {
      showError('Bhajeta could not start a fresh budget in that currency.');
    }
  }

  async function toggleTheme(): Promise<void> {
    await saveSettings({ ...settings, darkMode: !darkMode });
  }

  function reopenHistoryItem(item: HistoryItem): void {
    setItemName(item.name);
    setUnitCost((item.unitCostCents / 100).toFixed(2));
    setQuantity('1');
    setModal('item');
  }

  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (!ready) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style={darkMode ? 'light' : 'dark'} />
        <View style={styles.loading}>
          <Text style={styles.brand}>Bhajeta</Text>
          <Text style={styles.secondaryText}>{error || 'Opening your local budget…'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <View style={styles.topBar}>
          <Image
            accessible
            accessibilityLabel="Bhajeta, your budget buddy"
            resizeMode="contain"
            source={darkMode
              ? require('./assets/bhajeta-logo-motto-dark.png')
              : require('./assets/bhajeta-logo-motto.png')}
            style={styles.brandLogo}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            onPress={() => void toggleTheme()}
            style={styles.themeButton}
          >
            <Text style={styles.themeButtonText}>{darkMode ? '☀' : '☾'}</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.eventHeading}>
            <Text style={styles.eventName}>{settings.eventName}</Text>
            <Pressable accessibilityRole="button" onPress={() => void saveCurrentBudget()}>
              <Text style={styles.linkText}>Save</Text>
            </Pressable>
          </View>
          {saveMessage ? <Text style={styles.saveMessage}>{saveMessage}</Text> : null}

          <View style={styles.budgetCard}>
            <View style={styles.budgetRow}>
              <View style={styles.remainingBlock}>
                <Text style={styles.eyebrow}>REMAINING</Text>
                <Text
                  accessibilityLabel={`Remaining ${formatMoney(remainingCents, settings.currency)}`}
                  style={[styles.remainingAmount, { color: balanceColor }]}
                >
                  {formatMoney(remainingCents, settings.currency)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit total budget"
                onPress={openBudgetEditor}
                style={styles.totalBlock}
              >
                <Text style={styles.totalLabel}>TOTAL BUDGET</Text>
                <Text style={styles.totalAmount}>{formatMoney(settings.budgetCents, settings.currency)}</Text>
              </Pressable>
            </View>
            {settings.budgetCents > 0 ? (
              <>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: balanceColor,
                        width: `${Math.min(100, Math.max(0, remainingPercent ?? 0))}%`,
                      },
                    ]}
                  />
                </View>
                <View style={styles.spentNote}>
                  <Text style={styles.secondaryText}>
                    {remainingCents < 0
                      ? `${formatMoney(Math.abs(remainingCents), settings.currency)} over budget`
                      : `${Math.max(0, Math.round(remainingPercent ?? 0))}% remaining`}
                  </Text>
                  <Text style={[styles.statusText, { color: balanceColor }]}>
                    {remainingCents < 0 ? 'Over budget' : 'Budget balance'}
                  </Text>
                </View>
              </>
            ) : (
              <Text style={styles.secondaryText}>Set your budget to start tracking. You can spend over it too.</Text>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={openBudgetEditor}
              style={styles.budgetAction}
            >
              <Text style={styles.budgetActionText}>
                {settings.budgetCents === 0 ? '＋  Set budget' : '✎  Edit budget'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Quick add</Text>
            <Pressable accessibilityRole="button" onPress={() => setModal('currency')}>
              <Text style={styles.linkText}>{settings.currency} ▾</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickList}>
            {visibleSuggestions.map((name) => (
              <Pressable
                accessibilityRole="button"
                key={name}
                onPress={() => openItem(name)}
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText}>＋ {name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Items</Text>
            <View style={styles.itemHeadingActions}>
              <Text style={styles.itemCount}>{items.length} {items.length === 1 ? 'item' : 'items'}</Text>
              {settings.budgetCents > 0 || items.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear current budget"
                  onPress={confirmClearBudget}
                  hitSlop={8}
                >
                  <Text style={styles.linkText}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          {items.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Nothing added yet</Text>
              <Text style={styles.secondaryText}>Add your first purchase and Bhajeta will keep the total for you.</Text>
            </View>
          ) : (
            <View style={styles.itemList}>
              {items.map((item) => (
                <View key={item.id} style={styles.itemCard}>
                  <View style={styles.itemIcon}>
                    <Text style={styles.itemInitials}>
                      {item.name.slice(0, 2).toLocaleUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.itemInfo}>
                    <Text numberOfLines={1} style={styles.itemName}>{item.name}</Text>
                    <Text style={styles.secondaryText}>
                      {formatMoney(item.unitCostCents, settings.currency)} each
                    </Text>
                  </View>
                  <View style={styles.itemRight}>
                    <Text style={styles.itemTotal}>
                      {formatMoney(item.unitCostCents * item.quantity, settings.currency)}
                    </Text>
                    <View style={styles.quantityControls}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Decrease ${item.name} quantity`}
                        onPress={() => void changeQuantity(item, -1)}
                        style={styles.stepButton}
                      >
                        <Text style={styles.stepText}>−</Text>
                      </Pressable>
                      <Text style={styles.quantityText}>{item.quantity}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Increase ${item.name} quantity`}
                        onPress={() => void changeQuantity(item, 1)}
                        style={styles.stepButton}
                      >
                        <Text style={styles.stepText}>+</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.name}`}
                        onPress={() => void deleteItem(item)}
                        style={styles.deleteButton}
                      >
                        <Text style={styles.deleteText}>×</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}
          {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
          <Pressable accessibilityRole="button" onPress={() => openItem()} style={styles.addButton}>
            <Text style={styles.addButtonText}>＋  Add an item</Text>
          </Pressable>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <View style={styles.spentRow}>
            <Text style={styles.spentLabel}>TOTAL SPENT</Text>
            <Text style={styles.spentAmount}>{formatMoney(spentCents, settings.currency)}</Text>
          </View>
          <View style={styles.bottomNav}>
            <Text style={styles.navActive}>◉  Budget</Text>
            <Pressable accessibilityRole="button" onPress={() => setModal('templates')}>
              <Text style={styles.navText}>▤  Templates</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setModal('history')}>
              <Text style={styles.navText}>◷  History</Text>
            </Pressable>
          </View>
        </View>

        <Modal
          animationType="slide"
          onRequestClose={closeModal}
          transparent
          visible={modal !== null}
        >
          <View style={styles.modalBackdrop}>
            <KeyboardAvoidingView behavior="padding" style={styles.modalKeyboard}>
              <View style={styles.sheet}>
                <View style={styles.sheetHandle} />
                <View style={styles.sheetHeading}>
                  <View>
                    <Text style={styles.sheetTitle}>
                      {modal === 'confirmation'
                        ? confirmation?.title ?? 'Confirm action'
                        : modal === 'item'
                        ? 'Add item'
                        : modal === 'budget'
                        ? settings.budgetCents === 0 ? 'Set your budget' : 'Set total budget'
                          : modal === 'currency'
                            ? 'Choose currency'
                            : modal === 'currency-confirm'
                              ? 'Change currency'
                              : modal === 'history'
                                ? 'History'
                                : 'Choose a template'}
                    </Text>
                    {modal === 'confirmation'
                      ? null
                      : <Text style={styles.secondaryText}>{settings.eventName} · {settings.currency}</Text>}
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={closeModal}>
                    <Text style={styles.closeText}>×</Text>
                  </Pressable>
                </View>

                <ScrollView
                  key={modal}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.sheetContent}
                >
                  {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
                  {modal === 'confirmation' && confirmation ? (
                    <>
                      <Text style={[styles.secondaryText, styles.confirmationMessage]}>
                        {confirmation.message}
                      </Text>
                      <View style={styles.confirmationActions}>
                        {confirmation.actions.map((action) => (
                          <Pressable
                            accessibilityRole="button"
                            key={action.label}
                            onPress={() => chooseConfirmationAction(action)}
                            style={[
                              styles.confirmationAction,
                              action.kind === 'primary'
                                ? styles.confirmationPrimaryAction
                                : action.kind === 'destructive'
                                  ? styles.confirmationDestructiveAction
                                  : styles.confirmationCancelAction,
                            ]}
                          >
                            <Text
                              style={[
                                styles.confirmationActionText,
                                action.kind === 'primary'
                                  ? styles.confirmationPrimaryText
                                  : action.kind === 'destructive'
                                    ? styles.confirmationDestructiveText
                                    : styles.confirmationCancelText,
                              ]}
                            >
                              {action.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </>
                  ) : null}

                  {modal === 'item' ? (
                    <>
                      <Text style={styles.fieldLabel}>ITEM</Text>
                      <TextInput
                        autoCapitalize="words"
                        autoCorrect={false}
                        onChangeText={setItemName}
                        placeholder="Search or enter an item name"
                        placeholderTextColor={colors.secondaryText}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        style={styles.input}
                        value={itemName}
                      />
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickList}>
                        {visibleSuggestions.filter((name) => name.toLowerCase().includes(itemName.toLowerCase())).map((name) => (
                          <Pressable key={name} onPress={() => setItemName(name)} style={styles.quickChip}>
                            <Text style={styles.quickChipText}>{name}</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                      <View style={styles.formRow}>
                        <View style={styles.formColumn}>
                          <Text style={styles.fieldLabel}>UNIT COST ({settings.currency})</Text>
                          <TextInput
                            keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                            inputMode="decimal"
                            onChangeText={setUnitCost}
                            placeholder="0.00"
                            placeholderTextColor={colors.secondaryText}
                            style={styles.input}
                            value={unitCost}
                          />
                        </View>
                        <View style={styles.formColumn}>
                          <Text style={styles.fieldLabel}>QUANTITY</Text>
                          <TextInput
                            keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
                            inputMode="numeric"
                            onChangeText={(text) => setQuantity(text.replace(/[^0-9]/g, ''))}
                            placeholder="1"
                            placeholderTextColor={colors.secondaryText}
                            style={styles.input}
                            value={quantity}
                          />
                        </View>
                      </View>
                      <View style={styles.lineTotal}>
                        <Text style={styles.sectionTitle}>Line total</Text>
                        <Text style={styles.lineTotalAmount}>
                          {formatMoney(lineTotalCents, settings.currency)}
                        </Text>
                      </View>
                      <Pressable onPress={() => void addItem()} style={styles.primaryButton}>
                        <Text style={styles.primaryButtonText}>
                          Add item · {formatMoney(lineTotalCents, settings.currency)}
                        </Text>
                      </Pressable>
                    </>
                  ) : null}

                  {modal === 'budget' ? (
                    <>
                      <Text style={styles.secondaryText}>
                        {settings.budgetCents === 0
                          ? 'Enter the total amount you have available to start.'
                          : 'Set the total budget to the amount you want. This replaces the current total; you do not need to calculate a difference.'}
                      </Text>
                      <Text style={styles.fieldLabel}>TOTAL BUDGET ({settings.currency})</Text>
                      <TextInput
                        autoFocus
                        keyboardType={Platform.OS === 'ios' ? 'decimal-pad' : 'numeric'}
                        inputMode="decimal"
                        onChangeText={setBudgetInput}
                        placeholder="0.00"
                        placeholderTextColor={colors.secondaryText}
                        style={styles.input}
                        value={budgetInput}
                      />
                      {settings.budgetCents > 0 ? (
                        <Text style={[styles.secondaryText, styles.budgetResetNote]}>
                          Resetting the budget will keep your items. The remaining balance may become negative.
                        </Text>
                      ) : null}
                      <Pressable onPress={() => void saveBudget()} style={styles.primaryButton}>
                        <Text style={styles.primaryButtonText}>
                          {settings.budgetCents === 0 ? 'Set budget' : 'Save budget'}
                        </Text>
                      </Pressable>
                      {settings.budgetCents > 0 ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => void resetBudget()}
                          style={styles.resetButton}
                        >
                          <Text style={styles.resetButtonText}>Reset budget to zero</Text>
                        </Pressable>
                      ) : null}
                    </>
                  ) : null}

                  {modal === 'currency' ? (
                    <>
                  <Text style={styles.secondaryText}>
                    Changing currency starts fresh: the current budget, purchases, item history, and event will reset.
                  </Text>
                      {(['ZWG', 'USD'] as Currency[]).map((currency) => (
                        <Pressable
                          accessibilityRole="button"
                          key={currency}
                          onPress={() => void chooseCurrency(currency)}
                          style={[styles.optionRow, settings.currency === currency && styles.selectedOption]}
                        >
                          <Text style={styles.optionTitle}>
                            {currency === 'ZWG' ? 'ZiG (ZWG)' : 'US dollars (USD)'}
                          </Text>
                          <Text style={styles.optionMark}>{settings.currency === currency ? '✓' : ''}</Text>
                        </Pressable>
                      ))}
                    </>
                  ) : null}

                  {modal === 'currency-confirm' && pendingCurrency ? (
                    <>
                      <Text style={styles.sectionTitle}>
                        Start a fresh {pendingCurrency === 'ZWG' ? 'ZiG' : 'US dollar'} budget?
                      </Text>
                      <Text style={[styles.secondaryText, styles.confirmationText]}>
                        This will reset your total to 0, clear purchases and item history, and return the event to Groceries. Your theme preference will stay the same.
                      </Text>
                      <Pressable onPress={() => void confirmCurrencyChange()} style={styles.primaryButton}>
                        <Text style={styles.primaryButtonText}>Start fresh</Text>
                      </Pressable>
                      <Pressable onPress={closeModal} style={styles.resetButton}>
                        <Text style={styles.optionTitle}>Cancel</Text>
                      </Pressable>
                    </>
                  ) : null}

                  {modal === 'history' ? (
                    <>
                      <Text style={styles.sectionTitle}>Saved budgets</Text>
                      {savedBudgets.length ? savedBudgets.map((budget) => {
                        const expanded = expandedSavedBudgetId === budget.id;
                        return (
                          <View key={budget.id} style={styles.templateCard}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`${expanded ? 'Hide' : 'View'} saved ${budget.eventName} budget`}
                              onPress={() => setExpandedSavedBudgetId(expanded ? null : budget.id)}
                            >
                              <Text style={styles.optionTitle}>{budget.eventName}</Text>
                              <Text style={styles.secondaryText}>
                                {new Date(budget.savedAt).toLocaleDateString()} · {budget.currency} · {budget.itemCount} {budget.itemCount === 1 ? 'item' : 'items'}
                              </Text>
                              <Text style={styles.secondaryText}>
                                Budget {formatMoney(budget.budgetCents, budget.currency)} · Spent {formatMoney(budget.spentCents, budget.currency)}
                              </Text>
                              <Text style={styles.linkText}>{expanded ? 'Hide items' : 'View items'}</Text>
                            </Pressable>
                            {expanded ? (
                              <View style={styles.savedItems}>
                                {budget.items.length ? budget.items.map((item) => (
                                  <Text key={item.id} style={styles.secondaryText}>
                                    {item.name} · {item.quantity} × {formatMoney(item.unitCostCents, budget.currency)} = {formatMoney(item.quantity * item.unitCostCents, budget.currency)}
                                  </Text>
                                )) : (
                                  <Text style={styles.secondaryText}>No items in this saved budget.</Text>
                                )}
                              </View>
                            ) : null}
                            <View style={styles.historyActions}>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Resume ${budget.eventName} budget`}
                                onPress={() => confirmRestoreSavedBudget(budget)}
                                style={styles.historyAction}
                              >
                                <Text style={styles.linkText}>Resume</Text>
                              </Pressable>
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Delete saved ${budget.eventName} budget`}
                                onPress={() => confirmDeleteSavedBudget(budget)}
                                style={styles.historyAction}
                              >
                                <Text style={styles.historyDeleteText}>Delete</Text>
                              </Pressable>
                            </View>
                          </View>
                        );
                      }) : (
                        <Text style={styles.secondaryText}>Budgets you save will appear here with their totals and item details.</Text>
                      )}

                      <Text style={[styles.sectionTitle, styles.historySectionTitle]}>Item history</Text>
                      {history.length ? history.map((entry) => (
                        <View key={entry.id} style={styles.historyItemCard}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => reopenHistoryItem(entry)}
                            style={styles.historyItemInfo}
                          >
                            <Text style={styles.optionTitle}>{entry.name}</Text>
                            <Text style={styles.secondaryText}>
                              {formatMoney(entry.unitCostCents, settings.currency)} each · tap to add again
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Delete ${entry.name} from item history`}
                            onPress={() => confirmDeleteHistoryItem(entry)}
                            style={styles.historyAction}
                          >
                            <Text style={styles.historyDeleteText}>Delete</Text>
                          </Pressable>
                        </View>
                      )) : (
                        <Text style={styles.secondaryText}>
                          Items you add will appear here so you can quickly add them to this budget again.
                        </Text>
                      )}
                    </>
                  ) : null}

                  {modal === 'templates' ? (
                    TEMPLATES.map((template) => (
                      <Pressable
                        accessibilityRole="button"
                        key={template.name}
                        onPress={() => void chooseTemplate(template)}
                        style={styles.templateCard}
                      >
                        <Text style={styles.optionTitle}>{template.name}</Text>
                        <Text style={styles.secondaryText}>{template.items.slice(0, 4).join(' · ')}</Text>
                      </Pressable>
                    ))
                  ) : null}
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    container: { flex: 1, backgroundColor: colors.background },
    loading: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 8, backgroundColor: colors.background },
    topBar: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    brand: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
    brandLogo: { width: 168, height: 66 },
    eyebrow: { color: colors.secondaryText, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 3 },
    themeButton: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    themeButtonText: { color: ACCENT, fontSize: 20, fontWeight: '700' },
    scroll: { flex: 1 },
    scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14 },
    eventHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    eventName: { color: colors.text, fontSize: 21, fontWeight: '700' },
    linkText: { color: ACCENT, fontSize: 13, fontWeight: '700' },
    saveMessage: { color: GREEN, fontSize: 12, marginTop: -8, marginBottom: 10 },
    budgetCard: { padding: 18, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    budgetRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 },
    remainingBlock: { flex: 1 },
    remainingAmount: { fontSize: 28, fontWeight: '800', letterSpacing: -0.8, marginTop: 3 },
    totalBlock: { alignItems: 'flex-end', paddingBottom: 3 },
    totalLabel: { color: colors.secondaryText, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
    totalAmount: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 3 },
    progressTrack: { height: 8, marginTop: 15, marginBottom: 8, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.border },
    progressFill: { height: '100%', borderRadius: 10 },
    spentNote: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    secondaryText: { color: colors.secondaryText, fontSize: 12, lineHeight: 18 },
    statusText: { fontSize: 11, fontWeight: '700' },
    budgetAction: { minHeight: 43, marginTop: 14, borderRadius: 13, backgroundColor: colors.softBlue, justifyContent: 'center', alignItems: 'center' },
    budgetActionText: { color: ACCENT, fontWeight: '700', fontSize: 13 },
    sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 21, marginBottom: 9 },
    itemHeadingActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    itemCount: { color: colors.secondaryText, fontSize: 12 },
    quickList: { gap: 8, paddingRight: 20 },
    quickChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    quickChipText: { color: ACCENT, fontSize: 12, fontWeight: '600' },
    emptyState: { padding: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16 },
    emptyTitle: { color: colors.text, fontWeight: '700', marginBottom: 4 },
    itemList: { gap: 9 },
    itemCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, minHeight: 68, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    itemIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
    itemInitials: { color: ACCENT, fontSize: 11, fontWeight: '800' },
    itemInfo: { flex: 1, minWidth: 0, gap: 3 },
    itemName: { color: colors.text, fontSize: 14, fontWeight: '700' },
    itemRight: { alignItems: 'flex-end', gap: 5 },
    itemTotal: { color: colors.text, fontSize: 13, fontWeight: '700' },
    quantityControls: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    stepButton: { width: 23, height: 23, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: colors.border },
    stepText: { color: ACCENT, fontSize: 16, fontWeight: '600', lineHeight: 19 },
    quantityText: { color: colors.secondaryText, minWidth: 10, textAlign: 'center', fontSize: 12 },
    deleteButton: { width: 23, height: 23, alignItems: 'center', justifyContent: 'center' },
    deleteText: { color: RED, fontSize: 21, lineHeight: 22 },
    errorText: { color: RED, fontSize: 12, marginTop: 10 },
    addButton: { minHeight: 48, borderRadius: 15, marginTop: 13, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
    addButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    footer: { paddingHorizontal: 20, paddingBottom: 5, backgroundColor: colors.background },
    spentRow: { minHeight: 51, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    spentLabel: { color: colors.secondaryText, fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
    spentAmount: { color: colors.text, fontSize: 18, fontWeight: '800' },
    bottomNav: { height: 42, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
    navActive: { color: ACCENT, fontWeight: '700', fontSize: 11 },
    navText: { color: colors.secondaryText, fontSize: 11 },
    modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' },
    modalKeyboard: { flex: 1, justifyContent: 'flex-end' },
    sheet: { maxHeight: '100%', paddingHorizontal: 21, paddingTop: 12, paddingBottom: 18, borderTopLeftRadius: 25, borderTopRightRadius: 25, backgroundColor: colors.background },
    sheetHandle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 16, borderRadius: 4, backgroundColor: colors.border },
    sheetHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    sheetTitle: { color: colors.text, fontSize: 21, fontWeight: '700', marginBottom: 2 },
    closeText: { color: colors.secondaryText, fontSize: 26, paddingHorizontal: 4 },
    sheetContent: { paddingBottom: 24 },
    fieldLabel: { color: colors.text, fontSize: 10, fontWeight: '800', letterSpacing: 0.7, marginTop: 16, marginBottom: 7 },
    input: { minHeight: 47, borderRadius: 12, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
    formRow: { flexDirection: 'row', gap: 12 },
    formColumn: { flex: 1 },
    lineTotal: { paddingVertical: 15, marginTop: 13, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    lineTotalAmount: { color: colors.text, fontSize: 17, fontWeight: '800' },
    primaryButton: { minHeight: 49, borderRadius: 14, marginTop: 8, backgroundColor: ACCENT, justifyContent: 'center', alignItems: 'center' },
    primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    budgetResetNote: { marginTop: 10 },
    resetButton: { minHeight: 44, marginTop: 10, borderRadius: 13, borderWidth: 1, borderColor: RED, alignItems: 'center', justifyContent: 'center' },
    resetButtonText: { color: RED, fontSize: 13, fontWeight: '700' },
    confirmationText: { marginTop: 8, marginBottom: 8 },
    confirmationMessage: { marginTop: 8, marginBottom: 6 },
    confirmationActions: { gap: 8, marginTop: 8 },
    confirmationAction: { minHeight: 47, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    confirmationPrimaryAction: { backgroundColor: ACCENT, borderColor: ACCENT },
    confirmationDestructiveAction: { borderColor: RED },
    confirmationCancelAction: { borderColor: colors.border },
    confirmationActionText: { fontSize: 13, fontWeight: '700' },
    confirmationPrimaryText: { color: '#FFFFFF' },
    confirmationDestructiveText: { color: RED },
    confirmationCancelText: { color: colors.text },
    optionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 53, paddingHorizontal: 13, marginTop: 10, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    selectedOption: { borderColor: ACCENT, backgroundColor: colors.softBlue },
    optionTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
    optionMark: { color: ACCENT, fontWeight: '800', fontSize: 16 },
    templateCard: { padding: 14, marginTop: 10, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 4 },
    savedItems: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: 4 },
    historyActions: { flexDirection: 'row', gap: 18, marginTop: 10 },
    historyAction: { minHeight: 34, justifyContent: 'center' },
    historyDeleteText: { color: RED, fontSize: 13, fontWeight: '700' },
    historyItemCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, marginTop: 10, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    historyItemInfo: { flex: 1, paddingVertical: 14, gap: 4 },
    historySectionTitle: { marginTop: 24 },
  });
}

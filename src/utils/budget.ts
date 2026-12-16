export type Currency = 'USD' | 'ZWG';
export type BalanceStatus = 'no-budget' | 'over-budget' | 'healthy' | 'caution' | 'low';

export function parseMoneyCents(value: string): number | null {
  const normalized = value.trim().replace(/,/g, '.');
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return null;
  const [whole, fraction = ''] = normalized.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatMoney(cents: number, currency: Currency): string {
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat(currency === 'ZWG' ? 'en-ZW' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function getBalanceStatus(budgetCents: number, remainingCents: number): BalanceStatus {
  if (budgetCents <= 0) return 'no-budget';
  if (remainingCents < 0) return 'over-budget';
  const remainingPercent = (remainingCents / budgetCents) * 100;
  if (remainingPercent > 50) return 'healthy';
  if (remainingPercent >= 5) return 'caution';
  return 'low';
}

import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoney, getBalanceStatus, parseMoneyCents } from '../src/utils/budget.ts';

test('money input converts to integer minor units and rejects invalid precision', () => {
  assert.equal(parseMoneyCents('42'), 4200);
  assert.equal(parseMoneyCents('1.5'), 150);
  assert.equal(parseMoneyCents('1,25'), 125);
  assert.equal(parseMoneyCents('-1.00'), null);
  assert.equal(parseMoneyCents('1.234'), null);
  assert.equal(parseMoneyCents('90071992547410.00'), null);
});

test('balance state handles zero budget and allows negative remaining balance', () => {
  assert.equal(getBalanceStatus(0, 0), 'no-budget');
  assert.equal(getBalanceStatus(10000, -1), 'over-budget');
});

test('balance state uses the specified remaining-budget thresholds', () => {
  assert.equal(getBalanceStatus(10000, 5001), 'healthy');
  assert.equal(getBalanceStatus(10000, 5000), 'caution');
  assert.equal(getBalanceStatus(10000, 500), 'caution');
  assert.equal(getBalanceStatus(10000, 499), 'low');
});

test('currency formatting labels ZiG and US dollar amounts', () => {
  assert.match(formatMoney(12345, 'ZWG'), /ZWG/);
  assert.match(formatMoney(12345, 'USD'), /\$/);
});

// Run: node tools/test_tax_export.js
const assert = require('assert');
const { summarise } = require('../js/tax-export.js');
const order = (id, order_date, pfood, paid, method) => ({ id, order_date, qty: 1, pfood, pextra: 10000, disc: 5000, paid, method });
const orders = [
  order(2, '2027-01-04', 100000, 105000, 'Cash'),
  order(1, '2026-12-31', 130000, 0, ''),
  order(3, '2027-01-03', 130000, 135000, 'Transfer'),   // Sunday: same week as 31 Dec, different year
];
const iso = d => d.toISOString().slice(0, 10);

assert.deepStrictEqual(summarise(orders, 'day').map(r => iso(r.from)), ['2026-12-31', '2027-01-03', '2027-01-04']);
const weeks = summarise(orders, 'week');
assert.deepStrictEqual(weeks.map(r => [iso(r.from), iso(r.to), r.orders, r.total]),
  [['2026-12-28', '2027-01-03', 2, 270000], ['2027-01-04', '2027-01-10', 1, 105000]]);
assert.deepStrictEqual(summarise(orders, 'month').map(r => [iso(r.from), iso(r.to), r.paid, r.owed]),
  [['2026-12-01', '2026-12-31', 0, 135000], ['2027-01-01', '2027-01-31', 240000, 0]]);
const years = summarise(orders, 'year');
assert.deepStrictEqual(years.map(r => [r.orders, r.cash, r.transfer]), [[1, 0, 0], [2, 105000, 135000]]);
const expenses = [
  { id: 1, expense_date: '2026-12-31', amount: 40000, vat: 3000 },
  { id: 2, expense_date: '2027-02-10', amount: 25000, vat: 0 },   // a month with no orders still shows
];
assert.deepStrictEqual(summarise(orders, 'month', expenses).map(r => [iso(r.from), r.orders, r.paid, r.spent, r.vat, r.net]), [
  ['2026-12-01', 1, 0, 40000, 3000, -40000],
  ['2027-01-01', 2, 240000, 0, 0, 240000],
  ['2027-02-01', 0, 0, 25000, 0, -25000],
]);
console.log('tax export totals ok');

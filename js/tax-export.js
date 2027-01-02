/* Builds the Excel tax report from the orders and expenses tables. summarise() is pure so it can be checked in Node. */
(function (root) {
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var SUMS = ['orders', 'meals', 'food', 'extras', 'discount', 'total', 'paid', 'owed', 'cash', 'transfer', 'other', 'spent', 'vat', 'net'];

  // Excel has no time zones, so dates are built in UTC to stop them shifting a day
  function day(s) { var p = s.split('-'); return new Date(Date.UTC(+p[0], p[1] - 1, +p[2])); }
  function plus(d, n) { return new Date(d.getTime() + n * 86400000); }

  function money(o) {
    var total = (o.pfood || 0) + (o.pextra || 0) - (o.disc || 0), paid = o.paid || 0;
    return { orders: 1, meals: o.qty || 0, food: o.pfood || 0, extras: o.pextra || 0, discount: o.disc || 0, total: total, paid: paid,
      owed: Math.max(0, total - paid), cash: o.method === 'Cash' ? paid : 0, transfer: o.method === 'Transfer' ? paid : 0,
      other: o.method === 'Cash' || o.method === 'Transfer' ? 0 : paid, spent: 0, vat: 0, net: paid };
  }

  function cost(e) {
    var m = { spent: e.amount || 0, vat: e.vat || 0, net: -(e.amount || 0) };
    SUMS.forEach(function (k) { if (!(k in m)) m[k] = 0; });
    return m;
  }

  var PERIODS = {
    day: function (d) { return [d, d]; },
    week: function (d) { var mon = plus(d, -((d.getUTCDay() + 6) % 7)); return [mon, plus(mon, 6)]; },
    month: function (d) { var y = d.getUTCFullYear(), m = d.getUTCMonth(); return [new Date(Date.UTC(y, m, 1)), new Date(Date.UTC(y, m + 1, 0))]; },
    year: function (d) { var y = d.getUTCFullYear(); return [new Date(Date.UTC(y, 0, 1)), new Date(Date.UTC(y, 11, 31))]; }
  };

  function sortOrders(orders) {
    return orders.slice().sort(function (a, b) { return a.order_date < b.order_date ? -1 : a.order_date > b.order_date ? 1 : a.id - b.id; });
  }

  function sortExpenses(expenses) {
    return expenses.slice().sort(function (a, b) { return a.expense_date < b.expense_date ? -1 : a.expense_date > b.expense_date ? 1 : a.id - b.id; });
  }

  // a period appears if it has either a sale or an expense
  function summarise(orders, period, expenses) {
    var rows = [], byKey = {};
    function addTo(date, m) {
      var span = PERIODS[period](day(date)), key = span[0].getTime(), row = byKey[key];
      if (!row) {
        row = byKey[key] = { from: span[0], to: span[1] };
        SUMS.forEach(function (k) { row[k] = 0; });
        rows.push(row);
      }
      SUMS.forEach(function (k) { row[k] += m[k]; });
    }
    orders.forEach(function (o) { addTo(o.order_date, money(o)); });
    (expenses || []).forEach(function (e) { addTo(e.expense_date, cost(e)); });
    return rows.sort(function (a, b) { return a.from - b.from; });
  }

  var MONEY = '#,##0', DATE = 'dd/mm/yyyy';
  function col(header, key, width, fmt) { return { header: header, key: key, width: width, style: fmt ? { numFmt: fmt } : {} }; }

  var SUM_COLS = [col('Orders', 'orders', 9), col('Meals', 'meals', 9), col('Food', 'food', 14, MONEY), col('Extras and drinks', 'extras', 18, MONEY),
    col('Discounts', 'discount', 12, MONEY), col('Total sales', 'total', 15, MONEY), col('Paid', 'paid', 15, MONEY), col('Outstanding', 'owed', 13, MONEY),
    col('Paid by cash', 'cash', 14, MONEY), col('Paid by transfer', 'transfer', 17, MONEY), col('Paid, method not recorded', 'other', 26, MONEY),
    col('Expenses', 'spent', 13, MONEY), col('VAT on receipts', 'vat', 16, MONEY), col('Paid less expenses', 'net', 20, MONEY)];

  function sheet(wb, name, columns, rows, totalled) {
    var ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = columns;
    rows.forEach(function (r) { ws.addRow(r); });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } };
    ws.getRow(1).font = { bold: true };
    if (totalled && rows.length) {
      // a blank row keeps the totals out of the filter and sort range
      ws.addRow({});
      var total = ws.addRow({});
      total.font = { bold: true };
      total.getCell(1).value = 'TOTAL';
      columns.forEach(function (c, i) {
        if (totalled.indexOf(c.key) < 0) return;
        var letter = ws.getColumn(i + 1).letter;
        var sum = rows.reduce(function (s, r) { return s + (r[c.key] || 0); }, 0);
        // ExcelJS drops a cached result of 0, which some viewers then show as blank
        total.getCell(i + 1).value = sum ? { formula: 'SUM(' + letter + '2:' + letter + (rows.length + 1) + ')', result: sum } : 0;
      });
    }
    return ws;
  }

  function vietnam(ts) { return ts ? new Date(Date.parse(ts) + 7 * 3600000) : null; }

  function itemName(it) { return it.label || it.value || ''; }

  function buildTaxWorkbook(ExcelJS, orders, expenses, now) {
    var wb = new ExcelJS.Workbook(), sorted = sortOrders(orders), lines = [];
    wb.creator = 'Lovely Oven'; wb.created = now;

    sheet(wb, 'Orders', [col('Date', 'date', 12, DATE), col('Day', 'dow', 6), col('Order no.', 'id', 10), col('Customer', 'customer', 24),
      col('Meals', 'meals', 8), col('Food ordered', 'foodText', 50), col('Food', 'food', 13, MONEY), col('Extras ordered', 'extraText', 30),
      col('Extras and drinks', 'extras', 18, MONEY), col('Discount', 'discount', 11, MONEY), col('Order total', 'total', 14, MONEY),
      col('Paid', 'paid', 13, MONEY), col('Outstanding', 'owed', 13, MONEY), col('Payment method', 'method', 17), col('Notes', 'notes', 36),
      col('Entered (Vietnam time)', 'entered', 22, 'dd/mm/yyyy hh:mm'), col('Reference', 'oid', 18)],
    sorted.map(function (o) {
      var m = money(o), d = day(o.order_date);
      (o.items || []).forEach(function (it) {
        lines.push({ date: d, id: o.id, customer: o.customer, item: itemName(it), detail: it.detail || '', qty: it.qty, price: it.price, line: it.qty * it.price });
      });
      return { date: d, dow: DAYS[d.getUTCDay()], id: o.id, customer: o.customer, meals: m.meals, foodText: o.food || '', food: m.food,
        extraText: o.extra || '', extras: m.extras, discount: m.discount, total: m.total, paid: m.paid, owed: m.owed, method: o.method || '',
        notes: o.notes || '', entered: vietnam(o.created_at), oid: o.oid || '' };
    }), ['meals', 'food', 'extras', 'discount', 'total', 'paid', 'owed']);

    [['Daily totals', 'day', [col('Date', 'from', 12, DATE)]],
      ['Weekly totals', 'week', [col('Week from (Mon)', 'from', 17, DATE), col('Week to (Sun)', 'to', 15, DATE)]],
      ['Monthly totals', 'month', [col('Month', 'from', 12, 'mmm yyyy')]],
      ['Yearly totals', 'year', [col('Year', 'from', 8, 'yyyy')]]
    ].forEach(function (s) { sheet(wb, s[0], s[2].concat(SUM_COLS), summarise(orders, s[1], expenses), SUMS); });

    sheet(wb, 'Items', [col('Date', 'date', 12, DATE), col('Order no.', 'id', 10), col('Customer', 'customer', 24), col('Item', 'item', 42),
      col('Details', 'detail', 50), col('Quantity', 'qty', 10), col('Unit price', 'price', 13, MONEY), col('Line total', 'line', 13, MONEY)], lines);

    sheet(wb, 'Expenses', [col('Date', 'date', 12, DATE), col('Vendor', 'vendor', 34), col('Category', 'category', 16), col('Amount', 'amount', 14, MONEY),
      col('VAT on receipt', 'vat', 16, MONEY), col('Notes', 'notes', 40), col('Receipt photo saved', 'receipt', 21), col('Entered (Vietnam time)', 'entered', 22, 'dd/mm/yyyy hh:mm')],
    sortExpenses(expenses).map(function (e) {
      return { date: day(e.expense_date), vendor: e.vendor || '', category: e.category || '', amount: e.amount || 0, vat: e.vat || 0, notes: e.notes || '',
        receipt: e.receipt_path ? 'Yes' : 'No', entered: vietnam(e.created_at) };
    }), ['amount', 'vat']);

    var notes = wb.addWorksheet('Notes');
    notes.getColumn(1).width = 110;
    ['Lovely Oven: sales and expenses report',
      'Created ' + new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 16).replace('T', ' ') + ' (Vietnam time)',
      sorted.length ? sorted.length + ' orders, dated ' + sorted[0].order_date + ' to ' + sorted[sorted.length - 1].order_date : 'No orders',
      expenses.length + ' expenses',
      'All amounts are in Vietnamese dong (VND).',
      'Sales are grouped by order date. The date money was received is not recorded.',
      'Expenses are grouped by the date on the expense. Receipt photos are kept in the system and are not in this file.',
      'Paid less expenses is money received minus expenses, before tax.',
      'Orders dated in the future are pre-orders and are included.',
      'Orders deleted from the system, and meals removed or refunded, no longer appear.',
      'The Items sheet shows what was chosen when the order was entered; orders without an item breakdown are not listed there. The Orders sheet holds the correct totals.'
    ].forEach(function (t) { notes.addRow([t]).getCell(1).alignment = { wrapText: true, vertical: 'top' }; });
    notes.getRow(1).font = { bold: true };
    return wb;
  }

  var api = { summarise: summarise, buildTaxWorkbook: buildTaxWorkbook };
  if (typeof module !== 'undefined') module.exports = api; else root.TaxExport = api;
})(this);

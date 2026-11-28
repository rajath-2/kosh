import { layoutRows, parseReceiptText, checkTotals } from '../BillSplitService';

const at = (text: string, top: number, left: number) => ({ text, frame: { top, left, height: 20 } });

test('layoutRows rejoins a column-split receipt into printed rows', () => {
  // ML Kit order: the names column, then the prices column
  const lines = [at('Paneer Tikka', 100, 10), at('Butter Naan', 130, 10), at('Grand Total', 190, 10),
    at('320.00', 102, 300), at('120.00', 128, 300), at('440.00', 191, 300)];
  expect(layoutRows(lines)).toEqual(['Paneer Tikka  320.00', 'Butter Naan  120.00', 'Grand Total  440.00']);
  expect(layoutRows([{ text: 'a' }, { text: 'b' }])).toEqual(['a', 'b']); // no geometry: reading order kept
});

test('parseReceiptText reads items, qty, tax and grand total; skips metadata and payment rows', () => {
  const r = parseReceiptText([
    'Spice Garden', 'GSTIN 29ABCDE1234F1Z5', 'Ph: 9876543210', 'Bill No 1042  Table 7', 'Item Qty Rate Amount',
    'Paneer Tikka 1 320.00 320.00', 'Butter Naan 4 30.00 120.00', 'Sweet Lassi  Rs. 90',
    'Sub Total 530.00', 'CGST 2.5% 13.25', 'SGST 2.5% 13.25', 'Grand Total: 556.50', 'Cash 600.00', 'Change 43.50',
  ].join('\n'))!;
  expect(r.items).toEqual([
    { name: 'Paneer Tikka', price: 32000, quantity: 1 },
    { name: 'Butter Naan', price: 12000, quantity: 4 },
    { name: 'Sweet Lassi', price: 9000, quantity: 1 },
  ]);
  expect(r).toMatchObject({ tax: 2650, tip: 0, total: 55650 });
  expect(checkTotals(r).ok).toBe(true);
});

test('parseReceiptText: no total row -> computed; no items -> null', () => {
  expect(parseReceiptText('Tea 20\nSamosa 2 30')!.total).toBe(5000);
  expect(parseReceiptText('Thank you\nVisit again')).toBeNull();
});

test('real tilted CCD receipt: Rs. tokens, wrapped line totals, OCR typos, GST-details table', () => {
  const { CCD_OCR } = require('./fixtures-ccd');
  const r = parseReceiptText(CCD_OCR)!;
  expect(r.items.map(i => [i.name, i.price, i.quantity])).toEqual([
    ['Signature Choco Fantasy', 19000, 2],
    ['Cafe Frappe', 47600, 4],
    ['Chilli Cheese Toast M', 5700, 1],
    ['Cold Coffee Vanilla Flavour', 26190, 1],
    ['Spanish Cold Breu', 15200, 1],
    ['PRINGLES POTATO SR CR N ONI', 16095, 1],
    ['JOIE ROASTED ALHOND MRP 60', 11428, 2],
    ['NUTS N SEEDS SNACK BAR', 30476, 4],
    ['Nutty Fud9e Di u Brounie', 8600, 1],
    ['RUSH MANGO PASSION330NL MRP', 11428, 1],
  ]);
  expect(r.tax).toBe(9586);
  expect(r.total).toBe(201300);
  expect(checkTotals(r).ok).toBe(true);
});

describe('other common receipt layouts', () => {
  const names = (t: string) => parseReceiptText(t)!.items.map(i => [i.name, i.price, i.quantity]);

  test('restaurant: qty first, whole-rupee prices, service charge + GST %, "/-" amounts', () => {
    const t = ['Hotel Sri Krishna', 'Bill No: 4521   Table: 6', 'Qty Item Amount',
      '2 Masala Dosa 160', '1 Filter Coffee 40', '3 Butter Naan 105/-',
      'Sub Total 305', 'Service Charge 10% 30.50', 'CGST @2.5% 7.63', 'SGST @2.5% 7.63', 'Total Amount: 350.76/-'].join('\n');
    expect(names(t)).toEqual([['Masala Dosa', 16000, 2], ['Filter Coffee', 4000, 1], ['Butter Naan', 10500, 3]]);
    const r = parseReceiptText(t)!;
    expect(r).toMatchObject({ tax: 4576, total: 35076 });
    expect(checkTotals(r).ok).toBe(true);
  });

  test('supermarket: name, qty, rate, amount columns with sizes in names; amount due', () => {
    const t = ['DMART', 'Particulars Qty Rate Value', 'TOOR DAL 1KG 1 145.00 145.00', 'AMUL BUTTER 500G 2 275.00 550.00',
      'TATA SALT 1KG 1 28.00 28.00', 'Items: 3  Qty: 4', 'Amount Due 723.00', 'Card 723.00'].join('\n');
    expect(names(t)).toEqual([['TOOR DAL 1KG', 14500, 1], ['AMUL BUTTER 500G', 55000, 2], ['TATA SALT 1KG', 2800, 1]]);
    expect(parseReceiptText(t)!.total).toBe(72300);
  });
});

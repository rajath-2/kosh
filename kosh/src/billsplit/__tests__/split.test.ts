import { makeTestDb } from '@/test/db';
import {
  buildItemsPrompt, checkTotals, parseItemsResponse, saveBill,
} from '../BillSplitService';
import { toPaise } from '@/format/currency';

test('parses LLM items JSON (rupees in, integer paise out)', () => {
  const raw = 'Sure! {"items":[{"name":"Pizza","price":450,"quantity":1},{"name":"Coke","price":120.5,"quantity":2}],"tax":54,"tip":0,"total":745}';
  const r = parseItemsResponse(raw)!;
  expect(r.items).toEqual([{ name: 'Pizza', price: 45000, quantity: 1 }, { name: 'Coke', price: 12050, quantity: 2 }]);
  expect(r.tax).toBe(5400);
  expect(r.total).toBe(74500);
});

test('accepts quoted / formatted amounts', () => {
  expect(toPaise('1,250.50')).toBe(125050);
  expect(toPaise('₹450')).toBe(45000);
  expect(toPaise('Rs. 45')).toBe(4500);
  expect(toPaise('abc')).toBeNaN();
  const r = parseItemsResponse('{"items":[{"name":"A","price":"1,250.50","quantity":"2"}],"total":"INR 1250.50"}')!;
  expect(r.items).toEqual([{ name: 'A', price: 125050, quantity: 2 }]);
  expect(r.total).toBe(125050);
});

test('rejects garbage', () => {
  expect(parseItemsResponse('no json')).toBeNull();
  expect(parseItemsResponse('{"items":[]}')).toBeNull();
  expect(parseItemsResponse('{"items":"x"}')).toBeNull();
  expect(parseItemsResponse('{"items":[{"name":"A","price":-5}]}')).toBeNull();
  expect(parseItemsResponse('{"items":[{"name":"","price":5}]}')).toBeNull();
});

test('drops invalid rows, defaults quantity/tax/tip', () => {
  const r = parseItemsResponse('{"items":[{"name":"A","price":10},{"name":"B","price":"x"}]}')!;
  expect(r.items).toEqual([{ name: 'A', price: 1000, quantity: 1 }]);
  expect(r.tax).toBe(0);
});

test('checkTotals flags a mismatch', () => {
  const e = { items: [{ name: 'A', price: 2000, quantity: 2 }], tax: 100, tip: 0, total: 2100 }; // price is the line total
  expect(checkTotals(e)).toEqual({ ok: true, expected: 2100 });
  expect(checkTotals({ ...e, total: 3000 }).ok).toBe(false);
  expect(checkTotals({ ...e, total: 2101 }).ok).toBe(true); // receipt round-off slack
});

test('prompt clips long OCR text', () => {
  expect(buildItemsPrompt('x'.repeat(10000)).length).toBeLessThan(4000);
});

test('saveBill persists bill and items', async () => {
  const db = await makeTestDb();
  const bill = await saveBill({ items: [{ name: 'Pizza', price: 90000, quantity: 2 }], tax: 100, tip: 0, total: 90100 }, 'file:///r.jpg', db);
  expect(bill.totalAmount).toBe(90100);
  expect(bill.taxAmount).toBe(100);
  expect(bill.imageRef).toBe('file:///r.jpg');
  const items = await bill.items.fetch();
  expect(bill.id).toBeTruthy();
  expect(items.map(i => [i.itemName, i.price, i.quantity])).toEqual([['Pizza', 90000, 2]]);
});

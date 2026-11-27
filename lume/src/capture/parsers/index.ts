import { ParsedCapture } from '../types';
import { parseBankOfBaroda } from './bankOfBaroda';
import { parseKotak } from './kotak';

export interface Parser {
  id: string;
  match: (source: string) => boolean;   // sender id / package name
  parse: (text: string) => ParsedCapture | null;
}

// Only allowlisted senders reach here, so a bank-wide substring is enough (Kotak: KOTAKB/KOTAKD, BoB: BOBSMS/BOBTXN).
export const SMS_PARSERS: Parser[] = [
  { id: 'BOB', match: s => s.includes('BOB'), parse: parseBankOfBaroda },
  { id: 'KOTAK', match: s => s.includes('KOTAK'), parse: parseKotak },
  // HDFCBK, SBIINB, ICICIBK — templates pending (credit + debit)
];

export function parseForSource(source: string, text: string, receivedAt: number = Date.now()): ParsedCapture | null {
  const parser = SMS_PARSERS.find(p => p.match(source));
  const parsed = parser ? parser.parse(text) : null;
  if (!parsed) return null;
  // No date in the text (NaN), or a date only (local midnight) for the day it arrived: the receive time is the
  // real time. Dedup and transfer pairing use 5-minute windows, so midnight would never match the notification.
  const d = new Date(parsed.timestamp);
  const dateOnlyToday = d.getHours() + d.getMinutes() + d.getSeconds() + d.getMilliseconds() === 0
    && d.toDateString() === new Date(receivedAt).toDateString();
  return Number.isNaN(parsed.timestamp) || dateOnlyToday ? { ...parsed, timestamp: receivedAt } : parsed;
}

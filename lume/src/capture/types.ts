export interface ParsedCapture {
  amount: number;                          // paise
  direction: 'debit' | 'credit';
  merchantRaw: string;                     // recipient (debit) or sender (credit), when present
  upiRefNo?: string;
  timestamp: number;                       // ms epoch
  accountTail?: string;                    // YOUR receiving account (e.g. Kotak AC X4321)
  senderVpa?: string;                      // sender VPA (credit only)
  senderAccountTail?: string;              // sender account tail (credit only)
  counterpartyAccountTail?: string;        // recipient account tail (debit only)
}

export type CaptureChannel = 'notification' | 'sms' | 'telegram_bot' | 'manual_entry';
export type ParserResult = ParsedCapture | null;

// Bank dropdown -> SMS sender / bank-app notification package used for source attribution.
// notificationPackage must also be in ALLOWED_NOTIFICATION_PACKAGES (UPI apps are not bank-specific, so they stay unattributed).
export const BANKS: { label: string; sender: string | null; notificationPackage: string | null }[] = [
  { label: 'HDFC', sender: 'HDFCBK', notificationPackage: 'com.snapwork.hdfc' },
  { label: 'SBI', sender: 'SBIINB', notificationPackage: 'com.sbi.lotusintouch' },
  { label: 'ICICI', sender: 'ICICIBK', notificationPackage: 'com.csam.icici.bank.imobile' },
  { label: 'Kotak', sender: 'KOTAK', notificationPackage: 'com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge' }, // sender covers KOTAKB/KOTAKD; Kotak 811 app (the main app com.msf.kbank.mobile is still captured, just unattributed)
  { label: 'BoB', sender: 'BOB', notificationPackage: 'com.bankofbaroda.mconnect' }, // sender covers BOBSMS/BOBTXN
  { label: 'Other', sender: null, notificationPackage: null },
];

/** An account is named after its bank, or after the sender picked for a bank that isn't listed. */
export const accountLabel = (bank: (typeof BANKS)[number], sender: string | null, tail: string) => `${bank.sender ? bank.label : sender ?? bank.label} ${tail}`;

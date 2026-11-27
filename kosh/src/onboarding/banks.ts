// Bank dropdown -> SMS sender / bank-app notification package used for source attribution.
// notificationPackage must also be in ALLOWED_NOTIFICATION_PACKAGES (UPI apps are not bank-specific, so they stay unattributed).
export const BANKS: { label: string; sender: string | null; notificationPackage: string | null }[] = [
  { label: 'HDFC', sender: 'HDFCBK', notificationPackage: 'com.snapwork.hdfc' }, // unverified — confirm on device
  { label: 'SBI', sender: 'SBIINB', notificationPackage: 'com.sbi.lotusintouch' }, // unverified — confirm on device
  { label: 'ICICI', sender: 'ICICIBK', notificationPackage: 'com.csam.icici.bank.imobile' }, // unverified — confirm on device
  { label: 'Kotak', sender: 'KOTAK', notificationPackage: 'com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge' }, // sender covers KOTAKB/KOTAKD; Kotak 811 app (the main app com.msf.kbank.mobile is still captured, just unattributed)
  { label: 'BoB', sender: 'BOB', notificationPackage: 'com.bankofbaroda.mconnect' }, // sender covers BOBSMS/BOBTXN; package verified installed 2026-11-27
  { label: 'Other', sender: null, notificationPackage: null },
];

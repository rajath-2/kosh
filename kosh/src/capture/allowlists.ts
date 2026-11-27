// Notification packages — UPI apps + decided banks. Extend per plan §3.1.
export const ALLOWED_NOTIFICATION_PACKAGES = [
  'com.google.android.apps.nbu.paisa.user', // GPay
  'com.phonepe.app',                        // PhonePe
  'net.one97.paytm',                        // Paytm (verified on device 2026-11-27)
  'in.org.npci.upiapp',                     // BHIM — unverified — confirm on device
  'com.snapwork.hdfc',                      // HDFC — unverified — confirm on device
  'com.sbi.lotusintouch',                   // SBI YONO — unverified — confirm on device
  'com.csam.icici.bank.imobile',            // ICICI iMobile — unverified — confirm on device
  'com.msf.kbank.mobile',                   // Kotak — unverified — confirm on device
  'com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge', // Kotak 811 (verified installed 2026-11-27)
  'com.bankofbaroda.mconnect',              // Bank of Baroda bob World — unverified — confirm on device
];

// SMS senders, matched via includes() for DLT prefixes (e.g. JD-KOTAKD-S). Kotak/BoB verified from a real inbox 2026-11-27; HDFC/SBI/ICICI unverified.
export const ALLOWED_SMS_SENDERS = ['HDFCBK', 'SBIINB', 'ICICIBK', 'KOTAKB', 'KOTAKD', 'BOBSMS', 'BOBTXN'];
export const isAllowedSmsSender = (sender: string) => ALLOWED_SMS_SENDERS.some(code => sender.includes(code));

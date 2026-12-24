import { sourceKey } from './learnedTemplates';

// Notification packages — UPI apps + decided banks. Extend per plan §3.1.
export const ALLOWED_NOTIFICATION_PACKAGES = [
  'com.google.android.apps.nbu.paisa.user', // GPay
  'com.phonepe.app',                        // PhonePe
  'net.one97.paytm',                        // Paytm
  'in.org.npci.upiapp',                     // BHIM
  'com.snapwork.hdfc',                      // HDFC
  'com.sbi.lotusintouch',                   // SBI YONO
  'com.csam.icici.bank.imobile',            // ICICI iMobile
  'com.msf.kbank.mobile',                   // Kotak
  'com.kotak811mobilebankingapp.instantsavingsupiscanandpayrecharge', // Kotak 811
  'com.bankofbaroda.mconnect',              // Bank of Baroda bob World
];

// SMS senders, matched via includes() for DLT prefixes (e.g. JD-KOTAKD-S).
export const ALLOWED_SMS_SENDERS = ['HDFCBK', 'SBIINB', 'ICICIBK', 'KOTAKB', 'KOTAKD', 'BOBSMS', 'BOBTXN'];
/** `linked`: senders the user picked for their own accounts, matched whole. A phone number is never allowed, so personal SMS stay unread. */
export const isAllowedSmsSender = (sender: string, linked: string[] = []) =>
  ALLOWED_SMS_SENDERS.some(code => sender.includes(code)) || (/[A-Z]{3}/.test(sender) && linked.includes(sourceKey('sms', sender)));

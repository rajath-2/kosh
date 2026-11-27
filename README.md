# Kosh

Private, on-device budgeting from your notifications.

Kosh is an open-source, Android-only budget tracker that turns the notifications and bank SMS your banking and UPI apps already send into a categorized expense ledger. Parsing and categorization happen on the phone; there is no backend and no account. Transfers between your own accounts and money sent to family or friends are detected and kept out of spending totals, separately from each other.

Licensed under MIT. Distributed outside the Play Store (sideload the APK).

## Features

- **Capture** from bank/UPI app notifications (notification listener) and bank SMS (foreground service + static receiver, so capture survives the app being closed).
- **Parsing:** regex parsers for Bank of Baroda and Kotak credit and debit messages (UPI, card, NEFT). Anything else goes to LLM extraction (or your manual fill), and Kosh learns that message shape per sender so the next one parses without the model.
- **Dedup:** one payment seen by several sources (UPI-app notification, bank-app notification, bank SMS) becomes one row, whichever arrives first.
- **Own-account attribution, transfer detection** (direct and debit/credit pair matching) and **money-sent labeling** for contacts.
- **Categorization:** merchant map, then the on-device LLM, then an actionable fallback notification (quick reply) when unsure; manual correction in-app and swipe-to-categorize.
- **Manual entry**, account balances (with opening balance), contact editing.
- **On-device LLM:** Gemma 3 1B via `llama.rn`, an optional download from Settings.
- **Budgets and alerts**, plus screens: Home, History, Transfers, Trends, Settings.
- **Bill splitting:** receipt photo, on-device OCR (ML Kit), item assignment per person, settlement. Only your share counts toward budgets.
- **App lock** (device biometric/passcode, re-asked on every return to the app) and **password-protected backup/restore**.
- **Your controls:** separate switches for reading SMS, reading app notifications, and each on-device AI feature (reading new message formats, suggesting categories, Trends insights).
- **Interface:** frosted-glass sheets, light and dark themes, pull to refresh, and a Home donut that flips between monthly spending and total balance against the month's peak.

## Limits (read before relying on it)

- Android only.
- Parsers are verified against a real Bank of Baroda and Kotak SMS inbox. Other banks rely on the LLM / learned shapes and are untested on real messages.
- Kotak and Bank of Baroda SMS senders and the GPay, PhonePe, Paytm, Kotak 811 and bob World packages are verified on a real device; the other banks' entries in the allowlists are not.
- Developed and tested on one Android 17 phone; other devices and Android versions are untested.

## Privacy

Your financial data is never sent anywhere. Kosh's own code makes no network requests except the optional, user-initiated Gemma model download from Hugging Face (started from Settings). The app has `allowBackup="false"`; OCR and the LLM run on-device.

Only transactions are read: bank SMS senders and an allowlist of bank/UPI apps. Personal SMS and messaging apps (WhatsApp, Telegram, email) are never read. Before a message is stored, account/card numbers and balances are cut from it; only the transaction (amount, counterparty, reference, time) is kept.

**Backups are password-protected.** Exports are encrypted with a password you choose (scrypt key derivation, XChaCha20-Poly1305). Without the password a backup cannot be opened, including by you. Older unencrypted backups can still be imported. The database on the phone relies on Android's device encryption and app sandbox; it is not separately encrypted.

## Permissions and why

| Permission | Why |
|---|---|
| Notification access | Read bank/UPI app notifications to log transactions. |
| SMS (receive) | Read bank SMS as a second capture channel. |
| Battery optimization exemption | Keeps the listener and SMS service alive in the background. |
| Photos/camera picker | Choose a receipt for bill splitting. |
| Biometric | App lock. |
| POST_NOTIFICATIONS | Fallback quick-reply notification and overspend alerts. |
| FOREGROUND_SERVICE / FOREGROUND_SERVICE_DATA_SYNC | Keeps the SMS listener running. |
| RECEIVE_BOOT_COMPLETED | Restart capture after a reboot. |
| INTERNET | Optional model download only. |
| VIBRATE | Haptics. |
| READ_SMS | Read bank SMS alongside RECEIVE_SMS. |
| WAKE_LOCK | Keep the device awake briefly while processing a capture. |
| USE_FINGERPRINT | Legacy biometric permission for app lock. |
| READ/WRITE_EXTERNAL_STORAGE (maxSdkVersion 32) | Declared in the manifest; Kosh does not need them for its own features. |

The external-storage permissions (maxSdkVersion 32) are declared in Kosh's own manifest, inherited from the Expo/React Native template; no Kosh feature uses them and they may be removed in a later change. `SYSTEM_ALERT_WINDOW` is declared only in debug builds (the React Native dev menu overlay needs it), not in release builds. RECORD_AUDIO is explicitly removed. Libraries may add further permissions at build time.

These are sensitive permissions that Play Store policy restricts, which is why Kosh is sideloaded and open source so you can audit what it does with them.

## Device setup

1. Install the APK (GitHub Releases) or a build from source.
2. On first run, grant **Notification access** (system settings page opens), **SMS**, and exempt Kosh from **battery optimization**.
3. Add your own accounts so transfers and balances attribute correctly.
4. Optional: Settings, download the on-device model.

## Build from source

Requirements: Node 22, JDK 17, Android SDK.

```bash
cd lume
npm ci
npx expo run:android          # debug build on a connected device/emulator
# or
cd android && ./gradlew assembleRelease
```

`android/` is committed; do not run `expo prebuild` (it would overwrite the manual native changes).

Tests: `cd lume && npm test` (also `npx tsc --noEmit`).

### Release signing

Without signing env vars, `assembleRelease` produces a debug-signed APK (fine locally). To sign, set:
`KOSH_KEYSTORE_PATH`, `KOSH_STORE_PASSWORD`, `KOSH_KEY_ALIAS`, `KOSH_KEY_PASSWORD`.

Generate a keystore (never commit it; `*.jks` is gitignored) and keep it backed up: an update only installs over an existing copy when it is signed with the same key.

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore kosh-release.jks \
  -alias kosh -keyalg RSA -keysize 4096 -validity 10000
```

Releases are built and signed locally, then attached to a GitHub Release:

```bash
cd lume/android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a   # with the four KOSH_* variables set
sha256sum app/build/outputs/apk/release/app-release.apk
```

## Architecture

capture (notification / SMS / manual) -> parse (regex, else LLM) -> dedup -> attribute (own account / contact) -> transfer detection -> categorize -> budgets and insights. Storage is WatermelonDB (SQLite) with amounts as integer paise. App code is in `lume/src`, screens in `lume/app` (Expo Router).

## Contributing

Issues welcome. PRs for parser regexes are especially useful (bank message formats change and differ); include a sanitized sample message and a test.

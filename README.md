<div align="center">

<img src=".github/media/icon.png" width="96" alt="Kosh icon" />

# Kosh

**Private, on-device budgeting from the bank SMS and notifications you already get.**

[![Latest release](https://img.shields.io/github/v/release/rajath-2/kosh?label=release)](https://github.com/rajath-2/kosh/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)
![Platform: Android](https://img.shields.io/badge/platform-Android-3DDC84)
![No backend](https://img.shields.io/badge/backend-none-lightgrey)

[Download](https://github.com/rajath-2/kosh/releases/latest) · [Features](#features) · [Privacy](#privacy) · [Build from source](#build-from-source)

</div>

---

Kosh turns the transaction alerts your bank and UPI apps already send into a categorized expense ledger. Everything (parsing, categorization, receipt OCR, the optional AI model) runs **on your phone**. There is no server, no sign-up and no analytics. Transfers between your own accounts and money sent to family are recognized and kept out of your spending.

<table>
  <tr>
    <td align="center" width="33%"><img src=".github/media/capture.gif" width="240" alt="A bank SMS is logged and categorized with one tap" /><br /><sub><b>Logged as it happens</b><br />A bank SMS arrives, Kosh asks once.</sub></td>
    <td align="center" width="33%"><img src=".github/media/categorize.gif" width="240" alt="Swiping a transaction to categorize it" /><br /><sub><b>Swipe to sort</b><br />Kosh remembers the merchant.</sub></td>
    <td align="center" width="33%"><img src=".github/media/billsplit.gif" width="240" alt="Splitting a restaurant bill from a receipt" /><br /><sub><b>Split the bill</b><br />Receipt read on-device.</sub></td>
  </tr>
  <tr>
    <td align="center"><img src=".github/media/balance.gif" width="240" alt="Home screen donut flipping from monthly spend to total balance" /><br /><sub><b>Spend and balance</b><br />Budgets at a glance.</sub></td>
    <td align="center"><img src=".github/media/trends.gif" width="240" alt="Trends: tapping November shows its total and stat pills, then opens where the money went" /><br /><sub><b>Trends</b><br />Tap a month for the details.</sub></td>
    <td align="center"><img src=".github/media/themes.gif" width="240" alt="Home screen in Material You, Coffee, Ocean and Matcha themes, light and dark" /><br /><sub><b>Your colours</b><br />Material You or a built-in theme.</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="3"><sub>All data in these clips is fictional.</sub></td>
  </tr>
</table>

## Features

**Automatic capture**
- Reads transaction alerts from bank SMS and from an allowlist of bank and UPI apps (GPay, PhonePe, Paytm, BHIM and the major bank apps).
- Capture keeps working with the app closed: a notification listener plus an SMS receiver. Any bank SMS Android held back is picked up the next time you open Kosh.
- Import bank SMS already on your phone, up to a year back.
- Bank not in the list? Add it as **Other** and pick its SMS sender from the ones on your phone.
- Settings shows when Kosh last read an SMS and a notification, and Home warns if it has lost access.
- One payment seen several times (UPI app, bank app and SMS) is merged into a single entry. If Kosh had to guess, **These were two payments** in the entry's menu splits them again.

**Understands your money**
- Built-in parsers for common bank SMS formats. Unfamiliar messages go to the on-device model or to you, and Kosh learns that message shape so the next one parses instantly.
- Transfers between your own accounts are paired and excluded from spending. Money sent to contacts gets its own category and counts as spending.
- Categories come from your past choices, then the on-device model, then a one-tap notification when Kosh is unsure.
- Refunds, and friends paying you back, reduce what you spent in the category and month of the payment they are for, instead of counting as income.
- A payment only a UPI app reported doesn't say which account it was on, so Home asks and then counts it in that balance.
- Fix any entry: amount, payee, date or account. Search and filter your history.

**Plan and review**
- Monthly budgets per category with overspend alerts.
- Trends by month and category; tap a month to see how it compares, a month-end forecast that counts bills still due, where the money went, top places and the biggest spends. Trends also suggests budgets that trim your usual spending and spots repeat payments like rent and subscriptions.
- Reminders the day before a monthly payment is usually due.
- Account balances with an opening balance, and a donut that flips between monthly spend and total balance.

**Split bills**
- Photograph or pick a receipt; items, tax and total are read with on-device OCR.
- Assign items per person (shared items split evenly). Only your share counts toward your budget, and the rest goes to an "owed to you" tracker. A split can be undone.
- When someone who owes you sends money, Kosh offers to record it as a repayment. Track what you owe others too.

**Yours to control**
- App lock with device biometrics or passcode.
- Password-encrypted backup and restore, including your category order, plus a plain CSV export for spreadsheets.
- Separate switches for SMS reading, notification reading and each on-device AI feature.
- Themes: Material You (colours from your wallpaper, the default on Android 12+), Coffee, Ocean and Matcha, each in light and dark. The app can follow the system or stay light or dark.

## Install

Kosh is distributed outside the Play Store because it uses SMS and notification-access permissions that Play policy restricts.

1. Download `kosh-<version>-arm64.apk` from the [latest release](https://github.com/rajath-2/kosh/releases/latest).
2. Optional: check it against the published checksum.
   ```bash
   sha256sum -c kosh-<version>-arm64.apk.sha256
   ```
3. Open the APK on your phone and allow installing from that source.
4. On first launch, grant **Notification access**, **SMS** and the **battery optimization** exemption (so capture survives in the background), then add your bank account. Or restore a Kosh backup instead.
5. Optional: download the on-device model from **Settings** (Gemma 3 1B, fetched once from Hugging Face).

> **Upgrading from 1.0.0 or 1.0.1:** those releases used a different app id. Export a backup, install the new version, then restore it.

## Privacy

- **Two uses of the network, both optional:** a check for a new version on GitHub once a month (you can turn it off in **Settings**) with the update download you start from it, and the on-device model download you start yourself. No backend, account, ads or analytics, and none of your data is sent.
- **Only transactions are read:** bank SMS senders (known ones, plus any you pick) and an allowlist of bank and UPI apps. Personal SMS and messaging apps (WhatsApp, Telegram, email) are never read.
- **Minimal storage:** account and card numbers and balances are removed from a message before it is stored. Only amount, counterparty, reference and time are kept.
- **Encrypted backups:** exports use a password you choose (scrypt key derivation, XChaCha20-Poly1305). Without the password a backup cannot be opened, including by you.
- On the phone, data is protected by Android's sandbox and device encryption. Android backup is disabled for the app (`allowBackup="false"`).

<details>
<summary><b>Permissions and why each is needed</b></summary>

| Permission | Why |
|---|---|
| Notification access | Read bank/UPI app notifications to log transactions. |
| `RECEIVE_SMS`, `READ_SMS` | Read bank SMS as they arrive, and import older ones when you ask. Only messages from known bank senders, or a sender you picked as your bank, are read. To help you pick, Kosh lists the names of business senders that text you about debits and credits, never their messages. |
| Battery optimization exemption | Let Android start Kosh for a new payment while it is in the background. |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC` | Run for a few seconds to record a new bank SMS. |
| `RECEIVE_BOOT_COMPLETED` | Restart capture after a reboot. |
| `WAKE_LOCK` | Stay awake briefly while processing a capture. |
| `POST_NOTIFICATIONS` | Categorize prompts, overspend alerts and bill reminders. |
| Photos / camera picker | Choose a receipt for bill splitting. |
| Biometric, `USE_FINGERPRINT` | App lock. |
| `INTERNET` | Update check and download, and the optional model download. |
| `REQUEST_INSTALL_PACKAGES` | Open the installer for an update you downloaded in Kosh. |
| `VIBRATE` | Haptics. |
| `READ/WRITE_EXTERNAL_STORAGE` (max SDK 32) | Inherited from the Expo template; not used by Kosh. |

`SYSTEM_ALERT_WINDOW` is declared only in debug builds (React Native dev menu). `RECORD_AUDIO` is explicitly removed. Libraries may add permissions at build time.
</details>

## Bank support

Kosh ships built-in parsers for common Indian bank SMS formats and listens to the major bank and UPI apps. A message it doesn't recognize goes to the on-device model or to a one-time manual fill, after which Kosh parses that message shape by itself. Bank formats vary and change, so a sanitized sample message with a parser test is the most useful contribution (see [Contributing](#contributing)).

## Limitations

- Android only.
- Tested on a small number of devices; other phones and Android versions may behave differently.
- Bank message formats outside the built-in parsers rely on the on-device model or a manual fill.
- The on-device database relies on Android's device encryption and app sandbox; it is not separately encrypted.

## Build from source

Requirements: Node 22, JDK 17, Android SDK.

```bash
cd kosh
npm ci
npx expo run:android                  # debug build on a connected device or emulator
cd android && ./gradlew assembleRelease
```

`android/` is committed with manual native changes. Do not run `expo prebuild`; it would overwrite them.

```bash
npm test -- --maxWorkers=2            # Jest (a full-parallel cold run can exhaust RAM)
npx tsc --noEmit                      # type check
```

<details>
<summary><b>Release signing</b></summary>

Without signing variables, `assembleRelease` produces a debug-signed APK (fine for local use). To sign, set `KOSH_KEYSTORE_PATH`, `KOSH_STORE_PASSWORD`, `KOSH_KEY_ALIAS` and `KOSH_KEY_PASSWORD`.

Generate a keystore once, never commit it (`*.jks` is gitignored) and back it up: updates install over an existing copy only when signed with the same key.

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore kosh-release.jks \
  -alias kosh -keyalg RSA -keysize 4096 -validity 10000
```

Releases are built and signed locally, then attached to a GitHub Release with their checksum:

```bash
cd kosh/android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
sha256sum app/build/outputs/apk/release/app-release.apk
```
</details>

## Architecture

```
capture ──► parse ──► dedup ──► attribute ──► transfer detection ──► categorize ──► budgets & trends
(SMS,       (regex,             (own account,                        (merchant map,
 notif,      learned shape,      contact)                             on-device model,
 manual)     on-device model)                                         ask the user)
```

| Layer | Choice |
|---|---|
| App | React Native + Expo, Expo Router (`kosh/app` screens, `kosh/src` logic) |
| Storage | WatermelonDB (SQLite); amounts stored as integer paise |
| On-device AI | Gemma 3 1B via `llama.rn` (optional) |
| Receipt OCR | ML Kit text recognition |
| Crypto | `@noble/ciphers` and `@noble/hashes` for backups |

## Contributing

Issues and pull requests are welcome. The most valuable ones add or fix bank message parsers: include a **sanitized** sample message (replace names, account digits and UPI IDs) and a test in `kosh/src/capture/parsers/__tests__`. Run the tests and the type check before opening a PR.

## License

[MIT](LICENSE)

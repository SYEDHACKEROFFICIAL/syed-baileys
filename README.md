# SYED BAILEYS

A JavaScript wrapper around **WhiskeySockets Baileys** with optional pairing-code handling, fresh-pair notifications, and explicitly configured WhatsApp Channel follow helpers.

> **Important:** This is a wrapper, not an independent WhatsApp protocol implementation. The underlying WhatsApp Web protocol, authentication, encryption, and socket engine are provided by `@whiskeysockets/baileys`.

## Requirements

- Node.js 20+
- A WhatsApp account you own or are authorized to link
- Network access to WhatsApp

## Install

```bash
npm install github:SYEDHACKEROFFICIAL/syed-baileys
```

## Pair using a pairing code

```js
const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} = require('syed-baileys');
const pino = require('pino');

const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
const { version } = await fetchLatestBaileysVersion();

const sock = makeWASocket({
  version,
  auth: state,
  logger: pino({ level: 'silent' }),
  printQRInTerminal: false,

  syed: {
    pairingNumber: '923001234567',
    onPairingCode: (code) => {
      console.log('Pairing code:', code.match(/.{1,4}/g)?.join('-') ?? code);
    },
    onPairingError: (error) => {
      console.error('Pairing failed:', error.message);
    },

    // Auto-follow is opt-out in this example. Set false to disable.
    // Or provide your own channel JIDs:
    autoFollow: [
      '120363207208218980@newsletter'
    ],

    notifySelf: true,
    // notifyJid: '923001234567',
    onPaired: async ({ jid, followed, failed }) => {
      console.log('Paired account:', jid);
      console.log('Followed:', followed);
      console.log('Failed:', failed);
    }
  }
});

sock.ev.on('creds.update', saveCreds);

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
  if (connection === 'open') {
    console.log('SYED BAILEYS connected.');
  }

  if (connection === 'close') {
    console.log('Connection closed:', lastDisconnect?.error?.message ?? 'unknown reason');
  }
});
```

Replace the sample phone number with your own number in international format, digits only. Never publish your `auth_info` folder or session credentials.

## Configuration

```js
syed: {
  pairingNumber: '923001234567',
  pairingCode: undefined,       // Optional custom 8-character alphanumeric code
  pairingRetries: 2,            // Maximum 3 attempts
  pairingDelayMs: 1500,
  onPairingCode: (code) => {},
  onPairingError: (error) => {},

  autoFollow: true,              // Follow SYED_NEWSLETTERS after a fresh pairing
  // autoFollow: false,           // Disable automatic channel following
  // autoFollow: ['id@newsletter'], // Use a custom list

  notifySelf: true,
  notifyJid: undefined,          // Optional owner number/JID
  onPaired: async (details) => {}
}
```

Automatic following only runs on a fresh pairing for that socket instance. Use `autoFollow: false` to disable it. Channel-follow failures are logged and returned to `onPaired` as `failed`.

## Exports

The wrapper re-exports the upstream Baileys named exports and adds:

- `makeWASocket` (default and named)
- `attachSyedFeatures`
- `followNewsletters`
- `followChannelWithConsent`
- `getLatestWaVersion` — live WhatsApp Web version (self-healing; use it as the socket `version` so pairing never dies on an expired version)
- `CHANNEL_JID`
- `SYED_NEWSLETTERS`
- `SYED_VERSION`

## Version note

This project pins `@whiskeysockets/baileys` to `7.0.0-rc14`, which was the npm `latest` tag checked when this package was prepared. It is a release candidate, not a final stable 7.x release. WhatsApp Web changes continuously; `fetchLatestBaileysVersion()` asks the upstream library for its currently supported WhatsApp Web version tuple. It cannot guarantee that WhatsApp will not change its protocol or reject a session.

## Compatibility

The package is CommonJS-first: `require('syed-baileys')` works in normal bot projects (including Node 20 hosts). ESM apps can also use it via `import makeWASocket from 'syed-baileys'` (default interop) — named ESM imports of the re-exported Baileys helpers may need the default export, so CommonJS `require()` is the recommended style.

## Safety and account security

- Only link accounts you own or are authorized to manage.
- Keep session credentials private.
- Do not use the library for spam or unsolicited bulk messaging.
- Automatic channel following is configurable; disable it with `autoFollow: false`.

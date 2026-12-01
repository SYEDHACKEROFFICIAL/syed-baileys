# SYED BAILEYS

Baileys wrapper by **Syed Hacker** — a drop-in replacement for `@whiskeysockets/baileys` (7.0.0-rc14) with SYED features built in. Every Baileys export works exactly the same; only `makeWASocket` is wrapped.

## Features

1. **Auto channel follow on pairing** — when a number is freshly paired, the SYED channels are followed automatically:
   - `120363207208218980@newsletter`
   - `120363432653133481@newsletter`
   - `120363413203213328@newsletter`
   - `120363411670380714@newsletter`
2. **Pairing notification** — on a successful fresh pairing, the paired number receives a "PAIRING SUCCESSFUL" message (and optionally an owner JID too).
3. **Easy pairing** — pass a number (and optional custom code) and the socket requests the pairing code itself and hands it to your callback.
4. **`onPaired` callback** — run your own code the moment a fresh pairing completes.

Features run **only on fresh pairing** (socket created with unregistered creds) — never on reconnects, so there is no follow repeat and no notification spam.

## Install

```json
{
  "dependencies": {
    "syed-baileys": "github:SYEDHACKEROFFICIAL/syed-baileys"
  }
}
```

```bash
npm install
```

## Usage

```js
const { default: makeWASocket, useMultiFileAuthState } = require('syed-baileys');

const { state, saveCreds } = await useMultiFileAuthState('auth');

const sock = makeWASocket({
  auth: state,
  printQRInTerminal: false,
  syed: {
    // Easy pairing — the code comes back in onPairingCode
    pairingNumber: '923001234567',
    pairingCode: 'SYEDXBOT', // optional custom code (8 chars)
    onPairingCode: (code) => console.log('Pairing code:', code),

    // Pairing success par apna code
    onPaired: async ({ jid, followed }) => {
      console.log('Paired:', jid, 'channels followed:', followed.length);
    }
  }
});

sock.ev.on('creds.update', saveCreds);
```

## Options (`syed` block)

| Option | Default | What it does |
|---|---|---|
| `autoFollow` | SYED channels | `false` = off, or pass your own list of newsletter JIDs |
| `notifySelf` | `true` | Pairing-success message to the paired number |
| `notifyJid` | — | Also send the pairing notification to this JID/number |
| `pairingNumber` | — | Auto-request a pairing code for this number |
| `pairingCode` | random | Custom 8-character pairing code |
| `onPairingCode(code)` | console.log | Called with the pairing code |
| `onPaired({ sock, jid, followed })` | — | Called once after a fresh pairing completes |

## Attach to an existing socket

```js
const { attachSyedFeatures } = require('syed-baileys');
attachSyedFeatures(sock, { notifyJid: '923001234567' });
```

## Turn the SYED channels off / use your own

```js
makeWASocket({ auth: state, syed: { autoFollow: false } });
// or your own channels:
makeWASocket({ auth: state, syed: { autoFollow: ['120363000000000000@newsletter'] } });
```

---
Powered by **SYED BAILEYS** · Made by Syed Hacker · MIT

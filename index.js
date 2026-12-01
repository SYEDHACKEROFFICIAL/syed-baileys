'use strict';
/*
 * SYED BAILEYS v1.0.0 — by Syed Hacker
 * ────────────────────────────────────────────────────────────────────
 * @whiskeysockets/baileys (7.0.0-rc14) ke upar ek drop-in wrapper.
 * Baileys ki HAR export waisi ki waisi milti hai — sirf makeWASocket
 * wrap hota hai taake SYED features jud jayein:
 *
 *   1. AUTO CHANNEL FOLLOW — jab koi number FRESH pair hota hai to
 *      SYED ke channels khud follow ho jate hain (neeche SYED_NEWSLETTERS).
 *      Band karna ho:  syed: { autoFollow: false }
 *      Apni list deni ho: syed: { autoFollow: ['123@newsletter', ...] }
 *
 *   2. PAIRING NOTIFICATION — fresh pairing kamyab hote hi paired
 *      number par khud success message jata hai (band: notifySelf:false),
 *      aur chaho to kisi owner JID par bhi (syed: { notifyJid }).
 *
 *   3. EASY PAIRING — syed: { pairingNumber, pairingCode, onPairingCode }
 *      do to socket khud pairing code request karke de deta hai.
 *
 *   4. onPaired callback — fresh pairing par tumhara apna code chalane
 *      ke liye: syed: { onPaired: async ({ sock, jid, followed }) => {} }
 *
 * Features SIRF fresh pairing par chalte hain (socket banate waqt
 * creds.registered false ho) — reconnect par dobara nahi chalte,
 * taake na follow repeat ho na notification spam.
 */

const baileys = require('@whiskeysockets/baileys');

const SYED_VERSION = '1.0.1';

// SYED ke official WhatsApp channels (owner: Syed Hacker)
const SYED_NEWSLETTERS = [
  '120363207208218980@newsletter',
  '120363432653133481@newsletter',
  '120363413203213328@newsletter',
  '120363411670380714@newsletter'
];

// Main channel JID (pair.js waghera CHANNEL_JID ke naam se use karte hain)
const CHANNEL_JID = SYED_NEWSLETTERS[0];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function _normJid(j) {
  const s = String(j || '').trim();
  if (!s) return null;
  return s.includes('@') ? s : s.replace(/[^0-9]/g, '') + '@newsletter';
}

function _userJid(j) {
  const s = String(j || '').trim();
  if (!s) return null;
  if (s.includes('@')) return s;
  const num = s.replace(/[^0-9]/g, '');
  return num ? num + '@s.whatsapp.net' : null;
}

function _meJid(sock) {
  try {
    const id =
      (sock && sock.user && sock.user.id) ||
      (sock && sock.authState && sock.authState.creds && sock.authState.creds.me && sock.authState.creds.me.id) ||
      '';
    const num = String(id).split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    return num ? num + '@s.whatsapp.net' : null;
  } catch {
    return null;
  }
}

// Ek channel follow karo — newsletterFollow pehle, na ho to newsletterMsg fallback.
async function followOne(sock, jid) {
  if (typeof sock.newsletterFollow === 'function') {
    await sock.newsletterFollow(jid);
    return true;
  }
  if (typeof sock.newsletterMsg === 'function') {
    await sock.newsletterMsg(jid, { type: 'FOLLOW' });
    return true;
  }
  throw new Error('newsletter follow API not available on this socket');
}

// Di gayi list ke tamam channels follow karo (ek ek karke, halki gap ke sath).
async function followNewsletters(sock, jids) {
  const list = (jids || []).map(_normJid).filter(Boolean);
  const done = [];
  for (const jid of list) {
    try {
      await followOne(sock, jid);
      done.push(jid);
    } catch {}
    await sleep(700);
  }
  return done;
}

function _pairingBanner(meJid, followedCount, totalCount) {
  const num = meJid ? '+' + meJid.split('@')[0] : '—';
  return (
    '🎉 *SYED BAILEYS — PAIRING SUCCESSFUL*\n\n' +
    '📱 Number: *' + num + '*\n' +
    '🕐 Time: *' + new Date().toLocaleString() + '*\n' +
    '📢 Channels followed: *' + followedCount + '/' + totalCount + '*\n\n' +
    'Bot ab connected hai — commands use kar sakte ho ✅\n\n' +
    '> Powered by *SYED BAILEYS* v' + SYED_VERSION
  );
}

// Fresh pairing kamyab hone par chalne wala main kaam.
async function _onFreshPair(sock, opts) {
  const me = _meJid(sock);

  // 1) Auto follow
  let followed = [];
  let total = 0;
  if (opts.autoFollow !== false) {
    const list = Array.isArray(opts.autoFollow) && opts.autoFollow.length ? opts.autoFollow : SYED_NEWSLETTERS;
    total = list.length;
    followed = await followNewsletters(sock, list);
  }

  // 2) Notification (self + optional owner jid)
  if (opts.notifySelf !== false || opts.notifyJid) {
    const text = _pairingBanner(me, followed.length, total);
    if (opts.notifySelf !== false && me) {
      try { await sock.sendMessage(me, { text }); } catch {}
    }
    if (opts.notifyJid) {
      const nj = _userJid(opts.notifyJid);
      if (nj) { try { await sock.sendMessage(nj, { text }); } catch {} }
    }
  }

  // 3) Developer callback
  if (typeof opts.onPaired === 'function') {
    try { await opts.onPaired({ sock, jid: me, followed }); } catch {}
  }
  return { jid: me, followed };
}

/*
 * Kisi bhi mojooda socket par SYED features lagao.
 * wasRegistered: socket banne se PEHLE creds.registered tha ya nahi —
 * na diya jaye to socket ke current creds se andaza lagaya jata hai.
 */
function attachSyedFeatures(sock, syedOpts = {}, wasRegistered) {
  if (!sock || !sock.ev || typeof sock.ev.on !== 'function') return sock;
  const opts = syedOpts || {};
  if (wasRegistered === undefined) {
    try { wasRegistered = !!(sock.authState && sock.authState.creds && sock.authState.creds.registered); } catch { wasRegistered = false; }
  }
  let pairHandled = false;
  let codeRequested = false;

  sock.ev.on('connection.update', async (update) => {
    try {
      const { connection, qr } = update || {};

      // Easy pairing: number diya hai aur socket unregistered hai to
      // pehle connection attempt par khud code request kar do (ek dafa).
      if (!wasRegistered && !codeRequested && opts.pairingNumber && (qr !== undefined || connection === 'connecting')) {
        codeRequested = true;
        try {
          const code = await sock.requestPairingCode(
            String(opts.pairingNumber).replace(/[^0-9]/g, ''),
            opts.pairingCode ? String(opts.pairingCode).replace(/[^A-Za-z0-9]/g, '').toUpperCase() : undefined
          );
          sock.syedPairingCode = code;
          if (typeof opts.onPairingCode === 'function') {
            try { opts.onPairingCode(code); } catch {}
          } else {
            console.log('[SYED BAILEYS] Pairing code:', code);
          }
        } catch (e) {
          codeRequested = false; // agli update par dobara try
        }
      }

      // Fresh pairing kamyab
      if (connection === 'open' && !wasRegistered && !pairHandled) {
        pairHandled = true;
        await sleep(1500); // follow/notify se pehle connection settle
        await _onFreshPair(sock, opts);
      }
    } catch {}
  });
  return sock;
}

// Wrapped makeWASocket — config bilkul Baileys jaisa, bas extra `syed` block.
function makeWASocket(config = {}) {
  const cfg = config || {};
  const syedOpts = cfg.syed || {};
  let wasRegistered = false;
  try { wasRegistered = !!(cfg.auth && cfg.auth.creds && cfg.auth.creds.registered); } catch {}

  const clean = { ...cfg };
  delete clean.syed; // baileys ko unknown key nahi bhejna
  const sock = baileys.default(clean);
  attachSyedFeatures(sock, syedOpts, wasRegistered);
  return sock;
}

/*
 * Compat helper (shadow-bailiffs wale signature jaisa): account owner ki
 * explicit confirmation ke baad SYED channels follow karo.
 */
async function followChannelWithConsent(socket, { confirmed = false } = {}) {
  if (!confirmed) {
    throw new Error('Channel follow requires explicit user confirmation.');
  }
  if (!socket || (typeof socket.newsletterFollow !== 'function' && typeof socket.newsletterMsg !== 'function')) {
    throw new Error('A connected Baileys socket is required.');
  }
  const done = await followNewsletters(socket, SYED_NEWSLETTERS);
  return done[0] || CHANNEL_JID;
}

module.exports = {
  ...baileys,
  default: makeWASocket,
  makeWASocket,
  attachSyedFeatures,
  followNewsletters,
  followChannelWithConsent,
  CHANNEL_JID,
  SYED_NEWSLETTERS,
  SYED_VERSION
};

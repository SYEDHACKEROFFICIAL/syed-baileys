'use strict';
/**
 * SYED BAILEYS v1.1.0 — compatibility wrapper
 * By Syed Hacker
 *
 * This package wraps the official WhiskeySockets Baileys package.
 * It is NOT an independent WhatsApp protocol implementation.
 *
 * v1.1.0 changes (review fixes):
 *  - Follow errors are collected and logged, never silently swallowed:
 *    followNewsletters() returns { followed, failed }.
 *  - Pairing-code requests retry (default 2 attempts, configurable).
 *  - attachSyedFeatures() is exported so features can be attached to a
 *    socket created elsewhere.
 *  - Pairing number/code inputs are validated.
 *
 * NOTE: the package stays CommonJS (require) on purpose — SYED bots and
 * most Baileys bots are CJS apps, often on Node 20, where an ESM-only
 * package cannot be require()d. ESM apps can still import it (default
 * interop).
 */

const baileys = require('@whiskeysockets/baileys');
const makeWASocketBase = baileys.default || baileys;

const SYED_VERSION = '1.1.1';

const SYED_NEWSLETTERS = Object.freeze([
  '120363207208218980@newsletter',
  '120363432653133481@newsletter',
  '120363413203213328@newsletter',
  '120363411670380714@newsletter'
]);

const CHANNEL_JID = SYED_NEWSLETTERS[0];

// ═══ WA VERSION — SELF-HEALING (v1.1.1) ═══
// fetchLatestBaileysVersion EXPIRE version deta hai (Baileys ke GitHub
// Defaults par purana version atak jata hai; har WA Web version takreeban
// 2 mahine chalta hai aur expire version par nayi pairing reject hoti
// hai). getLatestWaVersion() live sources (wppconnect wa-version tracker
// + fetchLatestBaileysVersion) se sab se uncha valid version deta hai,
// 30 min cache ke sath; sab fail ho to akhri maloom current version
// fallback hai. Socket banate waqt: version: await getLatestWaVersion()
const SYED_WA_FALLBACK = [2, 3000, 1056643362];
let syedWaVerCache = { ver: null, at: 0 };
let syedWaVerInflight = null;
function syedVerCmp(a, b) {
  for (let i = 0; i < 3; i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
  return 0;
}
function syedParseVer(str) {
  const m = String(str || '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  return (v[0] === 2 && v[2] > 1000000000) ? v : null;
}
async function syedFetchJson(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 8000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function getLatestWaVersion() {
  if (syedWaVerCache.ver && (Date.now() - syedWaVerCache.at) < 30 * 60 * 1000) return syedWaVerCache.ver;
  if (syedWaVerInflight) return syedWaVerInflight;
  syedWaVerInflight = (async () => {
    let best = SYED_WA_FALLBACK.slice();
    try {
      const d = await syedFetchJson('https://raw.githubusercontent.com/wppconnect-team/wa-version/main/versions.json', 8000);
      const v = syedParseVer(d && d.currentVersion);
      if (v && syedVerCmp(v, best) > 0) best = v;
    } catch {}
    try {
      const r = await baileys.fetchLatestBaileysVersion();
      const v = r && r.version;
      if (Array.isArray(v) && v.length === 3 && syedVerCmp(v, best) > 0) best = v;
    } catch {}
    syedWaVerCache = { ver: best, at: Date.now() };
    return best;
  })();
  try { return await syedWaVerInflight; } finally { syedWaVerInflight = null; }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(sock, level, message, data) {
  const logger = sock && sock.logger;
  if (logger && typeof logger[level] === 'function') {
    logger[level](data !== undefined && data !== null ? data : {}, '[SYED BAILEYS] ' + message);
  } else {
    const fn = level === 'error' ? console.error : console.info;
    fn('[SYED BAILEYS] ' + message, data !== undefined && data !== null ? data : '');
  }
}

function normalizeNewsletterJid(value) {
  const input = String(value !== undefined && value !== null ? value : '').trim();
  if (!input) return null;
  if (input.endsWith('@newsletter')) return input;
  if (input.includes('@')) return null;

  const digits = input.replace(/\D/g, '');
  return digits ? digits + '@newsletter' : null;
}

function normalizeUserJid(value) {
  const input = String(value !== undefined && value !== null ? value : '').trim();
  if (!input) return null;
  if (input.endsWith('@s.whatsapp.net')) return input;

  const digits = input.replace(/\D/g, '');
  return digits ? digits + '@s.whatsapp.net' : null;
}

function getSelfJid(sock) {
  const raw = sock && sock.user && sock.user.id;
  if (!raw) return null;

  const user = String(raw).split('@')[0].split(':')[0].replace(/\D/g, '');
  return user ? user + '@s.whatsapp.net' : null;
}

function normalizePhoneNumber(value) {
  const digits = String(value !== undefined && value !== null ? value : '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) {
    throw new Error('pairingNumber must contain 8-15 digits, including country code.');
  }
  return digits;
}

function normalizePairingCode(value) {
  if (value == null || value === '') return undefined;
  const code = String(value).replace(/[^a-z0-9]/gi, '').toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    throw new Error('pairingCode must be exactly 8 letters/numbers.');
  }
  return code;
}

/**
 * Follow a list of explicitly configured WhatsApp Channels.
 * Returns { followed: string[], failed: Array<{ jid, error }> }.
 */
async function followNewsletters(sock, jids = SYED_NEWSLETTERS, options = {}) {
  if (!sock || typeof sock.newsletterFollow !== 'function') {
    throw new Error('This socket does not expose newsletterFollow().');
  }

  const delayMs = Number.isFinite(options.delayMs)
    ? Math.max(0, options.delayMs)
    : 700;

  const unique = [...new Set((Array.isArray(jids) ? jids : [jids])
    .map(normalizeNewsletterJid)
    .filter(Boolean))];

  const followed = [];
  const failed = [];

  for (const jid of unique) {
    try {
      await sock.newsletterFollow(jid);
      followed.push(jid);
      log(sock, 'info', 'Channel followed: ' + jid);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failed.push({ jid, error: message });
      log(sock, 'warn', 'Could not follow channel: ' + jid, { error: message });
    }

    if (delayMs) await sleep(delayMs);
  }

  return { followed, failed };
}

function buildPairingMessage(meJid, followed, failed, total) {
  const number = meJid ? '+' + meJid.split('@')[0] : 'Not available';

  return [
    '🎉 *SYED BAILEYS — PAIRING SUCCESSFUL*',
    '',
    '📱 Number: *' + number + '*',
    '🕒 Time: *' + new Date().toLocaleString() + '*',
    '📢 Channels followed: *' + followed.length + '/' + total + '*',
    failed.length ? '⚠️ Failed channel follows: *' + failed.length + '*' : '',
    '',
    'Your WhatsApp connection is ready. ✅',
    '',
    '> Powered by *SYED BAILEYS* v' + SYED_VERSION
  ].filter(Boolean).join('\n');
}

async function runFreshPairActions(sock, options) {
  const meJid = getSelfJid(sock);
  let followed = [];
  let failed = [];
  let total = 0;

  const autoFollow = options.autoFollow;
  if (autoFollow !== false) {
    const channels = Array.isArray(autoFollow) ? autoFollow : SYED_NEWSLETTERS;
    const result = await followNewsletters(sock, channels, {
      delayMs: options.followDelayMs
    });
    followed = result.followed;
    failed = result.failed;
    total = channels.length;
  }

  const shouldNotifySelf = options.notifySelf !== false;
  const notifyJid = options.notifyJid ? normalizeUserJid(options.notifyJid) : null;

  if (shouldNotifySelf || notifyJid) {
    const message = buildPairingMessage(meJid, followed, failed, total);

    if (shouldNotifySelf && meJid) {
      try {
        await sock.sendMessage(meJid, { text: message });
      } catch (error) {
        log(sock, 'warn', 'Could not send pairing message to the paired account.', {
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    if (notifyJid) {
      try {
        await sock.sendMessage(notifyJid, { text: message });
      } catch (error) {
        log(sock, 'warn', 'Could not send pairing notification to notifyJid.', {
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  if (typeof options.onPaired === 'function') {
    try {
      await options.onPaired({
        sock,
        jid: meJid,
        followed,
        failed
      });
    } catch (error) {
      log(sock, 'error', 'onPaired callback failed.', {
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  return { jid: meJid, followed, failed };
}

/**
 * Attach optional SYED features to an existing Baileys socket.
 * wasRegistered should be the creds.registered value captured BEFORE socket creation.
 */
function attachSyedFeatures(sock, syedOptions = {}, wasRegistered) {
  if (!sock || !sock.ev || typeof sock.ev.on !== 'function') {
    throw new TypeError('A valid Baileys socket with an event emitter is required.');
  }

  const options = { ...syedOptions };
  const initiallyRegistered = wasRegistered !== undefined && wasRegistered !== null
    ? Boolean(wasRegistered)
    : Boolean(sock.authState && sock.authState.creds && sock.authState.creds.registered);

  let pairingStarted = false;
  let freshPairHandled = initiallyRegistered;
  let pairingTask = null;

  const pairingNumber = options.pairingNumber
    ? normalizePhoneNumber(options.pairingNumber)
    : null;
  const pairingCode = normalizePairingCode(options.pairingCode);

  const requestPairingCode = async () => {
    if (pairingStarted || !pairingNumber) return;
    pairingStarted = true;

    if (typeof sock.requestPairingCode !== 'function') {
      const error = new Error('requestPairingCode() is not available on this Baileys socket.');
      if (typeof options.onPairingError === 'function') options.onPairingError(error);
      log(sock, 'error', error.message);
      return;
    }

    const maxAttempts = Math.min(3, Math.max(1, Number(options.pairingRetries) || 2));
    const delayMs = Math.max(500, Number(options.pairingDelayMs) || 1500);

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        // Give the WebSocket transport time to initialize. Baileys also waits
        // for its transport internally in current v7 builds.
        await sleep(delayMs);

        const code = await sock.requestPairingCode(pairingNumber, pairingCode);
        sock.syedPairingCode = code;

        if (typeof options.onPairingCode === 'function') {
          await options.onPairingCode(code);
        } else {
          log(sock, 'info', 'Pairing code received: ' + (String(code).match(/.{1,4}/g) || []).join('-'));
        }
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(sock, 'warn', 'Pairing-code request attempt ' + attempt + '/' + maxAttempts + ' failed.', {
          error: message
        });

        if (attempt === maxAttempts) {
          try {
            if (typeof options.onPairingError === 'function') await options.onPairingError(error);
          } catch (callbackError) {
            log(sock, 'error', 'onPairingError callback failed.', {
              error: callbackError instanceof Error ? callbackError.message : String(callbackError)
            });
          }
        } else {
          await sleep(1000 * attempt);
        }
      }
    }
  };

  sock.ev.on('connection.update', (update = {}) => {
    const { connection, qr } = update;

    if (!initiallyRegistered && pairingNumber && !pairingStarted &&
        (connection === 'connecting' || typeof qr === 'string')) {
      if (!pairingTask) pairingTask = requestPairingCode();
    }

    if (connection === 'open' && !freshPairHandled && !initiallyRegistered) {
      freshPairHandled = true;
      void (async () => {
        await sleep(Math.max(0, Number(options.pairActionsDelayMs) || 1200));
        try {
          const result = await runFreshPairActions(sock, options);
          log(sock, 'info', 'Fresh pairing actions completed.', {
            followed: result.followed.length,
            failed: result.failed.length
          });
        } catch (error) {
          log(sock, 'error', 'Fresh pairing actions failed.', {
            error: error instanceof Error ? error.message : String(error)
          });
        }
      })();
    }
  });

  return sock;
}

/**
 * Wrapped socket factory. All standard Baileys config options are preserved.
 * SYED-only settings live under config.syed and are removed before forwarding.
 */
function makeWASocket(config = {}) {
  const cfg = config || {};
  const { syed: syedOptions = {}, ...baileysConfig } = cfg;
  const wasRegistered = Boolean(baileysConfig.auth && baileysConfig.auth.creds && baileysConfig.auth.creds.registered);

  const sock = makeWASocketBase(baileysConfig);
  attachSyedFeatures(sock, syedOptions, wasRegistered);
  return sock;
}

/**
 * Manual channel follow helper. Requires an explicit confirmation flag.
 * Returns { followed, failed }.
 */
async function followChannelWithConsent(
  socket,
  { confirmed = false, jids = SYED_NEWSLETTERS } = {}
) {
  if (confirmed !== true) {
    throw new Error('Channel follow requires explicit user confirmation.');
  }

  const result = await followNewsletters(socket, jids);
  return result;
}

module.exports = {
  ...baileys,
  default: makeWASocket,
  makeWASocket,
  attachSyedFeatures,
  followNewsletters,
  followChannelWithConsent,
  getLatestWaVersion,
  CHANNEL_JID,
  SYED_NEWSLETTERS,
  SYED_VERSION
};

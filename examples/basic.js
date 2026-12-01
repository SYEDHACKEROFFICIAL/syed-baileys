const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} = require('../index.js');
const pino = require('pino');

(async () => {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    syed: {
      pairingNumber: process.env.WA_NUMBER,
      autoFollow: false,
      notifySelf: false,
      onPairingCode: (code) => console.log('Pairing code:', code),
      onPairingError: (error) => console.error(error.message)
    }
  });

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    console.log('Connection:', connection);
    if (connection === 'close') {
      console.error(lastDisconnect?.error?.message);
    }
  });
})();

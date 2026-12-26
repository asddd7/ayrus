require('dotenv').config();
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const { handleIncomingMessage } = require('./handlers/messageHandler');
const { fetchOutboxFromWorker, ackOutboxMessage } = require('./services/laravelApi');

let outboxTimer = null;
let isPolling = false;

function startOutboxPolling(sock) {
  stopOutboxPolling();

  outboxTimer = setInterval(async () => {
    if (isPolling) return;
    isPolling = true;
    try {
      const items = await fetchOutboxFromWorker();
      for (const item of items) {
        if (!item.jid || !item.reply_text) continue;
        await sock.sendMessage(item.jid, { text: item.reply_text });
        await ackOutboxMessage(item.message_id);
        console.log(`[SENT] ${item.sender}`);
      }
    } catch (err) {
      console.error('[OUTBOX ERROR]', err.response?.data || err.message);
    } finally {
      isPolling = false;
    }
  }, 4000);
}

function stopOutboxPolling() {
  if (outboxTimer) {
    clearInterval(outboxTimer);
    outboxTimer = null;
  }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('\nScan QR berikut di WhatsApp > Perangkat tertaut:\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      stopOutboxPolling();
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.log(
        'Koneksi terputus.',
        shouldReconnect ? 'Menghubungkan ulang...' : 'Sesi logout. Hapus folder auth_info lalu jalankan ulang.'
      );
      if (shouldReconnect) startBot();
    } else if (connection === 'open') {
      console.log('Bot WhatsApp terhubung! Polling outbox aktif.');
      startOutboxPolling(sock);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      await handleIncomingMessage(sock, msg);
    }
  });
}

startBot();
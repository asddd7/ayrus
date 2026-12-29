require('dotenv').config();
const readline = require('readline');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const { handleIncomingMessage } = require('./handlers/messageHandler');
const { fetchOutboxFromWorker, ackOutboxMessage } = require('./services/laravelApi');

const USE_PAIRING_CODE = (process.env.LOGIN_MODE || 'pairing').toLowerCase() === 'pairing';

let outboxTimer = null;
let isPolling = false;
let pairingRequested = false;

function normalizePhoneNumber(input) {
  let num = String(input || '').replace(/\D/g, '');
  if (num.startsWith('0')) {
    num = '62' + num.slice(1);
  }
  return num;
}

function askQuestion(promptText) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function startOutboxPolling(sock) {
  stopOutboxPolling();

  outboxTimer = setInterval(async () => {
    if (isPolling) return;
    isPolling = true;
    try {
      const items = await fetchOutboxFromWorker();
      for (const item of items) {
              if (!item.jid || !item.reply_text || item.jid.startsWith('cloud:') || !item.jid.includes('@')) {
                continue;
              }
              await sock.sendMessage(item.jid, { text: item.reply_text });
              await ackOutboxMessage(item.message_id);
              console.log(`[SENT] ${item.sender}`);
            }
    } catch (err) {
      console.error('[OUTBOX ERROR]', err.response?.data || err.message);
    } finally {
      isPolling = false;
    }
  }, 3000);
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

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (USE_PAIRING_CODE && !sock.authState.creds.registered) {
        if (!pairingRequested) {
          pairingRequested = true;
          try {
            let phone = normalizePhoneNumber(process.env.WA_BOT_NUMBER);
            if (!phone) {
              const input = await askQuestion('Masukkan nomor WA bot (contoh 6281234567890): ');
              phone = normalizePhoneNumber(input);
            }

            if (!phone || phone.length < 10) {
              console.error('Nomor WA bot tidak valid. Isi WA_BOT_NUMBER di .env lalu jalankan ulang.');
              pairingRequested = false;
              return;
            }

            const code = await sock.requestPairingCode(phone);
            const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
            console.log('\n=====================================');
            console.log(`KODE PAIRING WA:  ${formatted}`);
            console.log('=====================================');
            console.log('Buka WhatsApp di HP nomor bot:');
            console.log('Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon saja\n');
          } catch (err) {
            console.error('[PAIRING ERROR]', err.message);
            pairingRequested = false;
          }
        }
      } else {
        console.log('\nScan QR berikut di WhatsApp > Perangkat tertaut:\n');
        qrcode.generate(qr, { small: true });
      }
    }

    if (connection === 'close') {
      stopOutboxPolling();
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.log(
        'Koneksi terputus.',
        shouldReconnect
          ? 'Menghubungkan ulang...'
          : 'Sesi logout. Hapus folder auth_info lalu jalankan ulang.'
      );
      if (shouldReconnect) {
        startBot();
      } else {
        pairingRequested = false;
      }
    } else if (connection === 'open') {
      pairingRequested = false;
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
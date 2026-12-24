const { pingLaravel, cekData } = require('../services/laravelApi');

function extractText(msg) {
  return (
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    ''
  ).trim();
}

async function handleIncomingMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;

  const jid = msg.key.remoteJid;
  if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast') return;

  const text = extractText(msg);
  if (!text) return;

  const phone = jid.replace('@s.whatsapp.net', '');
  const lower = text.toLowerCase();

  try {
    if (lower === 'ping') {
      const res = await pingLaravel();
      await sock.sendMessage(jid, {
        text: res.message || 'Koneksi ke Laravel berhasil!',
      });
      return;
    }

    if (lower.startsWith('cek ')) {
      const keyword = text.slice(4).trim();
      const res = await cekData(phone, keyword);
      await sock.sendMessage(jid, {
        text: res.reply || 'Data tidak ditemukan.',
      });
      return;
    }

    await sock.sendMessage(jid, {
      text: [
        'Halo! Bot aktif dan siap digunakan.',
        '',
        'Perintah yang tersedia:',
        '• *ping* — cek koneksi ke aplikasi Laravel',
        '• *cek <kode>* — contoh: cek INV-001',
      ].join('\n'),
    });
  } catch (err) {
    console.error(`[ERROR] ${phone}:`, err.response?.data || err.message);
    await sock.sendMessage(jid, {
      text: 'Maaf, sedang ada kendala saat menghubungi server aplikasi.',
    });
  }
}

module.exports = { handleIncomingMessage };
const { pingLaravel, sendMessageToLaravel } = require('../services/laravelApi');

function extractText(msg) {
  return (
    msg.message?.conversation ||
    msg.message?.extendedTextMessage?.text ||
    ''
  ).trim();
}

function normalizeSender(jid) {
  return jid.endsWith('@s.whatsapp.net')
    ? jid.replace('@s.whatsapp.net', '')
    : jid;
}

async function handleIncomingMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;

  const jid = msg.key.remoteJid;
  if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast') return;

  const text = extractText(msg);
  if (!text) return;

  const sender = normalizeSender(jid);
  const messageId = msg.key.id || `${sender}-${Date.now()}`;

  try {
    if (text.toLowerCase() === 'ping') {
      const res = await pingLaravel();
      await sock.sendMessage(jid, {
        text: res.message || 'Bot API aktif.',
      });
      return;
    }

    const res = await sendMessageToLaravel({
      messageId,
      sender,
      body: text,
    });

    if (res?.reply) {
      await sock.sendMessage(jid, { text: res.reply });
    }
  } catch (err) {
    console.error(`[ERROR] ${sender}:`, err.response?.data || err.message);
    await sock.sendMessage(jid, {
      text: 'Maaf, sedang ada kendala saat menghubungi server aplikasi.',
    });
  }
}

module.exports = { handleIncomingMessage };
const { sendInboundToWorker } = require('../services/laravelApi');
const { replyWithAI } = require('../services/aiChat');

const MYDAILY_COMMAND_REGEX = /^(TAUTKAN|LINK|BANTUAN|HELP|DAFTAR|TODO|TASK)(\s|$)/i;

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

function isMyDailyCommand(text) {
  return MYDAILY_COMMAND_REGEX.test(text.trim());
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
    if (isMyDailyCommand(text)) {
      await sendInboundToWorker({
        messageId,
        sender,
        jid,
        text,
      });
      console.log(`[QUEUED MYDAILY] ${sender}: ${text}`);
      return;
    }

    const aiReply = await replyWithAI(sender, text);
    await sock.sendMessage(jid, { text: aiReply });
    console.log(`[AI REPLY] ${sender}: ${text}`);
  } catch (err) {
    console.error(`[ERROR] ${sender}:`, err.response?.data || err.message);
    await sock.sendMessage(jid, {
      text: 'Maaf, sedang ada kendala saat memproses pesan kamu.',
    });
  }
}

module.exports = { handleIncomingMessage };
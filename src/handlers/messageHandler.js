const { sendInboundToWorker } = require('../services/laravelApi');
const { analyzeMessageWithAI, clearChatMemory } = require('../services/aiChat');

const MYDAILY_COMMAND_REGEX = /^(TAUTKAN|LINK|BANTUAN|HELP|DAFTAR|TODO|TASK|MONEY|KALENDER|GAME)(\s|$)/i;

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

  // 0. Reset memori obrolan AI
      if (/^(\/reset|reset chat)$/i.test(text)) {
        clearChatMemory(sender);
        await sock.sendMessage(jid, { text: 'Sip, memori obrolan kita udah aku reset.' });
        console.log(`[RESET MEMORY] ${sender}`);
        return;
      }

  try {
    // 1. Perintah resmi langsung ke Cloudflare D1 -> MyDaily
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

    // 2. Chat biasa / bahasa natural -> dianalisis AI
    const result = await analyzeMessageWithAI(sender, text);

    if (result.type === 'command' && result.command) {
      await sendInboundToWorker({
        messageId,
        sender,
        jid,
        text: result.command,
      });
      console.log(`[AI -> MYDAILY] ${sender}: "${text}" => "${result.command}"`);
    } else {
      console.log(`[AI CHAT] ${sender}: ${text}`);
    }

    await sock.sendMessage(jid, { text: result.reply });
  } catch (err) {
    console.error(`[ERROR] ${sender}:`, err.response?.data || err.message);
    await sock.sendMessage(jid, {
      text: 'Maaf, lagi ada kendala pas proses pesan kamu.',
    });
  }
}

module.exports = { handleIncomingMessage };
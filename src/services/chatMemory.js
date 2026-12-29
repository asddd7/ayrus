const fs = require('fs');
const path = require('path');

const MEMORY_FILE = path.join(__dirname, '../../data/chat_memory.json');
const MAX_MESSAGES = 12; // 6 pasang tanya-jawab terakhir
const TTL_MS = 6 * 60 * 60 * 1000; // reset otomatis kalau ngobrol berhenti > 6 jam

let store = {};

function loadMemory() {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        store = parsed;
      }
    }
  } catch (err) {
    console.error('[MEMORY LOAD ERROR]', err.message);
    store = {};
  }
}

function saveMemory() {
  try {
    fs.mkdirSync(path.dirname(MEMORY_FILE), { recursive: true });
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(store), 'utf8');
  } catch (err) {
    console.error('[MEMORY SAVE ERROR]', err.message);
  }
}

function prune(sender) {
  const cutoff = Date.now() - TTL_MS;
  const list = Array.isArray(store[sender]) ? store[sender] : [];
  const fresh = list.filter((item) => item && item.ts >= cutoff);
  store[sender] = fresh.slice(-MAX_MESSAGES);
}

function getHistory(sender) {
  prune(sender);
  return store[sender].map(({ role, text }) => ({
    role, // 'user' atau 'model'
    parts: [{ text }],
  }));
}

function appendMessage(sender, role, text) {
  const cleanText = String(text || '').trim().slice(0, 1500);
  if (!cleanText) return;

  prune(sender);
  store[sender].push({
    role: role === 'model' ? 'model' : 'user',
    text: cleanText,
    ts: Date.now(),
  });
  store[sender] = store[sender].slice(-MAX_MESSAGES);
  saveMemory();
}

function clearHistory(sender) {
  delete store[sender];
  saveMemory();
}

loadMemory();

module.exports = {
  getHistory,
  appendMessage,
  clearHistory,
};
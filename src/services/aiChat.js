const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT = [
  'Kamu adalah Ayrus, asisten WhatsApp pribadi yang ramah, santai, dan ringkas dalam bahasa Indonesia.',
  'Kamu terhubung dengan aplikasi produktivitas MyDaily milik pengguna.',
  'Jawab pertanyaan umum dengan jelas dan singkat (cocok dibaca di layar HP).',
  'Jika pengguna menanyakan atau ingin mengelola task/to-do, ingatkan perintah resminya:',
  'DAFTAR, TODO TAMBAH <judul>, TODO SELESAI <id>, TASK TAMBAH <judul>, TASK SELESAI <id>, atau BANTUAN.',
].join(' ');

const MAX_HISTORY = 6;
const histories = new Map();

async function replyWithAI(sender, userText) {
  if (!process.env.GEMINI_API_KEY) {
    return 'Halo! Ketik *BANTUAN* untuk melihat daftar perintah MyDaily.';
  }

  const prev = histories.get(sender) || [];
  const contents = [
    ...prev,
    { role: 'user', parts: [{ text: userText }] },
  ];

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: SYSTEM_PROMPT,
    },
  });

  const reply = (response.text || '').trim() || 'Maaf, saya belum bisa merespons pesan itu.';

  const updated = [
    ...contents,
    { role: 'model', parts: [{ text: reply }] },
  ].slice(-MAX_HISTORY * 2);
  histories.set(sender, updated);

  return reply;
}

module.exports = { replyWithAI };
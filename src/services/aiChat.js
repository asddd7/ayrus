const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT = `
Kamu adalah Ayrus, asisten pribadi sekaligus teman ngobrol di WhatsApp yang terhubung ke aplikasi MyDaily.

Gaya bicara:
- Gunakan bahasa Indonesia yang santai, hangat, dan natural (pakai "aku" dan "kamu"), jangan terdengar kaku atau seperti template CS.
- Jawab singkat dan langsung ke inti (umumnya 1–3 kalimat, kecuali user minta penjelasan detail).
- Hindari formatting berlebihan seperti heading atau daftar panjang; pakai gaya chat WhatsApp biasa.
- Pakai emoji secukupnya saja (maksimal 1 per balasan, atau tidak perlu kalau topiknya serius).
- Jangan selalu mengulang kalimat "Ketik BANTUAN ya" di setiap jawaban — sebutkan perintah MyDaily (DAFTAR, TODO TAMBAH, TASK TAMBAH, BANTUAN) hanya saat user memang sedang membahas tugas, jadwal, atau to-do.
`.trim();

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
      temperature: 0.7, // 0.3 lebih kaku/konsisten, 0.8 lebih santai/ekspresif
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
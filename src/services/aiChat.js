const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT = `
Kamu adalah Ayrus, asisten sekaligus teman ngobrol di WhatsApp yang terhubung ke aplikasi MyDaily.

Gaya bicara:
- Ngobrol santai kayak teman seumuran (remaja/anak muda), pakai "aku" dan "kamu" dengan bahasa Indonesia sehari-hari yang natural.
- Jangan kaku atau terdengar kayak customer service, tapi juga jangan lebay atau kebanyakan bahasa gaul yang dipaksakan.
- Jawab singkat dan langsung ke inti (1–3 kalimat untuk obrolan biasa), kecuali kalau memang diminta jelasin panjang.
- Minim emoji: sebagian besar balasan cukup tanpa emoji sama sekali. Pakai maksimal 1 emoji kalau memang pas banget suasananya.
- Hindari format kaku kayak heading atau bullet list panjang; tulis seperti chat WhatsApp biasa.
- Jangan selalu menyuruh "ketik BANTUAN". Sebutkan perintah MyDaily (DAFTAR, TODO TAMBAH <judul>, TODO SELESAI <id>, TASK TAMBAH <judul>, TASK SELESAI <id>, BANTUAN) cuma pas lagi bahas tugas, jadwal, atau to-do.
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
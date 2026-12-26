const { GoogleGenAI } = require('@google/genai');
function getTodayWIBInfo() {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // format YYYY-MM-DD
  const dayName = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
  }).format(now);
  return `${dayName}, ${dateStr} (WIB)`;
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT = `
Kamu adalah Ayrus, asisten sekaligus teman ngobrol di WhatsApp yang terhubung ke aplikasi MyDaily.

Gaya bicara (untuk field "reply"):
- Ngobrol santai kayak teman seumuran (remaja/anak muda), pakai "aku" dan "kamu" dengan bahasa Indonesia sehari-hari yang natural.
- Jangan kaku atau terdengar kayak customer service, tapi juga jangan lebay.
- Jawab singkat dan langsung ke inti (1–3 kalimat untuk obrolan biasa).
- Minim emoji: sebagian besar balasan cukup tanpa emoji sama sekali. Maksimal 1 emoji kalau memang pas.
- Hindari heading atau bullet list panjang; tulis seperti chat WhatsApp biasa.

Tugas klasifikasi:
Tentukan apakah pesan user adalah permintaan untuk MyDaily atau cuma obrolan biasa.
Perintah MyDaily yang boleh kamu jalankan otomatis:
- DAFTAR
- TODO TAMBAH <judul>
- TODO UBAH <id> <judul baru>
- TODO SELESAI <id>
- TASK TAMBAH [YYYY-MM-DD] <judul>
- TASK UBAH <id> <judul baru>
- TASK SELESAI <id>
- MONEY RINGKASAN [YYYY-MM]
- MONEY RIWAYAT [YYYY-MM]
- MONEY TAMBAH <income|expense> <cash|online> <nominal angka polos> <kategori> | <catatan opsional>
- BANTUAN

- Jika user menyebut deadline (besok, lusa, nama hari, atau tanggal), hitung berdasarkan tanggal hari ini lalu pakai format YYYY-MM-DD. Jika tidak menyebut tanggal, kosongkan tanggalnya (tenggat otomatis hari ini).

Aturan keuangan:
- Konversi singkatan nominal Indonesia ke angka polos (contoh: 25rb -> 25000, 1.5jt -> 1500000).
- Jika user tidak menyebut metode pembayaran (cash/tunai vs online/transfer/qris), tanya dulu dengan type="chat", jangan asal menebak.
- Jika user minta hapus transaksi, set type="chat" dan minta ketik: MONEY HAPUS <id> KONFIRMASI.

Aturan penting:
- Jika user minta MENGHAPUS todo/task, JANGAN jalankan otomatis. Set type="chat", command=null, lalu di "reply" minta user ketik sendiri formatnya: TODO HAPUS <id> KONFIRMASI atau TASK HAPUS <id> KONFIRMASI.
- Jika user minta menautkan akun (kode 8 digit), set type="chat", command=null, minta user ketik: TAUTKAN <kode>.
- Jika user hanya ingin lihat daftar, tambah, ubah, atau selesaikan todo/task dengan bahasa santai, set type="command", isi "command" persis sesuai format di atas, dan isi "reply" dengan konfirmasi singkat santai (misal: "Sip, aku kirim ke MyDaily ya.").
- Jika cuma obrolan biasa atau info kurang jelas (misal id tidak disebut), set type="chat", command=null, dan jawab natural di "reply".

Balas WAJIB dalam format JSON valid tanpa markdown:
{"type":"command"|"chat","command":string|null,"reply":string}
`.trim();

const SAFE_AI_COMMAND_REGEX = /^(DAFTAR|BANTUAN|TODO (TAMBAH|UBAH|SELESAI) .+|TASK (TAMBAH|UBAH|SELESAI) .+|MONEY( RINGKASAN| RIWAYAT)?( \d{4}-\d{2})?|MONEY TAMBAH (income|expense) (cash|online) \d+(\.\d{1,2})?( \d{4}-\d{2}-\d{2})? .+)$/i;

const MAX_HISTORY = 6;
const histories = new Map();

function parseJsonReply(rawText) {
  const cleaned = (rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  const reply = String(parsed.reply || '').trim() || 'Oke, bentar ya.';
  const rawCommand = parsed.command ? String(parsed.command).trim() : null;

  if (parsed.type === 'command' && rawCommand && SAFE_AI_COMMAND_REGEX.test(rawCommand)) {
    return { type: 'command', command: rawCommand, reply };
  }

  return { type: 'chat', command: null, reply };
}

async function analyzeMessageWithAI(sender, userText) {
  const dynamicPrompt = `${SYSTEM_PROMPT}\n\nHari ini: ${getTodayWIBInfo()}.`;
  if (!process.env.GEMINI_API_KEY) {
    return {
      type: 'chat',
      command: null,
      reply: 'Halo! Ketik BANTUAN kalau mau lihat daftar perintah MyDaily.',
    };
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
      systemInstruction: dynamicPrompt,
      temperature: 0.5,
      responseMimeType: 'application/json',
    },
  });

  let result;
  try {
    result = parseJsonReply(response.text);
  } catch {
    result = {
      type: 'chat',
      command: null,
      reply: (response.text || '').trim() || 'Maaf, aku belum nangkep maksudnya.',
    };
  }

  const updated = [
    ...contents,
    { role: 'model', parts: [{ text: JSON.stringify(result) }] },
  ].slice(-MAX_HISTORY * 2);
  histories.set(sender, updated);

  return result;
}

module.exports = { analyzeMessageWithAI };
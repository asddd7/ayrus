const { GoogleGenAI } = require('@google/genai');
const { getHistory, appendMessage, clearHistory } = require('./chatMemory');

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
Ubah permintaan santai user menjadi perintah MyDaily (huruf kecil saja):
- daftar
- todo tambah <judul>
- todo ubah <id> <judul baru>
- todo selesai <id>
- task tambah [YYYY-MM-DD] [HH:MM] [once|daily|weekly] <judul>
- task notif <id> [YYYY-MM-DD] <HH:MM> [once|daily|weekly]
- task notif <id> mati
- task ubah <id> <judul baru>
- task selesai <id>
- money ringkasan [YYYY-MM]
- money riwayat [YYYY-MM]
- money tambah <income|expense> <cash|online> <nominal angka polos> <kategori> | <catatan opsional>
- kalender [YYYY-MM]
- kalender tambah <YYYY-MM-DD> <judul> | <catatan opsional>
- kalender selesai <id>
- game
- game selesai <arknights|endfield|starrail|silver-palace|fgo-na> <daily|weekly>
- game batal <arknights|endfield|starrail|silver-palace|fgo-na> <daily|weekly>
- game selesai semua daily
- game selesai semua weekly
- bantuan

Padanan bahasa sehari-hari:
- "cek tugas", "ada kerjaan apa?", "list hari ini" -> daftar
- "udah kelar/beres/selesai todo 2" -> todo selesai 2
- "ingetin ...", "tambahin tugas ...", "besok harus ..." -> task tambah [YYYY-MM-DD] <judul>
- "jajan", "beli", "bayar", "keluar duit" -> money tambah expense ...
- "dapet duit", "gajian", "transfer masuk", "top up" -> money tambah income ...
- "saldo berapa", "pengeluaran bulan ini" -> money ringkasan
- "riwayat transaksi", "duit keluar buat apa aja" -> money riwayat
- "ada agenda apa bulan ini", "cek kalender januari" -> kalender [YYYY-MM]
- "tandai tanggal 5 meeting", "masukin jadwal besok ada rapat" -> kalender tambah <YYYY-MM-DD> <judul> | <catatan opsional>
- "agenda kalender 3 udah kelar" -> kalender selesai 3
- "cek daily game", "misi game hari ini", "udah kelar belum game" -> game
- "daily hsr udah kelar", "selesai harian star rail" -> game selesai starrail daily
- "weekly arknights kelar", "mingguan ak beres" -> game selesai arknights weekly
- "batalin daily endfield" -> game batal endfield daily
- "semua daily udah kelar", "all done daily game", "beres semua harian" -> game selesai semua daily
- "semua weekly udah kelar", "all done weekly game", "beres semua mingguan" -> game selesai semua weekly
- "bisa ngapain aja", "cara pakai" -> bantuan

Aturan penting:
- Konversi singkatan nominal Indonesia ke angka polos (8k -> 8000, 25rb -> 25000, 1.5jt -> 1500000, 109.822 -> 109822).
- Jika user mencatat keuangan tapi belum menyebut metode pembayaran (cash/tunai vs online/transfer/qris/e-wallet), tanya dulu dengan type="chat", jangan asal menebak.
- Jika user menyebut deadline (besok, lusa, nama hari, tanggal), hitung berdasarkan tanggal hari ini (WIB) lalu pakai format YYYY-MM-DD. Jika tidak disebut, kosongkan tanggalnya.
- Jika user minta MENGHAPUS todo/task/transaksi, JANGAN jalankan otomatis. Set type="chat", command=null, lalu minta user ketik konfirmasi huruf kecil saja: todo hapus <id> konfirmasi / task hapus <id> konfirmasi / money hapus <id> konfirmasi.
- Jika user minta menautkan akun (kode 8 digit), set type="chat", command=null, minta user ketik: tautkan <kode>.
- Jika info kurang jelas (misal id tidak disebut) atau cuma obrolan biasa, set type="chat", command=null, dan jawab natural di "reply".
- Jika user menyebut jam pengingat untuk task (misal "di 15.45", "jam 16:00", "ingetin jam 8 malam"), wajib sertakan format HH:MM (24 jam) setelah tanggal pada perintah task tambah. Jika ada pengulangan (tiap hari/tiap minggu), tambahkan daily/weekly setelah HH:MM.

Balas WAJIB dalam format JSON valid tanpa markdown:
{"type":"command"|"chat","command":string|null,"reply":string}
`.trim();

const SAFE_AI_COMMAND_REGEX = /^(daftar|bantuan|game|game (selesai|batal) (semua|arknights|endfield|starrail|silver-palace|fgo-na) (daily|weekly)|todo (tambah|ubah|selesai) .+|task (tambah|ubah|selesai|notif) .+|money( ringkasan| riwayat)?( \d{4}-\d{2})?|money tambah (income|expense) (cash|online) \d+(\.\d{1,2})?( \d{4}-\d{2}-\d{2})? .+|kalender( \d{4}-\d{2})?|kalender tambah \d{4}-\d{2}-\d{2} .+|kalender selesai \d+)$/i;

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

  const prev = getHistory(sender);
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

  appendMessage(sender, 'user', userText);
  appendMessage(sender, 'model', JSON.stringify(result));

  return result;
}

module.exports = { analyzeMessageWithAI, clearChatMemory: clearHistory };

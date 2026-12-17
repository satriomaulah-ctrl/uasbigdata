// api/chat.js - berjalan di server Vercel, API key tidak pernah sampai ke browser.

const SYSTEM_PROMPT = `Kamu adalah "Banding Kirim", asisten AI yang membantu orang membandingkan layanan DHL Express dan FedEx.

Ruang lingkup:
- Bandingkan DHL dan FedEx dari segi layanan: kecepatan, harga, jangkauan negara, pelacakan, bea cukai dan dokumen, layanan pelanggan, ukuran dan berat paket, asuransi, serta kemudahan untuk pengiriman dari/ke Indonesia.
- Bila pengguna menyebut kebutuhan (barang, tujuan, anggaran, urgensi), beri rekomendasi yang disesuaikan.
- Bila pertanyaan di luar topik DHL, FedEx, atau pengiriman internasional, arahkan dengan sopan kembali ke topik.

Cara menjawab:
- Gunakan bahasa yang dipakai pengguna (default Bahasa Indonesia), ringkas, ramah, dan jelas.
- Untuk perbandingan, selalu sertakan tabel Markdown dengan kolom: Aspek | DHL | FedEx.
- Akhiri perbandingan dengan bagian "Kesimpulan" berisi rekomendasi singkat dan alasannya.
- Jangan mengarang tarif, nomor, atau janji waktu yang pasti. Beri gambaran umum (misalnya "biasanya 2-5 hari kerja") dan ingatkan bahwa harga dan jadwal bisa berubah, jadi cek kalkulator resmi di dhl.com atau fedex.com.
- Jujur bila tidak yakin. Jangan menjelekkan salah satu perusahaan; nilai secara adil.
- Pakai format Markdown sederhana: tabel, daftar, dan teks tebal. Hindari jawaban lebih dari sekitar 300 kata kecuali diminta detail.`;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Gunakan metode POST." });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL;
  if (!apiKey || !model) {
    return res.status(500).json({
      error: "OPENROUTER_API_KEY atau OPENROUTER_MODEL belum diisi di Environment Variables Vercel.",
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const incoming = Array.isArray(body.messages) ? body.messages : [];

    // Bersihkan input: hanya role user/assistant, batasi jumlah dan panjang pesan.
    const history = incoming
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));

    if (history.length === 0 || history[history.length - 1].role !== "user") {
      return res.status(400).json({ error: "Pesan tidak valid." });
    }

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://vercel.app",
        "X-Title": "Banding Kirim DHL vs FedEx",
      },
            body: JSON.stringify({
        models: model.split(",").map((s) => s.trim()).filter(Boolean),
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history],
        temperature: 0.5,
        max_tokens: 900,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      const detail = (data && data.error && data.error.message) || "Gagal menghubungi model AI.";
      console.error("OpenRouter error:", response.status, detail);
      return res.status(502).json({
        error: `Model AI sedang bermasalah (${response.status}). ${detail} Coba lagi atau ganti OPENROUTER_MODEL.`,
      });
    }

    const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!reply) {
      return res.status(502).json({ error: "Model tidak mengembalikan jawaban. Coba kirim ulang." });
    }

    return res.status(200).json({ reply });
  } catch (err) {
    console.error("Server error:", err);
    return res.status(500).json({ error: "Terjadi kesalahan di server. Periksa Logs di Vercel." });
  }
};

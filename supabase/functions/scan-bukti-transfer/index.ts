// Supabase Edge Function: scan-bukti-transfer
// Membaca bukti transfer bank / ATM / BRILink menggunakan Gemini Flash Vision
// Secret wajib di Supabase Dashboard -> Edge Functions -> Secrets:
//   GEMINI_API_KEY = <API key dari Google AI Studio>

declare const Deno: {
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
  env: { get: (key: string) => string | undefined };
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Whitelist rekening resmi PT Cita Benggala Lestari
const OFFICIAL_ACCOUNTS = [
  { bank: "BCA", number: "1374444550", last4: "4550", label: "BCA 1374444550" },
  { bank: "BNI", number: "1328167257", last4: "7257", label: "BNI 1328167257" },
];

const OFFICIAL_NAME_TOKENS = ["CITA", "BENGGALA", "LESTARI"];

function digitsOnly(val: unknown): string {
  return String(val ?? "").replace(/[^0-9]/g, "");
}

function normText(val: unknown): string {
  return String(val ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validateDestinationAccount(parsed: Record<string, unknown>) {
  const rawBank = normText(parsed.bank_tujuan);
  const rawNo = digitsOnly(parsed.no_rekening_tujuan);
  const rawName = normText(parsed.nama_penerima);

  const nameMatchCount = OFFICIAL_NAME_TOKENS.filter((t) => rawName.includes(t)).length;
  const isOfficialName = nameMatchCount >= 2 || rawName.includes("BENGGALA");

  // 1. Cocok penuh nomor rekening resmi
  for (const acc of OFFICIAL_ACCOUNTS) {
    if (rawNo && (rawNo === acc.number || rawNo.endsWith(acc.number))) {
      return {
        valid: true,
        matched_account: acc.label,
        bank_tujuan_resmi: acc.bank,
        no_rekening_resmi: acc.number,
        reason: `Cocok ke rekening resmi ${acc.label} a.n. PT Cita Benggala Lestari`,
      };
    }
  }

  // 2. Nomor rekening sebagian disensor (misal ***4550 / 137****550) + nama PT cocok
  for (const acc of OFFICIAL_ACCOUNTS) {
    const endsLast4 = rawNo.length >= 4 && rawNo.endsWith(acc.last4);
    const sameBank = !rawBank || rawBank.includes(acc.bank);
    if (endsLast4 && sameBank && isOfficialName) {
      return {
        valid: true,
        matched_account: acc.label,
        bank_tujuan_resmi: acc.bank,
        no_rekening_resmi: acc.number,
        reason: `Cocok ke ${acc.label} (4 digit akhir & nama PT Cita Benggala Lestari cocok)`,
      };
    }
  }

  // 3. Nama penerima cocok PT Cita Benggala Lestari tapi nomor tidak terbaca jelas
  if (isOfficialName && !rawNo) {
    const matchedByBank = OFFICIAL_ACCOUNTS.find((a) => rawBank.includes(a.bank));
    return {
      valid: true,
      matched_account: matchedByBank ? matchedByBank.label : "PT Cita Benggala Lestari",
      bank_tujuan_resmi: matchedByBank ? matchedByBank.bank : (rawBank || null),
      no_rekening_resmi: matchedByBank ? matchedByBank.number : null,
      reason: "Nama penerima cocok PT Cita Benggala Lestari (cek ulang nomor rekening di foto)",
    };
  }

  // 4. Tidak cocok / terpotong
  if (!rawNo && !rawName) {
    return {
      valid: false,
      matched_account: null,
      bank_tujuan_resmi: rawBank || null,
      no_rekening_resmi: null,
      reason: "Rekening tujuan tidak terlihat/terpotong di gambar",
    };
  }

  return {
    valid: false,
    matched_account: null,
    bank_tujuan_resmi: rawBank || null,
    no_rekening_resmi: rawNo || null,
    reason: `Tujuan terbaca: ${rawBank || "-"} ${rawNo || "-"} a.n. ${rawName || "-"} (bukan rekening resmi PT Cita Benggala Lestari)`,
  };
}

let cachedWorkingModel: string | null = null;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
      status: 405,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, error: "GEMINI_API_KEY belum diset di Supabase Secrets." }),
        { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const rawImg = String(body?.imageBase64 || "");
    const commaIdx = rawImg.indexOf(",");
    const imageBase64 = commaIdx >= 0 && rawImg.startsWith("data:") ? rawImg.slice(commaIdx + 1) : rawImg;
    const mimeType = String(body?.mimeType || "image/jpeg");

    if (!imageBase64) {
      return new Response(JSON.stringify({ ok: false, error: "imageBase64 wajib diisi" }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const tStart = Date.now();
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayYear = todayIso.slice(0, 4);

    const prompt = `Kamu adalah asisten akuntansi Indonesia yang sangat teliti membaca bukti transfer bank (BCA, BRI, BNI, Mandiri, BI-FAST, m-banking, struk kertas ATM, maupun agen BRILink).
Tanggal hari ini adalah ${todayIso} (tahun ${todayYear}). Jangan menganggap tanggal tahun ${todayYear} mencurigakan.
Ekstrak informasi dari gambar bukti transfer ini ke dalam JSON valid SAJA tanpa markdown.

Aturan ketat:
1. "nominal": HARUS angka bulat rupiah (integer) dari NOMINAL TRANSFER BERSIH saja — JANGAN masukkan biaya admin bank (misal 2500 / 6500) dan JANGAN masukkan saldo akhir. Jika tertulis RP20.000.000 maka output 20000000. Jika tidak terbaca, isi 0.
2. "biaya_admin": integer rupiah biaya admin transfer jika tertera (jika tidak ada/gratis isi 0).
3. "status_transaksi": salah satu dari "BERHASIL", "PENDING", "GAGAL", atau "TIDAK_JELAS". Untuk struk ATM/resi resmi tercetak tanpa pesan gagal, anggap "BERHASIL".
4. "tanggal": format "YYYY-MM-DD" sesuai tanggal transaksi pada struk (jika tertulis 31/12/26 artinya 2026-12-31). Jika tidak terbaca isi null.
5. "jam": format "HH:MM" jika tertera, jika tidak isi null.
6. "bank_pengirim": nama bank asal (misal "BCA", "BRI", "BNI", "Mandiri", "BRILink", dll) atau null.
7. "nama_pengirim": nama pemilik rekening pengirim atau nama agen/pengirim yang tertera di struk (huruf kapital) atau null.
8. "bank_tujuan": nama bank tujuan (misal "BCA", "BNI", "BRI", "Mandiri") atau null.
9. "no_rekening_tujuan": nomor rekening tujuan (angka/tanda bintang persis seperti di struk) atau null.
10. "nama_penerima": nama penerima tujuan yang tertera di struk (misal "CITA BENGGALA LESTARI PT") atau null.
11. "no_referensi": nomor referensi / no transaksi / no resi / no record / berita / RRN yang unik pada struk, atau null.
12. "berita_transfer": isi kolom berita / catatan / keterangan transfer jika ada, atau null.
13. "is_brilink": true jika ini struk agen BRILink / agen bank, selain itu false.
14. "catatan_ai": string singkat (maks 1 kalimat bahasa Indonesia) HANYA jika gambar buram/terpotong/gagal/pending, atau "" jika jelas dan berhasil.

Kembalikan HANYA objek JSON dengan persis 14 key di atas.`;

    // Langsung tembak model aktif tercepat agar tidak membuang waktu (anti HTTP 546 worker timeout)
    const baseModels = [
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
    ];
    const modelsToTry = cachedWorkingModel
      ? [cachedWorkingModel, ...baseModels.filter((m) => m !== cachedWorkingModel)]
      : baseModels;

    let rawText = "";
    let usedModel = "";
    const errors: string[] = [];

    async function callGeminiModel(modelName: string): Promise<string | null> {
      const cleanModel = modelName.replace(/^models\//, "");
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(apiKey!)}`;

      const makeBody = (disableThinking: boolean) =>
        JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: imageBase64 } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 360,
            ...(disableThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
        });

      const doFetch = async (disableThinking: boolean) => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        try {
          return await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: makeBody(disableThinking),
            signal: ctrl.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      };

      let geminiRes: Response;
      try {
        // Model flash-lite tidak memakai thinkingConfig; model flash reguler coba tanpa thinking dulu agar ngebut
        const useDisableThinking = !cleanModel.includes("lite");
        geminiRes = await doFetch(useDisableThinking);

        // Jika HTTP 400 (misal model menolak thinkingConfig dengan pesan generik "INVALID_ARGUMENT"), retry otomatis tanpa thinkingConfig
        if (geminiRes.status === 400 && useDisableThinking) {
          await geminiRes.text().catch(() => "");
          geminiRes = await doFetch(false);
        }
      } catch (eFetch) {
        errors.push(`${cleanModel} timeout/network: ${eFetch instanceof Error ? eFetch.message : String(eFetch)}`);
        return null;
      }

      if (geminiRes.ok) {
        const gJson = await geminiRes.json();
        const txt = gJson?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (txt) {
          usedModel = cleanModel;
          cachedWorkingModel = cleanModel;
          return txt;
        }
        errors.push(`${cleanModel}: respon kosong`);
        return null;
      } else {
        const errTxt = await geminiRes.text();
        errors.push(`${cleanModel} HTTP ${geminiRes.status}: ${errTxt.slice(0, 220)}`);
        return null;
      }
    }

    for (const model of modelsToTry) {
      const txt = await callGeminiModel(model);
      if (txt) {
        rawText = txt;
        break;
      }
    }

    if (!rawText) {
      return new Response(
        JSON.stringify({ ok: false, error: errors.join(" | ") || "Gemini tidak mengembalikan respon" }),
        { status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const cleanedJsonStr = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleanedJsonStr);

    const nominalNum = Math.max(0, Math.round(Number(String(parsed.nominal ?? 0).replace(/[^0-9.-]/g, "")) || 0));
    const biayaAdminNum = Math.max(0, Math.round(Number(String(parsed.biaya_admin ?? 0).replace(/[^0-9.-]/g, "")) || 0));
    const statusTx = ["BERHASIL", "PENDING", "GAGAL", "TIDAK_JELAS"].includes(String(parsed.status_transaksi || "").toUpperCase())
      ? String(parsed.status_transaksi).toUpperCase()
      : "TIDAK_JELAS";

    const destCheck = validateDestinationAccount(parsed);

    const result = {
      status_transaksi: statusTx,
      nominal: nominalNum,
      biaya_admin: biayaAdminNum,
      tanggal: typeof parsed.tanggal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.tanggal) ? parsed.tanggal : null,
      jam: typeof parsed.jam === "string" ? parsed.jam : null,
      bank_pengirim: parsed.bank_pengirim ? String(parsed.bank_pengirim).trim() : null,
      nama_pengirim: parsed.nama_pengirim ? String(parsed.nama_pengirim).trim().toUpperCase() : null,
      bank_tujuan: destCheck.bank_tujuan_resmi || (parsed.bank_tujuan ? String(parsed.bank_tujuan).trim().toUpperCase() : null),
      no_rekening_tujuan: destCheck.no_rekening_resmi || (parsed.no_rekening_tujuan ? String(parsed.no_rekening_tujuan).trim() : null),
      nama_penerima: parsed.nama_penerima ? String(parsed.nama_penerima).trim().toUpperCase() : null,
      no_referensi: parsed.no_referensi ? String(parsed.no_referensi).trim() : null,
      berita_transfer: parsed.berita_transfer ? String(parsed.berita_transfer).trim() : null,
      is_brilink: Boolean(parsed.is_brilink),
      catatan_ai: parsed.catatan_ai ? String(parsed.catatan_ai).trim() : "",
      validasi_tujuan: destCheck,
      model_used: usedModel || null,
      elapsed_ms: Date.now() - tStart,
    };

    return new Response(JSON.stringify({ ok: true, data: result }), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});

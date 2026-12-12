import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

// Load .env sederhana tanpa dependency eksternal
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnv();

const PORT = Number(process.env.PORT || 5175);
const ORDS_BASE_URL = (process.env.ORDS_BASE_URL || '').replace(/\/+$/, '');
const UPD_API_KEY = process.env.UPD_API_KEY || '';
const EXPLICIT_DEMO = (process.env.DEMO_MODE || '').trim().toLowerCase();
const DEMO_MODE = EXPLICIT_DEMO === 'true' || (EXPLICIT_DEMO !== 'false' && (!ORDS_BASE_URL || !UPD_API_KEY));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2'
};

// Demo store (hanya aktif jika ORDS_BASE_URL / UPD_API_KEY belum diisi)
const demoDonors = new Map([
  ['1671010101950001|1995-01-01', {
    pendonor_id: 9001,
    nomor: 'UPDRSMH-202612-00009001',
    nama: 'Budi Santoso',
    jns_kelamin: 'L',
    golongan_darah: 'O',
    status_banned: 'N',
    alasan_banned: null,
    tgl_sls_banned: null,
    tgl_terakhir_donor: '2026-08-15'
  }]
]);
let demoSeq = 9002;
let demoAntrian = 15;

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        reject(new Error('Payload terlalu besar (maks 5MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function handleDemoApi(apiPath, method, bodyText, query) {
  const json = bodyText ? JSON.parse(bodyText) : {};

  if (apiPath === '/ref/kegiatan-donor' && method === 'GET') {
    return {
      status: 200,
      data: {
        success: 'true',
        data: [
          { kode_kegiatan: 'DONOR_DARAH_MERAH', nama_kegiatan: 'Donor Darah Merah (Whole Blood)', waktu_laki: 60, waktu_perempuan: 90 },
          { kode_kegiatan: 'DONOR_TROMBOSIT_APHERESIS', nama_kegiatan: 'Donor Trombosit Apheresis', waktu_laki: 14, waktu_perempuan: 14 }
        ]
      }
    };
  }
  if (apiPath.startsWith('/ref/lookup/') && method === 'GET') {
    const type = apiPath.split('/').pop();
    const map = {
      JENIS_KELAMIN: [
        { value_code: 'L', value_name: 'Laki-Laki' },
        { value_code: 'P', value_name: 'Perempuan' }
      ],
      GOLONGAN_DARAH: [
        { value_code: 'UK', value_name: 'Belum Diketahui' },
        { value_code: 'A', value_name: 'A' },
        { value_code: 'B', value_name: 'B' },
        { value_code: 'AB', value_name: 'AB' },
        { value_code: 'O', value_name: 'O' }
      ]
    };
    return { status: 200, data: { success: 'true', data: map[type] || [] } };
  }
  if (apiPath === '/ref/provinsi' && method === 'GET') {
    return { status: 200, data: { success: 'true', data: [{ prov_kd: '16', provinsi_nama: 'SUMATERA SELATAN' }] } };
  }
  if (apiPath === '/ref/kota' && method === 'GET') {
    return { status: 200, data: { success: 'true', data: [{ kota_kd: '1671', kota_nama: 'KOTA PALEMBANG' }] } };
  }
  if (apiPath === '/ref/kecamatan' && method === 'GET') {
    return { status: 200, data: { success: 'true', data: [{ kecamatan_kd: '167101', kecamatan_nama: 'ILIR BARAT II' }, { kecamatan_kd: '167106', kecamatan_nama: 'KEMUNING' }] } };
  }
  if (apiPath === '/ref/desa' && method === 'GET') {
    return { status: 200, data: { success: 'true', data: [{ desa_kd: `${query.get('kecamatan_kd') || '167106'}1001`, desa_nama: 'PAHLAWAN' }] } };
  }
  if (apiPath === '/donor/cek' && method === 'POST') {
    const found = demoDonors.get(`${json.nik}|${json.tgl_lahir}`);
    if (!found) return { status: 200, data: { success: 'true', data: { found: false } } };
    return { status: 200, data: { success: 'true', data: { found: true, has_ktp: Boolean(found.has_ktp), ...found } } };
  }
  if (apiPath === '/donor/register' && method === 'POST') {
    if (!json.ktp_base64) {
      return { status: 400, data: { success: 'false', message: 'Bad Request', errors: { details: 'Foto KTP wajib diunggah untuk pendonor baru' } } };
    }
    const id = demoSeq++;
    const rec = {
      pendonor_id: id,
      nomor: `UPDRSMH-202612-${String(id).padStart(8, '0')}`,
      nama: json.nama,
      jns_kelamin: json.jns_kelamin,
      golongan_darah: json.golongan_darah || 'UK',
      status_banned: 'N',
      has_ktp: true
    };
    demoDonors.set(`${json.nik}|${json.tgl_lahir}`, rec);
    return { status: 201, data: { success: 'true', data: rec } };
  }
  if (apiPath === '/donor/upload-ktp' && method === 'POST') {
    if (!json.pendonor_id || !json.ktp_base64) {
      return { status: 400, data: { success: 'false', message: 'Bad Request', errors: { details: 'pendonor_id dan foto KTP wajib diisi' } } };
    }
    for (const rec of demoDonors.values()) {
      if (Number(rec.pendonor_id) === Number(json.pendonor_id)) {
        rec.has_ktp = true;
      }
    }
    return { status: 200, data: { success: 'true', message: 'Foto KTP berhasil diunggah', data: { pendonor_id: json.pendonor_id, has_ktp: true } } };
  }
  if (apiPath === '/antrean/draft' && method === 'POST') {
    return {
      status: 201,
      data: {
        success: 'true',
        data: {
          reg_pendonor_id: 83001,
          hasil_kuesioner_id: 93001,
          jenis_donor: json.jenis_donor,
          kuesioner: [
            { hasil_kuesioner_details_id: 1, urutan: 1, grup_label: 'Kondisi Hari Ini', nama_kuesioner: 'Apakah Anda merasa sehat pada hari ini?', jawaban: 'Y' },
            { hasil_kuesioner_details_id: 2, urutan: 2, grup_label: 'Kondisi Hari Ini', nama_kuesioner: 'Apakah Anda sudah makan dalam 4 jam terakhir dan cukup tidur minimal 4 jam?', jawaban: 'Y' },
            { hasil_kuesioner_details_id: 3, urutan: 3, grup_label: 'Riwayat Obat & Tindakan', nama_kuesioner: 'Apakah Anda sedang mengonsumsi antibiotik atau obat pengencer darah dalam 3 hari terakhir?', jawaban: 'N' },
            { hasil_kuesioner_details_id: 4, urutan: 4, grup_label: 'Riwayat Kesehatan', nama_kuesioner: 'Apakah Anda pernah menderita hepatitis B, hepatitis C, atau HIV?', jawaban: 'N' }
          ]
        }
      }
    };
  }
  if (/^\/antrean\/\d+\/kuesioner$/.test(apiPath) && method === 'POST') {
    const noAntrian = ++demoAntrian;
    return {
      status: 200,
      data: {
        success: 'true',
        data: {
          reg_pendonor_id: Number(apiPath.split('/')[2]),
          hasil_kuesioner_id: json.hasil_kuesioner_id,
          no_antrian: noAntrian,
          status_reg: 'PEMERIKSAAN_FORM'
        }
      }
    };
  }
  return { status: 404, data: { success: 'false', message: 'Endpoint tidak ditemukan' } };
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const pathname = reqUrl.pathname;

    // Health check / status mode
    if (pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, mode: DEMO_MODE ? 'demo' : 'ords' });
    }

    // Proxy API ke ORDS (/api/upd-public/* -> ORDS_BASE_URL/*)
    if (pathname.startsWith('/api/upd-public')) {
      const apiPath = pathname.slice('/api/upd-public'.length) || '/';
      const bodyText = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : '';

      if (DEMO_MODE) {
        const result = handleDemoApi(apiPath, req.method, bodyText, reqUrl.searchParams);
        return sendJson(res, result.status, result.data);
      }

      if (!ORDS_BASE_URL || !UPD_API_KEY) {
        return sendJson(res, 500, {
          success: 'false',
          message: 'Konfigurasi .env belum lengkap',
          errors: { details: 'ORDS_BASE_URL dan UPD_API_KEY wajib diisi jika DEMO_MODE=false' }
        });
      }

      const targetUrl = `${ORDS_BASE_URL}${apiPath}${reqUrl.search}`;
      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: {
          Authorization: `Bearer ${UPD_API_KEY}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: bodyText || undefined
      });

      const text = await upstream.text();
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(text);
      return;
    }

    // Serve file statis dari public/
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filePath = path.normalize(path.join(PUBLIC_DIR, relPath));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    let finalPath = filePath;
    if (fs.existsSync(finalPath) && fs.statSync(finalPath).isDirectory()) {
      finalPath = path.join(finalPath, 'index.html');
    }

    if (!fs.existsSync(finalPath)) {
      res.writeHead(404);
      return res.end('Not found');
    }

    const ext = path.extname(finalPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(finalPath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { success: 'false', message: 'Internal Server Error', errors: { details: err.message } });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[upd-donor-web] berjalan di http://127.0.0.1:${PORT} (mode: ${DEMO_MODE ? 'DEMO' : 'ORDS -> ' + ORDS_BASE_URL})`);
});

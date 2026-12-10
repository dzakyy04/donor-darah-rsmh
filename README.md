# Pendaftaran Mandiri Pendonor Darah — UPD RSUP Dr. Mohammad Hoesin

Aplikasi web eksternal pendaftaran donor darah mandiri yang terhubung ke modul ORDS `upd-public` (`SDR_PKG_ANTREAN_API` + `MDX_API_AUTH_PKG`).

## Menjalankan Lokal

1. Pastikan Node.js 22+ terpasang (`node -v`).
2. Salin `.env.example` menjadi `.env` dan isi konfigurasi ORDS + API Key:
   ```env
   PORT=5175
   ORDS_BASE_URL=https://<host-anda>/ords/rsmh/upd-public
   UPD_API_KEY=<token-dari-mdx_api_keys>
   DEMO_MODE=false
   ```
   *(Jika `.env` belum diisi atau `DEMO_MODE=true`, server berjalan dalam mode demo dengan data dummy agar UI/alur tetap bisa dicoba.)*
3. Jalankan server:
   ```bash
   npm start
   ```
4. Buka `http://127.0.0.1:5175`.

## Keamanan
`UPD_API_KEY` disimpan di server (`server.mjs`) dan tidak pernah diekspos ke browser. Browser hanya memanggil `/api/upd-public/*` pada origin yang sama, lalu `server.mjs` meneruskan request ke ORDS dengan header `Authorization: Bearer <UPD_API_KEY>`.

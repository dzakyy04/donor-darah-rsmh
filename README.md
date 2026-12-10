# Pendaftaran Mandiri Pendonor Darah

Aplikasi web pendaftaran mandiri pendonor darah Unit Pelayanan Darah (UPD) RSUP Dr. Mohammad Hoesin Palembang.

## Menjalankan Lokal

1. Pastikan Node.js 18+ (disarankan 20/22 LTS) sudah terpasang (`node -v`).
2. Salin `.env.example` menjadi `.env` dan sesuaikan variabel lingkungannya:
   ```env
   PORT=5175
   ORDS_BASE_URL=
   UPD_API_KEY=
   DEMO_MODE=true
   ```
   *(Biarkan `DEMO_MODE=true` jika ingin mencoba tampilan secara lokal dengan data demo tanpa koneksi ke server API.)*
3. Jalankan server:
   ```bash
   npm start
   ```
4. Buka `http://127.0.0.1:5175`.

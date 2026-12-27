const state = {
  step: 1,
  donor: null,
  isNewDonor: false,
  regPendonorId: null,
  hasilKuesionerId: null,
  jenisDonor: 'SUKARELA',
  lokasiDonor: 'DALAM_GEDUNG',
  regKtp: null,
  updKtp: null,
  kegiatanList: [],
  kuesioner: [],
  answers: new Map(),
  hasSignature: false,
  ticket: null
};

const $ = (sel) => document.querySelector(sel);

function normalizeKeys(val) {
  if (Array.isArray(val)) return val.map(normalizeKeys);
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k.toLowerCase()] = normalizeKeys(v);
    }
    return out;
  }
  return val;
}

async function api(path, options = {}) {
  const res = await fetch(`/api/upd-public${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === 'false' || json.success === false) {
    const detail = json?.errors?.details || json?.message || `Permintaan gagal (${res.status})`;
    throw new Error(detail);
  }
  return normalizeKeys(json.data);
}

function setButtonLoading(btn, isLoading, loadingText = 'Memproses...') {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${loadingText}</span>`;
  } else {
    btn.disabled = false;
    btn.classList.remove('is-loading');
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

function showAlert(msg, type = 'error') {
  const el = $('#wizard-alert');
  if (!msg) {
    el.hidden = true;
    el.className = 'alert-box';
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.className = `alert-box alert-box--${type}`;
  el.textContent = msg;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function setStep(step) {
  state.step = step;
  showAlert('');
  document.querySelectorAll('.wizard-panel').forEach((p) => {
    const active = Number(p.dataset.step) === step;
    p.hidden = !active;
    p.classList.toggle('is-active', active);
  });
  document.querySelectorAll('.wizard-step').forEach((s) => {
    const n = Number(s.dataset.step);
    s.dataset.state = n === step ? 'active' : n < step ? 'done' : 'pending';
    s.classList.toggle('is-active', n === step);
    s.classList.toggle('is-done', n < step);
  });
  const card = document.querySelector('.wizard-card');
  if (card && step > 1) {
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function fillSelect(selectEl, items, valueKey, labelKey, placeholder = 'Pilih...') {
  selectEl.innerHTML = `<option value="">${placeholder}</option>`;
  for (const item of items || []) {
    const opt = document.createElement('option');
    opt.value = item[valueKey];
    opt.textContent = item[labelKey];
    selectEl.appendChild(opt);
  }
  selectEl.disabled = !(items && items.length > 0);
}

async function initReferences() {
  try {
    const health = await fetch('/api/health').then((r) => r.json());
    const modeEl = $('#mode-indicator');
    if (modeEl) {
      if (health.mode === 'demo') {
        modeEl.textContent = 'Mode Demo Lokal';
        modeEl.className = 'status-tag status-tag--demo';
      } else {
        modeEl.textContent = 'Terhubung ke UPD';
        modeEl.className = 'status-tag status-tag--live';
      }
    }

    const [kegiatan, jkel, goldar, prov] = await Promise.all([
      api('/ref/kegiatan-donor'),
      api('/ref/lookup/JENIS_KELAMIN'),
      api('/ref/lookup/GOLONGAN_DARAH'),
      api('/ref/provinsi')
    ]);

    state.kegiatanList = kegiatan || [];
    const kegSelect = $('#jenis-kegiatan');
    kegSelect.innerHTML = '';
    for (const k of kegiatan || []) {
      const opt = document.createElement('option');
      opt.value = k.kode_kegiatan;
      opt.textContent = k.nama_kegiatan || k.jenis_kegiatan || k.nama || k.deskripsi || k.kode_kegiatan;
      kegSelect.appendChild(opt);
    }

    fillSelect($('#reg-jns-kelamin'), jkel, 'value_code', 'value_name', 'Pilih jenis kelamin');
    fillSelect($('#reg-goldar'), goldar, 'value_code', 'value_name', 'Belum Diketahui');
    $('#reg-goldar').value = 'UK';
    fillSelect($('#reg-prov'), prov, 'prov_kd', 'provinsi_nama', 'Pilih provinsi');
  } catch (err) {
    showAlert(`Gagal memuat data referensi: ${err.message}`);
  }
}

// Cascade wilayah
$('#reg-prov').addEventListener('change', async (e) => {
  const provKd = e.target.value;
  fillSelect($('#reg-kota'), [], 'kota_kd', 'kota_nama', provKd ? 'Memuat kabupaten/kota...' : 'Pilih provinsi dahulu');
  fillSelect($('#reg-kec'), [], 'kecamatan_kd', 'kecamatan_nama', 'Pilih kota dahulu');
  fillSelect($('#reg-desa'), [], 'desa_kd', 'desa_nama', 'Pilih kecamatan dahulu');
  if (!provKd) return;
  try {
    const data = await api(`/ref/kota?prov_kd=${encodeURIComponent(provKd)}`);
    fillSelect($('#reg-kota'), data, 'kota_kd', 'kota_nama', 'Pilih kabupaten/kota');
  } catch (err) {
    fillSelect($('#reg-kota'), [], 'kota_kd', 'kota_nama', 'Gagal memuat kabupaten/kota');
    showAlert(`Gagal memuat kabupaten/kota: ${err.message}`);
  }
});

$('#reg-kota').addEventListener('change', async (e) => {
  const kotaKd = e.target.value;
  fillSelect($('#reg-kec'), [], 'kecamatan_kd', 'kecamatan_nama', kotaKd ? 'Memuat kecamatan...' : 'Pilih kota dahulu');
  fillSelect($('#reg-desa'), [], 'desa_kd', 'desa_nama', 'Pilih kecamatan dahulu');
  if (!kotaKd) return;
  try {
    const data = await api(`/ref/kecamatan?kota_kd=${encodeURIComponent(kotaKd)}`);
    fillSelect($('#reg-kec'), data, 'kecamatan_kd', 'kecamatan_nama', 'Pilih kecamatan');
  } catch (err) {
    fillSelect($('#reg-kec'), [], 'kecamatan_kd', 'kecamatan_nama', 'Gagal memuat kecamatan');
    showAlert(`Gagal memuat kecamatan: ${err.message}`);
  }
});

$('#reg-kec').addEventListener('change', async (e) => {
  const kecKd = e.target.value;
  fillSelect($('#reg-desa'), [], 'desa_kd', 'desa_nama', kecKd ? 'Memuat kelurahan/desa...' : 'Pilih kecamatan dahulu');
  if (!kecKd) return;
  try {
    const data = await api(`/ref/desa?kecamatan_kd=${encodeURIComponent(kecKd)}`);
    fillSelect($('#reg-desa'), data, 'desa_kd', 'desa_nama', 'Pilih kelurahan/desa');
  } catch (err) {
    fillSelect($('#reg-desa'), [], 'desa_kd', 'desa_nama', 'Gagal memuat kelurahan/desa');
    showAlert(`Gagal memuat kelurahan/desa: ${err.message}`);
  }
});

function compressKtpFile(file, maxWidth = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('File harus berupa gambar (JPG/PNG).'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto KTP.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak dapat dibaca.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / (img.naturalWidth || img.width || 1));
        const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({
          dataUrl,
          base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
          mime: 'image/jpeg'
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function bindKtpInput(inputSel, previewSel, onReady) {
  const input = $(inputSel);
  const preview = $(previewSel);
  if (!input) return;
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) {
      onReady(null);
      if (preview) { preview.hidden = true; preview.removeAttribute('src'); }
      return;
    }
    try {
      const compressed = await compressKtpFile(file);
      onReady(compressed);
      if (preview) { preview.src = compressed.dataUrl; preview.hidden = false; }
      showAlert('');
    } catch (err) {
      onReady(null);
      input.value = '';
      if (preview) { preview.hidden = true; preview.removeAttribute('src'); }
      showAlert(err.message);
    }
  });
}
bindKtpInput('#reg-ktp-file', '#reg-ktp-preview', (val) => { state.regKtp = val; });
bindKtpInput('#upd-ktp-file', '#upd-ktp-preview', (val) => { state.updKtp = val; });

// Step 1: Cek NIK + Tanggal Lahir
$('#form-cek').addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert('');
  $('#panel-register-baru').hidden = true;
  $('#panel-upload-ktp').hidden = true;
  const nik = $('#cek-nik').value.trim();
  const tglLahir = $('#cek-tgl-lahir').value;

  if (!/^[0-9]{16}$/.test(nik)) {
    return showAlert('NIK harus berupa 16 digit angka.');
  }
  if (!tglLahir) {
    return showAlert('Tanggal lahir wajib diisi.');
  }

  const btn = $('#btn-cek-donor');
  if (btn.disabled) return;
  setButtonLoading(btn, true, 'Memeriksa...');
  try {
    const data = await api('/donor/cek', {
      method: 'POST',
      body: JSON.stringify({ nik, tgl_lahir: tglLahir })
    });

    if (data.found) {
      if (data.status_banned === 'Y') {
        return showAlert(`Maaf, akun donor atas nama ${data.nama} sedang ditangguhkan. Alasan: ${data.alasan_banned || '-'}`);
      }
      const intervalErr = checkDonorInterval(data);
      if (intervalErr) {
        return showAlert(intervalErr);
      }
      state.donor = data;
      state.isNewDonor = false;
      const hasKtp = data.has_ktp === true || data.has_ktp === 'true';
      if (!hasKtp) {
        state.updKtp = null;
        $('#upd-ktp-file').value = '';
        $('#upd-ktp-preview').hidden = true;
        $('#upd-ktp-desc').textContent = `Data atas nama ${data.nama} ditemukan, namun foto KTP belum tersimpan. Silakan foto KTP Anda untuk melanjutkan.`;
        $('#panel-upload-ktp').hidden = false;
        showAlert('Foto KTP belum tersimpan di sistem. Silakan unggah foto KTP Anda terlebih dahulu.', 'info');
        return;
      }
      renderDonorSummary();
      setStep(2);
    } else {
      state.isNewDonor = true;
      state.regKtp = null;
      $('#reg-ktp-file').value = '';
      $('#reg-ktp-preview').hidden = true;
      $('#reg-nik').value = nik;
      $('#reg-tgl-lahir').value = tglLahir;
      $('#panel-register-baru').hidden = false;
      showAlert('Data NIK belum ditemukan. Silakan lengkapi biodata dan foto KTP pendonor baru di bawah ini.', 'info');
    }
  } catch (err) {
    showAlert(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
});

// Step 1C: Upload KTP untuk pendonor lama yang belum punya foto KTP
$('#form-upload-ktp').addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert('');
  if (!state.donor || !state.donor.pendonor_id) {
    return showAlert('Data pendonor belum ditemukan. Silakan cek NIK kembali.');
  }
  if (!state.updKtp) {
    return showAlert('Foto KTP wajib diunggah sebelum melanjutkan.');
  }

  const btn = $('#btn-upload-ktp');
  if (btn.disabled) return;
  setButtonLoading(btn, true, 'Mengunggah KTP...');
  try {
    await api('/donor/upload-ktp', {
      method: 'POST',
      body: JSON.stringify({
        pendonor_id: state.donor.pendonor_id,
        ktp_base64: state.updKtp.base64,
        ktp_mime: state.updKtp.mime
      })
    });
    state.donor.has_ktp = true;
    $('#panel-upload-ktp').hidden = true;
    renderDonorSummary();
    setStep(2);
  } catch (err) {
    showAlert(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
});

// Step 1B: Daftar Pendonor Baru
$('#form-register').addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert('');
  if (!state.regKtp) {
    return showAlert('Foto KTP wajib diunggah untuk pendonor baru.');
  }
  const payload = {
    nik: $('#reg-nik').value.trim(),
    nama: $('#reg-nama').value.trim(),
    jns_kelamin: $('#reg-jns-kelamin').value,
    golongan_darah: $('#reg-goldar').value || 'UK',
    tmp_lahir: $('#reg-tmp-lahir').value.trim() || 'PALEMBANG',
    tgl_lahir: $('#reg-tgl-lahir').value,
    pekerjaan: $('#reg-pekerjaan').value.trim(),
    no_telp: $('#reg-no-telp').value.trim(),
    email: $('#reg-email').value.trim(),
    alamat: $('#reg-alamat').value.trim(),
    prov_kd: $('#reg-prov').value,
    kota_kd: $('#reg-kota').value,
    kecamatan_kd: $('#reg-kec').value,
    desa_kd: $('#reg-desa').value,
    rt: $('#reg-rt').value.trim(),
    rw: $('#reg-rw').value.trim(),
    ktp_base64: state.regKtp.base64,
    ktp_mime: state.regKtp.mime
  };

  const btn = $('#btn-register-baru');
  if (btn.disabled) return;
  setButtonLoading(btn, true, 'Menyimpan...');
  try {
    const data = await api('/donor/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    state.donor = {
      pendonor_id: data.pendonor_id,
      nomor: data.nomor,
      nama: data.nama,
      golongan_darah: payload.golongan_darah,
      has_ktp: true
    };
    renderDonorSummary();
    setStep(2);
  } catch (err) {
    showAlert(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
});

function parseLocalDate(yyyyMmDd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(yyyyMmDd || '').trim());
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function checkDonorInterval(donor) {
  if (!donor || !donor.tgl_terakhir_donor || !state.kegiatanList.length) return null;
  const lastDate = parseLocalDate(donor.tgl_terakhir_donor);
  if (!lastDate) return null;

  const isMale = String(donor.jns_kelamin || '').toUpperCase() === 'L';
  const getDays = (k) => Number(isMale ? k?.waktu_laki : k?.waktu_perempuan) || 0;

  const kodeKegiatan = donor.jenis_kegiatan_terakhir || null;
  let interval = 0;
  if (kodeKegiatan) {
    const found = state.kegiatanList.find((k) => k.kode_kegiatan === kodeKegiatan);
    interval = getDays(found);
  }
  if (!interval) {
    const daysList = state.kegiatanList.map(getDays).filter((n) => n > 0);
    interval = daysList.length ? Math.min(...daysList) : 0;
  }
  if (!interval) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((today.getTime() - lastDate.getTime()) / 86400000);

  if (diffDays < interval) {
    const nextDate = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate() + interval);
    const nextStr = nextDate.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
    return `Pendonor belum melewati interval waktu donor darah! Donor terakhir tgl. ${donor.tgl_terakhir_donor} (minimal jeda ${interval} hari, dapat donor kembali mulai ${nextStr}).`;
  }
  return null;
}

function renderDonorSummary() {
  const d = state.donor;
  $('#donor-summary').innerHTML = `
    <strong>${d.nama}</strong> · Gol. Darah: <strong>${d.golongan_darah || 'UK'}</strong>
    ${d.tgl_terakhir_donor ? `<br><span class="field__hint">Donor terakhir: ${d.tgl_terakhir_donor}</span>` : ''}
  `;
}

// Pilihan jenis donor & lokasi donor radio card
function bindChoiceCards(name, onChange) {
  document.querySelectorAll(`input[name="${name}"]`).forEach((radio) => {
    radio.addEventListener('change', () => {
      onChange(radio.value);
      const group = radio.closest('.choice-fieldset') || document;
      group.querySelectorAll('.choice-card').forEach((card) => {
        const checked = card.querySelector('input').checked;
        card.dataset.selected = checked ? 'true' : 'false';
        card.classList.toggle('is-selected', checked);
      });
    });
  });
}
bindChoiceCards('jenis_donor', (val) => { state.jenisDonor = val; });
bindChoiceCards('lokasi_donor', (val) => { state.lokasiDonor = val; });

// Step 2: Create Draft Antrean
$('#form-draft').addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert('');
  const jenisKegiatan = $('#jenis-kegiatan').value;
  const intervalErr = checkDonorInterval(state.donor);
  if (intervalErr) {
    return showAlert(intervalErr);
  }
  const btn = $('#btn-buat-draft');
  if (btn.disabled) return;
  setButtonLoading(btn, true, 'Memuat kuesioner...');
  try {
    const data = await api('/antrean/draft', {
      method: 'POST',
      body: JSON.stringify({
        pendonor_id: state.donor.pendonor_id,
        jenis_donor: state.jenisDonor,
        jenis_kegiatan_donor: jenisKegiatan,
        lokasi_donor: state.lokasiDonor
      })
    });

    state.regPendonorId = data.reg_pendonor_id;
    state.hasilKuesionerId = data.hasil_kuesioner_id;
    state.kuesioner = data.kuesioner || [];
    state.answers.clear();

    renderKuesioner();
    setStep(3);
    initSignatureCanvas();
  } catch (err) {
    showAlert(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
});

function renderKuesioner() {
  const container = $('#kuesioner-list');
  container.innerHTML = '';

  const sectionLabels = {
    PENDONOR: 'Kuesioner Pendonor',
    SELEKSI_DONOR: 'Kuesioner Seleksi Donor',
    COVID19: 'Kuesioner COVID-19'
  };

  const sections = new Map();
  for (const item of state.kuesioner) {
    const key = item.jenis_kuesioner || 'UMUM';
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(item);
  }

  for (const [jenisKey, items] of sections.entries()) {
    const section = document.createElement('div');
    section.className = 'kues-section';

    const title = document.createElement('h3');
    title.className = 'kues-section__title';
    title.textContent = sectionLabels[jenisKey] || `Kuesioner ${jenisKey}`;
    section.appendChild(title);

    const list = document.createElement('div');
    list.className = 'kues-flat';

    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'kues-item';
      row.dataset.detailId = String(item.hasil_kuesioner_details_id);

      const content = document.createElement('div');
      content.className = 'kues-item__content';

      const badge = document.createElement('span');
      badge.className = 'kues-item__badge';
      badge.textContent = item.grup_label || 'Pertanyaan Kesehatan';

      const qText = document.createElement('p');
      qText.className = 'kues-item__q';
      qText.textContent = `${item.urutan}. ${item.nama_kuesioner}`;

      content.appendChild(badge);
      content.appendChild(qText);

      const toggle = document.createElement('div');
      toggle.className = 'kues-toggle';

      const currentVal = state.answers.get(item.hasil_kuesioner_details_id) || '';

      ['Y', 'N'].forEach((val) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.val = val;
        b.textContent = val === 'Y' ? 'Ya' : 'Tidak';
        b.setAttribute('aria-pressed', currentVal === val ? 'true' : 'false');
        b.addEventListener('click', () => {
          state.answers.set(item.hasil_kuesioner_details_id, val);
          row.classList.remove('is-unanswered');
          toggle.querySelectorAll('button').forEach((sib) => {
            sib.setAttribute('aria-pressed', sib.dataset.val === val ? 'true' : 'false');
          });
        });
        toggle.appendChild(b);
      });

      row.appendChild(content);
      row.appendChild(toggle);
      list.appendChild(row);
    }

    section.appendChild(list);
    container.appendChild(section);
  }
}

// Signature Canvas
let sigInit = false;
function initSignatureCanvas() {
  const canvas = $('#sig-canvas');
  if (!canvas || sigInit) return;
  sigInit = true;

  const ctx = canvas.getContext('2d');
  canvas.width = 300;
  canvas.height = 300;
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  let drawing = false;
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    const src = e.touches ? e.touches[0] : e;
    return {
      x: (src.clientX - r.left) * (canvas.width / r.width),
      y: (src.clientY - r.top) * (canvas.height / r.height)
    };
  };

  const start = (e) => {
    drawing = true;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    e.preventDefault();
  };
  const move = (e) => {
    if (!drawing) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    state.hasSignature = true;
    e.preventDefault();
  };
  const end = () => {
    drawing = false;
  };

  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  canvas.addEventListener('touchstart', start, { passive: false });
  canvas.addEventListener('touchmove', move, { passive: false });
  canvas.addEventListener('touchend', end);

  $('#btn-clear-sig').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    state.hasSignature = false;
  });
}

// Step 3: Submit Kuesioner + TTD
$('#form-kuesioner').addEventListener('submit', async (e) => {
  e.preventDefault();
  showAlert('');

  let unansweredCount = 0;
  let firstUnanswered = null;
  document.querySelectorAll('.kues-item').forEach((row) => {
    const id = Number(row.dataset.detailId);
    const missing = !state.answers.has(id);
    row.classList.toggle('is-unanswered', missing);
    if (missing) {
      unansweredCount += 1;
      if (!firstUnanswered) firstUnanswered = row;
    }
  });
  if (unansweredCount > 0) {
    if (firstUnanswered) firstUnanswered.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return showAlert(`Masih ada ${unansweredCount} pertanyaan kuesioner yang belum dijawab. Silakan lengkapi seluruh pertanyaan.`);
  }

  if (!$('#consent-check').checked) {
    return showAlert('Silakan centang pernyataan persetujuan pendonor terlebih dahulu.');
  }
  if (!state.hasSignature) {
    return showAlert('Silakan bubuhkan tanda tangan pada kotak yang tersedia.');
  }

  const canvas = $('#sig-canvas');
  const ttdBase64 = canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  const answers = Array.from(state.answers.entries()).map(([id, jawaban]) => ({
    hasil_kuesioner_details_id: id,
    kuesioner_id: id,
    jawaban
  }));

  const btn = $('#btn-submit-kuesioner');
  if (btn.disabled) return;
  setButtonLoading(btn, true, 'Menyimpan jawaban...');
  try {
    const data = await api(`/antrean/${state.regPendonorId || 0}/kuesioner`, {
      method: 'POST',
      body: JSON.stringify({
        pendonor_id: state.donor.pendonor_id,
        jenis_donor: state.jenisDonor,
        jenis_kegiatan_donor: $('#jenis-kegiatan').value,
        lokasi_donor: state.lokasiDonor,
        hasil_kuesioner_id: state.hasilKuesionerId || 0,
        answers,
        ttd_base64: ttdBase64
      })
    });

    state.ticket = data;
    const ticketLabel = document.querySelector('.ticket-card__label');
    const ticketNote = document.querySelector('.ticket-card__note');
    const ticketNo = $('#ticket-no');
    if (data.no_antrian !== null && data.no_antrian !== undefined && data.no_antrian !== '') {
      if (ticketLabel) ticketLabel.textContent = 'Nomor Antrean Anda';
      ticketNo.style.fontSize = '';
      ticketNo.textContent = String(data.no_antrian).padStart(3, '0');
      if (ticketNote) {
        ticketNote.textContent = 'Tunjukkan nomor antrean ini kepada petugas loket UPD RSUP Dr. Mohammad Hoesin Palembang untuk melanjutkan pemeriksaan tanda vital, Hb, dan verifikasi data.';
      }
    } else {
      if (ticketLabel) ticketLabel.textContent = 'Status Pendaftaran';
      ticketNo.style.fontSize = 'clamp(1.35rem, 3vw, 1.85rem)';
      ticketNo.textContent = 'Menunggu Verifikasi';
      if (ticketNote) {
        ticketNote.textContent = 'Pendaftaran dan kuesioner Anda telah kami terima. Silakan menunggu panggilan dari petugas administrasi kami untuk verifikasi data dan penerbitan nomor antrean.';
      }
    }
    $('#ticket-nama').textContent = state.donor.nama;
    $('#ticket-jenis').textContent = state.jenisDonor === 'PENGGANTI' ? 'Donor Pengganti' : 'Donor Sukarela';
    setStep(4);
  } catch (err) {
    showAlert(err.message);
  } finally {
    setButtonLoading(btn, false);
  }
});

$('#btn-back-1').addEventListener('click', () => setStep(1));
$('#btn-back-2').addEventListener('click', () => setStep(2));
$('#btn-reset-wizard').addEventListener('click', () => {
  state.donor = null;
  state.regPendonorId = null;
  state.hasilKuesionerId = null;
  state.hasSignature = false;
  state.regKtp = null;
  state.updKtp = null;
  state.lokasiDonor = 'DALAM_GEDUNG';
  $('#form-cek').reset();
  $('#form-register').reset();
  $('#form-upload-ktp').reset();
  $('#reg-ktp-preview').hidden = true;
  $('#upd-ktp-preview').hidden = true;
  $('#panel-upload-ktp').hidden = true;
  const defLokasi = document.querySelector('input[name="lokasi_donor"][value="DALAM_GEDUNG"]');
  if (defLokasi) {
    defLokasi.checked = true;
    defLokasi.dispatchEvent(new Event('change'));
  }
  $('#panel-register-baru').hidden = true;
  setStep(1);
});

initReferences();

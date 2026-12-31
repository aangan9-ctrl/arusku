var TZ = 'Asia/Jakarta';

var SCHEMA = {
  Master_Unit: ['unit_id', 'nama_unit', 'tipe_unit', 'hitung_target_pribadi', 'warna_hex', 'aktif'],
  Config_Periode: ['periode_yyyy_mm', 'unit_id', 'target_pendapatan', 'mode_alokasi', 'status'],
  Pos_Pembayaran: ['pos_id', 'unit_id', 'nama_pos', 'tipe_dana', 'target_nominal', 'persen_alokasi', 'jatuh_tempo_tgl', 'prioritas', 'mode_rollover', 'aktif'],
  Transaksi: ['tx_id', 'idempotency_key', 'tanggal', 'unit_id', 'jenis', 'pos_id', 'ref_transfer', 'nominal', 'metode', 'status_dana', 'catatan', 'bukti_url', 'kategori', 'utang_id'],
  Utang: ['utang_id', 'idempotency_key', 'unit_id', 'jenis', 'asal', 'nama', 'nominal', 'tanggal', 'jatuh_tempo', 'catatan', 'tx_awal', 'status'],
  Dompet: ['dompet_id', 'nama', 'jenis', 'warna', 'aktif'],
  Kategori: ['kategori_id', 'nama', 'kata_kunci', 'aktif'],
  Saldo_Opname: ['opname_id', 'tanggal', 'unit_id', 'metode', 'saldo_buku', 'saldo_aktual', 'selisih', 'tx_penyesuaian_id'],
  Tutup_Buku: ['periode_yyyy_mm', 'unit_id', 'closed_at', 'sisa_kas', 'ringkasan_carry_json', 'status_check'],
  Log_Audit: ['timestamp', 'aksi', 'ref_id', 'unit_id', 'ringkasan']
};

// Kolom yang harus tetap teks agar Sheets tidak mengubahnya menjadi tanggal.
var TEXT_COLS = ['periode_yyyy_mm', 'tanggal', 'closed_at', 'timestamp', 'idempotency_key', 'catatan', 'nama_unit', 'nama_pos', 'ringkasan', 'nama', 'kata_kunci', 'jatuh_tempo'];

var SS_CACHE;

function ss_() {
  if (SS_CACHE) return SS_CACHE;
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('SHEET_ID belum ada. Jalankan setup() dahulu.');
  return (SS_CACHE = SpreadsheetApp.openById(id));
}

function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function now_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"); }

function id_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '-' +
    Utilities.getUuid().slice(0, 6).toUpperCase();
}

function read_(name) {
  var sheet = ss_().getSheetByName(name);
  if (!sheet) throw new Error('Tab ' + name + ' belum ada. Jalankan setup di Apps Script.');
  var values = sheet.getDataRange().getValues();
  var head = values.shift();
  return values.filter(function (r) { return r[0] !== ''; }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) {
      var v = r[i];
      if (v instanceof Date) v = Utilities.formatDate(v, TZ, h === 'periode_yyyy_mm' ? 'yyyy-MM' : 'yyyy-MM-dd');
      o[h] = v;
    });
    return o;
  });
}

/** Cegah injeksi formula dari input teks. */
function safeCell_(v) {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function append_(name, objects) {
  if (!objects.length) return;
  var sh = ss_().getSheetByName(name);
  var rows = objects.map(function (o) {
    return SCHEMA[name].map(function (h) { return safeCell_(o[h]); });
  });
  var start = sh.getLastRow() + 1;
  // Sheet baru hanya punya 1000 baris; tambah sebelum menulis melewati batas.
  var short = start + rows.length - 1 - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short + 500);
  sh.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
}

function audit_(aksi, refId, unitId, ringkasan) {
  append_('Log_Audit', [{ timestamp: now_(), aksi: aksi, ref_id: refId, unit_id: unitId, ringkasan: ringkasan }]);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

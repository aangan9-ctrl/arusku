/** Jalankan sekali dari editor. Aman dijalankan ulang. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  // Urutan: database lama, spreadsheet tempat skrip ini dibuat, atau buat baru.
  var ss = id ? SpreadsheetApp.openById(id) :
    SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create('ArusKu Database');
  props.setProperties({ SHEET_ID: ss.getId(), TZ: TZ });
  ss.setSpreadsheetTimeZone(TZ);

  Object.keys(SCHEMA).forEach(function (name) {
    var head = SCHEMA[name];
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
    head.forEach(function (h, i) {
      if (TEXT_COLS.indexOf(h) >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1) ss.deleteSheet(blank);
  seed_();
  seedKategori_();
  seedDompet_();
  Logger.log('Database: ' + ss.getUrl());
  cekPemasangan();
}

/** Jalankan kapan saja untuk memastikan database dan pemicu sudah lengkap. */
function cekPemasangan() {
  var ss = ss_();
  var kurang = Object.keys(SCHEMA).filter(function (n) { return !ss.getSheetByName(n); });
  Logger.log(kurang.length ? 'GAGAL, tab belum ada: ' + kurang.join(', ') : 'OK: ' + Object.keys(SCHEMA).length + ' tab lengkap');
  if (kurang.length) return;
  Logger.log('OK: ' + read_('Master_Unit').length + ' unit, ' + read_('Pos_Pembayaran').length + ' pos');
  getBootstrapData('', 'ALL');
  Logger.log('OK: data aplikasi terbaca');
  var t = ScriptApp.getProjectTriggers().length;
  Logger.log(t >= 2 ? 'OK: pemicu terpasang' : 'BELUM: jalankan installTriggers');
}

/** Data contoh. Ganti angka dan nama sesuai kebutuhan. */
function seed_() {
  if (read_('Master_Unit').length) return;
  var periode = today_().slice(0, 7);
  append_('Master_Unit', [
    ['U_PRIBADI', 'Pribadi', 'Pribadi', true, '#0f766e'],
    ['U_KDKMP', 'KDKMP', 'Kelolaan', false, '#1d4ed8'],
    ['U_KOPI', 'Kopian', 'Kelolaan', false, '#b45309']
  ].map(function (r) {
    return { unit_id: r[0], nama_unit: r[1], tipe_unit: r[2], hitung_target_pribadi: r[3], warna_hex: r[4], aktif: true };
  }));
  append_('Config_Periode', ['U_PRIBADI', 'U_KDKMP', 'U_KOPI'].map(function (u) {
    return { periode_yyyy_mm: periode, unit_id: u, target_pendapatan: u === 'U_PRIBADI' ? 3000000 : 0,
      mode_alokasi: 'PRIORITAS_NOMINAL', status: 'Open' };
  }));
  append_('Pos_Pembayaran', [
    ['POS-01', 'U_PRIBADI', 'Listrik & Wifi', 'Wajib', 500000, 20, 1, 'Carry'],
    ['POS-02', 'U_PRIBADI', 'Dana Darurat', 'Cadangan', 500000, '', 2, 'Carry'],
    ['POS-03', 'U_KDKMP', 'Setoran Modal', 'Modal_Putar', 1000000, '', 1, 'Carry'],
    ['POS-04', 'U_KOPI', 'Belanja Bahan', 'Modal_Putar', 400000, '', 1, 'Reset']
  ].map(function (r) {
    return { pos_id: r[0], unit_id: r[1], nama_pos: r[2], tipe_dana: r[3], target_nominal: r[4],
      persen_alokasi: 0, jatuh_tempo_tgl: r[5], prioritas: r[6], mode_rollover: r[7] };
  }));
}

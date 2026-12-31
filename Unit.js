/** Kelola unit dari aplikasi. Unit tidak pernah dihapus, hanya dinonaktifkan. */
function getUnits() {
  var periode = today_().slice(0, 7);
  var configs = read_('Config_Periode');
  return read_('Master_Unit').map(function (u) {
    var c = configs.filter(function (x) { return x.unit_id === u.unit_id && x.periode_yyyy_mm === periode; })[0] || {};
    return { unit_id: u.unit_id, nama_unit: String(u.nama_unit), tipe_unit: u.tipe_unit,
      hitung_target_pribadi: isTrue_(u.hitung_target_pribadi), warna_hex: u.warna_hex, aktif: isTrue_(u.aktif),
      target_pendapatan: num_(c.target_pendapatan), mode_alokasi: c.mode_alokasi || 'PRIORITAS_NOMINAL', locked: c.status === 'Locked' };
  });
}

function newUnitId_(nama, units) {
  var base = 'U_' + (nama.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 16) || 'UNIT');
  var id = base, i = 2;
  var used = function (x) { return units.some(function (u) { return u.unit_id === x; }); };
  while (used(id)) id = base + '_' + i++;
  return id;
}

function saveUnit(p) {
  return withLock_(function () {
    var nama = String(p.nama_unit || '').trim().slice(0, 30);
    if (!nama) throw new Error('Nama unit wajib diisi.');
    requireEnum_(p.tipe_unit, ['Pribadi', 'Kelolaan'], 'Tipe unit');
    if (!/^#[0-9a-f]{6}$/i.test(p.warna_hex)) throw new Error('Warna tidak valid.');
    var target = requireNominal_(p.target_pendapatan || 0, true);

    var mode = requireEnum_(p.mode_alokasi || 'PRIORITAS_NOMINAL', ['PRIORITAS_NOMINAL', 'PERSEN_POS'], 'Mode alokasi');
    var units = read_('Master_Unit');
    var index = -1;
    units.forEach(function (u, i) {
      if (u.unit_id === p.unit_id) index = i;
      else if (String(u.nama_unit).toLowerCase() === nama.toLowerCase()) throw new Error('Nama unit sudah dipakai.');
    });
    if (p.unit_id && index < 0) throw new Error('Unit tidak ditemukan.');

    var aktif = p.aktif !== false;
    if (!aktif) {
      var others = units.some(function (u) { return u.unit_id !== p.unit_id && isTrue_(u.aktif); });
      if (!others) throw new Error('Minimal satu unit harus aktif.');
      var row = index >= 0 && isTrue_(units[index].aktif) &&
        compute_(today_().slice(0, 7)).filter(function (r) { return r.unit.unit_id === p.unit_id; })[0];
      if (row && (row.summary.kasBersih !== 0 || row.summary.saldoAmplop !== 0)) {
        throw new Error('Saldo unit ini belum nol. Pindahkan lewat Draw/Setor atau sesuaikan lewat Opname dahulu.');
      }
    }

    var unit = { unit_id: p.unit_id || newUnitId_(nama, units), nama_unit: nama, tipe_unit: p.tipe_unit,
      hitung_target_pribadi: !!p.hitung_target_pribadi, warna_hex: p.warna_hex, aktif: aktif };
    if (index < 0) append_('Master_Unit', [unit]);
    else ss_().getSheetByName('Master_Unit').getRange(index + 2, 1, 1, SCHEMA.Master_Unit.length)
      .setValues([SCHEMA.Master_Unit.map(function (h) { return safeCell_(unit[h]); })]);

    saveTarget_(unit.unit_id, target, mode);
    audit_(index < 0 ? 'UNIT_BARU' : 'UNIT_UBAH', unit.unit_id, unit.unit_id, nama + ' aktif=' + aktif);
    return { ok: true, unit_id: unit.unit_id };
  });
}

/** Target bulan berjalan. Periode yang sudah ditutup tidak diubah. */
function saveTarget_(unitId, target, mode) {
  var periode = today_().slice(0, 7);
  var configs = read_('Config_Periode');
  for (var i = 0; i < configs.length; i++) {
    var c = configs[i];
    if (c.unit_id !== unitId || c.periode_yyyy_mm !== periode) continue;
    if (c.status !== 'Locked') {
      var sh = ss_().getSheetByName('Config_Periode');
      sh.getRange(i + 2, SCHEMA.Config_Periode.indexOf('target_pendapatan') + 1).setValue(target);
      sh.getRange(i + 2, SCHEMA.Config_Periode.indexOf('mode_alokasi') + 1).setValue(mode);
    }
    return;
  }
  append_('Config_Periode', [{ periode_yyyy_mm: periode, unit_id: unitId, target_pendapatan: target,
    mode_alokasi: mode, status: 'Open' }]);
}

/** Kategori pengeluaran. Transaksi menyimpan ID, jadi ganti nama tidak memutus riwayat. */
var DEFAULT_KATEGORI = [
  ['Bahan Baku', 'bahan,kopi,gula,susu,es,cup,stok,kulakan'],
  ['Listrik & Internet', 'listrik,token,wifi,internet,pulsa,kuota,air,pdam'],
  ['Transportasi', 'bensin,pertalite,pertamax,solar,parkir,ongkir,ojek,tol'],
  ['Makan & Minum', 'makan,minum,sarapan,jajan,nasi,galon'],
  ['Belanja Rumah', 'beras,sayur,sabun,dapur,belanja,gas,lpg'],
  ['Gaji & Upah', 'gaji,upah,honor,bonus'],
  ['Sewa', 'sewa,kontrak'],
  ['Perlengkapan', 'plastik,atk,kertas,alat,kemasan'],
  ['Perawatan', 'servis,service,oli,perbaikan,ban'],
  ['Kesehatan', 'obat,dokter,klinik,apotek'],
  ['Pendidikan', 'sekolah,spp,buku,les'],
  ['Cicilan', 'cicilan,angsuran,kredit'],
  ['Sosial', 'sedekah,infak,zakat,sumbangan,kondangan'],
  ['Lain-lain', '']
];

function seedKategori_() {
  if (read_('Kategori').length) return;
  append_('Kategori', DEFAULT_KATEGORI.map(function (k, i) {
    return { kategori_id: 'KAT-' + (i + 1), nama: k[0], kata_kunci: k[1], aktif: true };
  }));
}

function getCategories() {
  return read_('Kategori').map(function (k) {
    return { kategori_id: k.kategori_id, nama: String(k.nama), kata_kunci: String(k.kata_kunci), aktif: isTrue_(k.aktif) };
  });
}

/** Dipakai di dalam lock: ID yang sah, atau buat kategori baru dari nama. */
function resolveCategory_(p) {
  var list = getCategories();
  var baru = String(p.kategori_baru || '').trim().slice(0, 30);
  if (baru) {
    var sama = list.filter(function (k) { return k.nama.toLowerCase() === baru.toLowerCase(); })[0];
    if (sama) return sama.kategori_id;
    var id = id_('KAT');
    append_('Kategori', [{ kategori_id: id, nama: baru, kata_kunci: '', aktif: true }]);
    return id;
  }
  return list.some(function (k) { return k.kategori_id === p.kategori; }) ? p.kategori : '';
}

function saveCategory(p) {
  return withLock_(function () {
    var nama = String(p.nama || '').trim().slice(0, 30);
    if (!nama) throw new Error('Nama kategori wajib diisi.');
    var list = getCategories(), index = -1;
    list.forEach(function (k, i) {
      if (k.kategori_id === p.kategori_id) index = i;
      else if (k.nama.toLowerCase() === nama.toLowerCase()) throw new Error('Nama kategori sudah dipakai.');
    });
    if (p.kategori_id && index < 0) throw new Error('Kategori tidak ditemukan.');
    var kat = { kategori_id: p.kategori_id || id_('KAT'), nama: nama,
      kata_kunci: String(p.kata_kunci || '').toLowerCase().slice(0, 200), aktif: p.aktif !== false };
    if (index < 0) append_('Kategori', [kat]);
    else updateRow_('Kategori', index, kat);
    audit_('KATEGORI', kat.kategori_id, '', nama + ' aktif=' + kat.aktif);
    return { ok: true, kategori_id: kat.kategori_id };
  });
}

/** Total pengeluaran per kategori, bulan ini dibanding bulan lalu, terbesar di atas. */
function getCategoryReport(periode, unitFilter) {
  if (!/^\d{4}-\d{2}$/.test(periode)) throw new Error('Periode harus YYYY-MM.');
  var names = {};
  getCategories().forEach(function (k) { names[k.kategori_id] = k.nama; });
  var units = read_('Master_Unit').filter(function (u) {
    return isTrue_(u.aktif) && (!unitFilter || unitFilter === 'ALL' || u.unit_id === unitFilter);
  });
  var all = read_('Transaksi'), rows = {}, total = 0, prev = prevPeriode_(periode);
  units.forEach(function (u) {
    [[periode, 'kini'], [prev, 'lalu']].forEach(function (m) {
      cleared_(all, m[0], u.unit_id).forEach(function (t) {
        if (t.jenis !== 'Expense') return;
        var nama = names[t.kategori] || 'Tanpa kategori';
        var r = rows[nama] || (rows[nama] = { nama: nama, kini: 0, lalu: 0 });
        r[m[1]] += num_(t.nominal);
        if (m[1] === 'kini') total += num_(t.nominal);
      });
    });
  });
  return { total: total, rows: Object.keys(rows).map(function (k) { return rows[k]; })
    .sort(function (a, b) { return b.kini - a.kini || b.lalu - a.lalu; }) };
}

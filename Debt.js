/**
 * Utang & piutang. Asal menentukan pergerakan kas:
 * Uang   = uang dipinjam/dipinjamkan hari ini (bukan pendapatan/pengeluaran).
 * Barang = belanja/penjualan yang belum dibayar (dihitung saat dibayar).
 * Lama   = sudah ada sebelum memakai ArusKu (kas tidak berubah saat dicatat).
 */
function debtStatus_(debts, txs) {
  return debts.filter(function (d) { return d.status !== 'Batal'; }).map(function (d) {
    var dibayar = txs.reduce(function (s, t) {
      return t.utang_id === d.utang_id && t.tx_id !== d.tx_awal && t.status_dana === 'Cleared' ? s + num_(t.nominal) : s;
    }, 0);
    return { utang_id: d.utang_id, unit_id: d.unit_id, jenis: d.jenis, asal: d.asal, nama: String(d.nama),
      nominal: num_(d.nominal), dibayar: dibayar, sisa: Math.max(0, num_(d.nominal) - dibayar),
      tanggal: String(d.tanggal), jatuh_tempo: String(d.jatuh_tempo || ''), catatan: String(d.catatan || '') };
  });
}

/** Utang yang jatuh tempo sampai akhir bulan berjalan (termasuk yang lewat). */
function dueDebt_(list, unitId, today) {
  var akhir = today.slice(0, 7) + '-31';
  return list.reduce(function (s, d) {
    return d.unit_id === unitId && d.jenis === 'Utang' && d.jatuh_tempo && d.jatuh_tempo <= akhir ? s + d.sisa : s;
  }, 0);
}

function getDebts(unitFilter) {
  return debtStatus_(read_('Utang'), read_('Transaksi')).filter(function (d) {
    return !unitFilter || unitFilter === 'ALL' || d.unit_id === unitFilter;
  }).sort(function (a, b) { return (a.jatuh_tempo || '9999').localeCompare(b.jatuh_tempo || '9999'); });
}

function saveDebt(p) {
  return withLock_(function () {
    if (!p.idempotency_key) throw new Error('idempotency_key wajib diisi.');
    var dup = read_('Utang').filter(function (d) { return d.idempotency_key === p.idempotency_key; })[0];
    if (dup) return { ok: true, duplicate: true, utang_id: dup.utang_id };
    requireUnit_(p.unit_id);
    var jenis = requireEnum_(p.jenis, ['Utang', 'Piutang'], 'Jenis');
    var asal = requireEnum_(p.asal, ['Uang', 'Barang', 'Lama'], 'Asal');
    var nama = String(p.nama || '').trim().slice(0, 40);
    if (!nama) throw new Error('Nama wajib diisi.');
    var d = { utang_id: id_(jenis === 'Utang' ? 'UT' : 'PT'), idempotency_key: p.idempotency_key, unit_id: p.unit_id,
      jenis: jenis, asal: asal, nama: nama, nominal: requireNominal_(p.nominal), tanggal: today_(),
      jatuh_tempo: p.jatuh_tempo ? requireDate_(p.jatuh_tempo) : '', catatan: String(p.catatan || '').slice(0, 200),
      tx_awal: '', status: 'Aktif' };
    if (asal === 'Uang') {
      assertOpen_(d.unit_id, d.tanggal.slice(0, 7));
      var tx = buildTx_({ metode: p.metode }, { idempotency_key: p.idempotency_key + ':awal', tanggal: d.tanggal,
        unit_id: d.unit_id, jenis: jenis === 'Utang' ? 'Dana_Masuk' : 'Dana_Keluar', nominal: d.nominal,
        status_dana: 'Cleared', utang_id: d.utang_id, catatan: (jenis === 'Utang' ? 'Pinjam dari ' : 'Dipinjamkan ke ') + nama });
      append_('Transaksi', [tx]);
      d.tx_awal = tx.tx_id;
    }
    append_('Utang', [d]);
    audit_('UTANG_BARU', d.utang_id, d.unit_id, jenis + ' ' + d.nominal);
    return { ok: true, duplicate: false, utang_id: d.utang_id };
  });
}

function findDebt_(utangId) {
  var all = read_('Utang');
  for (var i = 0; i < all.length; i++) {
    if (all[i].utang_id === utangId && all[i].status !== 'Batal') return { index: i, row: all[i] };
  }
  throw new Error('Catatan tidak ditemukan.');
}

/** Bayar utang atau terima piutang, boleh dicicil. */
function payDebt(p) {
  return withLock_(function () {
    if (findByKey_(p.idempotency_key).length) return { ok: true, duplicate: true };
    var row = findDebt_(p.utang_id).row;
    var d = debtStatus_([row], read_('Transaksi'))[0];
    var nominal = requireNominal_(p.nominal);
    if (nominal > d.sisa) throw new Error('Melebihi sisa (' + d.sisa + ').');
    var utang = d.jenis === 'Utang';
    var jenis = d.asal === 'Barang' ? (utang ? 'Expense' : 'Income') : (utang ? 'Dana_Keluar' : 'Dana_Masuk');
    var kategori = '';
    if (jenis === 'Expense') {
      kategori = resolveCategory_(p);
      if (!kategori) throw new Error('Pilih kategori pengeluaran.');
    }
    var tanggal = today_();
    assertOpen_(d.unit_id, tanggal.slice(0, 7));
    var tx = buildTx_({ metode: p.metode }, { idempotency_key: p.idempotency_key, tanggal: tanggal, unit_id: d.unit_id,
      jenis: jenis, nominal: nominal, status_dana: 'Cleared', utang_id: d.utang_id, kategori: kategori,
      catatan: (utang ? 'Bayar utang ' : 'Terima piutang ') + d.nama });
    append_('Transaksi', [tx]);
    audit_('UTANG_BAYAR', d.utang_id, d.unit_id, String(nominal));
    return { ok: true, duplicate: false, sisa: d.sisa - nominal };
  });
}

/** Hanya untuk salah input: belum ada pembayaran. */
function cancelDebt(utangId) {
  return withLock_(function () {
    var found = findDebt_(utangId), txs = read_('Transaksi');
    var d = debtStatus_([found.row], txs)[0];
    if (d.dibayar > 0) throw new Error('Sudah ada pembayaran. Batalkan pembayarannya dahulu di Riwayat.');
    txs.forEach(function (t, i) {
      if (t.tx_id !== found.row.tx_awal || t.status_dana === 'Batal') return;
      assertOpen_(t.unit_id, String(t.tanggal).slice(0, 7));
      t.status_dana = 'Batal';
      updateRow_('Transaksi', i, t);
    });
    found.row.status = 'Batal';
    updateRow_('Utang', found.index, found.row);
    audit_('UTANG_BATAL', utangId, d.unit_id, d.nama);
    return { ok: true };
  });
}

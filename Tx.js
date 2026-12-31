/** Koreksi transaksi, pelunasan, pindah metode, dan riwayat. */
function updateRow_(name, index, obj) {
  ss_().getSheetByName(name).getRange(index + 2, 1, 1, SCHEMA[name].length)
    .setValues([SCHEMA[name].map(function (h) { return safeCell_(obj[h]); })]);
}

function findTx_(txId) {
  var all = read_('Transaksi');
  for (var i = 0; i < all.length; i++) if (all[i].tx_id === txId) return { all: all, index: i, tx: all[i] };
  throw new Error('Transaksi tidak ditemukan.');
}

function assertEditable_(t) {
  if (String(t.idempotency_key).indexOf('CLOSE:') === 0) throw new Error('Saldo awal hanya bisa dibatalkan lewat Buka Kembali.');
  if (t.status_dana === 'Batal') throw new Error('Transaksi sudah dibatalkan.');
  if (t.utang_id && read_('Utang').some(function (d) { return d.tx_awal === t.tx_id; })) {
    throw new Error('Batalkan dari menu Utang & Piutang.');
  }
  // Piutang di bulan yang sudah ditutup belum pernah dihitung, jadi masih boleh diproses.
  if (t.status_dana === 'Cleared') assertOpen_(t.unit_id, String(t.tanggal).slice(0, 7));
}

/** Tidak menghapus baris. Pasangan (setoran / pindah metode) batal bersamaan. */
function voidTransaction(txId) {
  return withLock_(function () {
    var found = findTx_(txId);
    if (found.tx.status_dana === 'Batal') return { ok: true, count: 0 };
    var targets = [];
    found.all.forEach(function (t, i) {
      var pair = found.tx.ref_transfer && t.ref_transfer === found.tx.ref_transfer;
      if ((i === found.index || pair) && t.status_dana !== 'Batal') targets.push(i);
    });
    targets.forEach(function (i) { assertEditable_(found.all[i]); });
    targets.forEach(function (i) {
      var t = found.all[i];
      audit_('BATAL_TX', t.tx_id, t.unit_id, t.jenis + ' ' + t.nominal + ' status ' + t.status_dana);
      t.status_dana = 'Batal';
      updateRow_('Transaksi', i, t);
    });
    return { ok: true, count: targets.length };
  });
}

function editTransaction(p) {
  return withLock_(function () {
    var found = findTx_(p.tx_id), t = found.tx;
    assertEditable_(t);
    if (t.ref_transfer || t.utang_id || t.jenis === 'Opname') throw new Error('Batalkan lalu input ulang untuk jenis ini.');
    var before = JSON.stringify([t.tanggal, t.nominal, t.metode, t.status_dana, t.catatan]);
    t.tanggal = requireDate_(p.tanggal);
    t.nominal = requireNominal_(p.nominal);
    t.metode = (p.metode === t.metode ? t.metode : requireWallet_(p.metode));
    t.status_dana = requireEnum_(p.status_dana, ['Cleared', 'Pending_Piutang', 'Tertahan'], 'Status dana');
    t.catatan = String(p.catatan || '').slice(0, 200);
    if (t.jenis === 'Expense') t.kategori = resolveCategory_(p) || t.kategori;
    assertOpen_(t.unit_id, t.tanggal.slice(0, 7));
    updateRow_('Transaksi', found.index, t);
    audit_('UBAH_TX', t.tx_id, t.unit_id, 'sebelum ' + before);
    return { ok: true };
  });
}

/** Piutang/tertahan cair: masuk kas pada tanggal hari ini. */
function settleTransaction(txId) {
  return withLock_(function () {
    var found = findTx_(txId), t = found.tx;
    if (t.status_dana === 'Cleared') return { ok: true, duplicate: true };
    assertEditable_(t);
    var asal = t.tanggal;
    t.tanggal = today_();
    assertOpen_(t.unit_id, t.tanggal.slice(0, 7));
    t.status_dana = 'Cleared';
    updateRow_('Transaksi', found.index, t);
    audit_('LUNAS', t.tx_id, t.unit_id, 'asal ' + asal);
    return { ok: true, duplicate: false };
  });
}

/** Contoh: setor tunai ke bank. Total kas tidak berubah. */
function moveMethod(p) {
  return withLock_(function () {
    if (findByKey_(p.idempotency_key + ':out').length) return { ok: true, duplicate: true };
    requireUnit_(p.unit_id);
    var from = requireWallet_(p.from);
    var to = requireWallet_(p.to);
    if (from === to) throw new Error('Dompet asal dan tujuan harus berbeda.');
    var n = requireNominal_(p.nominal), tanggal = today_(), ref = id_('MOVE');
    assertOpen_(p.unit_id, tanggal.slice(0, 7));
    var row = function (side, metode, nominal) {
      return buildTx_({ metode: metode }, { idempotency_key: p.idempotency_key + ':' + side, tanggal: tanggal, unit_id: p.unit_id,
        jenis: 'Opname', ref_transfer: ref, nominal: nominal, metode: metode, status_dana: 'Cleared',
        catatan: 'Pindah ' + walletNames_()[from] + ' ke ' + walletNames_()[to] });
    };
    append_('Transaksi', [row('out', from, -n), row('in', to, n)]);
    audit_('PINDAH_METODE', ref, p.unit_id, from + ' ke ' + to + ' ' + n);
    return { ok: true, duplicate: false };
  });
}

function getHistory(f) {
  var q = String(f.q || '').toLowerCase(), names = {}, dompet = walletNames_();
  getCategories().forEach(function (k) { names[k.kategori_id] = k.nama; });
  var rows = read_('Transaksi').filter(function (t) {
    return (!f.periode || String(t.tanggal).slice(0, 7) === f.periode) &&
      (!f.unit_id || f.unit_id === 'ALL' || t.unit_id === f.unit_id) &&
      (!f.jenis || t.jenis === f.jenis) &&
      (!q || [t.catatan, t.nominal, t.tanggal, dompet[t.metode], t.status_dana, names[t.kategori] || ''].join(' ').toLowerCase().indexOf(q) >= 0);
  });
  rows.sort(function (a, b) { return String(b.tanggal).localeCompare(String(a.tanggal)); });
  return { total: rows.length, rows: rows.slice(0, 200) };
}

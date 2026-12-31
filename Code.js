/* ---------- Validasi ---------- */

function requireUnit_(unitId) {
  var u = read_('Master_Unit').filter(function (x) { return x.unit_id === unitId && isTrue_(x.aktif); })[0];
  if (!u) throw new Error('Unit tidak dikenal atau nonaktif.');
  return u;
}

function requireNominal_(v, allowZero) {
  var n = Number(v);
  if (!isFinite(n) || Math.floor(n) !== n || n < 0 || (!allowZero && n === 0)) throw new Error('Nominal tidak valid.');
  return n;
}

function requireDate_(v) {
  var d = v || today_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(new Date(d).getTime())) throw new Error('Tanggal harus YYYY-MM-DD.');
  return d;
}

function requireEnum_(v, list, label) {
  if (list.indexOf(v) < 0) throw new Error(label + ' tidak valid.');
  return v;
}

function assertOpen_(unitId, periode) {
  var locked = read_('Config_Periode').some(function (c) {
    return c.unit_id === unitId && c.periode_yyyy_mm === periode && c.status === 'Locked';
  });
  if (locked) throw new Error('Periode ' + periode + ' sudah ditutup.');
}

function findByKey_(key) {
  if (!key) throw new Error('idempotency_key wajib diisi.');
  return read_('Transaksi').filter(function (t) { return t.idempotency_key === key; });
}

/* ---------- Baca ---------- */

/** Kekurangan yang dibawa dari tutup buku bulan sebelumnya. */
function carryFor_(snapshots, unitId, periode) {
  var out = {};
  snapshots.forEach(function (s) {
    if (s.unit_id !== unitId || nextPeriode_(s.periode_yyyy_mm) !== periode) return;
    out = JSON.parse(s.ringkasan_carry_json || '{}').carryKurang || {};
  });
  return out;
}

function compute_(periode) {
  var units = read_('Master_Unit').filter(function (u) { return isTrue_(u.aktif); });
  var configs = read_('Config_Periode').filter(function (c) { return c.periode_yyyy_mm === periode; });
  var posAll = read_('Pos_Pembayaran');
  var txAll = read_('Transaksi');
  var snaps = read_('Tutup_Buku');
  var debts = debtStatus_(read_('Utang'), txAll);
  var current = periode >= today_().slice(0, 7);
  return units.map(function (u) {
    var cfg = configs.filter(function (c) { return c.unit_id === u.unit_id; })[0] || {};
    var txs = cleared_(txAll, periode, u.unit_id);
    var pos = posStatus_(posAll.filter(function (p) { return p.unit_id === u.unit_id && posAktif_(p); }), txs,
      carryFor_(snaps, u.unit_id, periode));
    return { unit: u, config: cfg, txs: txs, pos: pos,
      summary: unitSummary_(saldoTxs_(txAll, periode, u.unit_id), txs, pos, cfg.target_pendapatan, current ? dueDebt_(debts, u.unit_id, today_()) : 0) };
  });
}

function getBootstrapData(periode, unitFilter) {
  periode = periode || today_().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(periode)) throw new Error('Periode harus YYYY-MM.');
  var rows = compute_(periode);
  var selected = unitFilter && unitFilter !== 'ALL'
    ? rows.filter(function (r) { return r.unit.unit_id === unitFilter; }) : rows;
  var ids = selected.map(function (r) { return r.unit.unit_id; });
  var summary = selected.length === 1 && unitFilter && unitFilter !== 'ALL'
    ? selected[0].summary : combine_(selected);
  var txAll = read_('Transaksi');
  var saldoUnit = {};
  rows.forEach(function (r) { saldoUnit[r.unit.unit_id] = saldoMetode_(saldoTxs_(txAll, periode, r.unit.unit_id)); });
  var saldo = {};
  ids.forEach(function (id) {
    Object.keys(saldoUnit[id]).forEach(function (m) { saldo[m] = (saldo[m] || 0) + saldoUnit[id][m]; });
  });
  var arus = function (p) {
    return totals_(ids.reduce(function (a, id) { return a.concat(cleared_(txAll, p, id)); }, []));
  };
  var top = getCategoryReport(periode, unitFilter || 'ALL').rows[0];
  var recent = read_('Transaksi').filter(function (t) {
    return ids.indexOf(t.unit_id) >= 0 && String(t.tanggal).slice(0, 7) === periode;
  }).reverse().slice(0, 20);
  return {
    periode: periode,
    today: today_(),
    units: rows.map(function (r) {
      return { unit_id: r.unit.unit_id, nama_unit: r.unit.nama_unit, warna_hex: r.unit.warna_hex };
    }),
    summary: summary,
    posStatus: selected.reduce(function (a, r) { return a.concat(r.pos); }, []),
    recon: selected.map(function (r) {
      return { unit_id: r.unit.unit_id, nama_unit: r.unit.nama_unit, kasBersih: r.summary.kasBersih,
        locked: r.config.status === 'Locked' };
    }),
    history: read_('Tutup_Buku').filter(function (s) { return ids.indexOf(s.unit_id) >= 0; }).reverse().slice(0, 12),
    recentTx: recent,
    pending: read_('Transaksi').filter(function (t) {
      return ids.indexOf(t.unit_id) >= 0 && (t.status_dana === 'Pending_Piutang' || t.status_dana === 'Tertahan');
    }),
    categories: getCategories(),
    debts: getDebts('ALL').filter(function (d) { return d.sisa > 0 && ids.indexOf(d.unit_id) >= 0; }),
    hints: read_('Transaksi').filter(function (t) {
      return t.jenis === 'Expense' && t.status_dana !== 'Batal' && t.kategori && t.catatan;
    }).slice(-200).map(function (t) { return { catatan: String(t.catatan), kategori: t.kategori }; }),
    saldoMetode: saldo,
    saldoUnit: saldoUnit,
    dompet: getWallets(),
    arus: { kini: arus(periode), lalu: arus(prevPeriode_(periode)), top: top && top.kini ? top : null },
    presets: [50000, 100000, 500000]
  };
}

function previewAutoSplit(unitId, periode, nominal) {
  requireUnit_(unitId);
  nominal = requireNominal_(nominal);
  var r = compute_(periode).filter(function (x) { return x.unit.unit_id === unitId; })[0];
  return autoSplit_(r.pos, r.config.mode_alokasi || 'PRIORITAS_NOMINAL', nominal);
}

/* ---------- Tulis ---------- */

function buildTx_(p, extra) {
  var tx = {
    tx_id: id_('TX'), idempotency_key: p.idempotency_key, tanggal: requireDate_(p.tanggal),
    unit_id: p.unit_id, jenis: p.jenis, pos_id: p.pos_id || '', ref_transfer: '',
    nominal: p.nominal, metode: requireWallet_(p.metode),
    status_dana: requireEnum_(p.status_dana || 'Cleared', ['Cleared', 'Pending_Piutang', 'Tertahan'], 'Status dana'),
    catatan: String(p.catatan || '').slice(0, 200),
    bukti_url: /^https:\/\//.test(p.bukti_url || '') ? p.bukti_url : '',
    kategori: p.kategori || '',
    utang_id: ''
  };
  for (var k in extra) tx[k] = extra[k];
  return tx;
}

function checkPos_(posId, unitId) {
  var ok = read_('Pos_Pembayaran').some(function (p) { return p.pos_id === posId && p.unit_id === unitId; });
  if (!ok) throw new Error('Pos tidak ditemukan pada unit ini.');
}

function saveTransaction(payload) {
  return withLock_(function () {
    var dup = findByKey_(payload.idempotency_key)[0];
    if (dup) return { ok: true, duplicate: true, tx_id: dup.tx_id };
    requireUnit_(payload.unit_id);
    requireEnum_(payload.jenis, ['Income', 'Expense', 'Transfer_Pos'], 'Jenis');
    payload.nominal = requireNominal_(payload.nominal);
    payload.kategori = payload.jenis === 'Expense' ? resolveCategory_(payload) : '';
    var tx = buildTx_(payload);
    if (tx.jenis === 'Transfer_Pos' || tx.pos_id) checkPos_(tx.pos_id, tx.unit_id);
    assertOpen_(tx.unit_id, tx.tanggal.slice(0, 7));
    append_('Transaksi', [tx]);
    audit_('SAVE_TX', tx.tx_id, tx.unit_id, tx.jenis + ' ' + tx.nominal);
    return { ok: true, duplicate: false, tx_id: tx.tx_id };
  });
}

/** Isi beberapa pos sekaligus (hasil Auto-Split), satu kali tulis. */
function saveAllocations(payload) {
  return withLock_(function () {
    if (findByKey_(payload.idempotency_key + ':0').length) return { ok: true, duplicate: true };
    requireUnit_(payload.unit_id);
    var tanggal = requireDate_(payload.tanggal);
    assertOpen_(payload.unit_id, tanggal.slice(0, 7));
    var txs = payload.allocations.map(function (a, i) {
      checkPos_(a.pos_id, payload.unit_id);
      return buildTx_(payload, { idempotency_key: payload.idempotency_key + ':' + i, jenis: 'Transfer_Pos',
        pos_id: a.pos_id, nominal: requireNominal_(a.nominal) });
    });
    append_('Transaksi', txs);
    audit_('AUTO_SPLIT', payload.idempotency_key, payload.unit_id, txs.length + ' pos');
    return { ok: true, duplicate: false };
  });
}

function saveOwnerDraw(payload) {
  return withLock_(function () {
    var dup = findByKey_(payload.idempotency_key + ':out')[0];
    if (dup) return { ok: true, duplicate: true, ref_transfer: dup.ref_transfer };
    requireUnit_(payload.from_unit);
    requireUnit_(payload.to_unit);
    if (payload.from_unit === payload.to_unit) throw new Error('Unit asal dan tujuan harus berbeda.');
    var nominal = requireNominal_(payload.nominal);
    var tanggal = requireDate_(payload.tanggal);
    assertOpen_(payload.from_unit, tanggal.slice(0, 7));
    assertOpen_(payload.to_unit, tanggal.slice(0, 7));
    if (payload.pos_id) checkPos_(payload.pos_id, payload.from_unit);
    var ref = id_('REF');
    var base = { tanggal: tanggal, nominal: nominal, metode: payload.metode, catatan: payload.catatan };
    var out = buildTx_(base, { idempotency_key: payload.idempotency_key + ':out', unit_id: payload.from_unit,
      jenis: 'Owner_Draw', pos_id: payload.pos_id || '', ref_transfer: ref });
    var inn = buildTx_(base, { idempotency_key: payload.idempotency_key + ':in', unit_id: payload.to_unit,
      metode: requireWallet_(payload.metode_to || payload.metode),
      jenis: 'Income', ref_transfer: ref });
    append_('Transaksi', [out, inn]); // satu setValues = dua baris masuk bersamaan
    audit_('OWNER_DRAW', ref, payload.from_unit, payload.to_unit + ' ' + nominal);
    return { ok: true, duplicate: false, ref_transfer: ref, tx_out: out.tx_id, tx_in: inn.tx_id };
  });
}

function recordOpname(payload) {
  return withLock_(function () {
    var key = payload.idempotency_key;
    if (!key) throw new Error('idempotency_key wajib diisi.');
    var done = read_('Log_Audit').filter(function (l) { return l.aksi === 'OPNAME' && String(l.ringkasan).indexOf(key) >= 0; })[0];
    if (done) return { ok: true, duplicate: true, opname_id: done.ref_id };
    requireUnit_(payload.unit_id);
    var aktual = requireNominal_(payload.saldo_aktual, true);
    var tanggal = today_();
    var periode = tanggal.slice(0, 7);
    assertOpen_(payload.unit_id, periode);
    requireWallet_(payload.metode);
    // Cakupan 'dompet': bandingkan seluruh isi dompet; selisih dicatat ke unit terpilih.
    var cakupan = payload.cakupan === 'unit' ? payload.unit_id : '';
    var buku = saldoMetode_(saldoTxs_(read_('Transaksi'), periode, cakupan))[payload.metode] || 0;
    var selisih = aktual - buku;
    var txId = '';
    if (selisih !== 0) {
      var tx = buildTx_({ idempotency_key: key, tanggal: tanggal, unit_id: payload.unit_id, jenis: 'Opname',
        nominal: selisih, metode: payload.metode, catatan: payload.catatan || 'Penyesuaian opname' });
      append_('Transaksi', [tx]);
      txId = tx.tx_id;
    }
    var opId = id_('OP');
    append_('Saldo_Opname', [{ opname_id: opId, tanggal: tanggal, unit_id: payload.unit_id, metode: payload.metode,
      saldo_buku: buku, saldo_aktual: aktual, selisih: selisih, tx_penyesuaian_id: txId }]);
    audit_('OPNAME', opId, payload.unit_id, 'selisih ' + selisih + ' key ' + key);
    return { ok: true, duplicate: false, opname_id: opId, selisih: selisih, tx_id: txId };
  });
}

function tutupBukuPeriode(periode, unitId) {
  return withLock_(function () {
    requireUnit_(unitId);
    if (!/^\d{4}-\d{2}$/.test(periode)) throw new Error('Periode harus YYYY-MM.');
    if (periode > today_().slice(0, 7)) throw new Error('Periode belum berjalan.');
    assertOpen_(unitId, periode);
    var r = compute_(periode).filter(function (x) { return x.unit.unit_id === unitId; })[0];
    var roll = rollover_(r.pos);
    var next = nextPeriode_(periode);
    var closedAt = now_();
    var first = next + '-01';

    // Saldo awal bulan depan dan amplop yang dibawa.
    var carry = [];
    var kas = r.summary.kasBersih;
    // Saldo dihitung berjalan, jadi yang dibawa ke bulan depan hanya isi amplop.
    var base = { tanggal: first, unit_id: unitId, status_dana: 'Cleared' };
    base.metode = getWallets().filter(function (d) { return d.aktif; })[0].dompet_id;
    Object.keys(roll.amplop).forEach(function (posId) {
      carry.push(buildTx_(base, { idempotency_key: 'CLOSE:' + unitId + ':' + periode + ':' + posId,
        jenis: 'Transfer_Pos', pos_id: posId, nominal: roll.amplop[posId], catatan: 'Amplop dari ' + periode }));
    });
    // Jika percobaan sebelumnya terputus di tengah, jangan tulis ulang.
    var existing = {};
    read_('Transaksi').forEach(function (t) { existing[t.idempotency_key] = true; });
    append_('Transaksi', carry.filter(function (t) { return !existing[t.idempotency_key]; }));

    var sh = ss_().getSheetByName('Config_Periode');
    var configs = read_('Config_Periode');
    var idx = -1, hasNext = false;
    configs.forEach(function (c, i) {
      if (c.unit_id !== unitId) return;
      if (c.periode_yyyy_mm === periode) idx = i;
      if (c.periode_yyyy_mm === next) hasNext = true;
    });
    if (idx >= 0) sh.getRange(idx + 2, SCHEMA.Config_Periode.indexOf('status') + 1).setValue('Locked');
    else append_('Config_Periode', [{ periode_yyyy_mm: periode, unit_id: unitId, target_pendapatan: 0,
      mode_alokasi: 'PRIORITAS_NOMINAL', status: 'Locked' }]);
    if (!hasNext) append_('Config_Periode', [{ periode_yyyy_mm: next, unit_id: unitId,
      target_pendapatan: r.summary.target, mode_alokasi: r.config.mode_alokasi || 'PRIORITAS_NOMINAL', status: 'Open' }]);

    append_('Tutup_Buku', [{ periode_yyyy_mm: periode, unit_id: unitId, closed_at: closedAt, sisa_kas: kas,
      ringkasan_carry_json: JSON.stringify(roll), status_check: 'OK' }]);
    audit_('TUTUP_BUKU', periode, unitId, 'sisa ' + kas);
    return { ok: true, closed_at: closedAt, carry_count: carry.length };
  });
}

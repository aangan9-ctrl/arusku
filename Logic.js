/** Logika murni (tanpa SpreadsheetApp) supaya bisa dites di Node. */

function num_(v) { return Number(v) || 0; }
function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }

function daysLeft_(periode, today) {
  var p = periode.split('-').map(Number);
  var total = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  return today.slice(0, 7) === periode ? total - Number(today.slice(8, 10)) + 1 : total;
}

function nextPeriode_(periode) {
  var p = periode.split('-').map(Number);
  var y = p[1] === 12 ? p[0] + 1 : p[0];
  var m = p[1] === 12 ? 1 : p[1] + 1;
  return y + '-' + (m < 10 ? '0' : '') + m;
}

function cleared_(txs, periode, unitId) {
  return txs.filter(function (t) {
    return t.unit_id === unitId && t.status_dana === 'Cleared' && String(t.tanggal).slice(0, 7) === periode;
  });
}

function kasBersih_(txs) {
  return txs.reduce(function (s, t) {
    if (t.jenis === 'Income' || t.jenis === 'Opname' || t.jenis === 'Dana_Masuk') return s + num_(t.nominal);
    if (t.jenis === 'Expense' || t.jenis === 'Owner_Draw' || t.jenis === 'Dana_Keluar') return s - num_(t.nominal);
    return s; // Transfer_Pos hanya memindahkan uang ke amplop
  }, 0);
}

/**
 * Semua transaksi cair sampai akhir periode: saldo berjalan seperti rekening, tidak bergantung
 * pada tutup buku. Baris saldo awal dari versi lama dilewati agar tidak terhitung dua kali.
 */
function saldoTxs_(txs, periode, unitId) {
  return txs.filter(function (t) {
    return (!unitId || t.unit_id === unitId) && t.status_dana === 'Cleared' && String(t.tanggal).slice(0, 7) <= periode &&
      !(t.jenis === 'Opname' && String(t.idempotency_key).indexOf('CLOSE:') === 0);
  });
}

/** Saldo per dompet. Transfer_Pos hanya amplop, tidak memindahkan uang. */
function saldoMetode_(txs) {
  var out = {};
  txs.forEach(function (t) { out[t.metode] = (out[t.metode] || 0) + kasBersih_([t]); });
  return out;
}

/**
 * terpenuhi = max(isi amplop, pembayaran): isi lalu bayar tidak terhitung dua kali.
 * saldo_amplop = uang yang sudah disisihkan tetapi belum dibayarkan.
 */
function posStatus_(posList, txs, carryKurang) {
  return posList.map(function (p) {
    var isi = 0, bayar = 0;
    txs.forEach(function (t) {
      if (t.pos_id !== p.pos_id) return;
      if (t.jenis === 'Transfer_Pos') isi += num_(t.nominal);
      if (t.jenis === 'Expense' || t.jenis === 'Owner_Draw') bayar += num_(t.nominal);
    });
    var target = num_(p.target_nominal) + num_((carryKurang || {})[p.pos_id]);
    var terpenuhi = Math.max(isi, bayar);
    return {
      pos_id: p.pos_id, unit_id: p.unit_id, nama_pos: p.nama_pos, tipe_dana: p.tipe_dana,
      prioritas: num_(p.prioritas), jatuh_tempo_tgl: num_(p.jatuh_tempo_tgl) || null,
      persen_alokasi: num_(p.persen_alokasi), mode_rollover: p.mode_rollover,
      target: target, terpenuhi: terpenuhi,
      sisaKurang: Math.max(0, target - terpenuhi),
      saldoAmplop: Math.max(0, isi - bayar)
    };
  });
}

/**
 * kasTxs = saldo berjalan unit, txs = transaksi bulan ini.
 * tagihan = pos Wajib yang belum terpenuhi + utang jatuh tempo bulan ini.
 * bebas = uang yang tidak terikat pos maupun tagihan (negatif = kurang).
 */
function unitSummary_(kasTxs, txs, pos, targetPeriode, utangSegera) {
  var kas = kasBersih_(kasTxs);
  var income = 0;
  txs.forEach(function (t) { if (t.jenis === 'Income') income += num_(t.nominal); });
  var wajibGap = 0, amplop = 0;
  pos.forEach(function (p) {
    if (p.tipe_dana === 'Wajib') wajibGap += p.sisaKurang;
    amplop += p.saldoAmplop;
  });
  var tagihan = wajibGap + num_(utangSegera);
  return {
    kasBersih: kas, income: income, target: num_(targetPeriode),
    gapTarget: Math.max(0, num_(targetPeriode) - income),
    wajibGap: wajibGap, saldoAmplop: amplop, tagihan: tagihan, bebas: kas - amplop - tagihan
  };
}

/**
 * Gabungan tampilan "Semua". Uang bebas hanya dari unit Pribadi (dana kelolaan bukan hak
 * pribadi). Target hanya dari unit hitung_target_pribadi, dan setoran antar-unit di dalam
 * kelompok itu tidak dihitung dua kali.
 */
function combine_(rows) {
  var out = { kasBersih: 0, income: 0, target: 0, gapTarget: 0, wajibGap: 0, saldoAmplop: 0, tagihan: 0,
    bebas: 0, bebasKas: 0, bebasAmplop: 0, bebasTagihan: 0 };
  var targetIncome = 0, internalRefs = {};
  rows.forEach(function (r) {
    var s = r.summary;
    out.kasBersih += s.kasBersih;
    out.wajibGap += s.wajibGap;
    out.saldoAmplop += s.saldoAmplop;
    out.tagihan += s.tagihan;
    if (r.unit.tipe_unit === 'Pribadi') {
      out.bebas += s.bebas;
      out.bebasKas += s.kasBersih;
      out.bebasAmplop += s.saldoAmplop;
      out.bebasTagihan += s.tagihan;
    }
    if (isTrue_(r.unit.hitung_target_pribadi)) {
      out.target += s.target;
      r.txs.forEach(function (t) {
        if (t.jenis === 'Owner_Draw' && t.ref_transfer) internalRefs[t.ref_transfer] = true;
      });
    }
  });
  rows.forEach(function (r) {
    if (!isTrue_(r.unit.hitung_target_pribadi)) return;
    r.txs.forEach(function (t) {
      if (t.jenis === 'Income' && !internalRefs[t.ref_transfer]) targetIncome += num_(t.nominal);
    });
  });
  out.income = targetIncome;
  out.gapTarget = Math.max(0, out.target - targetIncome);
  return out;
}

function autoSplit_(pos, mode, nominal) {
  var sisa = num_(nominal);
  var allocations = [];
  pos.slice().sort(function (a, b) { return a.prioritas - b.prioritas; }).forEach(function (p) {
    var porsi = mode === 'PERSEN_POS' ? Math.floor(num_(nominal) * p.persen_alokasi / 100) : p.sisaKurang;
    var n = Math.min(porsi, sisa);
    if (n > 0) {
      allocations.push({ pos_id: p.pos_id, nama_pos: p.nama_pos, nominal: n });
      sisa -= n;
    }
  });
  return { allocations: allocations, sisa_kas: sisa };
}

/** Carry: amplop + kekurangan dibawa. Reset: dilepas. Sweep: amplop pindah ke pos Cadangan. */
function rollover_(pos) {
  var cadangan = pos.filter(function (p) { return p.tipe_dana === 'Cadangan'; })
    .sort(function (a, b) { return a.prioritas - b.prioritas; })[0];
  var carryKurang = {}, amplop = {};
  pos.forEach(function (p) {
    if (p.mode_rollover === 'Carry') {
      if (p.sisaKurang > 0) carryKurang[p.pos_id] = p.sisaKurang;
      if (p.saldoAmplop > 0) amplop[p.pos_id] = (amplop[p.pos_id] || 0) + p.saldoAmplop;
    } else if (p.mode_rollover === 'Sweep' && cadangan && p.saldoAmplop > 0) {
      amplop[cadangan.pos_id] = (amplop[cadangan.pos_id] || 0) + p.saldoAmplop;
    }
  });
  return { carryKurang: carryKurang, amplop: amplop };
}

if (typeof module !== 'undefined') {
  module.exports = { daysLeft_: daysLeft_, nextPeriode_: nextPeriode_, cleared_: cleared_,
    kasBersih_: kasBersih_, saldoMetode_: saldoMetode_, saldoTxs_: saldoTxs_, posStatus_: posStatus_, unitSummary_: unitSummary_,
    combine_: combine_, autoSplit_: autoSplit_, rollover_: rollover_ };
}

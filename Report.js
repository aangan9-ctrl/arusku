/** Ringkasan bulanan, ekspor PDF, dan buka kembali periode. */
function prevPeriode_(periode) {
  var p = periode.split('-').map(Number);
  var y = p[1] === 1 ? p[0] - 1 : p[0];
  var m = p[1] === 1 ? 12 : p[1] - 1;
  return y + '-' + (m < 10 ? '0' : '') + m;
}

function totals_(txs) {
  var o = { pendapatan: 0, pengeluaran: 0, setoranMasuk: 0, setoranKeluar: 0 };
  txs.forEach(function (t) {
    var n = num_(t.nominal);
    if (t.jenis === 'Income') o[t.ref_transfer ? 'setoranMasuk' : 'pendapatan'] += n;
    if (t.jenis === 'Expense') o.pengeluaran += n;
    if (t.jenis === 'Owner_Draw') o.setoranKeluar += n;
  });
  return o;
}

function getReport(periode, unitFilter) {
  if (!/^\d{4}-\d{2}$/.test(periode)) throw new Error('Periode harus YYYY-MM.');
  var all = read_('Transaksi');
  return read_('Master_Unit').filter(function (u) {
    return isTrue_(u.aktif) && (!unitFilter || unitFilter === 'ALL' || u.unit_id === unitFilter);
  }).map(function (u) {
    return { unit_id: u.unit_id, nama_unit: String(u.nama_unit),
      kini: totals_(cleared_(all, periode, u.unit_id)),
      lalu: totals_(cleared_(all, prevPeriode_(periode), u.unit_id)) };
  });
}

function html_(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** PDF disimpan di folder Drive milik pemilik, tidak dibagikan otomatis. */
function exportPdf(periode, unitFilter) {
  var report = getReport(periode, unitFilter);
  var ids = report.map(function (r) { return r.unit_id; });
  var dompet = walletNames_();
  var rp = function (n) { return 'Rp' + Number(n).toLocaleString('id-ID'); };
  var html = '<html><body style="font-family:sans-serif;font-size:11px"><h2>Laporan ArusKu ' + periode + '</h2>';
  report.forEach(function (r) {
    html += '<h3>' + html_(r.nama_unit) + '</h3><p>Pendapatan ' + rp(r.kini.pendapatan) + ' | Pengeluaran ' +
      rp(r.kini.pengeluaran) + ' | Setoran masuk ' + rp(r.kini.setoranMasuk) + ' | Setoran keluar ' +
      rp(r.kini.setoranKeluar) + '</p><table border="1" cellspacing="0" cellpadding="4" width="100%">' +
      '<tr><th>Tanggal</th><th>Jenis</th><th>Dompet</th><th>Status</th><th>Catatan</th><th>Nominal</th></tr>';
    read_('Transaksi').filter(function (t) {
      return t.unit_id === r.unit_id && ids.indexOf(t.unit_id) >= 0 && t.status_dana !== 'Batal' &&
        String(t.tanggal).slice(0, 7) === periode;
    }).sort(function (a, b) { return String(a.tanggal).localeCompare(String(b.tanggal)); }).forEach(function (t) {
      html += '<tr><td>' + [t.tanggal, t.jenis, dompet[t.metode] || t.metode, t.status_dana, t.catatan].map(html_).join('</td><td>') +
        '</td><td align="right">' + rp(t.nominal) + '</td></tr>';
    });
    html += '</table>';
  });
  var kat = getCategoryReport(periode, unitFilter);
  if (kat.rows.length) {
    html += '<h3>Pengeluaran per kategori</h3><table border="1" cellspacing="0" cellpadding="4">' + kat.rows.map(function (r) {
      return '<tr><td>' + html_(r.nama) + '</td><td align="right">' + rp(r.kini) + '</td></tr>';
    }).join('') + '</table>';
  }
  var name = 'ArusKu_' + periode + '_' + (unitFilter || 'ALL') + '.pdf';
  var blob = Utilities.newBlob(html + '</body></html>', 'text/html', name).getAs('application/pdf').setName(name);
  var it = DriveApp.getFoldersByName('ArusKu Laporan');
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder('ArusKu Laporan');
  return { name: name, url: folder.createFile(blob).getUrl() };
}

/** Hanya periode tertutup yang paling akhir. Saldo awal bulan berikutnya ikut dibatalkan. */
function bukaPeriode(periode, unitId) {
  return withLock_(function () {
    var snaps = read_('Tutup_Buku'), index = -1;
    snaps.forEach(function (s, i) {
      if (s.unit_id !== unitId) return;
      if (s.periode_yyyy_mm > periode) throw new Error('Buka dahulu periode yang lebih baru.');
      if (s.periode_yyyy_mm === periode) index = i;
    });
    if (index < 0) throw new Error('Periode ini belum ditutup.');
    var next = nextPeriode_(periode);
    var prefix = 'CLOSE:' + unitId + ':' + periode + ':';
    assertOpen_(unitId, next);
    read_('Transaksi').forEach(function (t, i) {
      if (String(t.idempotency_key).indexOf(prefix) !== 0 || t.status_dana === 'Batal') return;
      t.status_dana = 'Batal';
      t.idempotency_key = 'VOID:' + t.tx_id; // supaya tutup ulang bisa menulis saldo awal baru
      updateRow_('Transaksi', i, t);
    });
    var sh = ss_().getSheetByName('Config_Periode');
    read_('Config_Periode').forEach(function (c, i) {
      if (c.unit_id === unitId && c.periode_yyyy_mm === periode) {
        sh.getRange(i + 2, SCHEMA.Config_Periode.indexOf('status') + 1).setValue('Open');
      }
    });
    ss_().getSheetByName('Tutup_Buku').deleteRow(index + 2);
    audit_('BUKA_PERIODE', periode, unitId, 'sisa sebelumnya ' + snaps[index].sisa_kas);
    return { ok: true };
  });
}

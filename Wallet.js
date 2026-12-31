/**
 * Dompet = tempat uang berada (tunai, rekening bank, e-wallet). Dipakai bersama semua unit;
 * kepemilikan tetap mengikuti unit. Kolom "metode" di Transaksi menyimpan ID dompet.
 * ID bawaan Cash/QRIS/Transfer dipertahankan supaya data lama tetap terbaca.
 */
var JENIS_DOMPET = ['Tunai', 'Bank', 'E-Wallet', 'Lainnya'];

function seedDompet_() {
  if (read_('Dompet').length) return;
  append_('Dompet', [['Cash', 'Tunai', 'Tunai', '#157f78'], ['Transfer', 'Bank', 'Bank', '#2b50b8'],
    ['QRIS', 'QRIS', 'E-Wallet', '#6d4bc4']].map(function (d) {
    return { dompet_id: d[0], nama: d[1], jenis: d[2], warna: d[3], aktif: true };
  }));
}

function getWallets() {
  return read_('Dompet').map(function (d) {
    return { dompet_id: String(d.dompet_id), nama: String(d.nama), jenis: d.jenis, warna: d.warna, aktif: isTrue_(d.aktif) };
  });
}

function walletNames_() {
  var out = {};
  getWallets().forEach(function (d) { out[d.dompet_id] = d.nama; });
  return out;
}

/** Dompet aktif saja yang boleh menerima transaksi baru. */
function requireWallet_(id) {
  var ok = getWallets().some(function (d) { return d.dompet_id === id && d.aktif; });
  if (!ok) throw new Error('Dompet tidak dikenal atau nonaktif.');
  return id;
}

function saveWallet(p) {
  return withLock_(function () {
    var nama = String(p.nama || '').trim().slice(0, 24);
    if (!nama) throw new Error('Nama dompet wajib diisi.');
    requireEnum_(p.jenis, JENIS_DOMPET, 'Jenis dompet');
    if (!/^#[0-9a-f]{6}$/i.test(p.warna)) throw new Error('Warna tidak valid.');
    var list = getWallets(), index = -1;
    list.forEach(function (d, i) {
      if (d.dompet_id === p.dompet_id) index = i;
      else if (d.nama.toLowerCase() === nama.toLowerCase()) throw new Error('Nama dompet sudah dipakai.');
    });
    if (p.dompet_id && index < 0) throw new Error('Dompet tidak ditemukan.');
    var aktif = p.aktif !== false;
    if (!aktif) {
      if (!list.some(function (d) { return d.dompet_id !== p.dompet_id && d.aktif; })) throw new Error('Minimal satu dompet harus aktif.');
      var isi = saldoMetode_(saldoTxs_(read_('Transaksi'), today_().slice(0, 7)))[p.dompet_id] || 0;
      if (isi !== 0) throw new Error('Dompet masih berisi. Kosongkan dahulu lewat Pindah Dompet.');
    }
    var d = { dompet_id: p.dompet_id || id_('DP'), nama: nama, jenis: p.jenis, warna: p.warna, aktif: aktif };
    if (index < 0) append_('Dompet', [d]);
    else updateRow_('Dompet', index, d);
    audit_('DOMPET', d.dompet_id, '', nama + ' aktif=' + aktif);
    return { ok: true, dompet_id: d.dompet_id };
  });
}

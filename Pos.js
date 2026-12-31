/** Kelola pos. Baris tidak dihapus, hanya dinonaktifkan. */
function posAktif_(p) { return String(p.aktif).toUpperCase() !== 'FALSE'; }

function getPos() {
  return read_('Pos_Pembayaran').map(function (p) {
    p.aktif = posAktif_(p);
    return p;
  });
}

function savePos(p) {
  return withLock_(function () {
    requireUnit_(p.unit_id);
    var nama = String(p.nama_pos || '').trim().slice(0, 40);
    if (!nama) throw new Error('Nama pos wajib diisi.');
    var all = read_('Pos_Pembayaran'), index = -1;
    all.forEach(function (x, i) {
      if (x.pos_id === p.pos_id) index = i;
      else if (x.unit_id === p.unit_id && String(x.nama_pos).toLowerCase() === nama.toLowerCase()) {
        throw new Error('Nama pos sudah dipakai di unit ini.');
      }
    });
    if (p.pos_id && index < 0) throw new Error('Pos tidak ditemukan.');
    if (index >= 0 && all[index].unit_id !== p.unit_id) throw new Error('Unit pos tidak bisa dipindah.');
    var persen = Number(p.persen_alokasi || 0);
    var tempo = Number(p.jatuh_tempo_tgl || 0);
    if (!(persen >= 0 && persen <= 100)) throw new Error('Persen harus 0 sampai 100.');
    if (Math.floor(tempo) !== tempo || tempo < 0 || tempo > 31) throw new Error('Jatuh tempo harus 1 sampai 31.');
    var aktif = p.aktif !== false;
    var total = all.reduce(function (s, x, i) {
      return i !== index && x.unit_id === p.unit_id && posAktif_(x) ? s + num_(x.persen_alokasi) : s;
    }, aktif ? persen : 0);
    if (total > 100) throw new Error('Total persen alokasi unit ini melebihi 100.');
    if (!aktif && index >= 0) {
      var periode = today_().slice(0, 7);
      var st = posStatus_([all[index]], cleared_(read_('Transaksi'), periode, p.unit_id))[0];
      if (st.saldoAmplop > 0) throw new Error('Amplop pos ini masih terisi. Bayar atau batalkan pengisiannya dahulu.');
    }
    var pos = {
      pos_id: p.pos_id || id_('POS'), unit_id: p.unit_id, nama_pos: nama,
      tipe_dana: requireEnum_(p.tipe_dana, ['Wajib', 'Modal_Putar', 'Cadangan', 'Draw'], 'Tipe dana'),
      target_nominal: requireNominal_(p.target_nominal || 0, true), persen_alokasi: persen,
      jatuh_tempo_tgl: tempo || '', prioritas: requireNominal_(p.prioritas),
      mode_rollover: requireEnum_(p.mode_rollover, ['Carry', 'Reset', 'Sweep'], 'Rollover'), aktif: aktif
    };
    if (index < 0) append_('Pos_Pembayaran', [pos]);
    else updateRow_('Pos_Pembayaran', index, pos);
    audit_(index < 0 ? 'POS_BARU' : 'POS_UBAH', pos.pos_id, pos.unit_id, nama + ' target ' + pos.target_nominal);
    return { ok: true, pos_id: pos.pos_id };
  });
}

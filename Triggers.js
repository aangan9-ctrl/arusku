/** Jalankan sekali dari editor setelah setup(). */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyMorningBrief').timeBased().everyDays(1).atHour(7).inTimezone(TZ).create();
  ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(21).inTimezone(TZ).create();
}

function dailyMorningBrief() {
  var today = today_();
  var day = Number(today.slice(8, 10));
  var batas = Utilities.formatDate(new Date(Date.now() + 3 * 864e5), TZ, 'yyyy-MM-dd');
  var tagihan = getDebts('ALL').filter(function (d) { return d.sisa > 0 && d.jatuh_tempo && d.jatuh_tempo <= batas; })
    .map(function (d) {
      return '  - ' + d.jenis + ' ' + d.nama + ' ' + d.jatuh_tempo + ': Rp' + d.sisa.toLocaleString('id-ID') +
        (d.jatuh_tempo < today ? ' (LEWAT)' : '');
    });
  var lines = compute_(today.slice(0, 7)).map(function (r) {
    var s = r.summary;
    var due = r.pos.filter(function (p) {
      return p.tipe_dana === 'Wajib' && p.sisaKurang > 0 && p.jatuh_tempo_tgl && p.jatuh_tempo_tgl - day <= 3;
    }).map(function (p) {
      return '  - ' + p.nama_pos + ' tgl ' + p.jatuh_tempo_tgl + ': Rp' + p.sisaKurang.toLocaleString('id-ID') +
        (p.jatuh_tempo_tgl < day ? ' (LEWAT)' : '');
    });
    var rp = function (n) { return (n < 0 ? '-' : '') + 'Rp' + Math.abs(n).toLocaleString('id-ID'); };
    var head = r.unit.nama_unit + ': uang bebas ' + rp(s.bebas) + ', tagihan ' + rp(s.tagihan) +
      (s.target ? ', target tercapai ' + Math.round((s.target - s.gapTarget) / s.target * 100) + '%' : '');
    return [head].concat(due).join('\n');
  });
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'ArusKu - Ringkasan ' + today, lines.concat(tagihan.length ? ['Utang & piutang:\n' + tagihan.join('\n')] : []).join('\n\n'));
}

function weeklyBackup() {
  var name = 'ArusKu Backup';
  var it = DriveApp.getFoldersByName(name);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(name);
  DriveApp.getFileById(ss_().getId()).makeCopy('ArusKu_' + today_(), folder);
}

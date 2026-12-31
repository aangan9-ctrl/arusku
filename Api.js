/**
 * Pintu masuk untuk tampilan di GitHub Pages.
 * Web app dibuka untuk "Anyone", jadi setiap permintaan WAJIB membawa API_KEY.
 * doGet sengaja tidak menyajikan halaman apa pun.
 */
var API_FUNCTIONS = ['getBootstrapData', 'previewAutoSplit', 'saveTransaction', 'saveAllocations', 'saveOwnerDraw',
  'recordOpname', 'tutupBukuPeriode', 'bukaPeriode', 'voidTransaction', 'editTransaction', 'settleTransaction', 'moveMethod',
  'getHistory', 'getReport', 'getCategoryReport', 'exportPdf', 'getCategories', 'saveCategory', 'getPos', 'savePos',
  'getUnits', 'saveUnit', 'getDebts', 'saveDebt', 'payDebt', 'cancelDebt', 'getWallets', 'saveWallet'];

function doGet() { return ContentService.createTextOutput('ArusKu API aktif.'); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    var key = PropertiesService.getScriptProperties().getProperty('API_KEY');
    if (!key || req.key !== key) return json_({ ok: false, auth: true, error: 'Kunci salah.' });
    if (API_FUNCTIONS.indexOf(req.fn) < 0) return json_({ ok: false, error: 'Fungsi tidak dikenal.' });
    return json_({ ok: true, data: globalThis[req.fn].apply(null, req.args || []) });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

/** Jalankan dari editor. Kunci lama langsung tidak berlaku. Salin dari log. */
function buatKunci() {
  var key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('API_KEY', key);
  Logger.log('Kunci ArusKu (rahasiakan): ' + key);
}

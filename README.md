# ArusKu

Pemasangan: lihat [PANDUAN.md](PANDUAN.md). Setelah mengubah `src/` atau `web/`, jalankan `npm run build`.
Bagian di bawah untuk kolaborator yang memakai `clasp`.

Buku kas multi-unit di Google Sheets + Apps Script.

## Susunan
- `src/` server Apps Script (API), `web/` sumber tampilan.
- `npm run build` menghasilkan `dist/Code.gs` (Apps Script) dan `docs/` (GitHub Pages).
- Web app: Execute as **Me**, access **Anyone**, dilindungi `API_KEY` (`buatKunci`). Jangan commit kunci atau URL `/exec`.

## Unggah ke GitHub
Buat repo kosong (public agar bisa memakai GitHub Pages gratis), lalu:

    git init -b main
    git add .
    git commit -m "Initial commit ArusKu"
    git remote add origin https://github.com/USERNAME/arusku.git
    git push -u origin main

## Kolaborasi
- Satu fitur = satu branch (`fitur/nama`), digabung lewat Pull Request setelah CI hijau.
- Ubah kode di repo, bukan di editor Apps Script (`clasp push` menimpanya).
- Uji di proyek Apps Script dan spreadsheet terpisah dari yang dipakai harian.
- Jangan commit `.clasp.json` atau `.clasprc.json`.

## Deploy lewat GitHub Actions (opsional)
Isi secret `SCRIPT_ID` dan `CLASPRC_JSON` (isi `~/.clasprc.json`), lalu jalankan workflow
"Deploy ke Apps Script". `CLASPRC_JSON` memberi akses ke akun Google Anda: siapa pun yang
punya hak tulis di repo bisa menyalahgunakannya. Pakai akun khusus jika berkolaborasi.
Workflow hanya `push` kode server; versi web app diperbarui lewat Deploy > Manage deployments.

## Aturan hitung (melengkapi blueprint)
- Pos terpenuhi = nilai terbesar antara isi amplop dan pembayaran (tidak dobel).
- Tampilan Semua: Uang bebas hanya dari unit Pribadi; setoran internal tidak dihitung dua kali.
- Tutup buku membawa isi amplop ke tanggal 1 bulan berikutnya; saldo berjalan sendiri.

## Kelola unit
Tombol ⚙ Kelola di deretan unit: tambah, ubah nama/warna/target, aktif atau nonaktif. Unit bersaldo tidak bisa dinonaktifkan.

## Koreksi, pos, laporan
- Batalkan tidak menghapus baris: status menjadi `Batal` dan tercatat di `Log_Audit`. Setoran antar-unit dan pindah metode batal berpasangan.
- Lunasi memindahkan tanggal transaksi ke hari pencairan.
- Saldo dan pencocokan dihitung per dompet. Gunakan Pindah Dompet untuk setor tunai ke bank.
- Buka kembali hanya untuk periode tertutup terakhir.
- PDF disimpan di folder Drive `ArusKu Laporan`, tidak dibagikan otomatis.

## Memperbarui pemasangan lama
Lihat bagian Memperbarui di PANDUAN.md.

## Kategori pengeluaran
Setiap Keluar dan Bayar Pos wajib berkategori. Saran diambil dari catatan yang pernah dipakai, lalu dari kata kunci. Kelola lewat Menu > Kategori pengeluaran; rekap ada di Laporan.

## Utang & piutang
Menu > Utang & Piutang. Asal "uang" menggerakkan kas tanpa dihitung pendapatan/pengeluaran; "barang" dihitung saat dibayar; "lama" untuk saldo sebelum memakai ArusKu. Utang yang jatuh tempo bulan ini mengurangi Uang bebas. Jangan dicatat lagi sebagai pos agar tidak terkurang dua kali.

## Dompet dan ringkasan
Dompet (tunai, bank, e-wallet) diatur di Beranda > Dompet > Atur. Saldo dihitung berjalan lintas bulan. Uang bebas = saldo - isi pos - tagihan (pos Wajib yang belum terpenuhi dan utang jatuh tempo bulan ini).

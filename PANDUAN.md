# Panduan pasang ArusKu (tanpa instal apa pun)

Tampilan ada di GitHub Pages, data ada di Google Spreadsheet pribadi Anda. Gunakan laptop/PC.

## A. Spreadsheet dan Apps Script
1. Buka https://sheets.new dengan akun Google pribadi, beri nama `ArusKu Database`.
2. **Ekstensi > Apps Script**, beri nama proyek `ArusKu`.
3. Hapus isi `Code.gs`, tempel isi `dist/Code.gs` (buka dengan Notepad/TextEdit), lalu **Simpan**. Cukup satu berkas.
4. Jalankan `setup`. Izinkan: **Advanced > Go to ArusKu (unsafe) > Allow**.
5. Jalankan `installTriggers`, lalu `cekPemasangan` (semua baris harus **OK**).
6. Jalankan `buatKunci`. Salin kunci dari log ke tempat aman, misalnya pengelola kata sandi.
7. **Deploy > New deployment > Web app**. *Execute as*: **Me**. *Who has access*: **Anyone**. Salin URL yang berakhiran `/exec`.

## B. GitHub
1. Di https://github.com/new buat repository `arusku`, pilih **Public** (syarat GitHub Pages di akun gratis).
2. Klik **uploading an existing file**, seret semua isi folder `arusku` hasil ekstrak, lalu **Commit changes**.
3. Pastikan folder `docs` ikut terunggah.
4. **Settings > Pages**. *Source*: **Deploy from a branch**, *Branch*: **main**, folder **/docs**, lalu **Save**.
5. Tunggu beberapa menit. Alamat aplikasi: `https://USERNAME.github.io/arusku/`

## C. HP
1. Buka alamat tadi di Safari (iPhone) atau Chrome (Android).
2. **Tambahkan ke Layar Utama**. Logo ArusKu dipakai otomatis.
3. Buka dari ikon tersebut, isi URL `/exec` dan kunci (cukup sekali), lalu buat **PIN 6 angka**.
4. Selanjutnya cukup PIN. Aplikasi terkunci lagi jika ditinggal lebih dari 5 menit. Lupa PIN: pilih **Lupa PIN?** lalu sambungkan ulang.

## Keamanan
- Kode di repo terlihat publik. **Jangan pernah** menulis kunci, URL `/exec`, atau data keuangan ke dalam repo.
- Siapa pun yang punya URL **dan** kunci bisa membaca dan mengubah data Anda.
- PIN mengunci aplikasi di HP, bukan pengaman server. Tetap pakai kunci layar HP.
- Kunci bocor atau HP hilang: jalankan `buatKunci` lagi. Kunci lama langsung mati.

## Memperbarui
- Tampilan: unggah folder `docs` yang baru ke GitHub.
- Server: tempel ulang `Code.gs`, simpan, jalankan `setup`, lalu **Deploy > Manage deployments > pensil > New version**.

## Jika bermasalah
| Gejala | Solusi |
|---|---|
| "Kunci salah" | Salin ulang kunci dari `buatKunci`, tanpa spasi. |
| "server error: jawaban tidak dikenali" | *Who has access* belum **Anyone**, atau belum membuat New version. |
| Halaman GitHub 404 | Pages belum selesai, atau folder yang dipilih bukan `/docs`. |
| `SHEET_ID belum ada` | `setup` belum dijalankan. |

## Memperbarui yang sudah terpasang
1. Apps Script: ganti seluruh isi dengan `Code.gs` baru, Simpan.
2. Jalankan `setup` sekali (menambah tab `Dompet`; data lama tidak dihapus).
3. Deploy > Manage deployments > ikon pensil > Version: **New version** > Deploy. Jangan buat deployment baru, agar URL tetap sama.
4. GitHub: unggah ulang folder `docs` (serta `src` dan `web`), lalu Commit.
5. Di HP: tutup aplikasi dan buka lagi (bila perlu dua kali). URL, kunci, dan PIN tidak berubah.

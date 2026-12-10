# Checklist Manual — Expense & Budget Visualizer

URL publik: https://muhamadfazriannafi-svg.github.io/CodingCamp-7December26-MuhamadFazriAnnafi/

Lakukan semua langkah di bawah di browser sungguhan (disarankan Chrome, Firefox, Edge, dan Safari).
Centang kotak jika lolos; tuliskan catatan jika gagal.

## 1. Onboarding budget
- [ ] Saat pertama kali dibuka (data localStorage kosong), modal input budget muncul
- [ ] Input angka negatif / 0 / teks ditolak dengan pesan, budget lama tetap dipakai
- [ ] Input angka positif valid → modal tertutup dan balance terisi

## 2. Tambah transaksi
- [ ] Form Add Expense: isi nama item, jumlah, kategori, lalu submit
- [ ] Transaksi muncul di daftar (paling atas), jumlah tampil format Rp (IDR)
- [ ] Nama kosong / jumlah ≤ 0 ditolak dengan pesan inline
- [ ] Setelah submit, nama & jumlah ter-reset tapi kategori tetap terpilih

## 3. Balance otomatis
- [ ] Tambah transaksi → Total Balance, Total Spent, Remaining ikut berubah
- [ ] Hapus transaksi (tombol delete) → daftar & balance ikut berubah

## 4. Over-budget
- [ ] Tambah transaksi hingga total belanja melebihi budget → kartu balance berubah merah/pink (over-budget), ikon peringatan muncul
- [ ] Balance menampilkan nilai negatif

## 5. Pie chart
- [ ] Chart pie menampilkan proporsi belanja per kategori (warna aksen kuning/cyan/pink/lime, border hitam)
- [ ] Tambah/hapus transaksi → chart diperbarui tanpa reload
- [ ] Tanpa transaksi → pesan empty-state tampil

## 6. Kategori kustom
- [ ] Tambah kategori baru → muncul di dropdown form dan di chart
- [ ] Nama kosong / duplikat (case-insensitive) ditolak
- [ ] Kategori bawaan (Food, Transport, Fun) tidak bisa dihapus
- [ ] Kategori yang dipakai transaksi tidak bisa dihapus (pesan penjelasan)

## 7. Ringkasan bulanan
- [ ] Tombol prev/next mengganti bulan yang ditampilkan
- [ ] Total spent per bulan dan rincian per kategori benar
- [ ] Bulan tanpa transaksi → pesan empty-state

## 8. Tema
- [ ] Toggle dark/light bekerja tanpa reload, seluruh UI berubah
- [ ] Reload halaman → tema tersimpan dan dipulihkan

## 9. Persistensi
- [ ] Reload halaman → budget, transaksi, kategori kustom, dan tema tetap ada
- [ ] Buka di tab baru / browser lain (storage terpisah) berperilaku wajar tanpa error

## 10. Tampilan mobile
- [ ] DevTools → tampilan 320px: layout satu kolom, tidak ada scroll horizontal, semua kontrol bisa disentuh/diklik
- [ ] Kartu balance dan chart tetap terbaca di ukuran kecil

## Catatan hasil
| Browser | Hasil | Catatan |
|---|---|---|
| Chrome | | |
| Firefox | | |
| Edge | | |
| Safari | | |

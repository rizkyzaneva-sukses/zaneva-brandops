'use client';

import { useState, useEffect } from 'react';
import { ROLE_LABELS } from '@/lib/utils';

const GUIDES: Record<string, { title: string; color: string; sections: { heading: string; content: string }[] }> = {
  all: {
    title: '🚀 Panduan Umum BrandOps v4 (Fase 1 & Action Plan 2027)',
    color: 'var(--gold)',
    sections: [
      {
        heading: 'Siapa Mengisi Apa? (Staf Tetap Buat Laporan Harian & H-1 WRM)',
        content:
          'Ya — pengisi utama laporan harian dan kontributor fakta operasional di lapangan TETAP Staf masing-masing divisi. Upgrade Fase 1 justru mencegah pekerjaan menumpuk di Brand Manager (BM):\n• Staf (Creative, PR, Marketplace, R&D): Wajib isi Daily Sprint Pagi (< 09:30 WIB) & Sore (< 18:00 WIB) + Daily KPI Log divisinya. Pada H-1 WRM (setelah reminder 15:00 WIB), staf masuk ke Weekly Report untuk mengisi Root Cause (#Analisis / #Dugaan) & Usulan Action Plan divisinya, update status Project di Rekap KPI Bulanan, dan melampirkan Bukti Selesai (link/foto) di Action Tracker. Staf TIDAK bisa mengubah Target Bulanan, OKR, Master KPI, atau men-submit WRM.\n• Brand Manager (BM): Tetap isi Sprint Pagi/Sore (Omzet channel, ROAS, Campaign), mengatur Target Bulanan & OKR brand-nya, cek Mid-Week Pace (< 66,7%), lalu pada WRM cukup kurasi kontribusi H-1 staf, klik "✓ Sahkan" pada usulan action tim, kelola Carry-Over (Langkah Lanjutan), dan Submit WRM & MRM.\n• Owner / Admin: Memantau kondisi 4 brand dalam 5 detik via TV Mode (/tv-mode), menerima PDF margin sempit via Telegram (Alarm Hari ke-4 Kamis 13:00 & CEO Weekly Summary Senin 08:00), memimpin rapat Slide 16:9 + Keputusan Meeting live, mengatur Master KPI 3-Layer, Notifikasi & Jadwal, Override Target KPI, serta Arsip Tahun.',
      },
      {
        heading: 'Alur Resmi End-to-End (Dari Set Target sampai Akhir Tahun)',
        content:
          '1. Awal Tahun (Owner / BM): Menu Target Tahunan → atur porsi % per bulan (Jan–Des, bebas atur S1 vs S2) → isi target setahun → centang Auto-Cascade ke 48 periode mingguan.\n2. Harian Pagi (< 09:30 WIB default): Seluruh tim isi Daily Sprint → tab Pagi. Sistem mengirim colekan ke grup/DM KHUSUS untuk staf yang belum submit hari itu (tidak spam staf yang sudah isi ataupun CEO).\n3. Harian Sore (< 18:00 WIB): Seluruh tim isi Daily Sprint → tab Sore + Daily KPI Log (validasi angka bulat INTEGER otomatis menolak kesalahan ketik Rupiah di kolom Order/Upload; tersedia Input Susulan max H-2).\n4. Tengah Minggu (Default Kamis 13:00 WIB): Sistem mengirim Alarm Hari ke-4 berbentuk 1 kalimat + PDF margin sempit Telegram untuk KPI yang realisasinya masih < 66,7% (4/6 hari kerja) dari target mingguan.\n5. H-1 Sore Sebelum WRM (Default 15:00 WIB per Brand): Reminder H-1 dikirim khusus ke tim brand terkait. Staf mengisi Root Cause (#Analisis / #Dugaan) & Usulan Action Plan divisinya di Weekly Report; BM kemudian mengkurasi, mengesahkan (✓ Sahkan), melengkapi Highlights/Lowlights & Eskalasi, lalu Submit (Monitor KPI otomatis FROZEN).\n6. Hari Rapat WRM (Per Jadwal Brand): Owner buka Portfolio / TV Mode → masuk Weekly Report → Presentasi (Slide 16:9, tekan F) → tambah Keputusan Meeting live di Slide 5 → Review Owner (+ catatan/revisi) → Download .pptx.\n7. Senin 08:00 WIB (Weekly CEO Summary): Owner menerima 1 kalimat + PDF margin sempit rekap 4 brand minggu lalu (KPI Merah, Action Plan Carry-Over, & Daftar Eskalasi).\n8. Awal Bulan (3-Layer Rekap, MRM & YTD): Buka Rekap KPI Bulanan (KPI Utama, Daily Activity, OKR & Project) → buat Monthly Report (Auto-aggregate 4/4 WRM) → Presentasi MRM (.pptx) → pantau Dashboard YTD & YoY di Target Tahunan.',
      },
      {
        heading: 'Sistem 3-Layer KPI (Rekap KPI Bulanan)',
        content:
          'Agar halaman rekap bersih tanpa 0% merah palsu, seluruh metrik dibagi menjadi 3 Layer di menu Rekap KPI Bulanan (serta terhubung ke tab Rekap 3-Layer di Monthly Report):\n• Layer 1 — KPI Bulanan (KPI_UTAMA & INFO_ONLY): Berisi ~11 KPI inti per brand (GMV, Omzet channel, Total Order, ROAS, ACOS, metrik Medsos inti, serta Total Konten Publish yang otomatis menjumlahkan seluruh upload harian dari Daily Sprint). Metrik INFO_ONLY (seperti Spend Iklan Marketplace) tampil sebagai angka referensi TANPA bar merah/hijau & TANPA skor %. Jika Target Bulanan = 0/kosong, tampil badge netral "Target Belum Diisi" (bukan 0% merah).\n• Layer 2 — Daily Activity (DAILY_ACTIVITY): Menampilkan realisasi harian/P1–P4 dari Daily Sprint (Editing Feeds/Video/Story, rincian Upload Reels/Feed/Story/TikTok/Shopee Video, Follow-up Dilakukan) TANPA kolom target & TANPA skor %.\n• Layer 3 — OKR & Project: OKR kuartalan (Q1–Q4) untuk misi terobosan/metrik merah + tracker Project berjangka (To Do, In Progress, Done) lengkap dengan Owner & Deadline.',
      },
      {
        heading: 'Arah Skor, Periode 4 Minggu/Bulan & Live vs Frozen',
        content:
          '• Arah Skor: HIGHER_IS_BETTER (Omzet, Order, ROAS, Followers — makin tinggi makin hijau), LOWER_IS_BETTER (ACOS %, Rasio Batal %, Retur % — hijau jika Aktual <= Target, merah jika Aktual > Target), NO_SCORE (INFO_ONLY seperti Spend Iklan & DAILY_ACTIVITY).\n• Periode 4 Minggu/Bulan: P1 (tgl 1–7), P2 (8–14), P3 (15–21), P4 (22–akhir bulan) — tepat 48 periode/tahun (W1–W48 untuk 2026, W49–W96 untuk 2027) tanpa minggu terbelah dua bulan.\n• Live vs Frozen: Sebelum WR submit, Monitor KPI menghitung Live dari Daily Sprint Sore. Setelah WR submitted/reviewed, Monitor terkunci Frozen memakai angka resmi WR (Owner tetap bisa klik Minta Revisi jika ada koreksi).',
      },
      {
        heading: 'Daily Sprint vs Laporan Harian (Jangan Tertukar)',
        content:
          '• Daily Sprint (WAJIB harian): Sumber kepatuhan tim, Telegram Morning Brief, Daily Activity, dan angka Daily KPI Log ke Monitor KPI / Rekap 3-Layer / WRM / MRM / TV Mode.\n• Laporan Harian (OPSIONAL): Arsip catatan panjang/detail per divisi (uji sampel R&D, brief campaign Creative, kronologi marketplace, catatan PR) yang tidak masuk perhitungan skor KPI.',
      },
      {
        heading: 'Notifikasi Otomatis (Telegram PDF + Lonceng In-App)',
        content:
          '• Semua hari & jam jadwal (colekan 09:30, Alarm Hari ke-4 Kamis 13:00, Reminder H-1 WRM 15:00 per brand, Weekly Summary CEO Senin 08:00) dinamis diatur di menu Notifikasi & Jadwal oleh Owner/Admin.\n• Setiap alarm mingguan & eskalasi juga masuk ke Lonceng Notifikasi In-App di header atas aplikasi.',
      },
    ],
  },
  plan2027: {
    title: '🏆 Playbook Action Plan 2027 (Dari Set Target sampai Akhir Tahun)',
    color: 'var(--gold)',
    sections: [
      {
        heading: 'Fase 0 — Persiapan & Arsip Data 2026 (Owner / Admin)',
        content:
          '1. Pengaturan → Sistem (Owner): Sebelum masuk 2027, klik "Arsipkan 2026" & unduh "Backup JSON 2026". Data 2026 terkunci Read-Only agar tidak mengotori daftar WRM/MRM/Action Tracker 2027, namun tetap utuh 100% untuk Presentasi, Download .pptx, dan pembanding YoY.\n2. Pengaturan → Brand: Aktifkan brand, lalu klik Edit pada tiap brand untuk mengatur Hari WRM, Jam WRM, Jam Reminder H-1 (default 15:00 WIB), & Telegram Chat/Topic ID khusus brand tersebut.\n3. Pengaturan → Tim: Pastikan akun, role, brand, serta Telegram Chat ID tiap anggota terisi agar DM colekan 09:30 & reminder H-1 tepat sasaran.\n4. Pengaturan → KPI Config & Sistem: Owner bebas "+ Tambah Master KPI" baru dan assign ke Brand/Role mana saja (tentukan Layer KPI Utama/Daily Activity/OKR/Project/Info Referensi, Unit Type, Scoring Direction, & Aggregate Target Code). Klik "🧹 Klasifikasi 3-Layer & Gabung Duplikat" di tab Sistem bila masih ada metrik duplikat (misal Upload Tiktok).\n5. Menu Notifikasi & Jadwal: Atur jam colekan Morning Brief (09:30), Alarm Pace Hari ke-4 (Kamis 13:00, batas 66,7%), Weekly Summary CEO (Senin 08:00), dan penerima Chat ID CEO.',
      },
      {
        heading: 'Fase 1 — Set Target Tahunan 2027 & Custom % S1/S2 (Owner / BM)',
        content:
          '1. Buka menu Target Tahunan → pilih Brand & Tahun 2027 → masuk tab "Atur Target Tahunan & Cascade". (BM bisa atur untuk brand sendiri; Owner/Admin bisa semua brand).\n2. Step 1 (Atur Porsi % per Bulan): ketik langsung % Jan–Des sesuai pola historis (misal Semester 1 lebih ringan & Semester 2 lebih besar beberapa kali lipat). Cek badge Semester 1 %, Semester 2 %, & pastikan Total = 100%.\n3. Step 2 (Input Target Setahun): isi angka target 1 tahun tiap KPI (format pemisah ribuan Rp otomatis). Klik "Terapkan % ke Semua KPI SUM". KPI AVG (ROAS/ACOS/Rating) otomatis seragam per bulan & minggu.\n4. Centang Auto-Cascade → pilih "Seluruh 48 periode (Jan–Des 2027)" → Simpan.',
      },
      {
        heading: 'Fase 2 — Penyesuaian Khusus Mingguan & OKR Kuartalan',
        content:
          '• Penyesuaian Minggu Promo (Menu Target KPI — Owner/Admin): Untuk minggu tanggal kembar, payday, Ramadhan, atau Harbolnas, buka Target KPI (tersedia hingga +4 periode ke depan) dan sesuaikan angka target minggu tersebut.\n• Misi Terobosan 90 Hari (Menu Rekap KPI Bulanan → tab OKR & Project): BM/Owner menambahkan OKR Q1–Q4 untuk metrik yang butuh dorongan khusus (misal Affiliator Baru, SKU Release, Konten Signature) serta Project berjangka (misal Photoshoot / Campaign).',
      },
      {
        heading: 'Fase 3 — Eksekusi Mingguan & TV Mode (48 Periode 2027)',
        content:
          '• Senin–Sabtu Pagi (<09:30): Tim wajib Daily Sprint Pagi. Jam 09:30 bot Telegram & Lonceng mencolek khusus staf yang belum isi.\n• Senin–Sabtu Sore (<18:00): Tim isi Daily Sprint Sore + Daily KPI Log. Upload konten harian otomatis dijumlahkan ke "Total Konten Publish". Lupa kemarin? Gunakan Susulan max H-2.\n• Hari ke-4 / Kamis (13:00): Bot mengirim PDF Alarm Pace ke Owner & BM untuk KPI < 66,7% agar sempat dikejar di sisa 2 hari kerja.\n• H-1 Sore (15:00 per Brand): Staf mengisi Root Cause (#Analisis/#Dugaan) & Usulan Action Plan divisinya di Weekly Report. BM mengkurasi, klik "✓ Sahkan", dan Submit.\n• Hari Rapat WRM: Owner pantau TV Mode (/tv-mode) → buka Presentasi Slide 16:9 → tambah Keputusan Meeting live → Review Owner → Download .pptx.\n• Senin 08:00: Owner menerima PDF Weekly Summary 4 brand di Telegram.',
      },
      {
        heading: 'Fase 4 — Evaluasi Bulanan 3-Layer, MRM & Catch-Up YTD',
        content:
          '• Tgl 1–2 bulan berikutnya: Cek Rekap KPI Bulanan 3-Layer (KPI Bulanan, Daily Activity, OKR & Project) → buat Monthly Report (Auto-aggregate 4/4 WRM) → Submit.\n• Tgl 3–5 (MRM): Presentasi MRM Slide 16:9 → tambah Keputusan Meeting live → Review Owner → Download .pptx.\n• Cek Dashboard YTD & YoY (Menu Target Tahunan): Pantau Realisasi YTD vs Target YTD, pembanding YoY tahun lalu, & Proyeksi Akhir Tahun (Run-Rate). Jika YTD defisit, realokasi target sisa bulan melalui Rincian 12 Bln → Cascade mode "Bulan berjalan s/d Des 2027".',
      },
    ],
  },
  reporting: {
    title: '📊 Playbook WRM Kolaboratif, Anti-Bocor, MRM & PPT',
    color: 'var(--blue)',
    sections: [
      {
        heading: 'WRM Kolaboratif H-1 (Tidak Menumpuk di Brand Manager)',
        content:
          '1. Pada H-1 sebelum hari WRM brand (default 15:00 WIB), sistem mengirim pengingat ke grup brand & staf.\n2. Staf divisi (Creative, PR, Admin Marketplace, R&D) membuka menu Weekly Report → pilih periode berjalan → melihat ringkasan KPI (read-only) lalu mengisi bagian "Kontribusi Divisi Saya (H-1 WRM)": Root Cause divisinya + Usulan Action Plan divisinya.\n3. Brand Manager membuka Weekly Report → melihat kotak "Kontribusi Tim Masuk (H-1 WRM)" (klik "Refresh Kontribusi" bila perlu) → usulan action staf otomatis tersinkron ke daftar Action Plan. BM tinggal review, klik "✓ Sahkan" untuk aksi yang disetujui, lengkapi Highlights/Lowlights & Eskalasi, lalu klik Submit.',
      },
      {
        heading: '4 Aturan Baku Action Plan Anti-Bocor (WRM, MRM & Action Tracker)',
        content:
          '1. Tag #Analisis vs #Dugaan Wajib: Setiap poin Root Cause wajib ditandai "#Analisis" (berbasis fakta data/angka) atau "#Dugaan" (masih berupa hipotesis yang perlu dibuktikan).\n2. Deadline Awal Terkunci (🔒): Tanggal deadline pertama yang disimpan terkunci permanen sebagai Deadline Awal agar tidak diam-diam diundur. Jika terpaksa mundur, isi kolom terpisah "Deadline Revisi".\n3. Wajib Bukti Selesai untuk Status Done: Sistem akan MENOLAK perubahan status ke Done jika kolom "Bukti Selesai" (Link dokumen/drive atau Upload Foto/PDF maks. 2MB) masih kosong.\n4. Auto Carry-Over & Langkah Lanjutan: Action Plan yang melewati deadline otomatis ditandai "Carry-Over" di Action Tracker & WRM berikutnya, dan wajib dipilih "Langkah Lanjutan": Lanjut | Tunda | Batalkan | Eskalasi H+1 (opsi Eskalasi H+1 langsung memicu notifikasi In-App ke Owner).',
      },
      {
        heading: 'Mode Presentasi Slide 16:9 & Download .pptx (3-Layer Aware)',
        content:
          '• Gunakan editor Bullet / Numbering di setiap kotak narasi (tekan Enter untuk poin baru; 1 poin = 1 gagasan padat).\n• Di toolbar WRM/MRM, klik "Presentasi" untuk membuka Slide Deck 16:9 (tekan F untuk Fullscreen, ← / → pindah slide). Di Slide 5, Owner & BM bisa klik "+ Tambah Keputusan Meeting" secara LIVE.\n• Klik "Download .pptx" untuk file PowerPoint asli. Di Slide 2 (.pptx & Deck), metrik INFO_ONLY (Spend Iklan) tampil rapi tanpa warna merah/hijau palsu, dan KPI tanpa target menampilkan badge netral "Target Belum Diisi".',
      },
      {
        heading: 'Checklist Kualitas WRM & MRM',
        content:
          '☐ Staf divisi sudah mengisi Root Cause (#Analisis/#Dugaan) & Usulan Action H-1\n☐ BM sudah klik "✓ Sahkan" pada Action Plan terpilih & menindaklanjuti item Carry-Over (Lanjut/Tunda/Batalkan/Eskalasi H+1)\n☐ Jika ada KPI utama merah (<70%), minimal ada 1 Root Cause + 1 Action Plan ber-PIC & Deadline\n☐ Action yang ditandai Done sudah melampirkan Bukti Selesai (Link atau Foto/PDF)\n☐ Status laporan sudah Submitted sebelum rapat + Owner klik Review Owner (+ Catatan/Revisi)',
      },
    ],
  },
  owner: {
    title: '👑 Panduan Owner — TV Mode, PDF Telegram, Rapat & Sistem',
    color: 'var(--gold)',
    sections: [
      {
        heading: 'Pantau Cepat 5 Detik (/tv-mode & Lonceng Notifikasi)',
        content:
          '• Buka menu "TV Mode (Live)" (/tv-mode) di browser Smart TV atau tab khusus: Slide 1 merangkum Total GMV 4 brand vs target, Overall Score, & jumlah Action Open/Carry-Over; Slide 2–5 bergantian otomatis tiap 25 detik per brand (ZANEVA, Be.Syari, Oberbe, MUSWIM) menampilkan maks. 6 KPI Utama dengan sinyal Andon Hijau / Kuning / Merah.\n• Cek Lonceng Notifikasi di pojok kanan atas untuk melihat daftar "Eskalasi H+1", KPI tertinggal, & rekap harian tanpa harus di-spam saat Morning Brief.',
      },
      {
        heading: 'Laporan Otomatis Telegram (Format PDF Margin Sempit)',
        content:
          '• Kamis 13:00 WIB (Alarm Hari ke-4 — bisa diubah di Notifikasi & Jadwal): Bot mengirim 1 kalimat ringkas + lampiran PDF margin sempit khusus KPI mingguan yang realisasinya masih < 66,7% (4/6 hari kerja).\n• Senin 08:00 WIB (Weekly Summary CEO — bisa diubah di UI): Bot mengirim 1 kalimat ringkas + PDF rekap 4 brand minggu lalu (KPI Merah, Action Plan Carry-Over, dan Daftar Eskalasi ke Owner).\n• Tersedia pula endpoint read-only AI Agent: GET /api/v1/ai-summary (header x-api-key) untuk ringkasan red_kpis, midweek_pace_alerts, missing_morning_brief_today, carry_over_actions, dan pending_escalations.',
      },
      {
        heading: 'Rapat WRM / MRM (Slide 16:9) & Kontrol Target/Sistem',
        content:
          '1. Buka Portfolio (urut worst-first) atau klik brand merah dari TV Mode → buka Weekly/Monthly Report → klik "Presentasi" (Fullscreen).\n2. Slide 1–4: Cek KPI utama, metrik INFO_ONLY Spend Iklan, & Root Cause bertag #Analisis vs #Dugaan dari divisi.\n3. Slide 5: Review Usulan Tim yang sudah disahkan BM, cek item Carry-Over, & tambah "+ Tambah Keputusan Meeting" secara live (PIC + Deadline Awal terkunci).\n4. Toolbar Atas: Klik "Review Owner" (Approved / Minta Revisi + Catatan) → Download .pptx bila perlu arsip.\n5. Kontrol Sistem: Kelola Master KPI 3-Layer & tombol "Klasifikasi 3-Layer & Gabung Duplikat" (Pengaturan → KPI Config / Sistem), jadwalkan seluruh alarm (Notifikasi & Jadwal), override minggu tertentu (Target KPI), & arsipkan tahun tutup buku (Arsip Tahun Read-Only + Backup JSON).',
      },
    ],
  },
  brand_manager: {
    title: '🎯 Panduan Brand Manager — Orkestrator Brand & Kurator WRM',
    color: 'var(--amber)',
    sections: [
      {
        heading: 'Rutinitas Harian & Mid-Week Pace (15 Menit)',
        content:
          '• Sprint Pagi (<09:30 WIB): Isi 3 prioritas brand & buka blocker staf.\n• Sprint Sore (<18:00 WIB): Isi Daily KPI Log (Omzet Shopee, Omzet TikTok, Omzet Lainnya, ROAS, Campaign Aktif — pemisah ribuan Rp otomatis). Gunakan Susulan H-1/H-2 bila terlewat.\n• Kamis 13:00 WIB (Alarm Hari ke-4): Cek Monitor KPI (Live) & pesan PDF Alarm Pace jika ada KPI < 66,7% (4/6 hari kerja). Eksekusi koreksi di sisa 2 hari kerja minggu itu.',
      },
      {
        heading: 'WRM Kolaboratif H-1 (Tidak Ketik Sendirian Lagi)',
        content:
          '1. Setelah reminder H-1 (15:00 WIB), pastikan setiap staf divisi mengisi Root Cause (#Analisis/#Dugaan) & Usulan Action Plan di Weekly Report.\n2. Buka Weekly Report → klik "Load Data Otomatis" & "Refresh Kontribusi" → cek kesesuaian angka dengan Monitor KPI.\n3. Di Step 4 (Action Items): Review usulan staf yang otomatis masuk, klik "✓ Sahkan" pada aksi yang disetujui, dan pastikan semua item Carry-Over diberi Langkah Lanjutan (Lanjut / Tunda / Batalkan / Eskalasi H+1).\n4. Lengkapi Highlights, Lowlights, & Eskalasi dalam format Bullet/Numbering → klik Submit (Monitor KPI menjadi FROZEN).',
      },
      {
        heading: 'Target Brand, Rekap 3-Layer, OKR & MRM',
        content:
          '• Target Bulanan & Tahun Brand: BM dapat mengatur Target Tahunan/Bulanan untuk brand sendiri di menu Target Tahunan (khusus override mingguan /kpi-target tetap oleh Owner/Admin).\n• OKR & Project (/rekap-kpi): Tambah/kelola OKR kuartalan (Q1–Q4) & buat Project berjangka di tab OKR & Project.\n• Awal Bulan (Tgl 1–2): Tinjau Rekap KPI Bulanan 3-Layer (KPI Bulanan, Daily Activity, OKR & Project) → buat Monthly Report (Auto-aggregate 4/4 WRM) → Submit & presentasikan Slide 16:9.',
      },
    ],
  },
  admin_marketplace: {
    title: '🛒 Panduan Admin Marketplace — Daily Log, ACOS & Kontribusi WRM',
    color: 'var(--blue)',
    sections: [
      {
        heading: 'Daily Sprint Pagi & Sore (Wajib Harian)',
        content:
          '• Pagi (<09:30 WIB): Fokus promo, iklan berjalan, dan alert stok kritis. Jika belum submit hingga 09:30 WIB, sistem otomatis mencolek DM/grup.\n• Sore (<18:00 WIB): Isi Daily KPI Log (Total Order, Order Selesai/Batal, Iklan Spend, Revenue Iklan, ROAS, ACOS %, SKU Terjual). Perhatikan validasi tipe angka INTEGER: kolom Total Order menolak salah ketik nominal jutaan Rupiah. Lupa input kemarin? Gunakan Susulan max H-2.',
      },
      {
        heading: 'Memahami Spend (Info) vs ACOS / Rasio Batal (Lower is Better)',
        content:
          '• Spend Iklan Marketplace bertipe INFO_ONLY: tampil di Tab KPI Bulanan & Slide PPT sebagai angka referensi biaya TANPA skor hijau/merah (agar belanja iklan yang memang naik saat scale GMV tidak langsung divonis error).\n• ACOS %, Rasio Batal %, & Retur % bertipe LOWER_IS_BETTER: jika Aktual <= Target berarti Hijau (efisien); jika Aktual > Target berarti Merah (boncos/perlu rem).',
      },
      {
        heading: 'Tugas Baru Fase 1: H-1 WRM Kolaboratif, Project & Bukti Action',
        content:
          '• H-1 Sore (setelah notif 15:00 WIB): Buka menu Weekly Report → isi blok "Kontribusi Divisi Saya (H-1 WRM)" dengan Root Cause performa toko/iklan (wajib pilih #Analisis data atau #Dugaan) + Usulan Action Plan Marketplace.\n• Rekap KPI Bulanan (/rekap-kpi): Pantau scorecard bulanan & update status Project (To Do / In Progress / Done) bila terlibat.\n• Action Tracker: Saat menyelesaikan action iklan/toko, wajib lampirkan Bukti Selesai (Link atau Upload Foto/PDF) sebelum mengubah status ke Done.',
      },
    ],
  },
  public_relation: {
    title: '📢 Panduan Public Relation — Affiliator, OKR & Kontribusi WRM',
    color: 'var(--pink)',
    sections: [
      {
        heading: 'Daily Sprint & Daily Log PR (Wajib Harian)',
        content:
          '• Pagi (<09:30 WIB): Rencana outreach, sampling, dan follow-up affiliator/KOL hari ini.\n• Sore (<18:00 WIB): Isi Daily KPI Log dengan angka bulat (Affiliator Aktif Posting, Affiliator Baru Direkrut, Follow-up Dilakukan). Validasi INTEGER mencegah salah ketik koma/Rp. Follow-up Dilakukan tercatat rapi di tab Daily Activity (tanpa 0% merah palsu), sementara rekrutmen baru masuk KPI Utama / OKR.',
      },
      {
        heading: 'Tugas Baru Fase 1: H-1 WRM Kolaboratif, OKR/Project & Bukti',
        content:
          '• H-1 Sore (setelah notif 15:00 WIB): Buka Weekly Report → isi Root Cause PR (pilih tag #Analisis dari data GMV affiliate/response rate atau #Dugaan) + Usulan Action Plan PR agar langsung masuk ke draft WRM Brand Manager.\n• Rekap KPI Bulanan (/rekap-kpi → OKR & Project): Pantau target OKR kuartalan (misal Affiliator Baru Direkrut) dan update status Project (misal Campaign Yang Didaftarkan / seeding batch).\n• Action Tracker: Wajib unggah Bukti Selesai (link sheet/rekap/screenshot) saat menandai action Done.',
      },
    ],
  },
  creative: {
    title: '🎨 Panduan Creative — Produksi, Upload & Total Konten Publish',
    color: 'var(--purple)',
    sections: [
      {
        heading: 'Daily Sprint Sore: Auto-Sum ke "Total Konten Publish"',
        content:
          '• Pagi (<09:30 WIB): Rencana shooting/editing/desain & hambatan brief.\n• Sore (<18:00 WIB): Isi jumlah aktivitas harian (Editing Feeds, Editing Video Asli, Editing Video AI, Editing Story) serta rincian upload harian (Upload Reels, Upload Feed, Upload Story IG, Upload TikTok Video, Upload Shopee Video) dalam angka bulat (INTEGER). Gunakan Susulan max H-2 jika terlewat.\n• Di menu Rekap KPI Bulanan:\n  1. Semua aktivitas Editing & rincian per platform tampil di Tab "Daily Activity" (hanya angka realisasi P1–P4, TANPA target & TANPA 0% merah palsu!).\n  2. Seluruh Upload harian otomatis dijumlahkan menjadi 1 baris KPI Utama "Total Konten Publish" di Tab KPI Bulanan.',
      },
      {
        heading: 'Tugas Baru Fase 1: H-1 WRM, Project Photoshoot & Bukti Selesai',
        content:
          '• H-1 Sore (setelah notif 15:00 WIB): Buka Weekly Report → isi blok "Kontribusi Divisi Saya (H-1 WRM)" (Root Cause performa konten/bottleneck produksi bertag #Analisis/#Dugaan + Usulan Action Plan Creative).\n• Rekap KPI Bulanan (/rekap-kpi → OKR & Project): Update status Project Creative (misal Project Photoshoot / Paket Aset Koleksi: To Do → In Progress → Done) dan pantau OKR Konten Signature.\n• Action Tracker: Wajib isi Bukti Selesai (link Drive/konten/foto hasil) sebelum status action bisa diubah ke Done.',
      },
    ],
  },
  rnd: {
    title: '🔬 Panduan R&D — Riset, SKU Release, Project & Kontribusi WRM',
    color: 'var(--green)',
    sections: [
      {
        heading: 'Daily Sprint & Dokumentasi Riset (Laporan Harian)',
        content:
          '• Pagi (<09:30 WIB) & Sore (<18:00 WIB): Catat progres sampling, fitting, testing bahan/konveksi, dan hambatan vendor.\n• Menu Laporan Harian (kategori R&D, opsional) tetap digunakan sebagai arsip panjang hasil uji kain, foto sampel, breakdown HPP awal, dan catatan evaluasi produksi.',
      },
      {
        heading: 'Tugas Baru Fase 1: OKR SKU Release, Project & H-1 WRM',
        content:
          '• H-1 Sore (setelah notif 15:00 WIB): Buka Weekly Report → isi Root Cause divisi R&D (pilih #Analisis bila ada data cacat/lead-time atau #Dugaan bila masih estimasi) + Usulan Action Plan ke Brand Manager.\n• Rekap KPI Bulanan (/rekap-kpi → OKR & Project): Update progres Project R&D secara berkala (To Do / In Progress / Done) dan pantau milestone OKR kuartalan seperti SKU Release.\n• Action Tracker: Lampirkan Bukti Selesai (link spec sheet / foto sampel final) saat menyelesaikan Action Plan.',
      },
    ],
  },
};

export default function GuidePage() {
  const [user, setUser] = useState<{ role: string } | null>(null);
  const [activeTab, setActiveTab] = useState('all');

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => {
        setUser(d.user);
        if (d.user?.role && GUIDES[d.user.role]) setActiveTab(d.user.role);
      });
  }, []);

  const tabs = [
    { key: 'all', label: 'Umum & Alur Staf', color: 'var(--gold)' },
    { key: 'plan2027', label: '🏆 Action Plan 2027', color: 'var(--gold)' },
    { key: 'reporting', label: 'WRM Kolaboratif & PPT', color: 'var(--blue)' },
    { key: 'owner', label: 'Owner', color: 'var(--gold)' },
    { key: 'brand_manager', label: 'Brand Manager', color: 'var(--amber)' },
    { key: 'admin_marketplace', label: 'Marketplace', color: 'var(--blue)' },
    { key: 'public_relation', label: 'PR', color: 'var(--pink)' },
    { key: 'creative', label: 'Creative', color: 'var(--purple)' },
    { key: 'rnd', label: 'R&D', color: 'var(--green)' },
  ];

  const guide = GUIDES[activeTab] || GUIDES['all'];

  return (
    <div style={{ maxWidth: 920 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Panduan BrandOps (v4 — Fase 1)</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
          SOP lengkap Fase 1 &amp; Action Plan 2027 (3-Layer KPI, WRM Kolaboratif Staf, TV Mode &amp; Telegram PDF) · Role:{' '}
          {user?.role ? ROLE_LABELS[user.role] || user.role : '—'}
        </p>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 24 }}>
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: `1px solid ${active ? 'var(--gold-fill)' : 'var(--border)'}`,
                background: active ? 'var(--gold-fill)' : 'var(--bg-surface)',
                color: active ? '#0B0B0B' : 'var(--text-secondary)',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: active ? 700 : 500,
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: guide.color, marginBottom: 20 }}>{guide.title}</h2>
        <div style={{ display: 'grid', gap: 20 }}>
          {guide.sections.map((section) => (
            <div key={section.heading} style={{ paddingBottom: 16, borderBottom: '1px solid var(--border-subtle)' }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, color: 'var(--text-primary)' }}>
                {section.heading}
              </h3>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                {section.content}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ borderColor: 'var(--gold-dim)' }}>
        <h3
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: 'var(--gold)',
            marginBottom: 12,
            textTransform: 'uppercase',
            letterSpacing: '0.8px',
          }}
        >
          Ritme Lengkap Fase 1 &amp; Action Plan 2027 (WIB)
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 10 }}>
          {[
            { time: 'Awal Thn', label: 'Target 2027', sub: 'Custom % S1/S2 + Arsip 2026', color: 'var(--gold)' },
            { time: '09:30 WIB', label: 'Sprint Pagi', sub: 'Colek yg belum isi', color: 'var(--amber)' },
            { time: '18:00 WIB', label: 'Sprint Sore', sub: 'Daily Log / H-2', color: 'var(--blue)' },
            { time: 'Kamis 13:00', label: 'Alarm Pace', sub: 'PDF < 66,7% (4/6)', color: 'var(--red)' },
            { time: 'H-1 15:00', label: 'WRM Staf', sub: '#Analisis & Usulan', color: 'var(--pink)' },
            { time: 'Hari WRM', label: 'Rapat WRM', sub: 'Sahkan + Slide + Bukti', color: 'var(--green)' },
            { time: 'Senin 08:00', label: 'CEO Weekly', sub: 'PDF 4 Brand + TV Mode', color: 'var(--gold)' },
            { time: 'Awal Bln', label: '3-Layer & MRM', sub: 'Rekap, OKR & YTD', color: 'var(--purple)' },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                padding: 12,
                background: 'var(--bg-surface)',
                borderRadius: 10,
                border: '1px solid var(--border)',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: item.color, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {item.time}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>{item.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{item.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

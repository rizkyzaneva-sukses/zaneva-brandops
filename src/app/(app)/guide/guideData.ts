export interface GuidePoint {
  title?: string;
  badge?: string;
  paragraphs: string[];
}

export interface GuideSection {
  heading: string;
  intro?: string[];
  kind: 'steps' | 'cards' | 'bullets' | 'checklist';
  items: GuidePoint[];
  checklist?: string[];
}

export interface GuideTabContent {
  title: string;
  subtitle: string;
  accentVar: string;
  sections: GuideSection[];
}

export type QnaCategory = 'Peran & WRM' | 'KPI & Target' | 'Presentasi & AI' | 'Notifikasi & Arsip';

export interface QnaItem {
  id: string;
  category: QnaCategory;
  question: string;
  shortAnswer: string;
  paragraphs: string[];
  tip?: string;
}

export const QNA_CATEGORIES: ('ALL' | QnaCategory)[] = [
  'ALL',
  'Peran & WRM',
  'KPI & Target',
  'Presentasi & AI',
  'Notifikasi & Arsip',
];

export const GUIDE_CONTENT: Record<string, GuideTabContent> = {
  all: {
    title: '🚀 Panduan Umum BrandOps (Fase 1 & Action Plan 2027)',
    subtitle: 'Alur kerja utuh, pembagian tugas Staf vs BM vs Owner, dan sistem 3-Layer KPI.',
    accentVar: 'var(--gold)',
    sections: [
      {
        heading: 'Siapa Mengisi Apa? (Staf Tetap Buat Laporan Harian & H-1 WRM)',
        intro: [
          'Pengisi laporan harian dan fakta lapangan TETAP Staf divisi masing-masing.',
          'Upgrade Fase 1 membagi beban H-1 WRM ke tiap divisi agar tidak menumpuk di Brand Manager.',
        ],
        kind: 'cards',
        items: [
          {
            title: 'Staf (Creative, PR, Marketplace, R&D)',
            badge: 'Pelaksana Harian & H-1 WRM',
            paragraphs: [
              'Wajib isi Daily Sprint Pagi (< 09:30 WIB) dan Sore (< 18:00 WIB) beserta Daily KPI Log divisinya.',
              'Pada H-1 WRM (setelah notif 15:00 WIB), staf buka Weekly Report untuk isi Root Cause & Usulan Action divisinya.',
              'Staf juga update status Project di Rekap KPI Bulanan dan unggah Bukti Selesai saat menutup Action Tracker.',
            ],
          },
          {
            title: 'Brand Manager (BM)',
            badge: 'Kurator Brand & Target/OKR',
            paragraphs: [
              'Tetap isi Sprint Pagi/Sore (Omzet channel, ROAS, Campaign) dan mengatur Target Bulanan serta OKR brand-nya.',
              'BM cek Mid-Week Pace (< 66,7%), kurasi masukan H-1 staf, klik "✓ Sahkan" pada action terpilih, lalu Submit WRM/MRM.',
            ],
          },
          {
            title: 'Owner / Admin',
            badge: 'Kontrol Grup, Presentasi & AI',
            paragraphs: [
              'Pantau kondisi 4 brand dalam 5 detik di TV Mode (/tv-mode) serta baca PDF margin sempit Telegram (Kamis & Senin).',
              'Pimpin rapat Presentasi Interaktif Fullscreen, catat Notulensi Live, aktifkan AI Co-Pilot, dan kelola Pengaturan Sistem.',
            ],
          },
        ],
      },
      {
        heading: 'Alur Resmi End-to-End (Dari Set Target sampai Evaluasi)',
        kind: 'steps',
        items: [
          {
            title: 'Awal Tahun: Kunci Target & Arsip',
            badge: 'Owner / BM',
            paragraphs: [
              'Arsipkan tahun 2026 (Read-Only) di Pengaturan → Sistem agar daftar 2027 tetap bersih tanpa kehilangan data.',
              'Di menu Target Tahunan, atur porsi % Jan–Des (S1 vs S2), isi target setahun, lalu Auto-Cascade ke 48 periode.',
            ],
          },
          {
            title: 'Harian Pagi (< 09:30 WIB)',
            badge: 'Semua Tim',
            paragraphs: [
              'Seluruh staf & BM isi Daily Sprint tab Pagi. Sistem hanya mencolek user yang belum submit hari itu.',
              'Staf yang sudah submit dan Owner/CEO tidak ikut ter-spam notifikasi pagi.',
            ],
          },
          {
            title: 'Harian Sore (< 18:00 WIB)',
            badge: 'Semua Tim',
            paragraphs: [
              'Isi Daily Sprint tab Sore + Daily KPI Log. Kolom bertipe INTEGER otomatis menolak salah ketik nominal Rupiah.',
              'Upload konten harian otomatis dijumlahkan ke Total Konten Publish. Jika lupa kemarin, pakai Susulan max H-2.',
            ],
          },
          {
            title: 'Tengah Minggu (Kamis 13:00 WIB)',
            badge: 'Alarm Pace',
            paragraphs: [
              'Bot Telegram mengirim 1 kalimat + PDF margin sempit ke Owner & BM untuk KPI mingguan yang masih < 66,7%.',
              'Ambang 66,7% berasal dari 4/6 hari kerja agar masih ada 2 hari untuk mengejar selisih target.',
            ],
          },
          {
            title: 'H-1 Sore Sebelum WRM (15:00 WIB)',
            badge: 'WRM Kolaboratif',
            paragraphs: [
              'Bot mengirim reminder khusus ke tim brand terkait. Staf mengisi Root Cause (#Analisis/#Dugaan) & Usulan Action.',
              'BM tinggal me-review setoran staf, klik "✓ Sahkan" action, lengkapi Highlights/Lowlights, lalu Submit.',
            ],
          },
          {
            title: 'Hari Rapat WRM (Presentasi Interaktif)',
            badge: 'Owner + BM',
            paragraphs: [
              'Klik "Presentasi Interaktif" langsung di browser (tekan F untuk Fullscreen) — tidak wajib keluar app atau download PPT.',
              'Bedah Slide 2 Interaktif + AI Co-Pilot (setelah tim isi analisis), catat Notulensi Live (N), & sahkan Keputusan.',
            ],
          },
          {
            title: 'Senin 08:00 & Awal Bulan (MRM / YTD)',
            badge: 'Executive Review',
            paragraphs: [
              'Senin 08:00 WIB Owner menerima PDF Weekly Summary 4 brand (KPI Merah, Carry-Over, & Daftar Eskalasi).',
              'Awal bulan, evaluasi Rekap 3-Layer (/rekap-kpi), buat Monthly Report (4/4 WRM), dan pantau Dashboard YTD & YoY.',
            ],
          },
        ],
      },
      {
        heading: 'Sistem 3-Layer KPI (/rekap-kpi) & Aturan Skor',
        kind: 'bullets',
        items: [
          {
            title: 'Layer 1 — KPI Bulanan (KPI_UTAMA & INFO_ONLY)',
            paragraphs: [
              'Berisi ~11 KPI inti: GMV, Omzet channel, Order, ROAS, ACOS, Medsos inti, serta Total Konten Publish (auto-sum).',
              'Spend Iklan bertipe INFO_ONLY: tampil sebagai angka referensi tanpa bar atau skor warna merah/hijau.',
              'Jika Target Bulanan kosong atau 0, sistem menampilkan badge netral "Target Belum Diisi" (bukan 0% merah).',
            ],
          },
          {
            title: 'Layer 2 — Daily Activity (DAILY_ACTIVITY)',
            paragraphs: [
              'Menampung aktivitas harian (Editing Feeds/Video/Story, rincian Upload per platform, Follow-up) di tab Daily Activity.',
              'Tampil angka realisasi P1–P4 tanpa kolom target atau skor persen agar tidak muncul 0% merah palsu.',
            ],
          },
          {
            title: 'Layer 3 — OKR & Project',
            paragraphs: [
              'OKR kuartalan (Q1–Q4) untuk misi terobosan 90 hari, sedangkan Project memantau deliverable berjangka.',
              'Staf bisa langsung update status Project (To Do / In Progress / Done) dari tab OKR & Project.',
            ],
          },
          {
            title: 'Arah Skor, Periode 4 Minggu/Bln & Live vs Frozen',
            paragraphs: [
              'ACOS %, Rasio Batal %, dan Retur % memakai LOWER_IS_BETTER: hijau jika Aktual <= Target, merah jika melebihi.',
              'Periode selalu dibagi 4 per bulan: P1 (1–7), P2 (8–14), P3 (15–21), P4 (22–akhir bulan) — tepat 48 periode/tahun.',
              'Monitor KPI Live sebelum WRM submit, dan otomatis Frozen memakai angka resmi rapat setelah WRM disubmit.',
            ],
          },
        ],
      },
    ],
  },
  plan2027: {
    title: '🏆 Playbook Action Plan 2027 (Set Target sampai Tutup Buku)',
    subtitle: 'Urutan setup Fase 0, cara setting porsi Semester 1 vs 2, hingga kawal mingguan & YTD.',
    accentVar: 'var(--gold)',
    sections: [
      {
        heading: 'Fase 0 — Persiapan Sistem & Arsip Data 2026 (Owner / Admin)',
        kind: 'steps',
        items: [
          {
            title: 'Arsipkan Tahun 2026 (Read-Only) & Backup JSON',
            paragraphs: [
              'Buka Pengaturan → Sistem (Owner), unduh "Backup JSON 2026" lalu klik "Arsipkan 2026".',
              'Data 2026 terkunci Read-Only supaya daftar 2027 rapi, tapi tetap utuh untuk Presentasi, PPTX, & pembanding YoY.',
            ],
          },
          {
            title: 'Atur Jadwal WRM & H-1 per Brand',
            paragraphs: [
              'Buka Pengaturan → Brand → Edit tiap brand untuk set Hari WRM, Jam WRM, Jam Reminder H-1 (15:00 WIB), & Telegram ID.',
              'Buka Pengaturan → Tim untuk memastikan akun aktif, role sesuai, dan Telegram Chat ID tiap anggota terisi.',
            ],
          },
          {
            title: 'KPI Config 3-Layer & Gabung Duplikat',
            paragraphs: [
              'Di Pengaturan → KPI Config, Owner bebas "+ Tambah Master KPI" ke Brand/Role mana saja & atur Layer/Unit/Arah Skor.',
              'Jika ada metrik lama dobel (seperti Upload Tiktok), jalankan "Klasifikasi 3-Layer & Gabung Duplikat" di tab Sistem.',
            ],
          },
          {
            title: 'Jadwal Notifikasi & AI Co-Pilot OpenRouter',
            paragraphs: [
              'Atur jam colekan 09:30, Alarm Pace Kamis 13:00 (66,7%), & Weekly PDF Senin 08:00 di menu Notifikasi & Jadwal.',
              'Isi API Key OpenRouter, pilih model hemat (Gemini 2.5 Flash), & sesuaikan Knowledge Base di tab Pengaturan → AI Co-Pilot.',
            ],
          },
        ],
      },
      {
        heading: 'Fase 1 — Set Target Tahunan 2027 & Custom % S1/S2',
        kind: 'steps',
        items: [
          {
            title: 'Step 1: Atur Porsi % per Bulan (Jan–Des)',
            paragraphs: [
              'Buka Target Tahunan → pilih Brand & Tahun 2027 → ketik persentase Jan–Des sesuai pola historis S1 vs S2.',
              'Pastikan badge Total mencapai 100% (atau klik Normalisasi ke 100%) sebelum lanjut isi angka tahunan.',
            ],
          },
          {
            title: 'Step 2: Input Target Setahun & Auto-Cascade',
            paragraphs: [
              'Masukkan target 1 tahun tiap KPI (Total GMV = jumlah omzet channel) lalu klik "Terapkan % ke Semua KPI SUM".',
              'Centang Auto-Cascade → pilih "Seluruh 48 periode (Jan–Des 2027)" → Simpan untuk pecah ke target bulanan & mingguan.',
            ],
          },
        ],
      },
      {
        heading: 'Fase 2–4 — Kawal Promo, Eksekusi Mingguan & Catch-Up YTD',
        kind: 'bullets',
        items: [
          {
            title: 'Minggu Promo & OKR Kuartalan',
            paragraphs: [
              'Owner/Admin dapat override target minggu tanggal kembar/payday hingga +4 periode ke depan di menu Target KPI.',
              'BM/Owner menambahkan OKR 90 hari (Q1–Q4) & Project strategis di Rekap KPI Bulanan → tab OKR & Project.',
            ],
          },
          {
            title: 'Eksekusi Rutin 48 Periode',
            paragraphs: [
              'Staf disiplin Sprint Pagi (<09:30) & Sore (<18:00); Kamis 13:00 cek PDF Alarm Pace <66,7%; H-1 15:00 isi kolaborasi WRM.',
              'Hari WRM jalankan Presentasi Interaktif Fullscreen + AI Co-Pilot (Human-First) + Notulensi Live + Sahkan Action Plan.',
            ],
          },
          {
            title: 'MRM & Penyelarasan Defisit YTD',
            paragraphs: [
              'Tgl 1–2 buat Monthly Report dari 4/4 WRM; Tgl 3–5 presentasikan MRM & tinjau Realisasi vs Target YTD + YoY.',
              'Jika YTD minus, ubah sisa bulan di Rincian 12 Bln lalu Cascade mode "Bulan berjalan s/d Des 2027" (historis aman).',
            ],
          },
        ],
      },
    ],
  },
  reporting: {
    title: '📽️ Playbook Presentasi Interaktif, WRM Kolaboratif, Notulensi & AI',
    subtitle: 'Alur lengkap dari setoran H-1 Staf hingga rapat fullscreen di Slide 2 Interaktif, Notulensi Rich, & Anti-Bocor.',
    accentVar: 'var(--blue)',
    sections: [
      {
        heading: 'Urutan H-1 Staf -> BM -> Rapat WRM (Anti Menumpuk)',
        kind: 'steps',
        items: [
          {
            title: 'H-1 Sore (15:00 WIB) — Staf Isi Kontribusi Divisi',
            paragraphs: [
              'Staf (Creative, PR, Marketplace, R&D) buka Weekly Report lalu isi "Kontribusi Divisi Saya (H-1 WRM)".',
              'Isi Root Cause divisinya (wajib pilih tag #Analisis fakta data atau #Dugaan hipotesis) + Usulan Action Plan.',
              'Draft WRM otomatis terbentuk dan ter-merge rapi jika beberapa divisi mengisi bergantian.',
            ],
          },
          {
            title: 'H-1 Malam / Hari H — BM Generate & Kurasi WRM',
            paragraphs: [
              'BM buka Weekly Report → klik "Load Data Otomatis" (angka KPI masuk tanpa menimpa kontribusi staf).',
              'BM klik "✓ Sahkan" untuk Usulan Tim yang disetujui, lengkapi Highlights/Lowlights & Eskalasi, lalu klik Submit.',
            ],
          },
          {
            title: 'Saat Rapat — Buka Presentasi Interaktif (Fullscreen)',
            paragraphs: [
              'Klik "Presentasi Interaktif" langsung di aplikasi lalu tekan F (Fullscreen). Download .pptx opsional saja.',
              'Di Slide 2 Interaktif, klik KPI merah untuk lihat tren 4 minggu asli, kontribusi staf, & jalankan AI Co-Pilot.',
              'Buka drawer kanan "Notulensi Live" (tekan N) dari Slide 1–5 untuk catat hasil diskusi Rich Format & Keputusan Cepat.',
            ],
          },
        ],
      },
      {
        heading: 'Slide 2 Executive, Notulensi Rich & AI Co-Pilot (Human-First)',
        kind: 'bullets',
        items: [
          {
            title: 'Slide 2 Executive Interactive Scorecard',
            paragraphs: [
              'Dilengkapi 3-Pillar Hero Strip (GMV Channel Mix, Ads Efficiency Triad, Output Pulse) & filter KPI cepat.',
              'Mode Visual Cards menampilkan Bullet Gauge (garis target 100%) + sparkline 4 periode + panel bedah saat KPI diklik.',
            ],
          },
          {
            title: 'Notulensi Live (Bullet, Angka, Bold & Quick Tags)',
            paragraphs: [
              'Drawer kanan dapat dibuka dari Slide 1–5 dengan tombol B (Bold / Ctrl+B) dan chip tag cepat.',
              'Semua poin tersimpan ke database laporan dan otomatis menjadi slide Notulensi bila .pptx diunduh.',
            ],
          },
          {
            title: 'Aturan Human-First Gate pada AI Co-Pilot (OpenRouter)',
            paragraphs: [
              'AI Co-Pilot terkunci otomatis sampai tim mengisi minimal 1 Root Cause/Analisis DAN 1 Usulan Action Plan.',
              'Setelah terbuka, AI memberi Second Opinion: auto-catatan KPI, deteksi blind spot Daily Activity, & saran action 1-klik.',
            ],
          },
        ],
      },
      {
        heading: '4 Aturan Baku Action Plan Anti-Bocor (WRM, MRM & Action Tracker)',
        kind: 'cards',
        items: [
          {
            title: '1. Tag Wajib #Analisis vs #Dugaan',
            paragraphs: [
              'Setiap poin Root Cause wajib dibedakan antara fakta data (#Analisis) atau hipotesis (#Dugaan).',
            ],
          },
          {
            title: '2. Deadline Awal Terkunci (🔒)',
            paragraphs: [
              'Tanggal deadline pertama terkunci permanen; bila molor wajib isi kolom terpisah Deadline Revisi.',
            ],
          },
          {
            title: '3. Status DONE Wajib Bukti Selesai',
            paragraphs: [
              'Sistem menolak status Done sebelum kolom Bukti Selesai (Link atau Upload Foto/PDF maks. 2MB) terisi.',
            ],
          },
          {
            title: '4. Auto Carry-Over & Langkah Lanjutan',
            paragraphs: [
              'Item lewat deadline otomatis ditandai Carry-Over dan wajib dipilih: Lanjut, Tunda, Batalkan, atau Eskalasi H+1.',
            ],
          },
        ],
      },
      {
        heading: 'Checklist Kualitas Sebelum & Sesudah Rapat',
        kind: 'checklist',
        items: [],
        checklist: [
          'Staf divisi sudah mengisi Root Cause (#Analisis/#Dugaan) & Usulan Action H-1',
          'BM sudah mengklik "✓ Sahkan" pada Usulan Tim terpilih & mengatur Carry-Over',
          'Jika ada KPI merah (< 70%), Root Cause dan minimal 1 Action Plan ber-PIC sudah terisi',
          'AI Co-Pilot sudah dijalankan sebagai Second Opinion setelah tim isi manual',
          'Notulensi Live & Keputusan Meeting tercatat rapi saat Presentasi + Owner klik Review',
        ],
      },
    ],
  },
  owner: {
    title: '👑 Panduan Owner — TV Mode, PDF Telegram, Presentasi & AI',
    subtitle: 'Kendali eksekutif lintas 4 brand dalam hitungan detik tanpa tenggelam di chat WA.',
    accentVar: 'var(--gold)',
    sections: [
      {
        heading: 'Pantau Cepat 5 Detik & Laporan Telegram PDF',
        kind: 'bullets',
        items: [
          {
            title: 'Scoreboard TV Mode (/tv-mode)',
            paragraphs: [
              'Buka TV Mode di Smart TV atau browser tab: Slide 1 ringkasan 4 brand, Slide 2–5 bergantian tiap 25 detik.',
              'Tampilkan maksimal 6 KPI Utama per brand lengkap dengan sinyal warna Andon Hijau / Kuning / Merah.',
            ],
          },
          {
            title: 'PDF Margin Sempit Telegram & Lonceng In-App',
            paragraphs: [
              'Kamis 13:00 WIB: terima PDF Alarm Pace khusus KPI yang masih < 66,7% agar sempat dikejar di sisa 2 hari.',
              'Senin 08:00 WIB: terima PDF Weekly Summary 4 brand (KPI Merah, Carry-Over, & Eskalasi Owner).',
              'Cek Lonceng Notifikasi di pojok kanan atas untuk notifikasi Eskalasi H+1 dan masukan H-1 terbaru.',
            ],
          },
        ],
      },
      {
        heading: 'Memimpin Rapat WRM/MRM di Presentasi Interaktif',
        kind: 'steps',
        items: [
          {
            title: 'Buka Deck Langsung dari Portfolio / Weekly Report',
            paragraphs: [
              'Masuk Portfolio (urut brand paling merah di atas) lalu buka Weekly/Monthly Report → klik "Presentasi Interaktif".',
              'Tekan F untuk layar penuh; pakai panah kiri/kanan (← / →) untuk berpindah antar slide.',
            ],
          },
          {
            title: 'Bedah Slide 2 Interaktif & AI Co-Pilot',
            paragraphs: [
              'Klik KPI yang At Risk/Behind (misal ACOS merah) untuk melihat grafik tren 4 minggu & masukan #Analisis staf.',
              'Klik "Analisa AI Co-Pilot" sebagai Second Opinion untuk deteksi blind spot & adopsi saran 1-klik bila relevan.',
            ],
          },
          {
            title: 'Catat Notulensi Live, Keputusan & Review Owner',
            paragraphs: [
              'Tekan N untuk buka drawer Notulensi Live (Rich Bullet/Numbering/Bold) & "+ Keputusan Cepat" tanpa pindah slide.',
              'Di Slide 5 sahkan Usulan Tim yang disetujui, lalu klik Review Owner (Approved / Minta Revisi + Catatan).',
            ],
          },
        ],
      },
      {
        heading: 'Kontrol Sistem di Pengaturan',
        kind: 'bullets',
        items: [
          {
            title: 'Pengaturan Bisnis, AI Co-Pilot & Arsip Tahun',
            paragraphs: [
              'Kelola Master KPI 3-Layer, jadwal notifikasi dinamis (/pengaturan-notifikasi), & API Key OpenRouter di tab AI Co-Pilot.',
              'Gunakan "Arsip Tahun (Read-Only) & Backup JSON" di tab Sistem (Owner) setiap tutup buku tahunan.',
            ],
          },
        ],
      },
    ],
  },
  brand_manager: {
    title: '🎯 Panduan Brand Manager — Orkestrator Brand & Kurator WRM',
    subtitle: 'Menjaga pace harian, mengkurasi setoran H-1 staf, dan memimpin eksekusi target.',
    accentVar: 'var(--amber)',
    sections: [
      {
        heading: 'Rutinitas Harian & Mid-Week Pace',
        kind: 'bullets',
        items: [
          {
            title: 'Sprint Pagi (<09:30) & Sore (<18:00)',
            paragraphs: [
              'Catat prioritas harian dan bantu buka hambatan staf di pagi hari.',
              'Input Daily KPI Log Sore: Omzet Shopee, TikTok, Lainnya, ROAS, & Campaign Aktif (pakai Susulan H-2 bila lupa).',
            ],
          },
          {
            title: 'Respon Alarm Pace (Kamis 13:00 WIB)',
            paragraphs: [
              'Cek Monitor KPI Live jika ada KPI di bawah 66,7% (4/6 hari kerja) yang masuk PDF Alarm Pace.',
              'Eksekusi koreksi taktis bersama Marketplace & Creative di sisa hari Jumat–Sabtu.',
            ],
          },
        ],
      },
      {
        heading: 'Menyiapkan WRM Kolaboratif, Target Brand & OKR',
        kind: 'steps',
        items: [
          {
            title: 'Pastikan Staf Mengisi Kontribusi H-1',
            paragraphs: [
              'Setelah reminder 15:00 WIB H-1, pastikan tiap divisi sudah menyetor Root Cause & Usulan Action di Weekly Report.',
              'Buka Weekly Report → klik "Load Data Otomatis" dan "Refresh Kontribusi" agar semua setoran tim termuat.',
            ],
          },
          {
            title: 'Kurasi, Sahkan & Submit',
            paragraphs: [
              'Review Usulan Tim, klik "✓ Sahkan" pada aksi yang tepat, & tentukan Langkah Lanjutan untuk item Carry-Over.',
              'Lengkapi Highlights/Lowlights, jalankan AI Co-Pilot bila perlu Second Opinion, lalu klik Submit (Monitor jadi Frozen).',
            ],
          },
          {
            title: 'Target Tahunan, Rekap 3-Layer, OKR & MRM',
            paragraphs: [
              'BM dapat mengatur Target Tahunan/Bulanan untuk brand sendiri di Target Tahunan serta OKR & Project di /rekap-kpi.',
              'Setiap Tgl 1–2 buat Monthly Report (Auto-aggregate 4/4 WRM), lengkapi refleksi bulanan, dan Submit.',
            ],
          },
        ],
      },
    ],
  },
  admin_marketplace: {
    title: '🛒 Panduan Admin Marketplace — Daily Log, ACOS & Kontribusi WRM',
    subtitle: 'Menjaga order, ROAS, kontrol ACOS (Lower is Better), & setoran analisis H-1.',
    accentVar: 'var(--blue)',
    sections: [
      {
        heading: 'Daily Sprint Harian & Aturan Angka',
        kind: 'bullets',
        items: [
          {
            title: 'Sprint Pagi (<09:30) & Sore (<18:00)',
            paragraphs: [
              'Pagi catat promo berjalan, status iklan, & alert stok kritis agar tim siap eksekusi.',
              'Sore isi Total Order, Order Selesai/Batal, Spend Iklan, Revenue Iklan, ROAS, & ACOS % (pakai Susulan H-2 jika terlewat).',
              'Validasi INTEGER aktif: kolom Total Order menolak salah ketik nominal jutaan Rupiah.',
            ],
          },
          {
            title: 'Bedakan Spend Iklan (Info) vs ACOS (Lower is Better)',
            paragraphs: [
              'Spend Iklan bertipe INFO_ONLY: tampil netral tanpa skor merah/hijau agar scaling sehat tidak dicap error.',
              'ACOS %, Rasio Batal %, & Retur % bertipe LOWER_IS_BETTER: hijau jika <= Target, merah jika melebihi Target.',
            ],
          },
        ],
      },
      {
        heading: 'Tugas H-1 WRM, Project & Action Tracker',
        kind: 'bullets',
        items: [
          {
            title: 'Kontribusi H-1 WRM (15:00 WIB)',
            paragraphs: [
              'Buka Weekly Report brand-mu lalu isi blok "Kontribusi Divisi Saya (H-1 WRM)" tanpa perlu bikin laporan WRM baru.',
              'Isi Root Cause iklan/toko (#Analisis data atau #Dugaan) + Usulan Action Plan Marketplace untuk dikurasi BM.',
            ],
          },
          {
            title: 'Update Project & Bukti Selesai',
            paragraphs: [
              'Di Action Tracker, wajib lampirkan Bukti Selesai (link atau screenshot dashboard) sebelum status diubah menjadi Done.',
            ],
          },
        ],
      },
    ],
  },
  public_relation: {
    title: '📢 Panduan Public Relation — Affiliator, OKR & Kontribusi WRM',
    subtitle: 'Mengawal pipeline affiliator/KOL harian, OKR kuartalan, dan kontribusi H-1 WRM.',
    accentVar: 'var(--pink)',
    sections: [
      {
        heading: 'Daily Sprint & Daily Activity PR',
        kind: 'bullets',
        items: [
          {
            title: 'Sprint Pagi (<09:30) & Sore (<18:00)',
            paragraphs: [
              'Pagi catat rencana outreach, pengiriman sampel, dan daftar affiliator prioritas.',
              'Sore isi angka bulat Affiliator Aktif Posting, Affiliator Baru Direkrut, & Follow-up Dilakukan.',
              'Follow-up masuk ke tab Daily Activity (tanpa skor 0% merah), sedangkan rekrutmen baru masuk KPI Utama / OKR.',
            ],
          },
        ],
      },
      {
        heading: 'H-1 WRM, OKR Kuartalan & Bukti Selesai',
        kind: 'bullets',
        items: [
          {
            title: 'Kontribusi H-1 WRM & Tab OKR & Project',
            paragraphs: [
              'Setelah notif H-1 (15:00 WIB), buka Weekly Report dan isi Root Cause PR (#Analisis/#Dugaan) + Usulan Action.',
              'Pantau OKR Affiliator Baru & update status Project (misal Campaign Yang Didaftarkan) di /rekap-kpi.',
              'Wajib lampirkan Bukti Selesai (link sheet/rekap/foto bukti) di Action Tracker sebelum tandai Done.',
            ],
          },
        ],
      },
    ],
  },
  creative: {
    title: '🎨 Panduan Creative — Produksi, Total Konten Publish & WRM',
    subtitle: 'Input editing/upload harian bebas 0% merah palsu, Project Photoshoot, & setoran H-1.',
    accentVar: 'var(--purple)',
    sections: [
      {
        heading: 'Daily Sprint Sore -> Tab Daily Activity & Total Konten Publish',
        kind: 'bullets',
        items: [
          {
            title: 'Sprint Pagi (<09:30) & Sore (<18:00)',
            paragraphs: [
              'Pagi catat rencana produksi konten, deadline, & hambatan brief.',
              'Sore isi jumlah Editing (Feeds, Video Asli/AI, Story) dan rincian Upload (Reels, Feed, Story IG, TikTok, Shopee Video).',
            ],
          },
          {
            title: 'Pemisahan Otomatis ke 3-Layer',
            paragraphs: [
              'Semua rincian Editing & Upload per platform masuk Tab Daily Activity (tanpa target/skor, bebas 0% merah palsu).',
              'Seluruh metrik Upload harian otomatis dijumlahkan menjadi 1 baris KPI Utama "Total Konten Publish" di KPI Bulanan.',
            ],
          },
        ],
      },
      {
        heading: 'H-1 WRM, Project Photoshoot & Bukti Action',
        kind: 'bullets',
        items: [
          {
            title: 'Kontribusi Divisi & Status Project',
            paragraphs: [
              'Pada H-1 WRM (15:00 WIB), buka Weekly Report → isi Root Cause performa konten (#Analisis/#Dugaan) & Usulan Action.',
              'Update status Project (misal Photoshoot / Paket Aset Koleksi) di Rekap KPI Bulanan → tab OKR & Project.',
              'Wajib lampirkan Bukti Selesai (link Drive/konten/foto) di Action Tracker sebelum menutup action ke Done.',
            ],
          },
        ],
      },
    ],
  },
  rnd: {
    title: '🔬 Panduan R&D — Riset, SKU Release, Project & Kontribusi WRM',
    subtitle: 'Kawal pipeline produk, dokumentasi uji bahan, & masukan H-1 WRM untuk kelancaran stok.',
    accentVar: 'var(--green)',
    sections: [
      {
        heading: 'Daily Sprint & Laporan Harian (Riset Panjang)',
        kind: 'bullets',
        items: [
          {
            title: 'Sprint Harian (<09:30 & <18:00) + Dokumentasi Detail',
            paragraphs: [
              'Catat progres sampling, fitting, lead-time vendor, dan hambatan produksi di Daily Sprint Pagi & Sore.',
              'Gunakan Laporan Harian (kategori R&D, opsional) untuk menyimpan hasil uji kain, HPP awal, & foto evaluasi sampel.',
            ],
          },
        ],
      },
      {
        heading: 'H-1 WRM, OKR SKU Release & Bukti Action',
        kind: 'bullets',
        items: [
          {
            title: 'Kontribusi H-1, Project & Bukti Selesai',
            paragraphs: [
              'Pada H-1 WRM (15:00 WIB), isi Root Cause R&D (#Analisis fakta lead-time atau #Dugaan) + Usulan Action di Weekly Report.',
              'Update progres Project & pantau OKR kuartalan seperti SKU Release di Rekap KPI Bulanan → tab OKR & Project.',
              'Lampirkan Bukti Selesai (spec sheet/foto sampel final) di Action Tracker saat menandai Done.',
            ],
          },
        ],
      },
    ],
  },
};

export const QNA_ITEMS: QnaItem[] = [
  {
    id: 'staff-masih-lapor',
    category: 'Peran & WRM',
    question: 'Apakah yang buat laporan harian tetap staf saya? Apakah Creative/Admin bikin WRM sendiri-sendiri?',
    shortAnswer: 'Staf tetap mengisi Daily Sprint harian & setor bahan divisinya di H-1, tapi tidak bikin laporan WRM terpisah.',
    paragraphs: [
      'Ya, pengisi laporan harian TETAP staf masing-masing divisi lewat Daily Sprint Pagi (< 09:30) dan Sore (< 18:00).',
      'Untuk WRM, tetap hanya ada 1 laporan per Brand per minggu. Staf TIDAK membuat file WRM sendiri-sendiri.',
      'Di H-1 sore, staf hanya mengisi blok "Kontribusi Divisi Saya": Root Cause (#Analisis/#Dugaan) + Usulan Action divisinya.',
    ],
    tip: 'Dengan skema ini, Brand Manager tidak lagi mengetik laporan mingguan sendirian dari nol.',
  },
  {
    id: 'urutan-h1-bm',
    category: 'Peran & WRM',
    question: 'Jadi H-1 semua staf isi dulu, setelah semua isi baru Brand Manager generate laporan WRM?',
    shortAnswer: 'Betul — staf setor H-1 masuk ke Draft WRM yang sama, lalu BM tinggal Load KPI, Sahkan Usulan, dan Submit.',
    paragraphs: [
      'Tepat sekali. Begitu staf pertama mengisi kontribusi H-1, sistem otomatis membuat Draft WRM untuk minggu tersebut.',
      'Staf dari divisi lain otomatis digabung ke draft yang sama tanpa saling menimpa.',
      'Setelah itu BM tinggal klik "Load Data Otomatis", klik "✓ Sahkan" pada Usulan Tim, lengkapi narasi, lalu Submit.',
    ],
    tip: 'Jika BM terlanjur bikin draft duluan baru staf menyusul mengisi, tinggal klik tombol "Refresh Kontribusi" di halaman WRM.',
  },
  {
    id: 'usulan-vs-keputusan',
    category: 'Peran & WRM',
    question: 'Apa bedanya "Usulan Tim" dengan "Keputusan Meeting", dan kapan masing-masing diisi?',
    shortAnswer: 'Usulan Tim = solusi yang diajukan sebelum rapat (belum sah). Keputusan Meeting = putusan resmi saat WRM.',
    paragraphs: [
      'Usulan Tim diisi H-1 sebelum rapat agar staf dan BM masuk ruang meeting dengan solusi, bukan hanya mengeluh masalah.',
      'Saat rapat WRM, Owner & BM me-review usulan tersebut lalu cukup klik "✓ Sahkan" langsung di Slide 5 Presentasi.',
      'Jika lahir arahan baru di tengah diskusi, klik "+ Keputusan Cepat" di drawer kanan (dari Slide 1–5) — otomatis masuk Action Tracker.',
    ],
  },
  {
    id: 'simpan-notulensi',
    category: 'Presentasi & AI',
    question: 'Di mana hasil diskusi dan notulensi rapat WRM/MRM sebaiknya disimpan biar tidak hilang?',
    shortAnswer: 'Di drawer kanan "Notulensi Live" (tekan tombol N) langsung saat Presentasi Fullscreen berlangsung.',
    paragraphs: [
      'Gunakan tombol "Notulensi Live" (shortcut N) untuk membuka panel kanan dari Slide 1 sampai 5 tanpa pindah halaman.',
      'Panel ini sudah mendukung Rich Format: Bullet, Numbering, Bold (**tebal** / Ctrl+B), serta tag cepat [Keputusan].',
      'Begitu diklik Simpan, notulensi tersimpan permanen di database laporan dan ikut tercetak jika PPTX diunduh.',
    ],
  },
  {
    id: 'ppt-opsional',
    category: 'Presentasi & AI',
    question: 'Apakah presentasi WRM/MRM wajib download PowerPoint (.pptx), atau cukup langsung di aplikasi?',
    shortAnswer: 'Cukup presentasi fullscreen interaktif langsung dari aplikasi. Download .pptx tetap ada tapi opsional.',
    paragraphs: [
      'Presentasi utama sekarang langsung di aplikasi memakai "Presentasi Interaktif" (tekan F untuk Fullscreen).',
      'Tampilan HTML interaktif jauh lebih hidup: bisa klik KPI, filter yang merah, sahkan Usulan, & catat Notulensi Live.',
      'Tombol Download .pptx tetap tersedia sebagai opsi sekunder jika suatu saat butuh file kirim ke pihak luar.',
    ],
  },
  {
    id: 'asal-catatan-ai',
    category: 'Presentasi & AI',
    question: 'Kolom "Catatan" di Slide 2 asalnya dari mana, dan bagaimana cara kerja AI Co-Pilot OpenRouter?',
    shortAnswer: 'Kolom Catatan manual (opsional), lalu AI Co-Pilot bisa bantu analisa tren 4 periode & blind spot Daily Activity.',
    paragraphs: [
      'Aslinya kolom Catatan diisi manual per KPI di form WRM (kalau dikosongkan akan tampil "—").',
      'Saat AI Co-Pilot diaktifkan di Pengaturan (pakai API Key OpenRouter), AI membaca Playbook ZANEVA + tren 4 minggu + Daily Activity.',
      'AI lalu memberi ringkasan fakta KPI, deteksi blind spot tim, & saran action tambahan yang bisa diadopsi 1-klik.',
    ],
    tip: 'Pakai OpenRouter + model "google/gemini-2.5-flash": biayanya sangat hemat (sekitar Rp 5–15 per sekali analisa WRM).',
  },
  {
    id: 'human-first-lock',
    category: 'Presentasi & AI',
    question: 'Kenapa tombol AI Co-Pilot terkunci dan tidak bisa diklik? (Aturan Human-First)',
    shortAnswer: 'Agar tim tidak malas mikir: AI baru terbuka setelah tim isi minimal 1 Root Cause & 1 Usulan Action.',
    paragraphs: [
      'Sistem sengaja mengunci AI Co-Pilot di UI dan server sampai tim/BM mengisi analisis mereka sendiri lebih dulu.',
      'Syaratnya: sudah ada minimal 1 poin Root Cause/Analisis DAN minimal 1 Usulan Action Plan Tim di laporan tersebut.',
      'Setelah keduanya terisi, barulah AI aktif bertindak sebagai Second Opinion (pengecek celah & pemberi alternatif).',
    ],
  },
  {
    id: 'spend-vs-acos',
    category: 'KPI & Target',
    question: 'Kenapa "Spend Iklan" sekarang tidak merah/hijau lagi, dan apa bedanya dengan "ACOS"?',
    shortAnswer: 'Spend = INFO_ONLY (referensi biaya), sedangkan ACOS = LOWER_IS_BETTER (makin kecil dari target makin hijau).',
    paragraphs: [
      'Saat omzet naik besar, Spend iklan wajar ikut naik — dulu ini sering membuat skor 851% atau merah palsu.',
      'Sekarang Spend Iklan dijadikan INFO_ONLY (tampil angka referensi saja tanpa skor dan tanpa warna merah/hijau).',
      'Efisiensi iklan dikawal lewat ROAS (Higher is Better) dan ACOS % (Lower is Better: merah jika Aktual > Target).',
    ],
  },
  {
    id: 'layer-daily-activity',
    category: 'KPI & Target',
    question: 'Kenapa dulu ada 28+ baris dengan 0% merah palsu, dan ke mana metrik Editing/Upload harian?',
    shortAnswer: 'Sudah dipisah ke 3 Layer di menu Rekap KPI Bulanan, dan semua Upload harian digabung ke Total Konten Publish.',
    paragraphs: [
      'Metrik Editing Feeds/Video/Story, rincian Upload per platform, dan Follow-up kini masuk Tab "Daily Activity".',
      'Di Tab Daily Activity hanya tampil angka progres P1–P4 dan total bulan ini — tanpa target dan tanpa 0% merah palsu.',
      'Seluruh upload harian otomatis dijumlahkan ke 1 baris "Total Konten Publish" di Tab KPI Bulanan.',
      'Sementara KPI yang belum diberi target menampilkan badge netral "Target Belum Diisi".',
    ],
  },
  {
    id: 'sprint-vs-laporan-harian',
    category: 'Peran & WRM',
    question: 'Apa bedanya menu "Daily Sprint" dengan "Laporan Harian"? Apakah tim harus isi dua-duanya?',
    shortAnswer: 'Daily Sprint WAJIB tiap hari (masuk KPI & absensi). Laporan Harian OPSIONAL untuk catatan panjang divisi.',
    paragraphs: [
      'Daily Sprint wajib diisi pagi & sore setiap hari kerja karena menjadi sumber angka Monitor KPI, Rekap 3-Layer, dan WRM.',
      'Laporan Harian bersifat opsional — dipakai hanya jika ada dokumentasi panjang (misal uji kain R&D atau detail brief Creative).',
      'Isi di Laporan Harian tidak memengaruhi skor KPI maupun daftar colekan absensi Telegram.',
    ],
  },
  {
    id: 'periode-mingguan',
    category: 'KPI & Target',
    question: 'Bagaimana aturan periode mingguan di BrandOps? (Kenapa W49–W96 untuk 2027?)',
    shortAnswer: 'Setiap bulan dibagi tepat 4 periode (P1–P4), jadi 1 tahun = 48 periode tanpa minggu terbelah dua bulan.',
    paragraphs: [
      'BrandOps tidak memakai kalender ISO week biasa, melainkan 4 periode tetap di setiap bulan:',
      'P1 = tgl 1–7, P2 = tgl 8–14, P3 = tgl 15–21, dan P4 = tgl 22–akhir bulan.',
      'Penomoran berlanjut rapi agar mudah diurut: W1–W48 untuk 2026 dan W49–W96 untuk tahun 2027.',
    ],
  },
  {
    id: 'custom-persen-2027',
    category: 'KPI & Target',
    question: 'Di bisnis kami Semester 2 jauh lebih besar daripada Semester 1. Bagaimana cara set Target 2027?',
    shortAnswer: 'Ketik sendiri porsi % Jan–Des di Step 1 menu Target Tahunan sebelum Auto-Cascade ke 48 minggu.',
    paragraphs: [
      'Di menu Target Tahunan → "Atur Target Tahunan & Cascade", Step 1 menyediakan kolom % untuk masing-masing bulan Jan–Des.',
      'Anda bebas isi porsi Semester 1 lebih kecil (misal total 30%) dan Semester 2 jauh lebih besar (total 70%).',
      'Pastikan Total = 100%, isi target setahun KPI, klik "Terapkan % ke Semua KPI SUM", lalu centang Auto-Cascade 48 periode.',
    ],
  },
  {
    id: 'tambah-kurangi-kpi',
    category: 'KPI & Target',
    question: 'Di mana cara menambah/mengurangi KPI per brand dan menggabungkan metrik duplikat?',
    shortAnswer: 'Owner/Admin bisa kelola bebas di Pengaturan → KPI Config, dan gabung duplikat di Pengaturan → Sistem.',
    paragraphs: [
      'Buka Pengaturan → tab KPI Config → pilih Brand → klik "+ Tambah Master KPI" atau toggle aktif/nonaktif tiap metrik.',
      'Setiap KPI bisa diatur Layer-nya (KPI Utama, Daily Activity, OKR, Project, Info Referensi), Unit Type, & Role Sumber.',
      'Untuk menggabungkan metrik dobel (seperti Upload Tiktok), klik tombol "Klasifikasi 3-Layer & Gabung Duplikat" di tab Sistem (Owner).',
    ],
  },
  {
    id: 'arsip-tahun-2027',
    category: 'Notifikasi & Arsip',
    question: 'Kalau mulai Action Plan 2027, bagaimana nasib data 2026 biar daftar tidak kebanyakan dan tetap aman?',
    shortAnswer: 'Gunakan fitur "Arsip Tahun (Read-Only) & Backup JSON" di Pengaturan → Sistem (Owner).',
    paragraphs: [
      'Buka Pengaturan → Sistem (Owner), unduh "Backup JSON 2026", lalu klik "Arsipkan 2026".',
      'Data 2026 TIDAK dihapus — tetap bisa dibuka lewat filter Arsip, dipresentasikan, di-download PPTX, & jadi pembanding YoY.',
      'Namun seluruh data 2026 terkunci Read-Only dari edit tak sengaja, dan daftar 2027 tampil bersih.',
    ],
  },
  {
    id: 'aturan-anti-bocor',
    category: 'Peran & WRM',
    question: 'Kenapa status Action Plan ditolak saat diubah ke "Done"?',
    shortAnswer: 'Aturan Anti-Bocor mewajibkan Bukti Selesai (Link atau Foto/PDF) terisi sebelum status boleh menjadi Done.',
    paragraphs: [
      'Sistem menolak status Done bila kolom Bukti Selesai masih kosong. Lampirkan link dokumen atau upload foto/PDF (maks. 2MB).',
      'Selain itu, Deadline Awal terkunci permanen (🔒); jika mundur wajib isi kolom Deadline Revisi.',
      'Jika melewati deadline, item otomatis berlabel Carry-Over dan wajib dipilih Langkah Lanjutan (Lanjut/Tunda/Batalkan/Eskalasi H+1).',
    ],
  },
  {
    id: 'notif-telegram-susulan',
    category: 'Notifikasi & Arsip',
    question: 'Bagaimana aturan notifikasi Telegram (jam, anti-spam) & bagaimana kalau staf lupa isi Sprint kemarin?',
    shortAnswer: 'Semua jadwal dinamis di Notifikasi & Jadwal (anti-spam yg sudah isi), dan lupa Sprint bisa Susulan max H-2.',
    paragraphs: [
      'Morning Brief (09:30 WIB default) hanya mencolek staf yang BELUM submit hari itu — staf yang sudah isi & CEO tidak di-spam.',
      'Kamis 13:00 (Alarm Pace < 66,7%) dan Senin 08:00 (Weekly CEO) mengirim 1 kalimat + PDF margin sempit nyaman dibaca di HP.',
      'Jika staf terlewat isi Sprint Sore kemarin, cukup pilih dropdown "Input Susulan H-1 / H-2" di halaman Daily Sprint.',
    ],
  },
];

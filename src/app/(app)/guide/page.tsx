'use client';

import { useState, useEffect } from 'react';
import { ROLE_LABELS } from '@/lib/utils';

const GUIDES: Record<string, { title: string; color: string; sections: { heading: string; content: string }[] }> = {
  all: {
    title: '🚀 Panduan Umum BrandOps — Dari Set Target 2027 sampai Eksekusi',
    color: 'var(--gold)',
    sections: [
      {
        heading: 'Apa itu ZANEVA BrandOps?',
        content:
          'BrandOps adalah sistem kendali operasional & KPI ZANEVA Holding dari awal tahun sampai akhir tahun:\nTarget Tahunan (custom % per bulan) → Auto-Cascade 48 periode minggu → Input Harian (Sprint Sore) → Kawal Live (Monitor & Pace) → Presentasi WRM & MRM (Slide 16:9 + .pptx) → Eksekusi Action Tracker → Evaluasi YTD & Proyeksi Akhir Tahun.\n\nTujuannya memastikan setiap angka Action Plan 2027 benar-benar dikawal tiap minggu, bukan cuma ditulis sekali lalu dilupakan.',
      },
      {
        heading: 'Alur Resmi End-to-End (Yang Dipakai di App)',
        content:
          '1. Awal Tahun (Owner): Menu Target Tahunan → atur porsi % per bulan (Jan–Des, bebas atur S1 vs S2) → isi target setahun → centang Auto-Cascade ke 48 periode mingguan.\n2. Harian Pagi (< 09:25): Seluruh tim isi Daily Sprint → tab Pagi (rencana & hambatan).\n3. Harian Sore (< 18:00): Seluruh tim isi Daily Sprint → tab Sore + Daily KPI Log angka aktual (lupa kemarin? tersedia Input Susulan max H-2).\n4. Tengah Minggu (Rabu/Kamis): BM buka Monitor KPI (Live) → cek kolom Pace & Required Daily untuk koreksi cepat.\n5. Akhir Minggu (Jumat): BM susun Weekly Report (WRM) → Load Data Otomatis → isi Usulan Tim (Action Items) & narasi poin (Bullet/Numbering) → Submit (Monitor otomatis FROZEN).\n6. Rapat Senin (WRM): Owner buka Portfolio → klik Detail brand merah → buka Weekly Report → klik Presentasi (Slide 16:9) → tekan F (Fullscreen) → tambah Keputusan Meeting live di Slide 5 → klik Review Owner (+ catatan/revisi).\n7. Awal Bulan (MRM): BM buat Monthly Report → Auto-aggregate 4/4 Weekly Report → isi Analisis Bulanan (poin Bullet/Numbering) + Usulan Action Bulanan → Submit → Presentasi MRM (5 Slide + Download .pptx).\n8. Kawal Harian & Tahunan: Semua komitmen WRM & MRM terkumpul di Action Tracker; akumulasi bulanan tampil di Target Tahunan → Dashboard YTD & Proyeksi.',
      },
      {
        heading: 'Sistem Periode 4 Minggu per Bulan (48 Periode / Tahun)',
        content:
          'Setiap bulan selalu dibagi tepat 4 periode tetap (bukan ISO week):\n• P1: tanggal 1 – 7\n• P2: tanggal 8 – 14\n• P3: tanggal 15 – 21\n• P4: tanggal 22 – akhir bulan\n\nDengan pola ini, 1 tahun = tepat 48 periode rapi tanpa minggu terbelah di antara dua bulan.',
      },
      {
        heading: 'Live vs Frozen & Effective Score (Penting)',
        content:
          '• Live: belum ada Weekly Report submitted → Monitor KPI menghitung real-time dari Daily Sprint Sore.\n• Frozen: Weekly Report status submitted/reviewed → Monitor KPI terkunci memakai angka resmi WR (toggle "Hari Ini" tetap live 1 hari).\n• Effective Score: KPI higher-is-better (Omzet, ROAS, Order) makin tinggi makin hijau; KPI lower-is-better (Iklan Spend) over budget = merah.\n• Pace: membandingkan % aktual vs % hari berjalan + menghitung otomatis butuh Rp X/hari di sisa minggu.',
      },
      {
        heading: 'Daily Sprint vs Laporan Harian (Jangan Tertukar)',
        content:
          '• Daily Sprint: WAJIB tiap hari (5–10 menit). Angka di Daily KPI Log Sore otomatis masuk ke Monitor KPI & Weekly Report.\n• Laporan Harian: OPSIONAL — hanya dipakai jika ada dokumentasi panjang/detail per divisi (uji sampel R&D, brief campaign Creative, kronologi banding Marketplace, rekap deal KOL PR) agar tidak tenggelam di chat WA.',
      },
      {
        heading: 'Telegram Otomatis',
        content:
          '• Reminder Sprint Pagi/Sore otomatis ke grup & DM PIC (daftar PIC dinamis & hari aktif Sen–Sab diatur di Pengaturan → Telegram).\n• Rekap Weekly KPI otomatis tiap Senin pagi (otomatis mengambil periode yang baru selesai & memakai effective score).',
      },
    ],
  },
  plan2027: {
    title: '🏆 Playbook Action Plan 2027 (Dari Set Target sampai Akhir Tahun)',
    color: '#D7AF7C',
    sections: [
      {
        heading: 'Fase 0 — Persiapan Sebelum Januari 2027 (Owner)',
        content:
          '1. Buka Pengaturan → Brand: pastikan semua brand aktif 2027 sudah rapi.\n2. Buka Pengaturan → Tim: pastikan semua anggota tim aktif, role tepat, dan terikat ke brand masing-masing.\n3. Buka Pengaturan → KPI Config: cek daftar KPI aktif per brand, pastikan Role Sumber benar, urutan rapi, dan Iklan Spend ditandai Lower is Better.\n4. Buka Pengaturan → Pertanyaan Sprint: sesuaikan pertanyaan Pagi/Sore per role jika dibutuhkan.\n5. Buka Pengaturan → Telegram: atur Bot, Chat ID, Topic Daily/Weekly, daftar PIC pengingat, dan Hari Aktif (default Sen–Sab, skip Minggu).',
      },
      {
        heading: 'Fase 1 — Set Target Tahunan 2027 & Custom % S1/S2 (Menu Target Tahunan)',
        content:
          '1. Buka menu Target Tahunan → pilih Brand & Tahun 2027 → masuk tab "Atur Target Tahunan & Cascade".\n2. Step 1 (Atur Porsi % per Bulan): ketik langsung % masing-masing bulan Jan–Des sesuai pola bisnis (misal Semester 1 lebih ringan & Semester 2 lebih besar beberapa kali lipat). Cek badge Semester 1 %, Semester 2 %, dan pastikan Total = 100% (atau klik Normalisasi ke 100%).\n3. Step 2 (Input Target Setahun): isi angka target 1 tahun tiap KPI (Total GMV harus sama dengan jumlah sub-omzet channel). Klik "Terapkan % ke Semua KPI SUM". Untuk KPI rata-rata (ROAS/Rating), target tiap bulan & minggu otomatis tetap sama.\n4. Centang "Otomatis generate Target Mingguan" → pilih "Seluruh 48 periode (Jan–Des 2027)" → klik Simpan.\n5. Hasilnya: 12 target bulanan & 48 target mingguan 2027 langsung terbentuk otomatis di seluruh sistem!',
      },
      {
        heading: 'Fase 2 — Penyesuaian Khusus Mingguan (Menu Target KPI)',
        content:
          'Jika ada minggu promo khusus (tanggal kembar, payday, Ramadhan, Harbolnas), buka menu Target KPI → pilih periode hingga +4 minggu ke depan → sesuaikan angka target minggu tersebut (format pemisah ribuan Rp otomatis) → Simpan.',
      },
      {
        heading: 'Fase 3 — Eksekusi & Kawal Mingguan (Sepanjang 48 Periode 2027)',
        content:
          '• Senin–Sabtu: tim disiplin Sprint Pagi (<09:25) & Sore (<18:00). Lupa kemarin? pakai dropdown Input Susulan H-1/H-2.\n• Rabu (Hari ke-4): BM cek kolom Pace di Monitor KPI (Live) → jika Behind Pace, lakukan taktik kejar hari itu juga.\n• Jumat Sore: BM buat Weekly Report → Load Otomatis → isi poin Bullet/Numbering + Usulan Tim (Action Items) → Submit.\n• Senin Pagi (WRM 30 Menit): Owner buka Portfolio → klik Presentasi (Slide 16:9, tekan F) → bahas KPI & Root Cause → klik "+ Tambah Keputusan Meeting" live di Slide 5 → klik Review Owner (Approved / Minta Revisi + Catatan) → opsional Download .pptx.',
      },
      {
        heading: 'Fase 4 — Evaluasi Bulanan & Catch-Up Tahunan (12 Kali di 2027)',
        content:
          '• Tgl 1–2 bulan berikutnya: BM buat Monthly Report → Auto-aggregate 4/4 Weekly Report → isi poin Bullet/Numbering (Keberhasilan, Kendala & Pelajaran, Insight Kompetitor, Rencana Strategis) + Usulan Action Bulanan → Submit.\n• Tgl 3–5 (MRM): Owner & BM buka Mode Presentasi MRM (5 Slide 16:9) → tambah Keputusan Meeting live di Slide 5 → Review Owner → Download .pptx untuk arsip.\n• Cek Dashboard YTD (Menu Target Tahunan): bandingkan Realisasi YTD vs Target YTD dan lihat Proyeksi Akhir Tahun (Run-Rate). Jika YTD minus, buka tab Atur Target → klik Rincian 12 Bln → distribusikan defisit ke bulan-bulan tersisa → Simpan + Cascade mode "Bulan berjalan s/d Des 2027" (aman tidak menimpa bulan lalu).',
      },
    ],
  },
  reporting: {
    title: '📊 Playbook WRM, MRM, Slide PPT & Action Tracker',
    color: '#38BDF8',
    sections: [
      {
        heading: 'Hierarki Data (Satu Sumber Kebenaran)',
        content:
          'Target Tahunan (48 periode)\n  ↓\nDaily Sprint Sore (angka harian)\n  → Monitor KPI Live (pace & early warning)\n  → Weekly Report Submit (FREEZE + Slide WRM 5 halaman + .pptx)\n  → Monthly Report Auto-Aggregate (Scorecard bulanan + Slide MRM 5 halaman + .pptx)\n  → Dashboard YTD & Proyeksi Akhir Tahun\n  → Action Tracker (semua komitmen WRM & MRM lintas brand)',
      },
      {
        heading: 'Alur 2 Tahap Action Plan (Usulan Tim vs Keputusan Meeting)',
        content:
          '• Tahap 1 — Sebelum Rapat (Usulan Tim): BM wajib mengisi dulu usulan action mereka di form WRM/MRM agar datang ke rapat membawa solusi.\n• Tahap 2 — Saat Rapat (Keputusan Meeting): Di dalam Mode Presentasi Slide 5, Owner & BM bisa klik "+ Tambah Keputusan Meeting" secara LIVE (isi Aksi, PIC, Deadline) dan langsung ubah status 1-klik.\n• Semua item otomatis muncul di menu Action Tracker dengan label WRM/MRM serta badge Usulan Tim vs Keputusan Meeting, plus tercetak di file .pptx.',
      },
      {
        heading: 'Tips Input Poin agar Slide PPT Rapi',
        content:
          '• Gunakan editor Bullet / Angka pada setiap kotak narasi (tekan Enter untuk poin baru).\n• Tulis 1 poin = 1 gagasan singkat (fakta + angka/penyebab), bukan paragraf panjang.\n• Di Mode Presentasi Slide 16:9: gunakan panah ← / → untuk pindah slide, tekan F untuk Fullscreen, dan klik "Download .pptx" jika ingin file PowerPoint asli.',
      },
      {
        heading: 'Checklist Kualitas WRM & MRM',
        content:
          '☐ WRM: Load otomatis dijalankan & angka cocok Monitor sebelum freeze\n☐ WRM: Action minggu lalu sudah di-update statusnya di Action Tracker\n☐ WRM: Jika ada KPI < 70% → Root Cause + minimal 1 Action Item (judul + PIC)\n☐ WRM: Disubmit (bukan draft) sebelum rapat Senin\n☐ MRM: Minimal 4/4 Weekly Report bulan tersebut berstatus submitted/reviewed\n☐ MRM: Narasi Bullet/Numbering rapi + Keputusan MRM masuk Action Tracker\n☐ Owner klik Review (+ Catatan Arahan atau Minta Revisi)',
      },
    ],
  },
  brand_manager: {
    title: '🎯 Panduan Brand Manager — Operasional & Presentasi',
    color: '#F59E0B',
    sections: [
      {
        heading: 'Rutinitas Harian (15 Menit)',
        content:
          '1. Sprint Pagi (<09:25): top 3 prioritas brand & hambatan.\n2. Siang: buka menu Action Tracker → pastikan komitmen tim jalan & bantu buka hambatan.\n3. Sprint Sore (<18:00): isi Daily KPI Log (Omzet Shopee/TikTok/Lainnya, ROAS, Campaign Aktif — format Rp otomatis). Jika lupa kemarin, pakai dropdown Susulan H-1/H-2.\n4. Rabu / Hari ke-4: buka Monitor KPI (Live) → cek kolom Pace. Jika Behind Pace, jalankan aksi koreksi hari itu juga.',
      },
      {
        heading: 'Menyiapkan WRM (Jumat Sore)',
        content:
          '1. Buka Weekly Report → pilih Brand & periode → klik Load Data Otomatis.\n2. Cek kecocokan angka dengan Monitor KPI.\n3. Step 4 (Action Items): isi Usulan Tim (maks. 3 aksi konkret dengan PIC + deadline).\n4. Step 5 (Narasi): isi poin singkat pakai Bullet/Angka (Highlights, Lowlights, Root Cause, Action Plan, Eskalasi).\n5. Klik Submit → Monitor KPI otomatis Frozen.\n6. Cek preview presentasi lewat tombol "Presentasi" sebelum rapat Senin. Jika Owner klik "Minta Revisi", baca banner Catatan Revisi di atas form, perbaiki, lalu Update.',
      },
      {
        heading: 'Menyiapkan MRM (Tanggal 1–2 Awal Bulan)',
        content:
          '1. Pastikan 4 dari 4 Weekly Report bulan lalu sudah berstatus submitted/reviewed.\n2. Buka Monthly Report → pilih Brand & Bulan → klik Auto-aggregate dari Weekly Reports.\n3. Isi Step 3 (Keberhasilan, Kendala & Pelajaran Bulan Ini, Insight Kompetitor, Rencana Strategis) dalam format poin Bullet/Angka.\n4. Isi Step 4 (Usulan Action Plan Bulanan) → Submit → siap dipresentasikan di Mode Slide 16:9.',
      },
    ],
  },
  owner: {
    title: '👑 Panduan Owner — Kendali Portfolio, Rapat & Target Tahunan',
    color: '#D7AF7C',
    sections: [
      {
        heading: 'Harian (2 Menit)',
        content:
          '• Buka Dashboard → cek Status Board Tim per brand (siapa sudah/belum Sprint Pagi & Sore).\n• Pantau notifikasi Telegram harian untuk eskalasi cepat.',
      },
      {
        heading: 'Rapat WRM Senin (30 Menit per Brand)',
        content:
          '1. Buka Portfolio (otomatis urut worst-first: brand paling merah di atas) → klik Detail untuk langsung masuk Monitor KPI brand tersebut.\n2. Buka Weekly Report → klik tombol "Presentasi" → tekan F (Fullscreen).\n3. Slide 1–2 (10 mnt): baca Overall Score, GMV, dan 2 KPI paling merah.\n4. Slide 3–4 (10 mnt): bedah Highlights/Lowlights, Root Cause, dan Eskalasi.\n5. Slide 5 (8 mnt): cek Usulan Tim, lalu klik "+ Tambah Keputusan Meeting" untuk memasukkan arahan tambahan Owner secara live (PIC + Deadline) & update status action.\n6. Closing (2 mnt): klik "Review Owner" di toolbar atas → pilih Approved (+ Catatan Arahan) atau Minta Revisi BM. Klik "Download .pptx" jika perlu arsip/share.',
      },
      {
        heading: 'Evaluasi Bulanan & Kawal Target 2027 (Tgl 3–5)',
        content:
          '1. Review MRM di Mode Presentasi (5 Slide) → tambah Keputusan MRM live → klik Review Owner.\n2. Buka menu Target Tahunan → Dashboard YTD & Proyeksi: cek Realisasi YTD vs Target YTD, Surplus/Defisit, dan Proyeksi Akhir Tahun (Run-Rate).\n3. Jika ada defisit YTD, masuk tab Atur Target Tahunan → buka Rincian 12 Bln → sesuaikan bulan tersisa → Simpan & Cascade (mode Bulan berjalan s/d Des).\n4. Cek menu Action Tracker lintas brand untuk memastikan tidak ada komitmen OVERDUE yang terbengkalai.',
      },
    ],
  },
  creative: {
    title: '🎨 Panduan Creative',
    color: '#A855F7',
    sections: [
      {
        heading: 'Daily Sprint (Wajib Harian)',
        content:
          '• Pagi (<09:25): rencana konten hari ini, platform, deadline, dan hambatan.\n• Sore (<18:00): update status konten (selesai / in_progress / pending / cancel), win hari ini, dan blocking issue (brief, revisi, asset).\n• Lupa isi kemarin? Pilih dropdown tanggal Kemarin (H-1) / H-2 di halaman Daily Sprint.',
      },
      {
        heading: 'Laporan Harian (Opsional) & Kaitan ke WRM',
        content:
          'Gunakan Laporan Harian hanya untuk menyimpan brief campaign besar atau bedah performa konten penting. Output & hambatan Creative akan masuk ke Highlights/Lowlights dan Action Items WRM bersama BM.',
      },
    ],
  },
  public_relation: {
    title: '📢 Panduan Public Relation',
    color: '#EC4899',
    sections: [
      {
        heading: 'Daily Sprint & Daily Log PR (Wajib Harian)',
        content:
          '• Pagi (<09:25): daftar campaign & affiliator yang di-follow up hari ini.\n• Sore (<18:00): isi Daily KPI Log (Affiliator Aktif Posting, Affiliator Baru Direkrut, Follow-up Dilakukan).\n• Angka ini otomatis masuk ke Monitor KPI & WRM (SUM untuk Affiliator Baru, AVG untuk Affiliator Aktif).',
      },
      {
        heading: 'Tindak Lanjut WRM',
        content:
          'Jika target Affiliator Baru atau Aktif tertinggal di tengah minggu (Pace merah), siapkan daftar rekrutmen/follow-up sebagai Action Item dan selesaikan sebelum deadline di Action Tracker.',
      },
    ],
  },
  admin_marketplace: {
    title: '🛒 Panduan Admin Marketplace',
    color: '#3B82F6',
    sections: [
      {
        heading: 'Daily Sprint & Daily Log (Wajib Harian)',
        content:
          '• Pagi (<09:25): target order, status iklan aktif, promo/voucher, dan alert stok kritis.\n• Sore (<18:00): isi Daily KPI Log (Total Order, Order Selesai/Cancel, Iklan Spend, Revenue Iklan, ROAS Harian, SKU Terjual).\n• Lupa input kemarin? Pakai opsi Input Susulan H-1/H-2 supaya data mingguan tidak bolong.',
      },
      {
        heading: 'Pace & Kontrol Spend (Lower is Better)',
        content:
          'Iklan Spend bersifat lower-is-better: jika melebihi budget, skornya langsung merah walaupun omzet tinggi. Pantau Monitor KPI tengah minggu bersama BM agar ROAS tetap sehat dan tidak burn budget.',
      },
    ],
  },
  rnd: {
    title: '🔬 Panduan R&D',
    color: '#10B981',
    sections: [
      {
        heading: 'Daily Sprint & Dokumentasi Riset',
        content:
          '• Pagi & Sore: update status pipeline produk, % progress, temuan testing, next step, dan kebutuhan eskalasi resource.\n• Gunakan menu Laporan Harian (kategori R&D) untuk menyimpan catatan detail uji bahan, evaluasi konveksi/vendor, atau spesifikasi produk agar rapi saat review MRM.',
      },
    ],
  },
};

export default function GuidePage() {
  const [user, setUser] = useState<{ role: string } | null>(null);
  const [activeTab, setActiveTab] = useState('all');

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => {
      setUser(d.user);
      if (d.user?.role && GUIDES[d.user.role]) setActiveTab(d.user.role);
    });
  }, []);

  const tabs = [
    { key: 'all', label: 'Umum', color: 'var(--gold)' },
    { key: 'plan2027', label: '🏆 Action Plan 2027', color: 'var(--gold)' },
    { key: 'reporting', label: 'WRM / MRM & PPT', color: 'var(--blue)' },
    { key: 'owner', label: 'Owner', color: 'var(--gold)' },
    { key: 'brand_manager', label: 'Brand Manager', color: 'var(--amber)' },
    { key: 'admin_marketplace', label: 'Marketplace', color: 'var(--blue)' },
    { key: 'public_relation', label: 'PR', color: 'var(--pink)' },
    { key: 'creative', label: 'Creative', color: 'var(--purple)' },
    { key: 'rnd', label: 'R&D', color: 'var(--green)' },
  ];

  const guide = GUIDES[activeTab] || GUIDES['all'];

  return (
    <div style={{ maxWidth: 880 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>Panduan BrandOps</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
          SOP lengkap dari Set Target Tahunan 2027 hingga Presentasi WRM/MRM · Role: {user?.role ? (ROLE_LABELS[user.role] || user.role) : '—'}
        </p>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 24 }}>
        {tabs.map(tab => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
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
              <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, color: 'var(--text-primary)' }}>{section.heading}</h3>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{section.content}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ borderColor: 'var(--gold-dim)' }}>
        <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.8px' }}>
          Ritme Lengkap Action Plan 2027
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 10 }}>
          {[
            { time: 'Awal Thn', label: 'Target Tahunan', sub: 'Custom % S1/S2', color: 'var(--gold)' },
            { time: 'Pagi', label: 'Sprint Pagi', sub: '< 09:25 WIB', color: 'var(--amber)' },
            { time: 'Sore', label: 'Sprint Sore', sub: 'Daily Log / H-2', color: 'var(--blue)' },
            { time: 'Rabu', label: 'Cek Pace', sub: 'Monitor KPI Live', color: 'var(--red)' },
            { time: 'Jumat', label: 'Submit WRM', sub: 'Freeze + Usulan', color: 'var(--green)' },
            { time: 'Senin', label: 'Rapat WRM', sub: 'Slide PPT + Action', color: 'var(--gold)' },
            { time: 'Awal Bln', label: 'MRM & YTD', sub: 'Slide + Run-Rate', color: 'var(--purple)' },
          ].map((item) => (
            <div key={item.label} style={{ padding: 12, background: 'var(--bg-surface)', borderRadius: 10, border: '1px solid var(--border)', textAlign: 'center' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: item.color, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{item.time}</div>
              <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>{item.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{item.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

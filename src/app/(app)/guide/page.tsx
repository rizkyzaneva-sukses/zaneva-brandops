'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Lightbulb,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import SearchableSelect, { type SearchableOption } from '@/components/ui/SearchableSelect';
import { ROLE_LABELS, cn } from '@/lib/utils';
import {
  GUIDE_CONTENT,
  QNA_CATEGORIES,
  QNA_ITEMS,
  type GuideSection,
  type QnaCategory,
} from './guideData';

const QNA_CATEGORY_OPTIONS: SearchableOption[] = QNA_CATEGORIES.map((c) => ({
  value: c,
  label: c === 'ALL' ? 'Semua Topik Q&A' : c,
}));

function getQnaCategoryBadgeClass(category: QnaCategory): string {
  switch (category) {
    case 'Peran & WRM':
      return 'bg-[#F7F0E5] text-[#7A5223] border-[#7A5223]/30 dark:bg-[#2A2216] dark:text-[#D7AF7C] dark:border-[#D7AF7C]/40';
    case 'Presentasi & AI':
      return 'bg-sky-50 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    case 'KPI & Target':
      return 'bg-emerald-50 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'Notifikasi & Arsip':
      return 'bg-purple-50 text-purple-900 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800';
  }
}

export default function GuidePage() {
  const [user, setUser] = useState<{ role: string } | null>(null);
  const [activeTab, setActiveTab] = useState<string>('all');

  // Interactive checklist state
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});

  // Interactive Q&A state
  const [qnaSearch, setQnaSearch] = useState<string>('');
  const [qnaCategory, setQnaCategory] = useState<'ALL' | QnaCategory>('ALL');
  const [openQnaIds, setOpenQnaIds] = useState<Record<string, boolean>>({
    'staff-masih-lapor': true,
    'urutan-h1-bm': true,
  });

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => {
        setUser(d.user);
        if (d.user?.role && GUIDE_CONTENT[d.user.role]) {
          setActiveTab(d.user.role);
        }
      })
      .catch(() => {});
  }, []);

  const tabs = [
    { key: 'all', label: 'Umum & Alur Staf' },
    { key: 'qna', label: `❓ Q&A (${QNA_ITEMS.length})` },
    { key: 'plan2027', label: '🏆 Action Plan 2027' },
    { key: 'reporting', label: 'Presentasi, WRM & AI' },
    { key: 'owner', label: 'Owner' },
    { key: 'brand_manager', label: 'Brand Manager' },
    { key: 'admin_marketplace', label: 'Marketplace' },
    { key: 'public_relation', label: 'PR' },
    { key: 'creative', label: 'Creative' },
    { key: 'rnd', label: 'R&D' },
  ];

  const filteredQna = useMemo(() => {
    const q = qnaSearch.trim().toLowerCase();
    return QNA_ITEMS.filter((item) => {
      if (qnaCategory !== 'ALL' && item.category !== qnaCategory) return false;
      if (!q) return true;
      const hay = [item.question, item.shortAnswer, ...item.paragraphs, item.tip || '', item.category]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [qnaSearch, qnaCategory]);

  function toggleChecklist(key: string) {
    setCheckedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleQnaItem(id: string) {
    setOpenQnaIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function setAllQnaOpen(open: boolean) {
    const next: Record<string, boolean> = {};
    filteredQna.forEach((item) => {
      next[item.id] = open;
    });
    setOpenQnaIds(next);
  }

  const guide = GUIDE_CONTENT[activeTab] || GUIDE_CONTENT.all;

  return (
    <div className="max-w-4xl space-y-5 pb-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold text-neutral-900 dark:text-neutral-100">
            Panduan BrandOps (v4)
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            SOP rapi &amp; ringkas (nyaman dibaca di HP) · Role:{' '}
            <strong className="text-neutral-900 dark:text-neutral-200">
              {user?.role ? ROLE_LABELS[user.role] || user.role : '—'}
            </strong>
          </p>
        </div>

        {activeTab !== 'qna' && (
          <button
            type="button"
            onClick={() => setActiveTab('qna')}
            className="btn btn-secondary btn-sm self-start sm:self-auto"
          >
            <HelpCircle className="w-4 h-4 text-[#7A5223] dark:text-[#D7AF7C]" />
            Buka Q&amp;A ({QNA_ITEMS.length} Tanya Jawab)
          </button>
        )}
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'px-3.5 py-2 rounded-xl text-xs sm:text-[13px] border transition-colors cursor-pointer min-h-[38px]',
                active
                  ? 'bg-[#D7AF7C] text-[#0B0B0B] border-[#D7AF7C] font-bold shadow-sm'
                  : 'bg-white dark:bg-[#121212] text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-white/5 font-medium'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Q&A INTERACTIVE TAB */}
      {activeTab === 'qna' ? (
        <div className="card !p-4 sm:!p-6 space-y-5 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-display font-bold text-[#7A5223] dark:text-[#D7AF7C]">
                ❓ Tanya Jawab Praktis (Q&amp;A) BrandOps
              </h2>
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                Kumpulan jawaban langsung untuk pertanyaan paling sering muncul dari Owner &amp; tim.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAllQnaOpen(true)}
                className="btn btn-secondary btn-sm text-xs"
              >
                Buka Semua
              </button>
              <button
                type="button"
                onClick={() => setAllQnaOpen(false)}
                className="btn btn-ghost btn-sm text-xs"
              >
                Tutup Semua
              </button>
            </div>
          </div>

          {/* Search & Topic Filter */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-7 relative">
              <Search className="w-4 h-4 text-neutral-500 dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={qnaSearch}
                onChange={(e) => setQnaSearch(e.target.value)}
                placeholder="Cari pertanyaan (misal: staf, notulensi, AI, ACOS, arsip)..."
                aria-label="Cari pertanyaan Q&A"
                className="input !pl-9 !pr-9 bg-white dark:bg-[#141414]"
              />
              {qnaSearch && (
                <button
                  type="button"
                  onClick={() => setQnaSearch('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="md:col-span-5">
              <SearchableSelect
                options={QNA_CATEGORY_OPTIONS}
                value={qnaCategory}
                onChange={(v) => setQnaCategory((v || 'ALL') as 'ALL' | QnaCategory)}
                placeholder="Semua Topik Q&A"
                searchPlaceholder="Cari topik..."
              />
            </div>
          </div>

          {/* Quick Category Pills */}
          <div className="flex flex-wrap gap-1.5">
            {QNA_CATEGORIES.map((cat) => {
              const active = qnaCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setQnaCategory(cat)}
                  className={cn(
                    'px-3 py-1 rounded-full text-xs border transition-colors cursor-pointer',
                    active
                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-[#D7AF7C] dark:text-[#0B0B0B] dark:border-[#D7AF7C] font-semibold'
                      : 'bg-neutral-100 text-neutral-700 border-neutral-200 hover:bg-neutral-200 dark:bg-[#161616] dark:text-neutral-300 dark:border-neutral-800 dark:hover:bg-white/10'
                  )}
                >
                  {cat === 'ALL' ? `Semua (${QNA_ITEMS.length})` : cat}
                </button>
              );
            })}
          </div>

          {/* Q&A Accordion List */}
          {filteredQna.length === 0 ? (
            <div className="rounded-xl p-8 text-center border border-dashed border-neutral-300 dark:border-neutral-700 text-sm text-neutral-500 dark:text-neutral-400">
              Tidak ada pertanyaan yang cocok dengan kata kunci &quot;{qnaSearch}&quot;.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQna.map((item) => {
                const isOpen = Boolean(openQnaIds[item.id]);
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'rounded-xl border transition-colors overflow-hidden',
                      isOpen
                        ? 'bg-neutral-50/90 dark:bg-[#141414] border-[#7A5223]/35 dark:border-[#D7AF7C]/45'
                        : 'bg-white dark:bg-[#111111] border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleQnaItem(item.id)}
                      aria-expanded={isOpen}
                      className="w-full text-left p-4 flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <div className="space-y-2 min-w-0">
                        <span
                          className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border',
                            getQnaCategoryBadgeClass(item.category)
                          )}
                        >
                          {item.category}
                        </span>
                        <div className="text-sm sm:text-[15px] font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                          {item.question}
                        </div>
                        {!isOpen && (
                          <p className="text-xs sm:text-[13px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {item.shortAnswer}
                          </p>
                        )}
                      </div>
                      <span className="p-1.5 rounded-lg bg-neutral-100 dark:bg-white/5 text-neutral-600 dark:text-neutral-300 shrink-0 mt-0.5">
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="px-4 pb-4 pt-3 border-t border-neutral-200/80 dark:border-neutral-800 space-y-2.5">
                        <div className="rounded-lg px-3 py-2 bg-white dark:bg-[#0D0D0D] border border-neutral-200 dark:border-neutral-800 text-[13px] font-semibold text-[#7A5223] dark:text-[#E6C495] leading-relaxed">
                          Inti Jawaban: {item.shortAnswer}
                        </div>

                        {item.paragraphs.map((p, idx) => (
                          <p
                            key={idx}
                            className="text-[13.5px] leading-relaxed text-neutral-700 dark:text-neutral-300"
                          >
                            {p}
                          </p>
                        ))}

                        {item.tip && (
                          <div className="rounded-lg px-3 py-2.5 bg-[#F7F0E5] dark:bg-[#2A2216] border border-[#7A5223]/25 dark:border-[#D7AF7C]/35 flex items-start gap-2 text-xs sm:text-[13px] text-[#5C3D18] dark:text-[#F0D2A6] leading-relaxed">
                            <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              <strong>Tips:</strong> {item.tip}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* STRUCTURED ROLE / TOPIC GUIDE */
        <div className="card !p-4 sm:!p-6 space-y-7 bg-white dark:bg-[#0D0D0D] border-neutral-200 dark:border-neutral-800">
          <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4">
            <h2
              className="text-lg sm:text-xl font-display font-bold leading-snug"
              style={{ color: guide.accentVar }}
            >
              {guide.title}
            </h2>
            <p className="text-xs sm:text-[13.5px] text-neutral-600 dark:text-neutral-400 mt-1.5 leading-relaxed">
              {guide.subtitle}
            </p>
          </div>

          <div className="space-y-8">
            {guide.sections.map((section, sIdx) => (
              <GuideSectionBlock
                key={section.heading}
                section={section}
                sectionKey={`${activeTab}_${sIdx}`}
                checkedMap={checkedMap}
                onToggleChecklist={toggleChecklist}
              />
            ))}
          </div>
        </div>
      )}

      {/* Bottom Operational Rhythm Strip */}
      <div className="card !p-4 sm:!p-5 border-[#7A5223]/30 dark:border-[#D7AF7C]/35 bg-white dark:bg-[#0D0D0D]">
        <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[#7A5223] dark:text-[#D7AF7C] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Ritme Lengkap Fase 1 &amp; Action Plan 2027 (WIB)
          </h3>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Cek tab Q&amp;A bila ada istilah yang masih membingungkan
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { time: 'Awal Thn', label: 'Target 2027', sub: 'Custom % & Arsip 2026', accent: 'text-[#7A5223] dark:text-[#D7AF7C]' },
            { time: '09:30 WIB', label: 'Sprint Pagi', sub: 'Colek yg belum isi', accent: 'text-amber-700 dark:text-amber-400' },
            { time: '18:00 WIB', label: 'Sprint Sore', sub: 'Daily Log / Susulan H-2', accent: 'text-sky-700 dark:text-sky-400' },
            { time: 'Kamis 13:00', label: 'Alarm Pace', sub: 'PDF < 66,7% (4/6)', accent: 'text-red-700 dark:text-red-400' },
            { time: 'H-1 15:00', label: 'WRM Staf', sub: '#Analisis & Usulan', accent: 'text-pink-700 dark:text-pink-400' },
            { time: 'Hari WRM', label: 'Presentasi', sub: 'Slide + Notulensi + AI', accent: 'text-emerald-700 dark:text-emerald-400' },
            { time: 'Senin 08:00', label: 'CEO Weekly', sub: 'PDF 4 Brand + TV Mode', accent: 'text-[#7A5223] dark:text-[#D7AF7C]' },
            { time: 'Awal Bln', label: '3-Layer & MRM', sub: 'Rekap, OKR & YTD', accent: 'text-purple-700 dark:text-purple-400' },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 text-center"
            >
              <div className={cn('text-[11px] font-mono font-bold uppercase tracking-wide', item.accent)}>
                {item.time}
              </div>
              <div className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                {item.label}
              </div>
              <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5 leading-snug">
                {item.sub}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GuideSectionBlock({
  section,
  sectionKey,
  checkedMap,
  onToggleChecklist,
}: {
  section: GuideSection;
  sectionKey: string;
  checkedMap: Record<string, boolean>;
  onToggleChecklist: (key: string) => void;
}) {
  return (
    <section className="space-y-4">
      <div className="space-y-2">
        <h3 className="text-[15px] sm:text-base font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
          {section.heading}
        </h3>
        {section.intro && section.intro.length > 0 && (
          <div className="space-y-1.5">
            {section.intro.map((line, i) => (
              <p key={i} className="text-[13.5px] leading-relaxed text-neutral-600 dark:text-neutral-400">
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      {section.kind === 'steps' && (
        <div className="space-y-3">
          {section.items.map((item, idx) => (
            <div
              key={idx}
              className="p-3.5 sm:p-4 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 flex items-start gap-3"
            >
              <span className="w-7 h-7 rounded-lg bg-[#D7AF7C] text-[#0B0B0B] font-mono text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-2">
                {(item.title || item.badge) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {item.title && (
                      <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                        {item.title}
                      </div>
                    )}
                    {item.badge && (
                      <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold bg-white dark:bg-white/10 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-white/15">
                        {item.badge}
                      </span>
                    )}
                  </div>
                )}
                <div className="space-y-2">
                  {item.paragraphs.map((p, pIdx) => (
                    <p
                      key={pIdx}
                      className="text-[13.5px] leading-relaxed text-neutral-700 dark:text-neutral-300"
                    >
                      {p}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {section.kind === 'cards' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {section.items.map((item, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 border-l-4 border-l-[#D7AF7C] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {item.title && (
                  <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                    {item.title}
                  </div>
                )}
                {item.badge && (
                  <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/25 dark:bg-[#2A2216] dark:text-[#E6C495] dark:border-[#D7AF7C]/35">
                    {item.badge}
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {item.paragraphs.map((p, pIdx) => (
                  <p
                    key={pIdx}
                    className="text-[13.5px] leading-relaxed text-neutral-700 dark:text-neutral-300"
                  >
                    {p}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {section.kind === 'bullets' && (
        <div className="space-y-3">
          {section.items.map((item, idx) => (
            <div
              key={idx}
              className="p-3.5 sm:p-4 rounded-xl bg-neutral-50 dark:bg-[#141414] border border-neutral-200 dark:border-neutral-800 space-y-2"
            >
              {item.title && (
                <div className="flex items-start gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#D7AF7C] shrink-0 mt-1.5" />
                  <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                    {item.title}
                  </div>
                </div>
              )}
              <div className="space-y-2 pl-4">
                {item.paragraphs.map((p, pIdx) => (
                  <p
                    key={pIdx}
                    className="text-[13.5px] leading-relaxed text-neutral-700 dark:text-neutral-300"
                  >
                    {p}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {section.kind === 'checklist' && section.checklist && (
        <div className="space-y-2">
          {section.checklist.map((text, idx) => {
            const key = `${sectionKey}_${idx}`;
            const checked = Boolean(checkedMap[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onToggleChecklist(key)}
                className={cn(
                  'w-full text-left p-3.5 rounded-xl border flex items-start gap-3 transition-colors cursor-pointer',
                  checked
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800'
                    : 'bg-neutral-50 dark:bg-[#141414] border-neutral-200 dark:border-neutral-800 hover:border-[#7A5223]/40 dark:hover:border-[#D7AF7C]/40'
                )}
              >
                <span
                  className={cn(
                    'w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5',
                    checked
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white dark:bg-[#0D0D0D] border-neutral-300 dark:border-neutral-700'
                  )}
                >
                  {checked && <Check className="w-3.5 h-3.5" />}
                </span>
                <span
                  className={cn(
                    'text-[13.5px] leading-relaxed',
                    checked
                      ? 'line-through text-neutral-500 dark:text-neutral-400'
                      : 'text-neutral-800 dark:text-neutral-200'
                  )}
                >
                  {text}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

import {
  normalizeActionItems,
  normalizeDivisionContributions,
  normalizeRootCauseItems,
} from '@/lib/utils';

export interface AiKpiNote {
  note: string;
  insight: string;
  blind_spot?: string;
}

export interface AiSuggestedAction {
  id: string;
  title: string;
  kpi_name: string;
  owner_role: string;
  owner_hint?: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
}

export interface AiAnalysisResult {
  executive_summary: string;
  kpi_notes: Record<string, AiKpiNote>;
  blind_spots: string[];
  suggested_actions: AiSuggestedAction[];
  model: string;
  generated_at: string;
}

export interface AiCopilotConfigPublic {
  enabled: boolean;
  provider: string;
  base_url: string;
  model: string;
  knowledge_base: string;
  has_api_key: boolean;
  api_key_source: 'db' | 'env' | 'none';
  api_key_preview: string;
  updated_by: string | null;
  updated_at: string;
}

export interface DeckContextResponse {
  trends: Record<string, { label: string; value: number }[]>;
  daily_activity_summary: {
    kpi_name: string;
    total: number;
    prev_total: number | null;
    role: string | null;
  }[];
  ai_configured: boolean;
  ai_enabled: boolean;
  ai_model: string;
}

export interface HumanFirstGateResult {
  allowed: boolean;
  hasAnalysis: boolean;
  hasTeamProposal: boolean;
  missingReasons: string[];
}

export interface ModelSelectOption {
  value: string;
  label: string;
  subtitle: string;
  badge: string;
}

export const OPENROUTER_MODEL_OPTIONS: ModelSelectOption[] = [
  {
    value: 'google/gemini-2.5-flash',
    label: 'Google Gemini 2.5 Flash (Recommended)',
    subtitle: 'Sangat cepat & paling hemat (~Rp 5–15 / analisa WRM)',
    badge: 'Hemat',
  },
  {
    value: 'google/gemini-2.0-flash-001',
    label: 'Google Gemini 2.0 Flash',
    subtitle: 'Ekonomis, stabil untuk JSON Scorecard Bahasa Indonesia',
    badge: 'Murah',
  },
  {
    value: 'deepseek/deepseek-chat-v3-0324',
    label: 'DeepSeek V3',
    subtitle: 'Analisa angka & blind spot tajam dengan biaya rendah',
    badge: 'Tajam',
  },
  {
    value: 'qwen/qwen-2.5-72b-instruct',
    label: 'Qwen 2.5 72B Instruct',
    subtitle: 'Kualitas reasoning bisnis kuat & ringan biaya',
    badge: 'Balanced',
  },
  {
    value: 'openai/gpt-4o-mini',
    label: 'OpenAI GPT-4o Mini',
    subtitle: 'Cepat, konsisten format terstruktur',
    badge: 'OpenAI',
  },
  {
    value: 'anthropic/claude-3.5-haiku',
    label: 'Anthropic Claude 3.5 Haiku',
    subtitle: 'Gaya bahasa eksekutif rapi & lugas',
    badge: 'Rapi',
  },
];

export const DEFAULT_ZANEVA_KNOWLEDGE_BASE = `ATURAN BISNIS & PLAYBOOK ZANEVA HOLDING:
1. Struktur 3-Layer KPI:
   - KPI_UTAMA: Total GMV, Omzet Shopee, Omzet TikTok, Omzet Lainnya FIX, Total Order, ROAS Iklan Marketplace, ACOS Iklan, Jangkauan Instagram, Total Konten Publish (auto-sum upload harian), Affiliator Baru/Aktif.
   - INFO_ONLY: Spend Iklan Marketplace hanyalah angka referensi biaya — JANGAN pernah menyebut kenaikan Spend sebagai "error" atau "buruk" jika ROAS >= target dan ACOS <= target.
   - DAILY_ACTIVITY: Editing Feeds/Video/Story dan rincian Upload harian per platform.
2. Evaluasi Efisiensi & Zona Diagnosa:
   - ACOS Iklan bersifat LOWER_IS_BETTER (target sehat umumnya <= 12%). Jika ACOS melebihi target sementara GMV tercapai -> rem adset/keyword boncos & geser budget ke campaign exact hero SKU.
   - Jika Omzet TikTok atau Shopee turun di bawah 70% padahal ROAS sehat -> cek Daily Activity (volume upload video/live & follow-up affiliator).
3. Prinsip Co-Pilot (Second Opinion):
   - Tim sudah mengisi Root Cause (#Analisis / #Dugaan) & Usulan Action Plan lebih dulu. Tugas AI adalah: (a) merangkum catatan fakta singkat per KPI, (b) mengungkap blind spot dari korelasi Scorecard vs Tren 4 periode vs Daily Activity, dan (c) menyarankan action tambahan konkret ber-PIC role yang belum terpikirkan tim.
   - Gunakan Bahasa Indonesia eksekutif yang ringkas, lugas, dan berbasis angka nyata (tanpa basa-basi).`;

export function checkHumanFirstGate(
  mode: 'weekly' | 'monthly',
  report: {
    root_cause?: string | null;
    root_cause_items?: unknown;
    division_contributions?: unknown;
    keberhasilan?: string | null;
    kegagalan?: string | null;
    rencana_strategis?: string | null;
    action_items?: unknown;
  }
): HumanFirstGateResult {
  const actions = normalizeActionItems(report.action_items).filter((a) => a.title.trim().length > 0);
  const hasTeamProposal = actions.length > 0;

  let hasAnalysis = false;
  if (mode === 'weekly') {
    const rcItems = normalizeRootCauseItems(report.root_cause_items).filter((rc) => rc.text.trim().length > 0);
    const contribs = normalizeDivisionContributions(report.division_contributions).filter((c) =>
      c.root_causes.some((rc) => rc.text.trim().length > 0)
    );
    const rawRc = String(report.root_cause || '').trim();
    hasAnalysis = rcItems.length > 0 || contribs.length > 0 || rawRc.length > 0;
  } else {
    hasAnalysis = Boolean(
      String(report.keberhasilan || '').trim() ||
        String(report.kegagalan || '').trim() ||
        String(report.rencana_strategis || '').trim()
    );
  }

  const missingReasons: string[] = [];
  if (!hasAnalysis) {
    missingReasons.push(
      mode === 'weekly'
        ? 'Tim/BM wajib mengisi minimal 1 Root Cause (#Analisis / #Dugaan) terlebih dahulu.'
        : 'BM wajib mengisi Analisis Bulanan (Keberhasilan / Kendala / Rencana Strategis) terlebih dahulu.'
    );
  }
  if (!hasTeamProposal) {
    missingReasons.push('Tim/BM wajib mengisi minimal 1 Usulan Action Plan terlebih dahulu sebelum membuka AI Co-Pilot.');
  }

  return {
    allowed: hasAnalysis && hasTeamProposal,
    hasAnalysis,
    hasTeamProposal,
    missingReasons,
  };
}

export function normalizeAiAnalysis(raw: unknown): AiAnalysisResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const executive_summary = String(obj.executive_summary || '').trim();

  const kpiNotesRaw = obj.kpi_notes && typeof obj.kpi_notes === 'object' ? (obj.kpi_notes as Record<string, unknown>) : {};
  const kpi_notes: Record<string, AiKpiNote> = {};
  for (const [k, val] of Object.entries(kpiNotesRaw)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    const note = String(item.note || '').trim();
    const insight = String(item.insight || '').trim();
    const blind_spot = String(item.blind_spot || '').trim();
    if (note || insight || blind_spot) {
      kpi_notes[k] = { note, insight, ...(blind_spot ? { blind_spot } : {}) };
    }
  }

  const blind_spots = Array.isArray(obj.blind_spots)
    ? obj.blind_spots.map((x) => String(x || '').trim()).filter(Boolean)
    : [];

  const suggested_actions: AiSuggestedAction[] = Array.isArray(obj.suggested_actions)
    ? obj.suggested_actions
        .map((rawAct, idx): AiSuggestedAction | null => {
          if (!rawAct || typeof rawAct !== 'object') return null;
          const a = rawAct as Record<string, unknown>;
          const title = String(a.title || '').trim();
          if (!title) return null;
          const p = String(a.priority || 'medium').toLowerCase();
          const priority: 'high' | 'medium' | 'low' = p === 'high' ? 'high' : p === 'low' ? 'low' : 'medium';
          return {
            id: String(a.id || `ai_act_${idx + 1}`),
            title,
            kpi_name: String(a.kpi_name || '').trim(),
            owner_role: String(a.owner_role || 'brand_manager').trim(),
            owner_hint: String(a.owner_hint || '').trim(),
            reason: String(a.reason || '').trim(),
            priority,
          };
        })
        .filter((x): x is AiSuggestedAction => x !== null)
    : [];

  if (!executive_summary && Object.keys(kpi_notes).length === 0 && suggested_actions.length === 0) {
    return null;
  }

  return {
    executive_summary,
    kpi_notes,
    blind_spots,
    suggested_actions,
    model: String(obj.model || ''),
    generated_at: String(obj.generated_at || ''),
  };
}

export function stripBoldSyntax(text: string): string {
  return String(text || '').replace(/\*\*([^*]+)\*\*/g, '$1');
}

export function splitBoldSegments(text: string): { text: string; bold: boolean }[] {
  const input = String(text || '');
  if (!input) return [];
  const parts = input.split(/(\*\*[^*]+\*\*)/g);
  return parts
    .filter((p) => p.length > 0)
    .map((p) => {
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        return { text: p.slice(2, -2), bold: true };
      }
      return { text: p, bold: false };
    });
}

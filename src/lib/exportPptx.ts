import type { ActionItem } from '@/lib/utils';
import type { AiAnalysisResult } from '@/lib/aiCopilotShared';

export interface WeeklyDeckReport {
  id: string;
  brand_id: string;
  brand_name: string;
  week_label: string;
  week_start?: string;
  week_end?: string;
  status: string;
  kpis: {
    kpi_item_id: string;
    kpi_name: string;
    unit: string;
    category?: string;
    target: string;
    actual: string;
    pct: number;
    score?: number;
    notes?: string;
    higher_is_better?: boolean;
  }[];
  highlights?: string | null;
  lowlights?: string | null;
  root_cause?: string | null;
  root_cause_items?: unknown;
  division_contributions?: unknown;
  action_plan?: string | null;
  eskalasi?: string | null;
  action_items?: ActionItem[];
  submitted_by?: string | null;
  reviewed_by?: string | null;
  review_notes?: string | null;
  meeting_notes?: string | null;
  ai_analysis?: AiAnalysisResult | null;
}

export interface MonthlyDeckReport {
  id: string;
  brand_id: string;
  brand_name: string;
  month_label: string;
  month_year: string;
  status: string;
  scorecard: {
    kpi_name: string;
    unit: string;
    actual_monthly: number;
    target_monthly: number;
    pct: number;
    score: number;
    higher_is_better?: boolean;
    agg_mode?: 'sum' | 'avg';
  }[];
  keberhasilan?: string | null;
  kegagalan?: string | null;
  insight_kompetitor?: string | null;
  rencana_strategis?: string | null;
  action_items?: ActionItem[];
  submitted_by?: string | null;
  reviewed_by?: string | null;
  review_notes?: string | null;
  meeting_notes?: string | null;
  ai_analysis?: AiAnalysisResult | null;
}

function sanitizeFilePart(v: string) {
  return v.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
}

async function downloadPptx(mode: 'weekly' | 'monthly', report: WeeklyDeckReport | MonthlyDeckReport, filename: string) {
  const res = await fetch('/api/reports/export-pptx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, report }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Gagal membuat file PowerPoint');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportWeeklyPptx(report: WeeklyDeckReport) {
  const filename = `WRM_${sanitizeFilePart(report.brand_name)}_${sanitizeFilePart(report.week_label)}.pptx`;
  await downloadPptx('weekly', report, filename);
}

export async function exportMonthlyPptx(report: MonthlyDeckReport) {
  const filename = `MRM_${sanitizeFilePart(report.brand_name)}_${sanitizeFilePart(report.month_year)}.pptx`;
  await downloadPptx('monthly', report, filename);
}

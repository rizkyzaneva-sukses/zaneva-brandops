import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { MidweekPaceResult, WeeklyExecutiveSummaryResult } from './opsAlerts';

// A4 Portrait (595.28 x 841.89 pt) with narrow margins (~8.8mm = 25pt)
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 25;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_LIMIT = MARGIN + 22;

const C = {
  navy: rgb(0.067, 0.094, 0.153),
  gold: rgb(0.72, 0.53, 0.25),
  goldSoft: rgb(0.97, 0.94, 0.88),
  ink: rgb(0.09, 0.1, 0.12),
  muted: rgb(0.38, 0.41, 0.47),
  line: rgb(0.84, 0.86, 0.89),
  zebra: rgb(0.975, 0.978, 0.985),
  white: rgb(1, 1, 1),
  greenBg: rgb(0.86, 0.97, 0.91),
  greenFg: rgb(0.04, 0.45, 0.25),
  yellowBg: rgb(0.996, 0.95, 0.78),
  yellowFg: rgb(0.65, 0.36, 0.02),
  redBg: rgb(0.996, 0.89, 0.89),
  redFg: rgb(0.72, 0.11, 0.11),
  slateBg: rgb(0.93, 0.94, 0.96),
  slateFg: rgb(0.28, 0.32, 0.38),
};

/** Ensure WinAnsi-safe text for Helvetica so pdf-lib never crashes on emojis or symbols. */
function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[•·]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/→/g, '->')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = cleanText(text);
  if (!safe) return [''];
  const words = safe.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const candidate = cur ? `${cur} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      cur = candidate;
    } else {
      if (cur) lines.push(cur);
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        cur = word;
      } else {
        // Hard-split oversized token
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth) {
            if (chunk) lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        cur = chunk;
      }
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

class PdfCursor {
  doc: PDFDocument;
  fontReg: PDFFont;
  fontBold: PDFFont;
  page!: PDFPage;
  y = PAGE_H - MARGIN;
  pageNum = 0;
  footerTitle: string;

  constructor(doc: PDFDocument, fontReg: PDFFont, fontBold: PDFFont, footerTitle: string) {
    this.doc = doc;
    this.fontReg = fontReg;
    this.fontBold = fontBold;
    this.footerTitle = cleanText(footerTitle);
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pageNum++;
    this.y = PAGE_H - MARGIN;
    this.drawFooter();
  }

  drawFooter() {
    this.page.drawLine({
      start: { x: MARGIN, y: MARGIN + 10 },
      end: { x: PAGE_W - MARGIN, y: MARGIN + 10 },
      thickness: 0.5,
      color: C.line,
    });
    this.page.drawText(`${this.footerTitle} | Dokumen Internal ZANEVA Holding`, {
      x: MARGIN,
      y: MARGIN,
      size: 7.5,
      font: this.fontReg,
      color: C.muted,
    });
    const pStr = `Hal. ${this.pageNum}`;
    this.page.drawText(pStr, {
      x: PAGE_W - MARGIN - this.fontReg.widthOfTextAtSize(pStr, 7.5),
      y: MARGIN,
      size: 7.5,
      font: this.fontReg,
      color: C.muted,
    });
  }

  ensureSpace(needed: number) {
    if (this.y - needed < BOTTOM_LIMIT) {
      this.newPage();
    }
  }

  drawHeaderBanner(kicker: string, title: string, subtitle: string) {
    const h = 54;
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - h,
      width: CONTENT_W,
      height: h,
      color: C.navy,
    });
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - h,
      width: CONTENT_W,
      height: 2.5,
      color: C.gold,
    });
    this.page.drawText(cleanText(kicker).toUpperCase(), {
      x: MARGIN + 12,
      y: this.y - 14,
      size: 7.5,
      font: this.fontBold,
      color: C.gold,
    });
    this.page.drawText(cleanText(title), {
      x: MARGIN + 12,
      y: this.y - 31,
      size: 13.5,
      font: this.fontBold,
      color: C.white,
    });
    this.page.drawText(cleanText(subtitle), {
      x: MARGIN + 12,
      y: this.y - 45,
      size: 8.5,
      font: this.fontReg,
      color: rgb(0.82, 0.85, 0.9),
    });
    this.y -= h + 10;
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(26);
    this.page.drawRectangle({
      x: MARGIN,
      y: this.y - 16,
      width: 3,
      height: 13,
      color: C.gold,
    });
    this.page.drawText(cleanText(title), {
      x: MARGIN + 8,
      y: this.y - 13,
      size: 10.5,
      font: this.fontBold,
      color: C.ink,
    });
    this.y -= 22;
  }

  drawKpiSummaryRow(cards: { label: string; value: string; tone?: 'green' | 'yellow' | 'red' | 'neutral' }[]) {
    this.ensureSpace(44);
    const gap = 8;
    const cardW = (CONTENT_W - gap * (cards.length - 1)) / cards.length;
    const h = 38;
    cards.forEach((c, idx) => {
      const x = MARGIN + idx * (cardW + gap);
      const toneColors =
        c.tone === 'green'
          ? { bg: C.greenBg, fg: C.greenFg }
          : c.tone === 'yellow'
            ? { bg: C.yellowBg, fg: C.yellowFg }
            : c.tone === 'red'
              ? { bg: C.redBg, fg: C.redFg }
              : { bg: C.goldSoft, fg: C.ink };
      this.page.drawRectangle({
        x,
        y: this.y - h,
        width: cardW,
        height: h,
        color: toneColors.bg,
        borderColor: C.line,
        borderWidth: 0.5,
      });
      this.page.drawText(cleanText(c.label), {
        x: x + 8,
        y: this.y - 12,
        size: 7.5,
        font: this.fontBold,
        color: C.muted,
      });
      this.page.drawText(cleanText(c.value), {
        x: x + 8,
        y: this.y - 28,
        size: 12,
        font: this.fontBold,
        color: toneColors.fg,
      });
    });
    this.y -= h + 12;
  }

  drawBadge(x: number, yCenter: number, w: number, text: string, tone: 'GREEN' | 'YELLOW' | 'RED' | 'NEUTRAL') {
    const colors =
      tone === 'GREEN'
        ? { bg: C.greenBg, fg: C.greenFg }
        : tone === 'YELLOW'
          ? { bg: C.yellowBg, fg: C.yellowFg }
          : tone === 'RED'
            ? { bg: C.redBg, fg: C.redFg }
            : { bg: C.slateBg, fg: C.slateFg };
    const bh = 13;
    this.page.drawRectangle({
      x,
      y: yCenter - bh / 2,
      width: w,
      height: bh,
      color: colors.bg,
    });
    const safe = cleanText(text);
    const tw = this.fontBold.widthOfTextAtSize(safe, 7.5);
    this.page.drawText(safe, {
      x: x + Math.max(3, (w - tw) / 2),
      y: yCenter - 2.8,
      size: 7.5,
      font: this.fontBold,
      color: colors.fg,
    });
  }

  drawTable(
    headers: { label: string; width: number; align?: 'left' | 'right' | 'center' }[],
    rows: {
      cells: {
        text: string;
        badge?: 'GREEN' | 'YELLOW' | 'RED' | 'NEUTRAL';
        bold?: boolean;
      }[];
    }[],
    emptyMessage: string
  ) {
    const headerH = 20;
    const lineH = 11;
    const drawHeader = () => {
      this.ensureSpace(headerH + 22);
      this.page.drawRectangle({
        x: MARGIN,
        y: this.y - headerH,
        width: CONTENT_W,
        height: headerH,
        color: C.navy,
      });
      let cx = MARGIN;
      for (const h of headers) {
        const label = cleanText(h.label);
        const lw = this.fontBold.widthOfTextAtSize(label, 8);
        const hx =
          h.align === 'right'
            ? cx + h.width - 5 - lw
            : h.align === 'center'
              ? cx + (h.width - lw) / 2
              : cx + 5;
        this.page.drawText(label, {
          x: hx,
          y: this.y - 13.5,
          size: 8,
          font: this.fontBold,
          color: C.white,
        });
        cx += h.width;
      }
      this.y -= headerH;
    };

    drawHeader();

    if (rows.length === 0) {
      this.page.drawRectangle({
        x: MARGIN,
        y: this.y - 24,
        width: CONTENT_W,
        height: 24,
        color: C.zebra,
        borderColor: C.line,
        borderWidth: 0.4,
      });
      this.page.drawText(cleanText(emptyMessage), {
        x: MARGIN + 8,
        y: this.y - 15,
        size: 8.5,
        font: this.fontReg,
        color: C.muted,
      });
      this.y -= 32;
      return;
    }

    rows.forEach((row, rIdx) => {
      const wrappedCells = row.cells.map((cell, cIdx) => {
        const w = Math.max(20, (headers[cIdx]?.width || 80) - 10);
        return cell.badge ? [cleanText(cell.text)] : wrapText(cell.text, cell.bold ? this.fontBold : this.fontReg, 8.5, w);
      });
      const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
      const rowH = Math.max(19, maxLines * lineH + 7);

      if (this.y - rowH < BOTTOM_LIMIT) {
        this.newPage();
        drawHeader();
      }

      this.page.drawRectangle({
        x: MARGIN,
        y: this.y - rowH,
        width: CONTENT_W,
        height: rowH,
        color: rIdx % 2 === 0 ? C.white : C.zebra,
        borderColor: C.line,
        borderWidth: 0.35,
      });

      let cx = MARGIN;
      row.cells.forEach((cell, cIdx) => {
        const colW = headers[cIdx]?.width || 80;
        const align = headers[cIdx]?.align || 'left';
        const font = cell.bold ? this.fontBold : this.fontReg;

        if (cell.badge) {
          this.drawBadge(cx + 4, this.y - rowH / 2, colW - 8, cell.text, cell.badge);
        } else {
          const lines = wrappedCells[cIdx];
          lines.forEach((line, lIdx) => {
            const textW = font.widthOfTextAtSize(line, 8.5);
            const tx =
              align === 'right'
                ? cx + colW - 5 - textW
                : align === 'center'
                  ? cx + (colW - textW) / 2
                  : cx + 5;
            this.page.drawText(line, {
              x: tx,
              y: this.y - 12 - lIdx * lineH,
              size: 8.5,
              font,
              color: C.ink,
            });
          });
        }
        cx += colW;
      });
      this.y -= rowH;
    });
    this.y -= 10;
  }
}

export async function generateMidweekPacePdf(data: MidweekPaceResult): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const cur = new PdfCursor(doc, fontReg, fontBold, `Mid-Week Pace Check (${data.week_label})`);
  cur.drawHeaderBanner(
    'ZANEVA BRANDOPS | ALARM HARI KE-4 (MID-WEEK PACE CHECK)',
    `Deteksi Dini KPI Tertinggal (< ${data.threshold}%)`,
    `Periode: ${data.week_label} | Dicetak: ${data.generated_at_wib}`
  );

  const greenBrands = data.brand_overviews.filter((b) => b.andon === 'GREEN').length;
  const redOrLagBrands = data.brand_overviews.filter((b) => b.lagging_count > 0).length;

  cur.drawKpiSummaryRow([
    { label: 'Brand Dipantau', value: `${data.total_brands} Brand`, tone: 'neutral' },
    { label: 'KPI Tertinggal', value: `${data.lagging_count} KPI`, tone: data.lagging_count > 0 ? 'red' : 'green' },
    { label: 'Brand Butuh Aksi', value: `${redOrLagBrands} Brand`, tone: redOrLagBrands > 0 ? 'yellow' : 'green' },
    { label: 'Brand Aman (Hijau)', value: `${greenBrands} Brand`, tone: 'green' },
  ]);

  cur.drawSectionTitle('1. Status Andon 4 Brand (Live Minggu Berjalan)');
  cur.drawTable(
    [
      { label: 'Brand', width: 110 },
      { label: 'GMV Aktual', width: 115, align: 'right' },
      { label: 'Target GMV', width: 115, align: 'right' },
      { label: 'Avg Score', width: 65, align: 'center' },
      { label: 'Tertinggal', width: 70, align: 'center' },
      { label: 'Andon', width: 70, align: 'center' },
    ],
    data.brand_overviews.map((b) => ({
      cells: [
        { text: b.brand_name, bold: true },
        { text: b.gmv_actual_fmt },
        { text: b.gmv_target_fmt },
        { text: b.overall_score !== null ? `${b.overall_score}%` : '-', bold: true },
        { text: `${b.lagging_count} KPI` },
        { text: b.andon === 'GREEN' ? 'HIJAU' : b.andon === 'YELLOW' ? 'KUNING' : 'MERAH', badge: b.andon },
      ],
    })),
    'Belum ada data brand aktif.'
  );

  cur.drawSectionTitle(`2. Daftar KPI di Bawah Pace < ${data.threshold}% (Wajib Kejar 2 Hari Terakhir)`);
  cur.drawTable(
    [
      { label: 'Brand', width: 75 },
      { label: 'KPI Utama', width: 120 },
      { label: 'Aktual', width: 88, align: 'right' },
      { label: 'Target', width: 88, align: 'right' },
      { label: 'Pace', width: 52, align: 'center' },
      { label: 'Butuh / Hari', width: 67, align: 'right' },
      { label: 'Level', width: 55, align: 'center' },
    ],
    data.alerts.map((a) => ({
      cells: [
        { text: a.brand_name, bold: true },
        { text: a.kpi_name },
        { text: a.actual_fmt },
        { text: a.target_fmt },
        { text: `${a.pct}%`, bold: true },
        { text: a.required_daily_fmt },
        { text: a.andon === 'RED' ? 'MERAH' : 'KUNING', badge: a.andon },
      ],
    })),
    `Luar biasa! Seluruh KPI Utama di semua brand sudah berada >= ${data.threshold}% dari target minggu ini.`
  );

  return doc.save();
}

export async function generateWeeklySummaryPdf(data: WeeklyExecutiveSummaryResult): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const cur = new PdfCursor(doc, fontReg, fontBold, `Weekly CEO Summary (${data.week_label})`);
  cur.drawHeaderBanner(
    'ZANEVA BRANDOPS | WEEKLY EXECUTIVE SUMMARY',
    'Rekap Mingguan 4 Brand: KPI Merah, Carry-Over & Eskalasi CEO',
    `Periode: ${data.week_label} | Dicetak: ${data.generated_at_wib}`
  );

  cur.drawKpiSummaryRow([
    { label: 'Brand Aktif', value: `${data.brand_summaries.length} Brand`, tone: 'neutral' },
    { label: 'KPI Merah (<70%)', value: `${data.red_kpis.length} KPI`, tone: data.red_kpis.length > 0 ? 'red' : 'green' },
    { label: 'Action Carry-Over', value: `${data.carry_over_actions.length} Item`, tone: data.carry_over_actions.length > 0 ? 'yellow' : 'green' },
    { label: 'Eskalasi ke Owner', value: `${data.pending_escalations.length} Poin`, tone: data.pending_escalations.length > 0 ? 'red' : 'green' },
  ]);

  cur.drawSectionTitle('1. Scorecard Ringkas Per Brand');
  cur.drawTable(
    [
      { label: 'Brand', width: 90 },
      { label: 'GMV Aktual', width: 100, align: 'right' },
      { label: 'Target GMV', width: 100, align: 'right' },
      { label: 'Score', width: 55, align: 'center' },
      { label: 'Merah', width: 50, align: 'center' },
      { label: 'Carry-Over', width: 62, align: 'center' },
      { label: 'Status', width: 88, align: 'center' },
    ],
    data.brand_summaries.map((b) => ({
      cells: [
        { text: b.brand_name, bold: true },
        { text: b.gmv_actual_fmt },
        { text: b.gmv_target_fmt },
        { text: b.overall_score !== null ? `${b.overall_score}%` : '-', bold: true },
        { text: String(b.red_kpi_count) },
        { text: String(b.carry_over_count) },
        {
          text: b.andon === 'GREEN' ? 'HIJAU' : b.andon === 'YELLOW' ? 'KUNING' : 'MERAH',
          badge: b.andon,
        },
      ],
    })),
    'Belum ada data brand.'
  );

  cur.drawSectionTitle('2. Daftar KPI Merah (< 70%) Minggu Lalu');
  cur.drawTable(
    [
      { label: 'Brand', width: 85 },
      { label: 'KPI', width: 145 },
      { label: 'Aktual', width: 105, align: 'right' },
      { label: 'Target', width: 105, align: 'right' },
      { label: 'Skor', width: 50, align: 'center' },
      { label: 'Flag', width: 55, align: 'center' },
    ],
    data.red_kpis.slice(0, 18).map((rk) => ({
      cells: [
        { text: rk.brand_name, bold: true },
        { text: rk.kpi_name },
        { text: rk.actual_fmt },
        { text: rk.target_fmt },
        { text: `${rk.score}%`, bold: true },
        { text: rk.score < 50 ? 'MERAH' : 'KUNING', badge: rk.score < 50 ? 'RED' : 'YELLOW' },
      ],
    })),
    'Tidak ada KPI merah (< 70%) pada periode ini.'
  );

  cur.drawSectionTitle('3. Action Plan Carry-Over (Lewat Deadline Awal)');
  cur.drawTable(
    [
      { label: 'Brand', width: 75 },
      { label: 'Rencana Aksi', width: 195 },
      { label: 'PIC', width: 80 },
      { label: 'Due Awal', width: 70 },
      { label: 'Langkah', width: 75, align: 'center' },
      { label: 'Status', width: 50, align: 'center' },
    ],
    data.carry_over_actions.slice(0, 20).map((c) => ({
      cells: [
        { text: c.brand_name, bold: true },
        { text: c.title },
        { text: c.owner },
        { text: c.initial_due_date || c.effective_due_date || '-' },
        { text: c.carry_over_action ? c.carry_over_action.toUpperCase() : 'BELUM PILIH' },
        { text: c.status === 'blocked' ? 'BLOK' : 'OPEN', badge: c.status === 'blocked' ? 'RED' : 'YELLOW' },
      ],
    })),
    'Tidak ada Action Plan carry-over saat ini.'
  );

  cur.drawSectionTitle('4. Daftar Eskalasi ke Owner / CEO');
  cur.drawTable(
    [
      { label: 'Brand', width: 90 },
      { label: 'Periode / Sumber', width: 115 },
      { label: 'Poin Eskalasi / Keputusan', width: 255 },
      { label: 'PIC / Oleh', width: 85 },
    ],
    data.pending_escalations.slice(0, 15).map((e) => ({
      cells: [
        { text: e.brand_name, bold: true },
        { text: e.source_type === 'action_eskalasi_h1' ? 'Carry-Over H+1' : e.week_label },
        { text: e.text },
        { text: e.owner || '-' },
      ],
    })),
    'Tidak ada item eskalasi terbuka ke Owner minggu ini.'
  );

  return doc.save();
}

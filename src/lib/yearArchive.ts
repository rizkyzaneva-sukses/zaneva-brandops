import { prisma } from './prisma';

export interface ArchivedYearRecord {
  year: number;
  is_archived: boolean;
  archived_by: string | null;
  archived_at: string;
  notes: string | null;
}

export function extractYearFromDate(val: string | Date | null | undefined): number | null {
  if (!val) return null;
  if (val instanceof Date) {
    const y = val.getUTCFullYear();
    return isNaN(y) ? null : y;
  }
  const m = String(val).match(/^(\d{4})/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  return isNaN(y) ? null : y;
}

export async function getArchivedYearList(): Promise<ArchivedYearRecord[]> {
  try {
    const rows = await prisma.archivedYear.findMany({
      where: { is_archived: true },
      orderBy: { year: 'desc' },
    });
    return rows.map((r) => ({
      year: r.year,
      is_archived: r.is_archived,
      archived_by: r.archived_by,
      archived_at: r.archived_at.toISOString(),
      notes: r.notes,
    }));
  } catch {
    // Graceful fallback if ArchivedYear table has not been pushed yet
    return [];
  }
}

export async function getArchivedYearSet(): Promise<Set<number>> {
  const list = await getArchivedYearList();
  return new Set(list.map((r) => r.year));
}

export async function isYearArchived(year: number | null | undefined): Promise<boolean> {
  if (!year || !Number.isFinite(year)) return false;
  try {
    const row = await prisma.archivedYear.findUnique({ where: { year } });
    return Boolean(row?.is_archived);
  } catch {
    return false;
  }
}

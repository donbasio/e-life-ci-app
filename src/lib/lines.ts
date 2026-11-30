import { sb, unwrap } from './supabase'

/** Synchronise les lignes d'un document (mise à jour, ajout, suppression) */
export async function syncLines<T extends { id?: string }>(
  table: string, fk: string, parentId: string, lines: T[], toRow: (l: T, position: number) => Record<string, unknown>
): Promise<void> {
  const existing = unwrap<{ id: string }[]>(await sb.from(table).select('id').eq(fk, parentId))
  const keep = new Set(lines.map((l) => l.id).filter(Boolean) as string[])
  const removed = existing.map((e) => e.id).filter((id) => !keep.has(id))
  if (removed.length) unwrap(await sb.from(table).delete().in('id', removed))
  for (const [i, l] of lines.entries()) {
    const row = { ...toRow(l, i + 1), [fk]: parentId }
    if (l.id) unwrap(await sb.from(table).update(row).eq('id', l.id))
    else unwrap(await sb.from(table).insert(row))
  }
}

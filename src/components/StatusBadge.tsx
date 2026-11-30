import { Badge, type BadgeVariant } from '@/components/ui/badge'

export function StatusBadge<K extends string>({ map, value }: { map: Record<K, { label: string; variant: BadgeVariant }>; value: K }) {
  const meta = map[value]
  return <Badge variant={meta?.variant ?? 'outline'}>{meta?.label ?? value}</Badge>
}

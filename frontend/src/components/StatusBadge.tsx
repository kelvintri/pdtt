import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getSoundClassColor, getSoundClassLabel, getZoneLabel } from '../lib/constants';
import type { NoiseStatus } from '../types/api';

export function StatusBadge({ status, compact = false }: { status: NoiseStatus; compact?: boolean }) {
  const isBising = status === 'bising';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border font-semibold tracking-wide uppercase ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${
        isBising
          ? 'border-bising-border bg-bising-bg text-bising'
          : 'border-normal-border bg-normal-bg text-normal'
      }`}
    >
      {isBising ? (
        <AlertTriangle className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2} />
      ) : (
        <CheckCircle2 className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2} />
      )}
      {isBising ? 'BISING' : 'NORMAL'}
    </span>
  );
}

export function ZoneTag({ zone }: { zone: string }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded border border-border-strong bg-surface-muted px-2 py-0.5 text-xs font-medium text-ink-secondary">
      {getZoneLabel(zone)}
    </span>
  );
}

export function SourcePill({
  sourceClass,
  label,
}: {
  sourceClass: string | null | undefined;
  label?: string | null;
}) {
  const color = getSoundClassColor(sourceClass);
  const text = label || getSoundClassLabel(sourceClass);
  return (
    <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: color, boxShadow: `0 0 6px ${color}66` }}
        aria-hidden="true"
      />
      <span className="truncate">{text}</span>
    </span>
  );
}

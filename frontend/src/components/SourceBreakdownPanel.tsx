import { getSoundClassColor } from '../lib/constants';
import type { SourceBreakdownItem } from '../types/api';

interface SourceBreakdownPanelProps {
  items: SourceBreakdownItem[];
  totalRecordings: number;
}

export function SourceBreakdownPanel({ items, totalRecordings }: SourceBreakdownPanelProps) {
  if (items.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center rounded-md border border-dashed border-border bg-surface-subtle px-4 text-center text-sm text-ink-muted">
        Belum ada distribusi sumber suara yang tercatat.
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {items.map((item, idx) => {
        const color = getSoundClassColor(item.source_class);
        const pct = item.percentage > 0 ? item.percentage : totalRecordings > 0 ? (item.count / totalRecordings) * 100 : 0;
        const isTop = idx === 0;
        return (
          <div key={item.source_class} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color, boxShadow: isTop ? `0 0 8px ${color}66` : undefined }}
                  aria-hidden="true"
                />
                <span className={`truncate ${isTop ? 'font-semibold text-ink' : 'font-medium text-ink-secondary'}`}>
                  {item.label}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                {item.avg_db !== null && (
                  <span className="font-measure text-ink-muted">{item.avg_db.toFixed(1)} dB</span>
                )}
                <span className="font-measure font-semibold text-ink">
                  {pct.toFixed(1)}% <span className="font-normal text-ink-muted">/ {item.count}</span>
                </span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.max(pct, 2))}%`,
                  backgroundColor: color,
                  boxShadow: isTop ? `0 0 8px ${color}55` : undefined,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

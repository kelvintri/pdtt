import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatHourRange } from '../lib/constants';
import type { HourlyMetric } from '../types/api';

interface Noise24hChartProps {
  data: HourlyMetric[];
  thresholdDb: number;
  peakHour: number | null;
  height?: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: HourlyMetric;
  }>;
  thresholdDb: number;
}

function ChartTooltip({ active, payload, thresholdDb }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row || row.count === 0 || row.avg_db === null) return null;

  const isExceeding = row.avg_db > thresholdDb;

  return (
    <div className="rounded-md border border-border-strong bg-surface px-3 py-2 text-xs shadow-sm">
      <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-border pb-1">
        <span className="font-semibold text-ink">{formatHourRange(row.hour)}</span>
        <span className={`font-semibold ${isExceeding ? 'text-bising' : 'text-normal'}`}>
          {isExceeding ? 'Bising' : 'Normal'}
        </span>
      </div>
      <div className="space-y-1 text-ink-secondary">
        <div className="flex items-center justify-between gap-5">
          <span>Leq</span>
          <span className="font-measure font-semibold text-ink">
            {row.avg_db.toFixed(1)} dB(A)
          </span>
        </div>
        {row.max_db !== null && (
          <div className="flex items-center justify-between gap-5">
            <span>Puncak</span>
            <span className="font-measure font-medium text-ink">
              {row.max_db.toFixed(1)} dB(A)
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-5">
          <span>Jumlah</span>
          <span className="font-measure text-ink">
            {row.count} klip · {row.bising_count} bising
          </span>
        </div>
      </div>
    </div>
  );
}

export function Noise24hChart({
  data,
  thresholdDb,
  peakHour,
  height = 290,
}: Noise24hChartProps) {
  const populated = data.filter((d) => d.count > 0 && d.avg_db !== null);

  if (populated.length === 0) {
    return (
      <div
        data-testid="hourly-noise-chart"
        className="flex items-center justify-center rounded-md border border-dashed border-border bg-surface-subtle text-sm text-ink-muted"
        style={{ height }}
      >
        Belum ada rekaman pada filter ini.
      </div>
    );
  }

  const peakEntry = peakHour !== null ? populated.find((d) => d.hour === peakHour) : undefined;

  return (
    <div data-testid="hourly-noise-chart">
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={populated} margin={{ top: 18, right: 12, left: -10, bottom: 2 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E4E8E5" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#5C6770' }}
              tickLine={false}
              axisLine={{ stroke: '#DCE1DD' }}
              interval={populated.length <= 12 ? 0 : 'preserveStartEnd'}
            />
            <YAxis
              domain={[40, 100]}
              tick={{ fontSize: 11, fill: '#5C6770' }}
              tickLine={false}
              axisLine={false}
              unit=" dB"
            />
            <Tooltip content={<ChartTooltip thresholdDb={thresholdDb} />} />

            <ReferenceLine
              y={thresholdDb}
              stroke="#B45309"
              strokeDasharray="6 4"
              strokeWidth={1.5}
              label={{
                value: `Baku Mutu ${thresholdDb.toFixed(0)} dB(A)`,
                position: 'insideTopLeft',
                fill: '#92400E',
                fontSize: 11,
                fontWeight: 600,
                dy: -16,
              }}
            />

            <Bar dataKey="avg_db" radius={[4, 4, 0, 0]} maxBarSize={38} isAnimationActive={false}>
              {populated.map((entry) => {
                const isBising = (entry.avg_db ?? 0) > thresholdDb;
                const isPeak = peakEntry?.hour === entry.hour;
                return (
                  <Cell
                    key={entry.hour}
                    fill={isBising ? '#B42318' : '#0F5E59'}
                    stroke={isPeak ? '#11181C' : undefined}
                    strokeWidth={isPeak ? 1.5 : 0}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-[11px] text-ink-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-accent" aria-hidden="true" />
            Normal ≤ {thresholdDb.toFixed(0)} dB
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-bising" aria-hidden="true" />
            Bising &gt; {thresholdDb.toFixed(0)} dB
          </span>
          {peakEntry && (
            <span className="font-measure text-ink">
              Puncak {peakEntry.label} ({peakEntry.avg_db?.toFixed(1)} dB)
            </span>
          )}
        </div>
        <span className="font-measure">{populated.length} jam terekam</span>
      </div>
    </div>
  );
}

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
    <div className="rounded border border-border-strong bg-surface px-3 py-2 text-xs shadow-xl">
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

interface ThresholdPillLabelProps {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
  thresholdDb: number;
}

function ThresholdPillLabel({ viewBox, thresholdDb }: ThresholdPillLabelProps) {
  if (!viewBox || viewBox.x === undefined || viewBox.y === undefined || viewBox.width === undefined) {
    return null;
  }
  const pillW = 114;
  const pillH = 20;
  const rx = viewBox.x + viewBox.width - pillW - 6;
  const ry = Math.max(4, viewBox.y - pillH / 2);

  return (
    <g aria-hidden="true">
      <rect x={rx} y={ry} width={pillW} height={pillH} rx={4} fill="#F59E0B" />
      <text
        x={rx + pillW / 2}
        y={ry + 13.5}
        textAnchor="middle"
        fill="#0B1015"
        fontSize={10}
        fontWeight={700}
      >
        {`Baku Mutu ${thresholdDb.toFixed(0)} dB(A)`}
      </text>
    </g>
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
        className="flex items-center justify-center rounded border border-dashed border-border bg-surface text-sm text-ink-muted"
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
            <CartesianGrid strokeDasharray="3 3" stroke="#1E2936" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#8294A7' }}
              tickLine={false}
              axisLine={{ stroke: '#1E2936' }}
              interval={populated.length <= 12 ? 0 : 'preserveStartEnd'}
            />
            <YAxis
              domain={[30, 100]}
              tick={{ fontSize: 11, fill: '#8294A7' }}
              tickLine={false}
              axisLine={false}
              unit=" dB"
            />
            <Tooltip
              cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
              content={<ChartTooltip thresholdDb={thresholdDb} />}
            />

            <ReferenceLine
              y={thresholdDb}
              stroke="#F59E0B"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={<ThresholdPillLabel thresholdDb={thresholdDb} />}
            />

            <Bar dataKey="avg_db" radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false}>
              {populated.map((entry) => {
                const isBising = (entry.avg_db ?? 0) > thresholdDb;
                const isPeak = peakEntry?.hour === entry.hour;
                return (
                  <Cell
                    key={entry.hour}
                    fill={isBising ? '#FF4D4F' : '#10D9A0'}
                    stroke={isPeak ? '#F1F5F9' : undefined}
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
            <span className="h-2.5 w-2.5 rounded-xs bg-normal" aria-hidden="true" />
            Normal ≤ {thresholdDb.toFixed(0)} dB
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#FF4D4F]" aria-hidden="true" />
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

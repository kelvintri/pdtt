import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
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
  if (!row) return null;

  const hasData = row.count > 0 && row.avg_db !== null;
  const isExceeding = hasData && (row.avg_db ?? 0) > thresholdDb;

  return (
    <div className="rounded-md border border-border-strong bg-surface px-3 py-2.5 text-xs shadow-sm">
      <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-border pb-1">
        <span className="font-semibold text-ink">{formatHourRange(row.hour)}</span>
        {hasData && (
          <span
            className={`font-semibold uppercase ${isExceeding ? 'text-bising' : 'text-normal'}`}
          >
            {isExceeding ? 'Melampaui Ambang' : 'Memenuhi Baku Mutu'}
          </span>
        )}
      </div>
      {hasData ? (
        <div className="space-y-1 text-ink-secondary">
          <div className="flex items-center justify-between gap-5">
            <span>Rata-rata Leq</span>
            <span className="font-measure font-semibold text-ink">
              {row.avg_db?.toFixed(1)} dB(A)
            </span>
          </div>
          {row.max_db !== null && (
            <div className="flex items-center justify-between gap-5">
              <span>Puncak Sesaat</span>
              <span className="font-measure font-medium text-ink">
                {row.max_db.toFixed(1)} dB(A)
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-5">
            <span>Jumlah Rekaman</span>
            <span className="font-measure text-ink">
              {row.count} ({row.bising_count} bising)
            </span>
          </div>
        </div>
      ) : (
        <p className="text-ink-muted">Belum ada rekaman pada rentang waktu ini</p>
      )}
    </div>
  );
}

export function Noise24hChart({
  data,
  thresholdDb,
  peakHour,
  height = 290,
}: Noise24hChartProps) {
  const hasAnyPoints = data.some((d) => d.avg_db !== null);

  if (!hasAnyPoints) {
    return (
      <div
        className="flex items-center justify-center rounded-md border border-dashed border-border bg-surface-subtle text-sm text-ink-muted"
        style={{ height }}
      >
        Belum ada data profil kebisingan 24 jam pada filter ini.
      </div>
    );
  }

  const peakLabel =
    peakHour !== null && peakHour >= 0 && peakHour <= 23
      ? `${String(peakHour).padStart(2, '0')}:00`
      : null;

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 14, right: 16, left: -8, bottom: 4 }}>
          <defs>
            <linearGradient id="noiseAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0F5E59" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#0F5E59" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E4E8E5" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#5C6770' }}
            tickLine={false}
            axisLine={{ stroke: '#DCE1DD' }}
            interval={2}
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

          {peakLabel && (
            <ReferenceLine
              x={peakLabel}
              stroke="#B42318"
              strokeDasharray="3 3"
              strokeWidth={1.5}
              label={{
                value: `Puncak ${peakLabel}`,
                position: 'top',
                fill: '#B42318',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}

          <Area
            type="monotone"
            dataKey="avg_db"
            name="Rata-rata dB(A)"
            stroke="#0F5E59"
            strokeWidth={2.25}
            fill="url(#noiseAreaFill)"
            connectNulls
            isAnimationActive={false}
            dot={{ r: 3, fill: '#0F5E59', strokeWidth: 0 }}
            activeDot={{ r: 5, fill: '#0F5E59', stroke: '#FFFFFF', strokeWidth: 2 }}
          />
          <Line
            type="monotone"
            dataKey="max_db"
            name="Puncak Sesaat dB(A)"
            stroke="#B42318"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            connectNulls
            isAnimationActive={false}
            dot={false}
            activeDot={{ r: 4, fill: '#B42318', stroke: '#FFFFFF', strokeWidth: 1.5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

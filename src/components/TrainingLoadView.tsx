import React from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyLoadPoint } from '../types/garmin';
import {
  type AggregateStats,
  formatDateSk,
  formatDurationShort,
  getAcwrLabelSk,
} from '../utils/analytics';

interface TrainingLoadViewProps {
  stats: AggregateStats;
  series: DailyLoadPoint[];
  windowDays: number;
  isDark: boolean;
}

function getAcwrTextTone(zone: DailyLoadPoint['acwrZone']): string {
  switch (zone) {
    case 'optimal':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'caution':
      return 'text-amber-700 dark:text-amber-400';
    case 'overload':
      return 'text-red-700 dark:text-red-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export const TrainingLoadView: React.FC<TrainingLoadViewProps> = ({
  stats,
  series,
  windowDays,
  isDark,
}) => {
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';

  const totalFocus = Math.max(1, stats.lowAerobicLoad + stats.highAerobicLoad + stats.anaerobicLoad);
  const lowPct = Math.round((stats.lowAerobicLoad / totalFocus) * 100);
  const highPct = Math.round((stats.highAerobicLoad / totalFocus) * 100);
  const anaeroPct = Math.round((stats.anaerobicLoad / totalFocus) * 100);

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Akútna záťaž (7 dní)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.latestAcuteLoad}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Súčet cvičebnej záťaže za posledný týždeň
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Chronická základňa (28 dní)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.latestChronicLoad}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Priemerná týždenná záťaž za 4 týždne
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pomer záťaže (ACWR)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.latestAcwr !== null ? stats.latestAcwr.toFixed(2) : '—'}
          </p>
          <p className={`mt-1.5 text-xs font-medium ${getAcwrTextTone(stats.latestAcwrZone)}`}>
            {getAcwrLabelSk(stats.latestAcwrZone)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Objem ({windowDays} dní)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {formatDurationShort(stats.totalDurationSeconds)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.totalDistanceKm > 0 ? `${stats.totalDistanceKm} km · ` : ''}
            {stats.activityCount} aktivít
          </p>
        </div>
      </section>

      {/* Acute vs Chronic Load Chart */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 mb-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Vývoj akútnej a chronickej tréningovej záťaže
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Denná cvičebná záťaž (stĺpce), 7-dňová akútna záťaž a 28-dňová chronická základňa
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
              Denná záťaž
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-sky-600" aria-hidden="true" />
              Akútna (7 dní)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-slate-500" aria-hidden="true" />
              Chronická (28 dní)
            </span>
          </div>
        </div>

        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: gridStroke }}
              />
              <YAxis
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  borderColor: isDark ? '#334155' : '#e2e8f0',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: isDark ? '#f8fafc' : '#0f172a',
                }}
                formatter={(value, name) => {
                  const labels: Record<string, string> = {
                    dailyLoad: 'Denná záťaž',
                    acuteLoad: 'Akútna záťaž (7d)',
                    chronicLoad: 'Chronická základňa (28d)',
                  };
                  return [String(value), labels[String(name)] ?? String(name)];
                }}
                labelFormatter={(_, payload) => {
                  const row = payload?.[0]?.payload as DailyLoadPoint | undefined;
                  return row ? formatDateSk(row.date) : '';
                }}
              />
              <Bar
                dataKey="dailyLoad"
                fill={isDark ? '#334155' : '#cbd5e1'}
                radius={[3, 3, 0, 0]}
                maxBarSize={24}
              />
              <Area
                type="monotone"
                dataKey="chronicLoad"
                stroke="#64748b"
                fill="#64748b"
                fillOpacity={0.08}
                strokeWidth={1.75}
                strokeDasharray="4 3"
              />
              <Line
                type="monotone"
                dataKey="acuteLoad"
                stroke="#0284c7"
                strokeWidth={2.5}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* ACWR Corridor + Load Focus Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pomer akútnej a chronickej záťaže (ACWR)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zelené pásmo 0.80 – 1.30 predstavuje optimálny rozvoj kondície bez rizika preťaženia
            </p>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  domain={[0, 2]}
                  ticks={[0, 0.5, 0.8, 1.3, 1.5, 2]}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={42}
                />
                <ReferenceArea y1={0.8} y2={1.3} fill="#16a34a" fillOpacity={isDark ? 0.14 : 0.1} />
                <ReferenceLine y={1.5} stroke="#dc2626" strokeDasharray="3 3" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: isDark ? '#f8fafc' : '#0f172a',
                  }}
                  formatter={(value) => [Number(value).toFixed(2), 'ACWR pomer']}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as DailyLoadPoint | undefined;
                    return row ? formatDateSk(row.date) : '';
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="acwr"
                  stroke="#0284c7"
                  strokeWidth={2.25}
                  dot={{ r: 2.5, fill: '#0284c7', strokeWidth: 0 }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Zameranie tréningovej záťaže ({windowDays} dní)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Rozdelenie celkovej záťaže podľa intenzity (Garmin Load Focus)
            </p>

            <div className="mt-6 space-y-5">
              <div>
                <div className="flex items-baseline justify-between text-xs mb-1.5 tabular-nums">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Nízka aeróbna záťaž</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {stats.lowAerobicLoad} ({stats.totalWindowLoad > 0 ? `${lowPct} %` : '0 %'})
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${stats.totalWindowLoad > 0 ? lowPct : 0}%` }}
                    className="h-full bg-sky-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Buduje vytrvalostný základ a regeneráciu (cieľovo 50–70 %)
                </p>
              </div>

              <div>
                <div className="flex items-baseline justify-between text-xs mb-1.5 tabular-nums">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Vysoká aeróbna záťaž</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {stats.highAerobicLoad} ({stats.totalWindowLoad > 0 ? `${highPct} %` : '0 %'})
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${stats.totalWindowLoad > 0 ? highPct : 0}%` }}
                    className="h-full bg-amber-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Rozvíja laktátový prah a VO2 Max (cieľovo 20–35 %)
                </p>
              </div>

              <div>
                <div className="flex items-baseline justify-between text-xs mb-1.5 tabular-nums">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Anaeróbna záťaž</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {stats.anaerobicLoad} ({stats.totalWindowLoad > 0 ? `${anaeroPct} %` : '0 %'})
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${stats.totalWindowLoad > 0 ? anaeroPct : 0}%` }}
                    className="h-full bg-violet-600"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Šprinty, intervaly a silovo-výbušná kapacita (cieľovo 5–15 %)
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between tabular-nums">
            <span>Celková záťaž v okne</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {stats.totalWindowLoad}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};

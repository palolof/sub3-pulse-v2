import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import type { DailyLoadPoint, SleepRecord } from '../types/garmin';
import {
  type AggregateStats,
  formatDateSk,
  formatDurationHM,
  formatDurationShort,
} from '../utils/analytics';

interface SleepViewProps {
  stats: AggregateStats;
  series: DailyLoadPoint[];
  sleeps: SleepRecord[];
  isDark: boolean;
  onDeleteSleep: (id: string) => void;
  onAddSleep: () => void;
}

export const SleepView: React.FC<SleepViewProps> = ({
  stats,
  series,
  sleeps,
  isDark,
  onDeleteSleep,
  onAddSleep,
}) => {
  const [minScoreFilter, setMinScoreFilter] = useState<'all' | 'good' | 'low'>('all');
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';

  const sleepChartData = useMemo(
    () => series.filter((p) => p.sleepHours !== null),
    [series],
  );

  const filteredSleeps = useMemo(() => {
    if (minScoreFilter === 'good') return sleeps.filter((s) => (s.sleepScore ?? 0) >= 80);
    if (minScoreFilter === 'low') return sleeps.filter((s) => s.sleepScore !== null && s.sleepScore < 70);
    return sleeps;
  }, [sleeps, minScoreFilter]);

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Priemerná dĺžka spánku</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.avgSleepSeconds !== null ? formatDurationHM(stats.avgSleepSeconds) : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.sleepCount} zaznamenaných nocí
            {stats.avgSleepEfficiency !== null ? ` · Efektivita ${stats.avgSleepEfficiency} %` : ''}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Hlboký a REM spánok</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.avgDeepPercent !== null && stats.avgRemPercent !== null
              ? `${stats.avgDeepPercent}% / ${stats.avgRemPercent}%`
              : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Ľahký {stats.avgLightPercent !== null ? `${stats.avgLightPercent} %` : '—'} · Odporúčaný hlboký 15–25 %
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Priemerné nočné HRV</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.avgHrvMs !== null ? `${stats.avgHrvMs} ms` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Pokojový tep {stats.avgRestingHr !== null ? `${stats.avgRestingHr} bpm` : 'neuvedený'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Okysličenie a dýchanie</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.avgSpO2 !== null ? `${stats.avgSpO2} %` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Dýchanie {stats.avgRespiration !== null ? `${stats.avgRespiration} dychov/min` : 'neuvedené'}
          </p>
        </div>
      </section>

      {/* Stacked Sleep Phases Chart */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 mb-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Rozloženie spánkových fáz (minúty)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hlboký, ľahký, REM spánok a nočné bdenie po jednotlivých nociach
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-700" aria-hidden="true" />
              Hlboký
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-400" aria-hidden="true" />
              Ľahký
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-violet-600" aria-hidden="true" />
              REM
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
              Bdenie
            </span>
          </div>
        </div>

        {sleepChartData.length > 0 ? (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sleepChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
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
                  unit="m"
                  width={48}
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
                      deepMinutes: 'Hlboký',
                      lightMinutes: 'Ľahký',
                      remMinutes: 'REM',
                      awakeMinutes: 'Bdenie',
                    };
                    return [`${value} min`, labels[String(name)] ?? String(name)];
                  }}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as DailyLoadPoint | undefined;
                    return row ? formatDateSk(row.date) : '';
                  }}
                />
                <Bar dataKey="deepMinutes" stackId="sleep" fill="#1d4ed8" maxBarSize={30} />
                <Bar dataKey="lightMinutes" stackId="sleep" fill="#38bdf8" maxBarSize={30} />
                <Bar dataKey="remMinutes" stackId="sleep" fill="#7c3aed" maxBarSize={30} />
                <Bar dataKey="awakeMinutes" stackId="sleep" fill="#f59e0b" radius={[3, 3, 0, 0]} maxBarSize={30} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            V zvolenom období nie sú žiadne spánkové záznamy.
          </p>
        )}
      </section>

      {/* HRV & Sleep Score Trend */}
      {sleepChartData.some((p) => p.sleepScore !== null || p.hrvMs !== null) && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 mb-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Trend skóre spánku a nočného HRV
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Sledovanie regenerácie autonómneho nervového systému
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-600" aria-hidden="true" />
                Skóre spánku (0–100)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-emerald-600" aria-hidden="true" />
                HRV (ms)
              </span>
            </div>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sleepChartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                />
                <YAxis
                  yAxisId="score"
                  domain={[0, 100]}
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <YAxis
                  yAxisId="hrv"
                  orientation="right"
                  tick={{ fill: tickFill, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  unit="ms"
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
                    if (name === 'sleepScore') return [`${value}/100`, 'Skóre spánku'];
                    if (name === 'hrvMs') return [`${value} ms`, 'Nočné HRV'];
                    return [String(value), String(name)];
                  }}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as DailyLoadPoint | undefined;
                    return row ? formatDateSk(row.date) : '';
                  }}
                />
                <Line
                  yAxisId="score"
                  type="monotone"
                  dataKey="sleepScore"
                  stroke="#0284c7"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#0284c7', strokeWidth: 0 }}
                  connectNulls
                />
                <Line
                  yAxisId="hrv"
                  type="monotone"
                  dataKey="hrvMs"
                  stroke="#16a34a"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#16a34a', strokeWidth: 0 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Detailed Sleep Log Table */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Denník spánku ({filteredSleeps.length})
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              {([
                ['all', 'Všetky'],
                ['good', 'Skóre 80+'],
                ['low', 'Pod 70'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMinScoreFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    minScoreFilter === key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onAddSleep}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Pridať noc
            </button>
          </div>
        </div>

        {filteredSleeps.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Dátum</th>
                  <th className="py-3 px-4 text-right">Celkom</th>
                  <th className="py-3 px-4 text-right">Hlboký</th>
                  <th className="py-3 px-4 text-right">Ľahký</th>
                  <th className="py-3 px-4 text-right">REM</th>
                  <th className="py-3 px-4 text-right">Skóre</th>
                  <th className="py-3 px-4 text-right">HRV</th>
                  <th className="py-3 px-4 text-right">Tep</th>
                  <th className="py-3 px-4 text-right">Akcia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {filteredSleeps.map((s) => (
                  <tr
                    key={s.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                  >
                    <td className="py-3 px-6 text-slate-900 dark:text-slate-100 font-medium whitespace-nowrap">
                      {formatDateSk(s.date)}
                      {s.startTime && s.endTime && (
                        <span className="block text-xs font-normal text-slate-500 dark:text-slate-400 font-mono">
                          {s.startTime} – {s.endTime}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatDurationShort(s.totalSeconds)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDurationShort(s.deepSeconds)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDurationShort(s.lightSeconds)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDurationShort(s.remSeconds)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 dark:text-slate-100">
                      {s.sleepScore !== null ? s.sleepScore : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300">
                      {s.hrvMs !== null ? `${s.hrvMs} ms` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300">
                      {s.restingHeartRate !== null ? `${s.restingHeartRate}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteSleep(s.id)}
                        aria-label={`Odstrániť spánok z ${formatDateSk(s.date)}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Pre zvolený filter sa nenašli žiadne záznamy spánku.
          </p>
        )}
      </section>
    </div>
  );
};

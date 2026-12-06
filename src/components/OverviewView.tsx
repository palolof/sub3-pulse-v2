import React from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import type { ActivityRecord, DailyLoadPoint, SleepRecord } from '../types/garmin';
import {
  type AggregateStats,
  formatDateSk,
  formatDurationHM,
  formatDurationShort,
  getAcwrLabelSk,
  getIntensityLabelSk,
} from '../utils/analytics';

interface OverviewViewProps {
  stats: AggregateStats;
  series: DailyLoadPoint[];
  recentSleeps: SleepRecord[];
  recentActivities: ActivityRecord[];
  windowDays: number;
  isDark: boolean;
  onNavigate: (view: 'sleep' | 'load' | 'activities') => void;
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

export const OverviewView: React.FC<OverviewViewProps> = ({
  stats,
  series,
  recentSleeps,
  recentActivities,
  windowDays,
  isDark,
  onNavigate,
}) => {
  const latestSleep = recentSleeps[0] ?? null;
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';

  const latestStageTotal = latestSleep
    ? Math.max(1, latestSleep.deepSeconds + latestSleep.lightSeconds + latestSleep.remSeconds + latestSleep.awakeSeconds)
    : 1;

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip — single flat bordered container with hairline dividers */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Priemerný spánok ({windowDays} dní)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.avgSleepSeconds !== null ? formatDurationHM(stats.avgSleepSeconds) : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.avgSleepScore !== null ? `Skóre ${stats.avgSleepScore}/100` : 'Skóre neuvedené'}
            {stats.avgSleepEfficiency !== null ? ` · Efektivita ${stats.avgSleepEfficiency} %` : ''}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Nočné HRV a pokojový tep
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.avgHrvMs !== null ? `${stats.avgHrvMs} ms` : stats.avgRestingHr !== null ? `${stats.avgRestingHr} bpm` : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.avgRestingHr !== null ? `Pokojový tep ${stats.avgRestingHr} bpm` : 'Pokojový tep neuvedený'}
            {stats.avgSpO2 !== null ? ` · SpO2 ${stats.avgSpO2} %` : ''}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Akútna záťaž (7 dní)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.latestAcuteLoad > 0 ? stats.latestAcuteLoad : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Chronická {stats.latestChronicLoad} · {stats.activityCount}{' '}
            {stats.activityCount === 1 ? 'aktivita' : stats.activityCount >= 2 && stats.activityCount <= 4 ? 'aktivity' : 'aktivít'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pomer záťaže (ACWR)
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
            {stats.latestAcwr !== null ? stats.latestAcwr.toFixed(2) : '—'}
          </p>
          <p className={`mt-1.5 text-xs font-medium ${getAcwrTextTone(stats.latestAcwrZone)}`}>
            {getAcwrLabelSk(stats.latestAcwrZone)}
            {stats.latestAcwr !== null ? ' · Cieľ 0.80–1.30' : ''}
          </p>
        </div>
      </section>

      {/* Primary Focal Anchor: Combined Sleep Duration & Daily Training Load Chart */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 mb-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Spánok verzus denná tréningová záťaž
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Porovnanie dĺžky spánku (hodiny) s denným zaťažením z Garmin aktivít za posledných {windowDays} dní
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-600" aria-hidden="true" />
              Denná záťaž
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-indigo-500" aria-hidden="true" />
              Spánok (h)
            </span>
          </div>
        </div>

        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: gridStroke }}
              />
              <YAxis
                yAxisId="load"
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={42}
              />
              <YAxis
                yAxisId="sleep"
                orientation="right"
                domain={[0, 11]}
                tick={{ fill: tickFill, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                unit="h"
                width={38}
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
                  if (name === 'dailyLoad') return [`${value}`, 'Tréningová záťaž'];
                  if (name === 'sleepHours') return [`${value} h`, 'Dĺžka spánku'];
                  return [String(value), String(name)];
                }}
                labelFormatter={(_, payload) => {
                  const row = payload?.[0]?.payload as DailyLoadPoint | undefined;
                  return row ? formatDateSk(row.date) : '';
                }}
              />
              <Bar
                yAxisId="load"
                dataKey="dailyLoad"
                fill="#0284c7"
                fillOpacity={0.8}
                radius={[3, 3, 0, 0]}
                maxBarSize={28}
              />
              <Line
                yAxisId="sleep"
                type="monotone"
                dataKey="sleepHours"
                stroke="#6366f1"
                strokeWidth={2.25}
                dot={{ r: 3, fill: '#6366f1', strokeWidth: 0 }}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Two-Column Balanced Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Latest Sleep Breakdown */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Architektúra posledného spánku
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('sleep')}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Detail spánku
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {latestSleep ? (
              <div className="mt-5 space-y-5">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <p className="font-mono text-2xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                      {formatDurationHM(latestSleep.totalSeconds)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {formatDateSk(latestSleep.date)}
                      {latestSleep.startTime && latestSleep.endTime
                        ? ` · ${latestSleep.startTime} – ${latestSleep.endTime}`
                        : ''}
                    </p>
                  </div>
                  {latestSleep.sleepScore !== null && (
                    <div className="text-right">
                      <p className="font-mono text-xl font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                        {latestSleep.sleepScore}
                        <span className="text-xs font-normal text-slate-500">/100</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Skóre spánku</p>
                    </div>
                  )}
                </div>

                {/* Proportional Sleep Stage Bar */}
                <div className="space-y-2">
                  <div className="h-3 w-full rounded-sm overflow-hidden flex bg-slate-100 dark:bg-slate-800">
                    <div
                      style={{ width: `${(latestSleep.deepSeconds / latestStageTotal) * 100}%` }}
                      className="bg-blue-700"
                      title={`Hlboký: ${formatDurationShort(latestSleep.deepSeconds)}`}
                    />
                    <div
                      style={{ width: `${(latestSleep.lightSeconds / latestStageTotal) * 100}%` }}
                      className="bg-sky-400"
                      title={`Ľahký: ${formatDurationShort(latestSleep.lightSeconds)}`}
                    />
                    <div
                      style={{ width: `${(latestSleep.remSeconds / latestStageTotal) * 100}%` }}
                      className="bg-violet-600"
                      title={`REM: ${formatDurationShort(latestSleep.remSeconds)}`}
                    />
                    <div
                      style={{ width: `${(latestSleep.awakeSeconds / latestStageTotal) * 100}%` }}
                      className="bg-amber-500"
                      title={`Bdenie: ${formatDurationShort(latestSleep.awakeSeconds)}`}
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Hlboký</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {formatDurationShort(latestSleep.deepSeconds)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Ľahký</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {formatDurationShort(latestSleep.lightSeconds)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">REM</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {formatDurationShort(latestSleep.remSeconds)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Bdenie</span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {formatDurationShort(latestSleep.awakeSeconds)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
                Zatiaľ nie sú načítané žiadne spánkové záznamy. Nahrajte súbor *_sleepData.json alebo pridajte noc ručne.
              </p>
            )}
          </div>

          {recentSleeps.length > 1 && (
            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              {recentSleeps.slice(1, 4).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums"
                >
                  <span>{formatDateSk(s.date)}</span>
                  <span className="font-mono text-slate-900 dark:text-slate-200">
                    {formatDurationShort(s.totalSeconds)}
                    {s.sleepScore !== null ? ` · Skóre ${s.sleepScore}` : ''}
                    {s.hrvMs !== null ? ` · HRV ${s.hrvMs} ms` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Recent Training Activities */}
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Posledné tréningové aktivity
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('activities')}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Všetky aktivity
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {recentActivities.length > 0 ? (
              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {recentActivities.slice(0, 5).map((act) => (
                  <div
                    key={act.id}
                    className="py-3 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {formatDateSk(act.date)} · {act.sportType} · {formatDurationShort(act.durationSeconds)}
                        {act.avgHeartRate !== null ? ` · ${act.avgHeartRate} bpm` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        +{act.trainingLoad}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {getIntensityLabelSk(act.intensityZone)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
                Zatiaľ nie sú načítané žiadne aktivity. Importujte Activities.csv z Garmin Connect alebo pridajte tréning ručne.
              </p>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Celková záťaž za {windowDays} dní</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {stats.totalWindowLoad} · {formatDurationShort(stats.totalDurationSeconds)}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { ActivityRecord } from '../types/garmin';
import { formatDateSk, formatDurationShort, getIntensityLabelSk } from '../utils/analytics';

interface ActivitiesViewProps {
  activities: ActivityRecord[];
  onDeleteActivity: (id: string) => void;
  onAddActivity: () => void;
}

export const ActivitiesView: React.FC<ActivitiesViewProps> = ({
  activities,
  onDeleteActivity,
  onAddActivity,
}) => {
  const [query, setQuery] = useState('');
  const [sportFilter, setSportFilter] = useState('Všetky');
  const [sortBy, setSortBy] = useState<'date' | 'load'>('date');

  const sportTypes = useMemo(() => {
    const set = new Set<string>();
    for (const a of activities) set.add(a.sportType);
    return ['Všetky', ...Array.from(set).sort()];
  }, [activities]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activities
      .filter((a) => (sportFilter === 'Všetky' ? true : a.sportType === sportFilter))
      .filter((a) =>
        q
          ? a.title.toLowerCase().includes(q) ||
            a.sportType.toLowerCase().includes(q) ||
            formatDateSk(a.date).includes(q)
          : true,
      )
      .sort((a, b) =>
        sortBy === 'load'
          ? b.trainingLoad - a.trainingLoad
          : b.date.localeCompare(a.date),
      );
  }, [activities, query, sportFilter, sortBy]);

  return (
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Zoznam tréningových aktivít ({filtered.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Aktivity načítané z Garmin Connect alebo zadané z hodiniek
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Hľadať aktivitu..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600 w-44"
            />
          </div>

          <select
            value={sportFilter}
            onChange={(e) => setSportFilter(e.target.value)}
            aria-label="Filter športu"
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
          >
            {sportTypes.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setSortBy('date')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                sortBy === 'date'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Podľa dátumu
            </button>
            <button
              type="button"
              onClick={() => setSortBy('load')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                sortBy === 'load'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Podľa záťaže
            </button>
          </div>

          <button
            type="button"
            onClick={onAddActivity}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Pridať tréning
          </button>
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6">Dátum</th>
                <th className="py-3 px-4">Aktivita</th>
                <th className="py-3 px-4 text-right">Trvanie</th>
                <th className="py-3 px-4 text-right">Vzdialenosť</th>
                <th className="py-3 px-4 text-right">Priem. tep</th>
                <th className="py-3 px-4 text-right">Aer / Anaer TE</th>
                <th className="py-3 px-4 text-right">Záťaž</th>
                <th className="py-3 px-4 text-right">Akcia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
              {filtered.map((act) => (
                <tr
                  key={act.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                >
                  <td className="py-3 px-6 text-slate-600 dark:text-slate-300 font-mono text-xs whitespace-nowrap">
                    {formatDateSk(act.date)}
                    {act.startTime ? ` ${act.startTime}` : ''}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{act.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {act.sportType} · {getIntensityLabelSk(act.intensityZone)}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {formatDurationShort(act.durationSeconds)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {act.distanceKm !== null ? `${act.distanceKm.toFixed(1)} km` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {act.avgHeartRate !== null ? `${act.avgHeartRate} bpm` : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {act.aerobicTE !== null || act.anaerobicTE !== null
                      ? `${act.aerobicTE?.toFixed(1) ?? '—'} / ${act.anaerobicTE?.toFixed(1) ?? '—'}`
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                    +{act.trainingLoad}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteActivity(act.id)}
                      aria-label={`Odstrániť aktivitu ${act.title}`}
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
        <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Žiadne aktivity nezodpovedajú zadaným filtrom.
        </p>
      )}
    </section>
  );
};

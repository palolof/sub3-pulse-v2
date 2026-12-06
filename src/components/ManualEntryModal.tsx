import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { ActivityRecord, SleepRecord } from '../types/garmin';
import { classifyIntensity, estimateLoad } from '../utils/garminParsers';

interface ManualEntryModalProps {
  initialTab: 'sleep' | 'activity';
  onClose: () => void;
  onSaveSleep: (record: SleepRecord) => void;
  onSaveActivity: (record: ActivityRecord) => void;
}

const SPORT_OPTIONS = [
  'Beh',
  'Cyklistika',
  'Plávanie',
  'Silový tréning',
  'Turistika',
  'Chôdza',
  'Veslovanie',
  'Lyžovanie',
  'Joga a mobilita',
];

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ManualEntryModal: React.FC<ManualEntryModalProps> = ({
  initialTab,
  onClose,
  onSaveSleep,
  onSaveActivity,
}) => {
  const [tab, setTab] = useState<'sleep' | 'activity'>(initialTab);
  const [error, setError] = useState<string | null>(null);

  // Sleep state
  const [sleepDate, setSleepDate] = useState(todayIso());
  const [bedtime, setBedtime] = useState('22:45');
  const [wakeTime, setWakeTime] = useState('06:30');
  const [deepMin, setDeepMin] = useState('90');
  const [lightMin, setLightMin] = useState('250');
  const [remMin, setRemMin] = useState('105');
  const [awakeMin, setAwakeMin] = useState('15');
  const [sleepScore, setSleepScore] = useState('82');
  const [hrvMs, setHrvMs] = useState('58');
  const [restingHr, setRestingHr] = useState('50');
  const [spO2, setSpO2] = useState('97');

  // Activity state
  const [actDate, setActDate] = useState(todayIso());
  const [actTime, setActTime] = useState('07:30');
  const [sportType, setSportType] = useState('Beh');
  const [title, setTitle] = useState('');
  const [durationMin, setDurationMin] = useState('50');
  const [distanceKm, setDistanceKm] = useState('');
  const [avgHr, setAvgHr] = useState('148');
  const [maxHr, setMaxHr] = useState('172');
  const [aeroTe, setAeroTe] = useState('3.2');
  const [anaeroTe, setAnaeroTe] = useState('0.8');
  const [explicitLoad, setExplicitLoad] = useState('');

  const handleSubmitSleep = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const deep = Math.max(0, Number(deepMin) || 0) * 60;
    const light = Math.max(0, Number(lightMin) || 0) * 60;
    const rem = Math.max(0, Number(remMin) || 0) * 60;
    const awake = Math.max(0, Number(awakeMin) || 0) * 60;
    const totalSeconds = deep + light + rem;

    if (totalSeconds < 600) {
      setError('Zadajte aspoň 10 minút celkového spánku v jednotlivých fázach.');
      return;
    }

    const scoreNum = sleepScore.trim() !== '' ? Math.min(100, Math.max(0, Math.round(Number(sleepScore)))) : null;
    const hrvNum = hrvMs.trim() !== '' ? Math.round(Number(hrvMs)) : null;
    const rhrNum = restingHr.trim() !== '' ? Math.round(Number(restingHr)) : null;
    const spo2Num = spO2.trim() !== '' ? Number(spO2) : null;

    onSaveSleep({
      id: `manual-sleep-${sleepDate}`,
      date: sleepDate,
      startTime: bedtime || null,
      endTime: wakeTime || null,
      totalSeconds,
      deepSeconds: deep,
      lightSeconds: light,
      remSeconds: rem,
      awakeSeconds: awake,
      sleepScore: Number.isFinite(scoreNum) ? scoreNum : null,
      restingHeartRate: Number.isFinite(rhrNum) ? rhrNum : null,
      hrvMs: Number.isFinite(hrvNum) ? hrvNum : null,
      avgSpO2: Number.isFinite(spo2Num) ? spo2Num : null,
      avgRespiration: null,
      avgStress: null,
      bodyBatteryChange: null,
      source: 'manual',
    });
    onClose();
  };

  const handleSubmitActivity = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const durMinNum = Number(durationMin);
    if (!Number.isFinite(durMinNum) || durMinNum <= 0) {
      setError('Zadajte platné trvanie aktivity v minútach.');
      return;
    }

    const durationSeconds = Math.round(durMinNum * 60);
    const distNum = distanceKm.trim() !== '' ? Number(distanceKm.replace(',', '.')) : null;
    const avgHrNum = avgHr.trim() !== '' ? Math.round(Number(avgHr)) : null;
    const maxHrNum = maxHr.trim() !== '' ? Math.round(Number(maxHr)) : null;
    const aeroNum = aeroTe.trim() !== '' ? Number(aeroTe.replace(',', '.')) : null;
    const anaeroNum = anaeroTe.trim() !== '' ? Number(anaeroTe.replace(',', '.')) : null;
    const loadInput = explicitLoad.trim() !== '' ? Number(explicitLoad) : null;

    const trainingLoad = estimateLoad(
      Number.isFinite(loadInput) ? loadInput : null,
      durationSeconds,
      Number.isFinite(aeroNum) ? aeroNum : null,
      Number.isFinite(anaeroNum) ? anaeroNum : null,
      Number.isFinite(avgHrNum) ? avgHrNum : null,
    );

    onSaveActivity({
      id: `manual-act-${actDate}-${Date.now()}`,
      date: actDate,
      startTime: actTime || null,
      title: title.trim() || sportType,
      sportType,
      durationSeconds,
      distanceKm: distNum !== null && Number.isFinite(distNum) ? Math.round(distNum * 100) / 100 : null,
      calories: null,
      avgHeartRate: avgHrNum !== null && Number.isFinite(avgHrNum) ? avgHrNum : null,
      maxHeartRate: maxHrNum !== null && Number.isFinite(maxHrNum) ? maxHrNum : null,
      trainingLoad,
      aerobicTE: aeroNum !== null && Number.isFinite(aeroNum) ? aeroNum : null,
      anaerobicTE: anaeroNum !== null && Number.isFinite(anaeroNum) ? anaeroNum : null,
      intensityZone: classifyIntensity(
        Number.isFinite(aeroNum) ? aeroNum : null,
        Number.isFinite(anaeroNum) ? anaeroNum : null,
        Number.isFinite(avgHrNum) ? avgHrNum : null,
      ),
      source: 'manual',
    });
    onClose();
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600 tabular-nums';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="manual-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Zadať záznam z hodiniek Garmin
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavrieť"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                setTab('sleep');
                setError(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'sleep'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Spánok a regenerácia
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('activity');
                setError(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'activity'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Tréningová aktivita
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {tab === 'sleep' ? (
          <form onSubmit={handleSubmitSleep} className="p-6 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Dátum prebudenia
                </label>
                <input
                  type="date"
                  required
                  value={sleepDate}
                  onChange={(e) => setSleepDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Zaspatie
                </label>
                <input
                  type="time"
                  value={bedtime}
                  onChange={(e) => setBedtime(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Prebudenie
                </label>
                <input
                  type="time"
                  value={wakeTime}
                  onChange={(e) => setWakeTime(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Hlboký (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  value={deepMin}
                  onChange={(e) => setDeepMin(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Ľahký (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={720}
                  value={lightMin}
                  onChange={(e) => setLightMin(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  REM (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={480}
                  value={remMin}
                  onChange={(e) => setRemMin(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Bdenie (min)
                </label>
                <input
                  type="number"
                  min={0}
                  max={360}
                  value={awakeMin}
                  onChange={(e) => setAwakeMin(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Skóre (0–100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={sleepScore}
                  onChange={(e) => setSleepScore(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nočné HRV (ms)
                </label>
                <input
                  type="number"
                  min={10}
                  max={250}
                  value={hrvMs}
                  onChange={(e) => setHrvMs(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Pokoj. tep (bpm)
                </label>
                <input
                  type="number"
                  min={30}
                  max={120}
                  value={restingHr}
                  onChange={(e) => setRestingHr(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  SpO2 (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={70}
                  max={100}
                  value={spO2}
                  onChange={(e) => setSpO2(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Zrušiť
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
              >
                Uložiť spánok
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitActivity} className="p-6 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Dátum
                </label>
                <input
                  type="date"
                  required
                  value={actDate}
                  onChange={(e) => setActDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Čas štartu
                </label>
                <input
                  type="time"
                  value={actTime}
                  onChange={(e) => setActTime(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Šport
                </label>
                <select
                  value={sportType}
                  onChange={(e) => setSportType(e.target.value)}
                  className={inputClass}
                >
                  {SPORT_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Názov aktivity (voliteľné)
              </label>
              <input
                type="text"
                placeholder="napr. Tempový beh v parku"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Trvanie (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  required
                  value={durationMin}
                  onChange={(e) => setDurationMin(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Vzdialenosť (km)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  placeholder="voliteľné"
                  value={distanceKm}
                  onChange={(e) => setDistanceKm(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Priem. tep
                </label>
                <input
                  type="number"
                  min={40}
                  max={230}
                  value={avgHr}
                  onChange={(e) => setAvgHr(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Max. tep
                </label>
                <input
                  type="number"
                  min={50}
                  max={240}
                  value={maxHr}
                  onChange={(e) => setMaxHr(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Aeróbny TE (0–5)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={aeroTe}
                  onChange={(e) => setAeroTe(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Anaeróbny TE (0–5)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={anaeroTe}
                  onChange={(e) => setAnaeroTe(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Garmin záťaž
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  placeholder="auto výpočet"
                  value={explicitLoad}
                  onChange={(e) => setExplicitLoad(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Zrušiť
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
              >
                Uložiť aktivitu
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

import type { ActivityRecord, DailyLoadPoint, SleepRecord } from '../types/garmin';

export function formatDurationHM(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

export function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatDateSk(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${Number(parts[2])}.${Number(parts[1])}.${parts[0]}`;
}

export function formatShortDaySk(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${Number(parts[2])}.${Number(parts[1])}.`;
}

export function mergeSleepRecords(existing: SleepRecord[], incoming: SleepRecord[]): SleepRecord[] {
  const byDate = new Map<string, SleepRecord>();
  for (const item of existing) {
    byDate.set(item.date, item);
  }
  for (const item of incoming) {
    const prev = byDate.get(item.date);
    if (!prev) {
      byDate.set(item.date, item);
    } else {
      // Preserve non-null enrichment fields when merging
      byDate.set(item.date, {
        ...prev,
        ...item,
        sleepScore: item.sleepScore ?? prev.sleepScore,
        restingHeartRate: item.restingHeartRate ?? prev.restingHeartRate,
        hrvMs: item.hrvMs ?? prev.hrvMs,
        avgSpO2: item.avgSpO2 ?? prev.avgSpO2,
        avgRespiration: item.avgRespiration ?? prev.avgRespiration,
        avgStress: item.avgStress ?? prev.avgStress,
        bodyBatteryChange: item.bodyBatteryChange ?? prev.bodyBatteryChange,
      });
    }
  }
  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function mergeActivityRecords(
  existing: ActivityRecord[],
  incoming: ActivityRecord[],
): ActivityRecord[] {
  const byId = new Map<string, ActivityRecord>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const dCmp = b.date.localeCompare(a.date);
    if (dCmp !== 0) return dCmp;
    return (b.startTime ?? '').localeCompare(a.startTime ?? '');
  });
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getAcwrZone(acwr: number | null): DailyLoadPoint['acwrZone'] {
  if (acwr === null) return 'insufficient';
  if (acwr < 0.8) return 'low';
  if (acwr <= 1.3) return 'optimal';
  if (acwr <= 1.5) return 'caution';
  return 'overload';
}

export function getAcwrLabelSk(zone: DailyLoadPoint['acwrZone']): string {
  switch (zone) {
    case 'low':
      return 'Nízka záťaž';
    case 'optimal':
      return 'Optimálna zóna';
    case 'caution':
      return 'Zvýšená záťaž';
    case 'overload':
      return 'Preťaženie';
    default:
      return 'Málo dát';
  }
}

export function getIntensityLabelSk(zone: ActivityRecord['intensityZone']): string {
  switch (zone) {
    case 'low_aerobic':
      return 'Nízka aeróbna';
    case 'high_aerobic':
      return 'Vysoká aeróbna';
    case 'anaerobic':
      return 'Anaeróbna';
  }
}

export function buildDailySeries(
  sleeps: SleepRecord[],
  activities: ActivityRecord[],
  windowDays: number,
): DailyLoadPoint[] {
  if (sleeps.length === 0 && activities.length === 0) return [];

  const allDates: string[] = [];
  for (const s of sleeps) allDates.push(s.date);
  for (const a of activities) allDates.push(a.date);
  allDates.sort();

  const latestDate = allDates[allDates.length - 1];
  const sleepByDate = new Map<string, SleepRecord>();
  for (const s of sleeps) sleepByDate.set(s.date, s);

  const loadByDate = new Map<
    string,
    { total: number; low: number; high: number; anaero: number }
  >();
  for (const a of activities) {
    const cur = loadByDate.get(a.date) ?? { total: 0, low: 0, high: 0, anaero: 0 };
    cur.total += a.trainingLoad;
    if (a.intensityZone === 'low_aerobic') cur.low += a.trainingLoad;
    else if (a.intensityZone === 'high_aerobic') cur.high += a.trainingLoad;
    else cur.anaero += a.trainingLoad;
    loadByDate.set(a.date, cur);
  }

  // Generate 28 extra lookback days so rolling acute (7d) and chronic (28d) loads are accurate
  const totalSpan = windowDays + 28;
  const startIso = addDaysIso(latestDate, -(totalSpan - 1));
  const dailyTotals: { date: string; total: number; low: number; high: number; anaero: number }[] = [];

  for (let i = 0; i < totalSpan; i += 1) {
    const d = addDaysIso(startIso, i);
    const l = loadByDate.get(d) ?? { total: 0, low: 0, high: 0, anaero: 0 };
    dailyTotals.push({ date: d, ...l });
  }

  const series: DailyLoadPoint[] = [];
  for (let i = 28; i < dailyTotals.length; i += 1) {
    const entry = dailyTotals[i];
    let acute7 = 0;
    for (let j = i - 6; j <= i; j += 1) {
      acute7 += dailyTotals[j].total;
    }
    let chronic28Sum = 0;
    for (let j = i - 27; j <= i; j += 1) {
      chronic28Sum += dailyTotals[j].total;
    }
    const chronic7Equiv = Math.round(chronic28Sum / 4);
    const acwr = chronic7Equiv >= 20 ? Math.round((acute7 / chronic7Equiv) * 100) / 100 : null;
    const sleep = sleepByDate.get(entry.date);

    series.push({
      date: entry.date,
      label: formatShortDaySk(entry.date),
      dailyLoad: entry.total,
      acuteLoad: acute7,
      chronicLoad: chronic7Equiv,
      acwr,
      acwrZone: getAcwrZone(acwr),
      lowAerobicLoad: entry.low,
      highAerobicLoad: entry.high,
      anaerobicLoad: entry.anaero,
      sleepHours: sleep ? Math.round((sleep.totalSeconds / 3600) * 100) / 100 : null,
      sleepScore: sleep?.sleepScore ?? null,
      deepMinutes: sleep ? Math.round(sleep.deepSeconds / 60) : null,
      lightMinutes: sleep ? Math.round(sleep.lightSeconds / 60) : null,
      remMinutes: sleep ? Math.round(sleep.remSeconds / 60) : null,
      awakeMinutes: sleep ? Math.round(sleep.awakeSeconds / 60) : null,
      hrvMs: sleep?.hrvMs ?? null,
      restingHeartRate: sleep?.restingHeartRate ?? null,
    });
  }

  return series;
}

export interface AggregateStats {
  avgSleepSeconds: number | null;
  avgSleepScore: number | null;
  avgDeepPercent: number | null;
  avgRemPercent: number | null;
  avgLightPercent: number | null;
  avgSleepEfficiency: number | null;
  avgHrvMs: number | null;
  avgRestingHr: number | null;
  avgSpO2: number | null;
  avgRespiration: number | null;
  latestAcuteLoad: number;
  latestChronicLoad: number;
  latestAcwr: number | null;
  latestAcwrZone: DailyLoadPoint['acwrZone'];
  totalWindowLoad: number;
  lowAerobicLoad: number;
  highAerobicLoad: number;
  anaerobicLoad: number;
  activityCount: number;
  sleepCount: number;
  totalDurationSeconds: number;
  totalDistanceKm: number;
}

export function computeAggregateStats(
  series: DailyLoadPoint[],
  sleepsInWindow: SleepRecord[],
  activitiesInWindow: ActivityRecord[],
): AggregateStats {
  const sleepCount = sleepsInWindow.length;
  const avgSleepSeconds =
    sleepCount > 0
      ? Math.round(sleepsInWindow.reduce((sum, s) => sum + s.totalSeconds, 0) / sleepCount)
      : null;

  const scored = sleepsInWindow.filter((s) => s.sleepScore !== null);
  const avgSleepScore =
    scored.length > 0
      ? Math.round(scored.reduce((sum, s) => sum + (s.sleepScore ?? 0), 0) / scored.length)
      : null;

  let deepTotal = 0;
  let remTotal = 0;
  let lightTotal = 0;
  let awakeTotal = 0;
  for (const s of sleepsInWindow) {
    deepTotal += s.deepSeconds;
    remTotal += s.remSeconds;
    lightTotal += s.lightSeconds;
    awakeTotal += s.awakeSeconds;
  }
  const asleepSum = deepTotal + remTotal + lightTotal;
  const avgDeepPercent = asleepSum > 0 ? Math.round((deepTotal / asleepSum) * 100) : null;
  const avgRemPercent = asleepSum > 0 ? Math.round((remTotal / asleepSum) * 100) : null;
  const avgLightPercent = asleepSum > 0 ? Math.round((lightTotal / asleepSum) * 100) : null;
  const avgSleepEfficiency =
    asleepSum + awakeTotal > 0 ? Math.round((asleepSum / (asleepSum + awakeTotal)) * 100) : null;

  const withHrv = sleepsInWindow.filter((s) => s.hrvMs !== null);
  const avgHrvMs =
    withHrv.length > 0
      ? Math.round(withHrv.reduce((sum, s) => sum + (s.hrvMs ?? 0), 0) / withHrv.length)
      : null;

  const withRhr = sleepsInWindow.filter((s) => s.restingHeartRate !== null);
  const avgRestingHr =
    withRhr.length > 0
      ? Math.round(withRhr.reduce((sum, s) => sum + (s.restingHeartRate ?? 0), 0) / withRhr.length)
      : null;

  const withSpO2 = sleepsInWindow.filter((s) => s.avgSpO2 !== null);
  const avgSpO2 =
    withSpO2.length > 0
      ? Math.round((withSpO2.reduce((sum, s) => sum + (s.avgSpO2 ?? 0), 0) / withSpO2.length) * 10) / 10
      : null;

  const withResp = sleepsInWindow.filter((s) => s.avgRespiration !== null);
  const avgRespiration =
    withResp.length > 0
      ? Math.round(
          (withResp.reduce((sum, s) => sum + (s.avgRespiration ?? 0), 0) / withResp.length) * 10,
        ) / 10
      : null;

  const latest = series.length > 0 ? series[series.length - 1] : null;
  const lowAerobicLoad = activitiesInWindow
    .filter((a) => a.intensityZone === 'low_aerobic')
    .reduce((sum, a) => sum + a.trainingLoad, 0);
  const highAerobicLoad = activitiesInWindow
    .filter((a) => a.intensityZone === 'high_aerobic')
    .reduce((sum, a) => sum + a.trainingLoad, 0);
  const anaerobicLoad = activitiesInWindow
    .filter((a) => a.intensityZone === 'anaerobic')
    .reduce((sum, a) => sum + a.trainingLoad, 0);

  return {
    avgSleepSeconds,
    avgSleepScore,
    avgDeepPercent,
    avgRemPercent,
    avgLightPercent,
    avgSleepEfficiency,
    avgHrvMs,
    avgRestingHr,
    avgSpO2,
    avgRespiration,
    latestAcuteLoad: latest?.acuteLoad ?? 0,
    latestChronicLoad: latest?.chronicLoad ?? 0,
    latestAcwr: latest?.acwr ?? null,
    latestAcwrZone: latest?.acwrZone ?? 'insufficient',
    totalWindowLoad: lowAerobicLoad + highAerobicLoad + anaerobicLoad,
    lowAerobicLoad,
    highAerobicLoad,
    anaerobicLoad,
    activityCount: activitiesInWindow.length,
    sleepCount,
    totalDurationSeconds: activitiesInWindow.reduce((sum, a) => sum + a.durationSeconds, 0),
    totalDistanceKm:
      Math.round(activitiesInWindow.reduce((sum, a) => sum + (a.distanceKm ?? 0), 0) * 10) / 10,
  };
}

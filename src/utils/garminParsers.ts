import { unzipSync, strFromU8 } from 'fflate';
import type { ActivityRecord, ImportSummary, SleepRecord } from '../types/garmin';

const MAX_ZIP_ENTRIES = 2000;
const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_UNZIPPED_BYTES = 100 * 1024 * 1024;

function toNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.trim().replace(',', '.').replace(/[^0-9.-]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseDurationToSeconds(raw: string): number {
  const s = raw.trim();
  if (!s || s === '--') return 0;

  // Format: "7h 42m" or "7 h 42 min" or "42m"
  const hmMatch = s.match(/(?:(\d+)\s*h(?:od)?\.?\s*)?(?:(\d+)\s*m(?:in)?\.?)?(?:(\d+)\s*s)?/i);
  if (hmMatch && (s.includes('h') || s.includes('m')) && !s.includes(':')) {
    const h = Number(hmMatch[1] ?? 0);
    const m = Number(hmMatch[2] ?? 0);
    const sec = Number(hmMatch[3] ?? 0);
    if (h + m + sec > 0) return h * 3600 + m * 60 + sec;
  }

  // Format: HH:MM:SS or MM:SS
  const parts = s.split(':').map((p) => Number(p.replace(',', '.')));
  if (parts.every((p) => Number.isFinite(p))) {
    if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  }

  // Plain number: assume minutes if <= 1440 else seconds
  const num = toNum(s);
  if (num !== null && num > 0) {
    return num <= 24 ? Math.round(num * 3600) : num <= 1440 ? Math.round(num * 60) : Math.round(num);
  }
  return 0;
}

function normalizeDateString(raw: unknown): { date: string; time: string | null } | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return {
      date: d.toISOString().slice(0, 10),
      time: d.toISOString().slice(11, 16),
    };
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY-MM-DD HH:MM(:SS) or ISO string
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (iso) {
    return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, time: iso[4] ?? null };
  }

  // DD.MM.YYYY or D.M.YYYY (Slovak/European Garmin CSV exports)
  const eu = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}:\d{2}))?/);
  if (eu) {
    const dd = eu[1].padStart(2, '0');
    const mm = eu[2].padStart(2, '0');
    return { date: `${eu[3]}-${mm}-${dd}`, time: eu[4] ? eu[4].padStart(5, '0') : null };
  }

  // Fallback native Date parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    const hh = String(parsed.getHours()).padStart(2, '0');
    const min = String(parsed.getMinutes()).padStart(2, '0');
    return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
  }
  return null;
}

export function mapSportTypeSk(raw: string): string {
  const k = raw.toLowerCase();
  if (k.includes('beh') || k.includes('run')) return 'Beh';
  if (k.includes('cykl') || k.includes('bik') || k.includes('cycl')) return 'Cyklistika';
  if (k.includes('pláv') || k.includes('plav') || k.includes('swim')) return 'Plávanie';
  if (k.includes('silov') || k.includes('strength') || k.includes('gym') || k.includes('posil')) return 'Silový tréning';
  if (k.includes('turist') || k.includes('hik') || k.includes('trail')) return 'Turistika';
  if (k.includes('chôdz') || k.includes('chodz') || k.includes('walk')) return 'Chôdza';
  if (k.includes('vesl') || k.includes('row')) return 'Veslovanie';
  if (k.includes('lyž') || k.includes('lyz') || k.includes('ski')) return 'Lyžovanie';
  if (k.includes('jog') || k.includes('yog') || k.includes('pilates')) return 'Joga a mobilita';
  return raw.trim() ? raw.trim().replace(/_/g, ' ') : 'Tréning';
}

export function classifyIntensity(
  aerobicTE: number | null,
  anaerobicTE: number | null,
  avgHr: number | null,
): 'low_aerobic' | 'high_aerobic' | 'anaerobic' {
  if (anaerobicTE !== null && anaerobicTE >= 2.2) return 'anaerobic';
  if (aerobicTE !== null) {
    if (aerobicTE >= 3.2) return 'high_aerobic';
    return 'low_aerobic';
  }
  if (avgHr !== null) {
    if (avgHr >= 165) return 'anaerobic';
    if (avgHr >= 145) return 'high_aerobic';
  }
  return 'low_aerobic';
}

export function estimateLoad(
  explicitLoad: number | null,
  durationSeconds: number,
  aerobicTE: number | null,
  anaerobicTE: number | null,
  avgHr: number | null,
): number {
  if (explicitLoad !== null && explicitLoad > 0) return Math.round(explicitLoad);
  const mins = Math.max(1, durationSeconds / 60);
  const factor =
    aerobicTE !== null || anaerobicTE !== null
      ? Math.max(0.8, (aerobicTE ?? 1.5) * 0.7 + (anaerobicTE ?? 0) * 0.9)
      : avgHr !== null
        ? Math.max(0.7, (avgHr - 90) / 35)
        : 1.4;
  return Math.max(5, Math.round(mins * factor * 1.15));
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  // Detect semicolon vs comma delimiter on first line
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) =>
    h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, ''),
  );
  for (const c of candidates) {
    const target = c
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
    const exact = normalized.findIndex((h) => h === target);
    if (exact >= 0) return exact;
  }
  for (const c of candidates) {
    const target = c
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
    const partial = normalized.findIndex((h) => h.includes(target));
    if (partial >= 0) return partial;
  }
  return -1;
}

function parseCsvContent(
  text: string,
  sleeps: SleepRecord[],
  activities: ActivityRecord[],
): void {
  const rows = parseCsvRows(text);
  if (rows.length < 2) return;
  const headers = rows[0];

  const isSleepCsv =
    findHeaderIndex(headers, ['deepsleep', 'hlbokyspanok', 'hlboky', 'sleepscore', 'skorespanku', 'remsleep', 'rem']) >= 0;

  if (isSleepCsv) {
    const idxDate = findHeaderIndex(headers, ['date', 'datum', 'calendardate', 'den']);
    const idxScore = findHeaderIndex(headers, ['sleepscore', 'skorespanku', 'score', 'skore']);
    const idxDuration = findHeaderIndex(headers, ['duration', 'trvanie', 'totalsleep', 'celkovyspanok', 'spanok']);
    const idxDeep = findHeaderIndex(headers, ['deep', 'deepsleep', 'hlboky', 'hlbokyspanok']);
    const idxLight = findHeaderIndex(headers, ['light', 'lightsleep', 'lahky', 'lahkyspanok']);
    const idxRem = findHeaderIndex(headers, ['rem', 'remsleep', 'remspanok']);
    const idxAwake = findHeaderIndex(headers, ['awake', 'bdenie', 'hore']);
    const idxHrv = findHeaderIndex(headers, ['hrv', 'overnighthrv', 'vst']);
    const idxRhr = findHeaderIndex(headers, ['restinghr', 'rhr', 'pokojovytep', 'kludovytep']);
    const idxSpO2 = findHeaderIndex(headers, ['spo2', 'pulseox', 'okyslicenie']);
    const idxResp = findHeaderIndex(headers, ['respiration', 'dychanie', 'resp']);
    const idxBed = findHeaderIndex(headers, ['bedtime', 'starttime', 'zaciatok', 'zaspatie']);
    const idxWake = findHeaderIndex(headers, ['waketime', 'endtime', 'koniec', 'prebudenie']);

    for (let r = 1; r < rows.length; r += 1) {
      const row = rows[r];
      const dt = normalizeDateString(idxDate >= 0 ? row[idxDate] : row[0]);
      if (!dt) continue;

      const deepSeconds = idxDeep >= 0 ? parseDurationToSeconds(row[idxDeep] ?? '') : 0;
      const lightSeconds = idxLight >= 0 ? parseDurationToSeconds(row[idxLight] ?? '') : 0;
      const remSeconds = idxRem >= 0 ? parseDurationToSeconds(row[idxRem] ?? '') : 0;
      const awakeSeconds = idxAwake >= 0 ? parseDurationToSeconds(row[idxAwake] ?? '') : 0;
      const explicitTotal = idxDuration >= 0 ? parseDurationToSeconds(row[idxDuration] ?? '') : 0;
      const stageSum = deepSeconds + lightSeconds + remSeconds;
      const totalSeconds = Math.max(explicitTotal, stageSum);
      if (totalSeconds <= 0) continue;

      const score = idxScore >= 0 ? toNum(row[idxScore]) : null;
      sleeps.push({
        id: `import-sleep-${dt.date}`,
        date: dt.date,
        startTime: idxBed >= 0 && row[idxBed] ? row[idxBed].slice(0, 5) : null,
        endTime: idxWake >= 0 && row[idxWake] ? row[idxWake].slice(0, 5) : null,
        totalSeconds,
        deepSeconds: stageSum > 0 ? deepSeconds : Math.round(totalSeconds * 0.2),
        lightSeconds: stageSum > 0 ? lightSeconds : Math.round(totalSeconds * 0.56),
        remSeconds: stageSum > 0 ? remSeconds : Math.round(totalSeconds * 0.24),
        awakeSeconds,
        sleepScore: score !== null ? Math.min(100, Math.max(0, Math.round(score))) : null,
        restingHeartRate: idxRhr >= 0 ? toNum(row[idxRhr]) : null,
        hrvMs: idxHrv >= 0 ? toNum(row[idxHrv]) : null,
        avgSpO2: idxSpO2 >= 0 ? toNum(row[idxSpO2]) : null,
        avgRespiration: idxResp >= 0 ? toNum(row[idxResp]) : null,
        avgStress: null,
        bodyBatteryChange: null,
        source: 'garmin_import',
      });
    }
    return;
  }

  // Garmin Connect Activities.csv (EN / SK / CZ)
  const idxType = findHeaderIndex(headers, ['activitytype', 'typaktivity', 'sport', 'typ']);
  const idxDate = findHeaderIndex(headers, ['date', 'datum', 'zaciatok']);
  const idxTitle = findHeaderIndex(headers, ['title', 'nazov', 'activityname', 'meno']);
  const idxDist = findHeaderIndex(headers, ['distance', 'vzdialenost']);
  const idxCal = findHeaderIndex(headers, ['calories', 'kalorie']);
  const idxTime = findHeaderIndex(headers, ['time', 'cas', 'duration', 'trvanie', 'movingtime']);
  const idxAvgHr = findHeaderIndex(headers, ['avghr', 'priemtf', 'priemernyt', 'averagehr', 'priemst']);
  const idxMaxHr = findHeaderIndex(headers, ['maxhr', 'maxtf', 'maximalnyt', 'maxst']);
  const idxAeroTe = findHeaderIndex(headers, ['aerobicte', 'aerobnyte', 'aerobnytreningovyefekt']);
  const idxAnaeroTe = findHeaderIndex(headers, ['anaerobicte', 'anaerobnyte', 'anaerobnytreningovyefekt']);
  const idxLoad = findHeaderIndex(headers, ['trainingload', 'treningovazataz', 'exerciseload', 'trainingstressscore', 'tss', 'zataz']);

  if (idxDate < 0) return;

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const dt = normalizeDateString(row[idxDate]);
    if (!dt) continue;

    const rawType = idxType >= 0 ? row[idxType] ?? '' : 'Tréning';
    const sportType = mapSportTypeSk(rawType);
    const title = (idxTitle >= 0 && row[idxTitle] ? row[idxTitle] : sportType).slice(0, 120);
    const durationSeconds = idxTime >= 0 ? Math.max(60, parseDurationToSeconds(row[idxTime] ?? '')) : 1800;
    const distanceKm = idxDist >= 0 ? toNum(row[idxDist]) : null;
    const calories = idxCal >= 0 ? toNum(row[idxCal]) : null;
    const avgHr = idxAvgHr >= 0 ? toNum(row[idxAvgHr]) : null;
    const maxHr = idxMaxHr >= 0 ? toNum(row[idxMaxHr]) : null;
    const aeroTe = idxAeroTe >= 0 ? toNum(row[idxAeroTe]) : null;
    const anaeroTe = idxAnaeroTe >= 0 ? toNum(row[idxAnaeroTe]) : null;
    const explicitLoad = idxLoad >= 0 ? toNum(row[idxLoad]) : null;

    activities.push({
      id: `import-act-${dt.date}-${r}-${durationSeconds}`,
      date: dt.date,
      startTime: dt.time,
      title,
      sportType,
      durationSeconds,
      distanceKm: distanceKm !== null ? Math.round(distanceKm * 100) / 100 : null,
      calories: calories !== null ? Math.round(calories) : null,
      avgHeartRate: avgHr !== null ? Math.round(avgHr) : null,
      maxHeartRate: maxHr !== null ? Math.round(maxHr) : null,
      trainingLoad: estimateLoad(explicitLoad, durationSeconds, aeroTe, anaeroTe, avgHr),
      aerobicTE: aeroTe !== null ? Math.round(aeroTe * 10) / 10 : null,
      anaerobicTE: anaeroTe !== null ? Math.round(anaeroTe * 10) / 10 : null,
      intensityZone: classifyIntensity(aeroTe, anaeroTe, avgHr),
      source: 'garmin_import',
    });
  }
}

function parseGarminSleepObject(item: Record<string, unknown>): SleepRecord | null {
  const deepSeconds = Math.max(
    0,
    Math.round(toNum(item.deepSleepSeconds) ?? toNum(item.deepSleepDurationInSeconds) ?? 0),
  );
  const lightSeconds = Math.max(
    0,
    Math.round(toNum(item.lightSleepSeconds) ?? toNum(item.lightSleepDurationInSeconds) ?? 0),
  );
  const remSeconds = Math.max(
    0,
    Math.round(toNum(item.remSleepSeconds) ?? toNum(item.remSleepInSeconds) ?? 0),
  );
  const awakeSeconds = Math.max(
    0,
    Math.round(toNum(item.awakeSleepSeconds) ?? toNum(item.awakeDurationInSeconds) ?? 0),
  );

  const stageSum = deepSeconds + lightSeconds + remSeconds;
  const totalSeconds = Math.max(
    Math.round(toNum(item.totalSeconds) ?? toNum(item.durationInSeconds) ?? toNum(item.sleepTimeSeconds) ?? 0),
    stageSum,
  );
  if (totalSeconds <= 0) return null;

  const startDt = normalizeDateString(item.sleepStartTimestampGMT ?? item.sleepStartTimestampLocal ?? item.startTimeInSeconds);
  const endDt = normalizeDateString(item.sleepEndTimestampGMT ?? item.sleepEndTimestampLocal);
  const calDt = normalizeDateString(item.calendarDate ?? item.date);
  const date = calDt?.date ?? endDt?.date ?? startDt?.date;
  if (!date) return null;

  const sleepScores =
    item.sleepScores && typeof item.sleepScores === 'object'
      ? (item.sleepScores as Record<string, unknown>)
      : null;
  const overall =
    sleepScores?.overall && typeof sleepScores.overall === 'object'
      ? (sleepScores.overall as Record<string, unknown>)
      : item.overallSleepScore && typeof item.overallSleepScore === 'object'
        ? (item.overallSleepScore as Record<string, unknown>)
        : null;

  const score = toNum(overall?.value) ?? toNum(sleepScores?.overallScore) ?? toNum(item.sleepScore);

  return {
    id: typeof item.id === 'string' ? item.id : `import-sleep-${date}`,
    date,
    startTime: typeof item.startTime === 'string' ? item.startTime : startDt?.time ?? null,
    endTime: typeof item.endTime === 'string' ? item.endTime : endDt?.time ?? null,
    totalSeconds,
    deepSeconds,
    lightSeconds,
    remSeconds,
    awakeSeconds,
    sleepScore: score !== null ? Math.min(100, Math.max(0, Math.round(score))) : null,
    restingHeartRate: toNum(item.restingHeartRate) ?? toNum(item.restingHeartRateInBeatsPerMinute),
    hrvMs: toNum(item.hrvMs) ?? toNum(item.avgOvernightHrv),
    avgSpO2: toNum(item.avgSpO2) ?? toNum(item.averageSpO2Value) ?? toNum(item.spo2SleepSummary),
    avgRespiration: toNum(item.avgRespiration) ?? toNum(item.averageRespirationValue),
    avgStress: toNum(item.avgStress) ?? toNum(item.avgSleepStress),
    bodyBatteryChange: toNum(item.bodyBatteryChange),
    source: 'garmin_import',
  };
}

function parseGarminActivityObject(item: Record<string, unknown>): ActivityRecord | null {
  const dt = normalizeDateString(
    item.startTimeLocal ?? item.startTimeGmt ?? item.startTimeInSeconds ?? item.date,
  );
  if (!dt) return null;

  const rawDuration = toNum(item.durationSeconds) ?? toNum(item.durationInSeconds) ?? toNum(item.duration) ?? 0;
  // Garmin summarizedActivities.json stores duration in milliseconds (e.g., 3120000)
  const durationSeconds = Math.max(
    60,
    Math.round(rawDuration > 86400 ? rawDuration / 1000 : rawDuration),
  );

  const rawDist = toNum(item.distanceKm) ?? null;
  let distanceKm = rawDist;
  if (distanceKm === null) {
    const distMeters = toNum(item.distanceInMeters) ?? toNum(item.distance);
    if (distMeters !== null && distMeters > 0) {
      // Garmin summarizedActivities stores distance in centimeters (e.g., 1050000 for 10.5km)
      distanceKm =
        distMeters > 200000 ? distMeters / 100000 : distMeters > 500 ? distMeters / 1000 : distMeters;
      distanceKm = Math.round(distanceKm * 100) / 100;
    }
  }

  const avgHr = toNum(item.avgHeartRate) ?? toNum(item.avgHr) ?? toNum(item.averageHeartRateInBeatsPerMinute);
  const maxHr = toNum(item.maxHeartRate) ?? toNum(item.maxHr) ?? toNum(item.maxHeartRateInBeatsPerMinute);
  const aeroTe = toNum(item.aerobicTE) ?? toNum(item.aerobicTrainingEffect);
  const anaeroTe = toNum(item.anaerobicTE) ?? toNum(item.anaerobicTrainingEffect);
  const explicitLoad =
    toNum(item.trainingLoad) ??
    toNum(item.activityTrainingLoad) ??
    toNum(item.trainingStressScore);

  const rawSport =
    typeof item.sportType === 'string'
      ? item.sportType
      : typeof item.activityType === 'string'
        ? item.activityType
        : 'Tréning';
  const sportType = mapSportTypeSk(rawSport);
  const title =
    typeof item.title === 'string' && item.title.trim()
      ? item.title.trim().slice(0, 120)
      : typeof item.name === 'string' && item.name.trim()
        ? item.name.trim().slice(0, 120)
        : typeof item.activityName === 'string' && item.activityName.trim()
          ? item.activityName.trim().slice(0, 120)
          : sportType;

  const actId =
    typeof item.id === 'string'
      ? item.id
      : item.activityId !== undefined
        ? `import-act-${String(item.activityId)}`
        : `import-act-${dt.date}-${durationSeconds}-${title.slice(0, 16)}`;

  return {
    id: actId,
    date: dt.date,
    startTime: typeof item.startTime === 'string' ? item.startTime : dt.time,
    title,
    sportType,
    durationSeconds,
    distanceKm,
    calories: toNum(item.calories) ?? toNum(item.activeKilocalories),
    avgHeartRate: avgHr !== null ? Math.round(avgHr) : null,
    maxHeartRate: maxHr !== null ? Math.round(maxHr) : null,
    trainingLoad: estimateLoad(explicitLoad, durationSeconds, aeroTe, anaeroTe, avgHr),
    aerobicTE: aeroTe !== null ? Math.round(aeroTe * 10) / 10 : null,
    anaerobicTE: anaeroTe !== null ? Math.round(anaeroTe * 10) / 10 : null,
    intensityZone: classifyIntensity(aeroTe, anaeroTe, avgHr),
    source: 'garmin_import',
  };
}

function parseJsonContent(
  text: string,
  sleeps: SleepRecord[],
  activities: ActivityRecord[],
  dailyEnrichments: Map<string, { rhr?: number; bodyBattery?: number; hrv?: number }>,
): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return;
  }

  // Case 1: Kadencia backup format { sleeps: [...], activities: [...] }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.sleeps)) {
      for (const s of obj.sleeps) {
        if (s && typeof s === 'object') {
          const rec = parseGarminSleepObject(s as Record<string, unknown>);
          if (rec) sleeps.push(rec);
        }
      }
    }
    if (Array.isArray(obj.activities)) {
      for (const a of obj.activities) {
        if (a && typeof a === 'object') {
          const rec = parseGarminActivityObject(a as Record<string, unknown>);
          if (rec) activities.push(rec);
        }
      }
    }
    if (Array.isArray(obj.summarizedActivitiesExport)) {
      for (const a of obj.summarizedActivitiesExport) {
        if (a && typeof a === 'object') {
          const rec = parseGarminActivityObject(a as Record<string, unknown>);
          if (rec) activities.push(rec);
        }
      }
    }
    return;
  }

  if (!Array.isArray(parsed)) return;

  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;

    // Garmin summarizedActivitiesExport wrapper inside an array
    if (Array.isArray(obj.summarizedActivitiesExport)) {
      for (const a of obj.summarizedActivitiesExport) {
        if (a && typeof a === 'object') {
          const rec = parseGarminActivityObject(a as Record<string, unknown>);
          if (rec) activities.push(rec);
        }
      }
      continue;
    }

    // Garmin Sleep JSON (*_sleepData.json or Wellness sleeps)
    if (
      'deepSleepSeconds' in obj ||
      'deepSleepDurationInSeconds' in obj ||
      'sleepScores' in obj ||
      'totalSeconds' in obj
    ) {
      const rec = parseGarminSleepObject(obj);
      if (rec) sleeps.push(rec);
      continue;
    }

    // Garmin UDSFile (User Daily Summary) for resting HR & Body Battery enrichment
    if ('calendarDate' in obj && ('restingHeartRate' in obj || 'bodyBattery' in obj || 'hrvValue' in obj)) {
      const dt = normalizeDateString(obj.calendarDate);
      if (dt) {
        const current = dailyEnrichments.get(dt.date) ?? {};
        const rhr = toNum(obj.restingHeartRate);
        const hrv = toNum(obj.hrvValue) ?? toNum(obj.weeklyAvg);
        const bb =
          obj.bodyBattery && typeof obj.bodyBattery === 'object'
            ? toNum((obj.bodyBattery as Record<string, unknown>).chargedValue)
            : null;
        if (rhr !== null) current.rhr = Math.round(rhr);
        if (hrv !== null) current.hrv = Math.round(hrv);
        if (bb !== null) current.bodyBattery = Math.round(bb);
        dailyEnrichments.set(dt.date, current);
      }
      continue;
    }

    // Garmin Activity object
    if ('activityType' in obj || 'sportType' in obj || 'activityTrainingLoad' in obj || 'trainingLoad' in obj) {
      const rec = parseGarminActivityObject(obj);
      if (rec) activities.push(rec);
    }
  }
}

export async function parseUploadedGarminFiles(
  files: FileList | File[],
): Promise<{ sleeps: SleepRecord[]; activities: ActivityRecord[]; summary: ImportSummary }> {
  const sleeps: SleepRecord[] = [];
  const activities: ActivityRecord[] = [];
  const dailyEnrichments = new Map<string, { rhr?: number; bodyBattery?: number; hrv?: number }>();
  const fileNames: string[] = [];
  const warnings: string[] = [];
  let skippedFiles = 0;

  const list = Array.from(files);

  for (const file of list) {
    fileNames.push(file.name);
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.zip')) {
      try {
        const buffer = new Uint8Array(await file.arrayBuffer());
        const entries = unzipSync(buffer, {
          filter: (info) => {
            const p = info.name.toLowerCase();
            if (!(p.endsWith('.json') || p.endsWith('.csv'))) return false;
            if (info.originalSize > MAX_SINGLE_FILE_BYTES) return false;
            return (
              p.includes('sleep') ||
              p.includes('activity') ||
              p.includes('activities') ||
              p.includes('udsfile') ||
              p.includes('hrv') ||
              p.includes('load') ||
              p.endsWith('.csv')
            );
          },
        });

        const entryKeys = Object.keys(entries);
        if (entryKeys.length > MAX_ZIP_ENTRIES) {
          warnings.push(`Archív ${file.name} obsahuje príliš veľa súborov — spracovaných bolo prvých ${MAX_ZIP_ENTRIES}.`);
        }

        let totalBytes = 0;
        for (const key of entryKeys.slice(0, MAX_ZIP_ENTRIES)) {
          const data = entries[key];
          totalBytes += data.byteLength;
          if (totalBytes > MAX_TOTAL_UNZIPPED_BYTES) {
            warnings.push(`Archív ${file.name} presiahol limit 100 MB rozbalených dát.`);
            break;
          }
          const text = strFromU8(data);
          if (key.toLowerCase().endsWith('.json')) {
            parseJsonContent(text, sleeps, activities, dailyEnrichments);
          } else if (key.toLowerCase().endsWith('.csv')) {
            parseCsvContent(text, sleeps, activities);
          }
        }
      } catch {
        warnings.push(`Nepodarilo sa rozbaliť ZIP archív ${file.name}.`);
        skippedFiles += 1;
      }
    } else if (lower.endsWith('.json')) {
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        warnings.push(`Súbor ${file.name} presahuje limit 25 MB.`);
        skippedFiles += 1;
        continue;
      }
      const text = await file.text();
      parseJsonContent(text, sleeps, activities, dailyEnrichments);
    } else if (lower.endsWith('.csv')) {
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        warnings.push(`Súbor ${file.name} presahuje limit 25 MB.`);
        skippedFiles += 1;
        continue;
      }
      const text = await file.text();
      parseCsvContent(text, sleeps, activities);
    } else {
      skippedFiles += 1;
      warnings.push(`Nepodporovaný formát súboru: ${file.name} (podporované: .zip, .json, .csv).`);
    }
  }

  // Enrich parsed sleeps with resting HR / HRV / Body Battery from UDSFile JSONs
  for (const s of sleeps) {
    const enrich = dailyEnrichments.get(s.date);
    if (!enrich) continue;
    if (s.restingHeartRate === null && enrich.rhr !== undefined) s.restingHeartRate = enrich.rhr;
    if (s.hrvMs === null && enrich.hrv !== undefined) s.hrvMs = enrich.hrv;
    if (s.bodyBatteryChange === null && enrich.bodyBattery !== undefined) s.bodyBatteryChange = enrich.bodyBattery;
  }

  return {
    sleeps,
    activities,
    summary: {
      fileNames,
      sleepsAdded: sleeps.length,
      activitiesAdded: activities.length,
      skippedFiles,
      warnings,
    },
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSleepCsvTemplate(): void {
  const csv = [
    'Date,Bedtime,WakeTime,Duration,Deep,Light,REM,Awake,SleepScore,HRV,RestingHR,SpO2,Respiration',
    '2026-12-01,22:45,06:30,7h 45m,1h 32m,4h 18m,1h 55m,18m,84,62,49,97,14.2',
  ].join('\n');
  triggerFileDownload('garmin-spanok-sablona.csv', csv, 'text/csv;charset=utf-8');
}

export function downloadActivitiesCsvTemplate(): void {
  const csv = [
    'Activity Type,Date,Title,Distance,Calories,Time,Avg HR,Max HR,Aerobic TE,Anaerobic TE,Training Load',
    'Running,2026-12-01 07:30,Ranný tempový beh,10.2,645,00:49:15,154,176,3.6,1.4,118',
  ].join('\n');
  triggerFileDownload('garmin-aktivity-sablona.csv', csv, 'text/csv;charset=utf-8');
}

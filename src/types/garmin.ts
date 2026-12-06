export type DataSource = 'garmin_api' | 'garmin_import' | 'manual';

export interface SleepRecord {
  id: string;
  date: string; // YYYY-MM-DD (calendar date of wake-up)
  startTime: string | null; // HH:MM
  endTime: string | null; // HH:MM
  totalSeconds: number;
  deepSeconds: number;
  lightSeconds: number;
  remSeconds: number;
  awakeSeconds: number;
  sleepScore: number | null; // 0-100
  restingHeartRate: number | null; // bpm
  hrvMs: number | null; // ms (overnight average HRV)
  avgSpO2: number | null; // %
  avgRespiration: number | null; // brpm
  avgStress: number | null; // 0-100
  bodyBatteryChange: number | null; // + points overnight
  source: DataSource;
}

export interface ActivityRecord {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM
  title: string;
  sportType: string; // e.g., Beh, Cyklistika, Plávanie, Silový tréning, Turistika
  durationSeconds: number;
  distanceKm: number | null;
  calories: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  trainingLoad: number; // Garmin Exercise Load (EPOC-based)
  aerobicTE: number | null; // 0.0 - 5.0
  anaerobicTE: number | null; // 0.0 - 5.0
  intensityZone: 'low_aerobic' | 'high_aerobic' | 'anaerobic';
  source: DataSource;
}

export interface DailyLoadPoint {
  date: string;
  label: string;
  dailyLoad: number;
  acuteLoad: number; // 7-day rolling load
  chronicLoad: number; // 28-day rolling baseline (scaled to 7-day equivalent for ACWR)
  acwr: number | null; // Acute:Chronic Workload Ratio
  acwrZone: 'low' | 'optimal' | 'caution' | 'overload' | 'insufficient';
  lowAerobicLoad: number;
  highAerobicLoad: number;
  anaerobicLoad: number;
  sleepHours: number | null;
  sleepScore: number | null;
  deepMinutes: number | null;
  lightMinutes: number | null;
  remMinutes: number | null;
  awakeMinutes: number | null;
  hrvMs: number | null;
  restingHeartRate: number | null;
}

export interface GarminConnectionConfig {
  configured: boolean;
  redirectUri: string;
  webhookSleepsUrl: string;
  webhookActivitiesUrl: string;
  webhookDailiesUrl: string;
}

export interface GarminSessionStatus {
  connected: boolean;
  garminUserId: string | null;
  lastSyncedAt: string | null;
  webhookBufferedSleeps: number;
  webhookBufferedActivities: number;
}

export interface ImportSummary {
  fileNames: string[];
  sleepsAdded: number;
  activitiesAdded: number;
  skippedFiles: number;
  warnings: string[];
}

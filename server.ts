import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const GARMIN_AUTH_URL = 'https://connect.garmin.com/oauth2Confirm';
const GARMIN_TOKEN_URL = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const GARMIN_WELLNESS_BASE = 'https://apis.garmin.com/wellness-api/rest';

interface PendingOAuthState {
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
}

interface GarminSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  garminUserId: string | null;
  lastSyncedAt: string | null;
  createdAt: number;
}

interface NormalizedSleep {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  totalSeconds: number;
  deepSeconds: number;
  lightSeconds: number;
  remSeconds: number;
  awakeSeconds: number;
  sleepScore: number | null;
  restingHeartRate: number | null;
  hrvMs: number | null;
  avgSpO2: number | null;
  avgRespiration: number | null;
  avgStress: number | null;
  bodyBatteryChange: number | null;
  source: 'garmin_api';
}

interface NormalizedActivity {
  id: string;
  date: string;
  startTime: string | null;
  title: string;
  sportType: string;
  durationSeconds: number;
  distanceKm: number | null;
  calories: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  trainingLoad: number;
  aerobicTE: number | null;
  anaerobicTE: number | null;
  intensityZone: 'low_aerobic' | 'high_aerobic' | 'anaerobic';
  source: 'garmin_api';
}

// In-memory server stores (never written to client storage or plaintext disk)
const pendingStates = new Map<string, PendingOAuthState>();
const sessions = new Map<string, GarminSession>();
const webhookSleepBuffer = new Map<string, NormalizedSleep[]>();
const webhookActivityBuffer = new Map<string, NormalizedActivity[]>();

const MAX_PENDING_STATES = 200;
const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_BUFFER_PER_USER = 500;

function getAppBaseUrl(): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

function getRedirectUri(): string {
  return `${getAppBaseUrl()}/auth/garmin/callback`;
}

function isGarminConfigured(): boolean {
  const clientId = process.env.GARMIN_CLIENT_ID?.trim();
  const clientSecret = process.env.GARMIN_CLIENT_SECRET?.trim();
  return Boolean(clientId && clientSecret);
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function prunePendingStates(): void {
  const now = Date.now();
  for (const [key, value] of pendingStates.entries()) {
    if (now - value.createdAt > STATE_TTL_MS) {
      pendingStates.delete(key);
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice(7).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return null;
  }
  return token;
}

function requireGarminSession(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Chýba autorizácia Garmin relácie.' });
    return;
  }
  const session = sessions.get(token);
  if (!session) {
    res.status(401).json({ error: 'Neplatná alebo expirovaná Garmin relácia.' });
    return;
  }
  (req as Request & { garminToken?: string; garminSession?: GarminSession }).garminToken = token;
  (req as Request & { garminToken?: string; garminSession?: GarminSession }).garminSession = session;
  next();
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function epochToDateAndTime(epochSeconds: number | null, offsetSeconds = 0): { date: string; time: string } | null {
  if (epochSeconds === null || !Number.isFinite(epochSeconds)) return null;
  const ms = epochSeconds > 1e12 ? epochSeconds : epochSeconds * 1000;
  const d = new Date(ms + offsetSeconds * 1000);
  if (Number.isNaN(d.getTime())) return null;
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}

function mapGarminSportType(rawType: string): string {
  const key = rawType.toLowerCase();
  if (key.includes('run')) return 'Beh';
  if (key.includes('cycl') || key.includes('bik')) return 'Cyklistika';
  if (key.includes('swim')) return 'Plávanie';
  if (key.includes('strength') || key.includes('gym') || key.includes('weight')) return 'Silový tréning';
  if (key.includes('hik') || key.includes('trail')) return 'Turistika';
  if (key.includes('walk')) return 'Chôdza';
  if (key.includes('row')) return 'Veslovanie';
  if (key.includes('ski')) return 'Lyžovanie';
  if (key.includes('yoga') || key.includes('pilates')) return 'Joga a mobilita';
  return rawType ? rawType.replace(/_/g, ' ') : 'Tréning';
}

function classifyIntensityZone(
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

function estimateTrainingLoad(
  explicitLoad: number | null,
  durationSeconds: number,
  aerobicTE: number | null,
  anaerobicTE: number | null,
  avgHr: number | null,
): number {
  if (explicitLoad !== null && explicitLoad > 0) {
    return Math.round(explicitLoad);
  }
  const minutes = Math.max(1, durationSeconds / 60);
  const teFactor =
    aerobicTE !== null || anaerobicTE !== null
      ? Math.max(0.8, (aerobicTE ?? 1.5) * 0.7 + (anaerobicTE ?? 0) * 0.9)
      : avgHr !== null
        ? Math.max(0.7, (avgHr - 90) / 35)
        : 1.4;
  return Math.max(5, Math.round(minutes * teFactor * 1.15));
}

function normalizeGarminSleepPayload(item: Record<string, unknown>): NormalizedSleep | null {
  const offset = toFiniteNumber(item.startTimeOffsetInSeconds) ?? 0;
  const startSec = toFiniteNumber(item.startTimeInSeconds);
  const durationSec = toFiniteNumber(item.durationInSeconds) ?? 0;
  const deepSeconds = Math.max(0, Math.round(toFiniteNumber(item.deepSleepDurationInSeconds) ?? toFiniteNumber(item.deepSleepSeconds) ?? 0));
  const lightSeconds = Math.max(0, Math.round(toFiniteNumber(item.lightSleepDurationInSeconds) ?? toFiniteNumber(item.lightSleepSeconds) ?? 0));
  const remSeconds = Math.max(0, Math.round(toFiniteNumber(item.remSleepInSeconds) ?? toFiniteNumber(item.remSleepSeconds) ?? 0));
  const awakeSeconds = Math.max(0, Math.round(toFiniteNumber(item.awakeDurationInSeconds) ?? toFiniteNumber(item.awakeSleepSeconds) ?? 0));

  const totalSeconds = Math.max(
    Math.round(durationSec),
    deepSeconds + lightSeconds + remSeconds,
  );
  if (totalSeconds <= 0) return null;

  const startDt = epochToDateAndTime(startSec, offset);
  const endDt = startSec !== null ? epochToDateAndTime(startSec + totalSeconds + awakeSeconds, offset) : null;
  const calendarDate =
    typeof item.calendarDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.calendarDate)
      ? item.calendarDate
      : endDt?.date ?? startDt?.date ?? null;

  if (!calendarDate) return null;

  const overallScoreObj =
    item.overallSleepScore && typeof item.overallSleepScore === 'object'
      ? (item.overallSleepScore as Record<string, unknown>)
      : null;
  const sleepScoresObj =
    item.sleepScores && typeof item.sleepScores === 'object'
      ? (item.sleepScores as Record<string, unknown>)
      : null;
  const nestedOverall =
    sleepScoresObj?.overall && typeof sleepScoresObj.overall === 'object'
      ? (sleepScoresObj.overall as Record<string, unknown>)
      : null;

  const sleepScore =
    toFiniteNumber(overallScoreObj?.value) ??
    toFiniteNumber(nestedOverall?.value) ??
    toFiniteNumber(item.sleepScore);

  const summaryId = typeof item.summaryId === 'string' ? item.summaryId : `api-sleep-${calendarDate}`;

  return {
    id: summaryId,
    date: calendarDate,
    startTime: startDt?.time ?? null,
    endTime: endDt?.time ?? null,
    totalSeconds,
    deepSeconds,
    lightSeconds,
    remSeconds,
    awakeSeconds,
    sleepScore: sleepScore !== null ? Math.min(100, Math.max(0, Math.round(sleepScore))) : null,
    restingHeartRate: toFiniteNumber(item.restingHeartRateInBeatsPerMinute) ?? toFiniteNumber(item.restingHeartRate),
    hrvMs: toFiniteNumber(item.avgOvernightHrv) ?? toFiniteNumber(item.hrvStatus),
    avgSpO2: toFiniteNumber(item.averageSpO2Value),
    avgRespiration: toFiniteNumber(item.averageRespirationValue),
    avgStress: toFiniteNumber(item.avgSleepStress),
    bodyBatteryChange: toFiniteNumber(item.bodyBatteryChange),
    source: 'garmin_api',
  };
}

function normalizeGarminActivityPayload(item: Record<string, unknown>): NormalizedActivity | null {
  const offset = toFiniteNumber(item.startTimeOffsetInSeconds) ?? 0;
  const startSec = toFiniteNumber(item.startTimeInSeconds);
  const startDt = epochToDateAndTime(startSec, offset);
  const date = startDt?.date ?? (typeof item.calendarDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.calendarDate) ? item.calendarDate : null);
  if (!date) return null;

  const durationSeconds = Math.max(60, Math.round(toFiniteNumber(item.durationInSeconds) ?? toFiniteNumber(item.duration) ?? 0));
  const distanceMeters = toFiniteNumber(item.distanceInMeters);
  const avgHr = toFiniteNumber(item.averageHeartRateInBeatsPerMinute);
  const maxHr = toFiniteNumber(item.maxHeartRateInBeatsPerMinute);
  const aerobicTE = toFiniteNumber(item.aerobicTrainingEffect);
  const anaerobicTE = toFiniteNumber(item.anaerobicTrainingEffect);
  const explicitLoad =
    toFiniteNumber(item.activityTrainingLoad) ??
    toFiniteNumber(item.trainingLoad) ??
    toFiniteNumber(item.trainingStressScore);

  const rawSport = typeof item.activityType === 'string' ? item.activityType : 'OTHER';
  const sportType = mapGarminSportType(rawSport);
  const title =
    typeof item.activityName === 'string' && item.activityName.trim().length > 0
      ? item.activityName.trim().slice(0, 120)
      : sportType;

  const summaryId =
    typeof item.summaryId === 'string'
      ? item.summaryId
      : typeof item.activityId === 'number' || typeof item.activityId === 'string'
        ? `api-act-${item.activityId}`
        : `api-act-${date}-${startSec ?? durationSeconds}`;

  return {
    id: summaryId,
    date,
    startTime: startDt?.time ?? null,
    title,
    sportType,
    durationSeconds,
    distanceKm: distanceMeters !== null ? Math.round((distanceMeters / 1000) * 100) / 100 : null,
    calories: toFiniteNumber(item.activeKilocalories),
    avgHeartRate: avgHr !== null ? Math.round(avgHr) : null,
    maxHeartRate: maxHr !== null ? Math.round(maxHr) : null,
    trainingLoad: estimateTrainingLoad(explicitLoad, durationSeconds, aerobicTE, anaerobicTE, avgHr),
    aerobicTE: aerobicTE !== null ? Math.round(aerobicTE * 10) / 10 : null,
    anaerobicTE: anaerobicTE !== null ? Math.round(anaerobicTE * 10) / 10 : null,
    intensityZone: classifyIntensityZone(aerobicTE, anaerobicTE, avgHr),
    source: 'garmin_api',
  };
}

async function refreshGarminTokenIfNeeded(session: GarminSession): Promise<boolean> {
  if (Date.now() < session.expiresAt - 60_000) {
    return true;
  }
  if (!session.refreshToken || !isGarminConfigured()) {
    return false;
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: process.env.GARMIN_CLIENT_ID!.trim(),
    client_secret: process.env.GARMIN_CLIENT_SECRET!.trim(),
    refresh_token: session.refreshToken,
  });

  const resp = await fetch(GARMIN_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!resp.ok) return false;
  const data = (await resp.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) return false;
  session.accessToken = data.access_token;
  if (data.refresh_token) session.refreshToken = data.refresh_token;
  session.expiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
  return true;
}

function renderPopupCallbackHtml(payload: { type: string; sessionToken?: string; errorCode?: string }): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const messageText =
    payload.type === 'GARMIN_OAUTH_SUCCESS'
      ? 'Pripojenie Garmin Connect bolo úspešné. Okno sa automaticky zatvorí.'
      : 'Pripojenie Garmin Connect sa nepodarilo. Toto okno môžete zatvoriť.';
  return `<!doctype html>
<html lang="sk">
<head>
  <meta charset="utf-8" />
  <title>Garmin Connect — Kadencia</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0b1120; color: #f8fafc; }
    .box { max-width: 380px; padding: 24px; border: 1px solid #1e293b; border-radius: 12px; background: #111827; text-align: center; }
    p { font-size: 14px; line-height: 1.5; color: #cbd5e1; margin: 0; }
  </style>
</head>
<body>
  <div class="box"><p>${messageText}</p></div>
  <script>
    (function () {
      var payload = ${safeJson};
      if (window.opener) {
        window.opener.postMessage(payload, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`;
}

function verifyWebhookSecret(req: Request): boolean {
  const expected = process.env.GARMIN_WEBHOOK_SECRET?.trim();
  if (!expected) return true;
  const provided = req.header('x-garmin-webhook-secret') ?? '';
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // 1. Public Garmin integration configuration status (never exposes secrets)
  app.get('/api/auth/garmin/config', (_req, res) => {
    const base = getAppBaseUrl();
    res.json({
      configured: isGarminConfigured(),
      redirectUri: getRedirectUri(),
      webhookSleepsUrl: `${base}/api/garmin/webhook/sleeps`,
      webhookActivitiesUrl: `${base}/api/garmin/webhook/activities`,
      webhookDailiesUrl: `${base}/api/garmin/webhook/dailies`,
    });
  });

  // 2. Construct Garmin OAuth 2.0 PKCE authorization URL
  app.get('/api/auth/garmin/url', (_req, res) => {
    if (!isGarminConfigured()) {
      res.status(503).json({
        error: 'Garmin OAuth nie je nakonfigurovaný. Nastavte GARMIN_CLIENT_ID a GARMIN_CLIENT_SECRET v tajných premenných (Secrets).',
        code: 'GARMIN_NOT_CONFIGURED',
      });
      return;
    }

    prunePendingStates();
    if (pendingStates.size >= MAX_PENDING_STATES) {
      const oldestKey = pendingStates.keys().next().value;
      if (oldestKey) pendingStates.delete(oldestKey);
    }

    const state = crypto.randomBytes(32).toString('hex');
    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
    const redirectUri = getRedirectUri();

    pendingStates.set(state, {
      codeVerifier,
      redirectUri,
      createdAt: Date.now(),
    });

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: process.env.GARMIN_CLIENT_ID!.trim(),
      redirect_uri: redirectUri,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({ url: `${GARMIN_AUTH_URL}?${params.toString()}` });
  });

  // 3. Garmin OAuth 2.0 callback (handles trailing slash variation per OAuth guidelines)
  const handleGarminCallback = async (req: Request, res: Response): Promise<void> => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';

    if (oauthError) {
      res.status(400).send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_ERROR', errorCode: 'access_denied' }));
      return;
    }

    const pending = state ? pendingStates.get(state) : undefined;
    if (state) pendingStates.delete(state);

    if (!code || !pending || Date.now() - pending.createdAt > STATE_TTL_MS) {
      res.status(400).send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_ERROR', errorCode: 'invalid_state' }));
      return;
    }

    if (!isGarminConfigured()) {
      res.status(503).send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_ERROR', errorCode: 'not_configured' }));
      return;
    }

    try {
      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env.GARMIN_CLIENT_ID!.trim(),
        client_secret: process.env.GARMIN_CLIENT_SECRET!.trim(),
        code,
        code_verifier: pending.codeVerifier,
        redirect_uri: pending.redirectUri,
      });

      const tokenResp = await fetch(GARMIN_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
      });

      if (!tokenResp.ok) {
        res.status(502).send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_ERROR', errorCode: 'token_exchange_failed' }));
        return;
      }

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };

      if (!tokenData.access_token) {
        res.status(502).send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_ERROR', errorCode: 'missing_access_token' }));
        return;
      }

      let garminUserId: string | null = null;
      try {
        const userResp = await fetch(`${GARMIN_WELLNESS_BASE}/user/id`, {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        if (userResp.ok) {
          const userData = (await userResp.json()) as { userId?: string };
          if (typeof userData.userId === 'string') {
            garminUserId = userData.userId;
          }
        }
      } catch {
        // Optional metadata lookup; continue if endpoint is unavailable for tier
      }

      const sessionToken = crypto.randomBytes(32).toString('hex');
      sessions.set(sessionToken, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? null,
        expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
        garminUserId,
        lastSyncedAt: null,
        createdAt: Date.now(),
      });

      res.send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_SUCCESS', sessionToken }));
    } catch {
      res.status(500).send(renderPopupCallbackHtml({ type: 'GARMIN_OAUTH_ERROR', errorCode: 'server_error' }));
    }
  };

  app.get(['/auth/garmin/callback', '/auth/garmin/callback/'], (req, res) => {
    void handleGarminCallback(req, res);
  });

  // 4. Session status
  app.get('/api/garmin/status', requireGarminSession, (req, res) => {
    const session = (req as Request & { garminSession: GarminSession }).garminSession;
    const uid = session.garminUserId ?? '';
    res.json({
      connected: true,
      garminUserId: session.garminUserId,
      lastSyncedAt: session.lastSyncedAt,
      webhookBufferedSleeps: uid ? (webhookSleepBuffer.get(uid)?.length ?? 0) : 0,
      webhookBufferedActivities: uid ? (webhookActivityBuffer.get(uid)?.length ?? 0) : 0,
    });
  });

  // 5. Pull live data from Garmin Health/Wellness API + merge webhook pushes
  app.post('/api/garmin/sync', requireGarminSession, async (req, res) => {
    const session = (req as Request & { garminSession: GarminSession }).garminSession;
    const daysRaw = toFiniteNumber((req.body as Record<string, unknown> | undefined)?.days) ?? 14;
    const days = Math.min(30, Math.max(1, Math.round(daysRaw)));

    const tokenValid = await refreshGarminTokenIfNeeded(session);
    if (!tokenValid) {
      res.status(401).json({ error: 'Platnosť Garmin tokenu vypršala. Prihláste sa znova.' });
      return;
    }

    const endSec = Math.floor(Date.now() / 1000);
    const startSec = endSec - days * 86400;
    const headers = { Authorization: `Bearer ${session.accessToken}` };

    const sleeps: NormalizedSleep[] = [];
    const activities: NormalizedActivity[] = [];
    const warnings: string[] = [];

    // Garmin Wellness API allows up to 24h windows per pull call on some tiers, or backfill requests.
    // We query the requested window and also trigger historical backfill if supported.
    try {
      const sleepResp = await fetch(
        `${GARMIN_WELLNESS_BASE}/sleeps?uploadStartTimeInSeconds=${startSec}&uploadEndTimeInSeconds=${endSec}`,
        { headers },
      );
      if (sleepResp.ok) {
        const rawSleeps = (await sleepResp.json()) as unknown;
        if (Array.isArray(rawSleeps)) {
          for (const item of rawSleeps) {
            if (item && typeof item === 'object') {
              const normalized = normalizeGarminSleepPayload(item as Record<string, unknown>);
              if (normalized) sleeps.push(normalized);
            }
          }
        }
      } else if (sleepResp.status === 400 || sleepResp.status === 403) {
        // Trigger backfill so Garmin pushes historical data to our webhook endpoints
        await fetch(
          `${GARMIN_WELLNESS_BASE}/backfill/sleeps?summaryStartTimeInSeconds=${startSec}&summaryEndTimeInSeconds=${endSec}`,
          { headers },
        ).catch(() => undefined);
        warnings.push('Garmin Health API používa push webhooky — bola vyžiadaná historická synchronizácia (backfill) spánku.');
      }
    } catch {
      warnings.push('Nepodarilo sa priamo načítať spánok z Garmin Wellness API.');
    }

    try {
      const actResp = await fetch(
        `${GARMIN_WELLNESS_BASE}/activities?uploadStartTimeInSeconds=${startSec}&uploadEndTimeInSeconds=${endSec}`,
        { headers },
      );
      if (actResp.ok) {
        const rawActs = (await actResp.json()) as unknown;
        if (Array.isArray(rawActs)) {
          for (const item of rawActs) {
            if (item && typeof item === 'object') {
              const normalized = normalizeGarminActivityPayload(item as Record<string, unknown>);
              if (normalized) activities.push(normalized);
            }
          }
        }
      } else if (actResp.status === 400 || actResp.status === 403) {
        await fetch(
          `${GARMIN_WELLNESS_BASE}/backfill/activities?summaryStartTimeInSeconds=${startSec}&summaryEndTimeInSeconds=${endSec}`,
          { headers },
        ).catch(() => undefined);
        warnings.push('Bola vyžiadaná historická synchronizácia (backfill) aktivít cez Garmin webhooky.');
      }
    } catch {
      warnings.push('Nepodarilo sa priamo načítať aktivity z Garmin Wellness API.');
    }

    // Merge any webhook-pushed payloads buffered for this user
    if (session.garminUserId) {
      const bufferedSleeps = webhookSleepBuffer.get(session.garminUserId) ?? [];
      const bufferedActs = webhookActivityBuffer.get(session.garminUserId) ?? [];
      sleeps.push(...bufferedSleeps);
      activities.push(...bufferedActs);
    }

    session.lastSyncedAt = new Date().toISOString();
    res.json({
      sleeps,
      activities,
      warnings,
      syncedAt: session.lastSyncedAt,
    });
  });

  // 6. Disconnect Garmin session
  app.post('/api/garmin/disconnect', requireGarminSession, (req, res) => {
    const token = (req as Request & { garminToken: string }).garminToken;
    sessions.delete(token);
    res.json({ disconnected: true });
  });

  // 7. Garmin Health API Push Webhook Receivers
  app.post('/api/garmin/webhook/sleeps', (req, res) => {
    if (!verifyWebhookSecret(req)) {
      res.status(403).json({ error: 'Neplatný webhook kľúč.' });
      return;
    }
    const body = req.body as { sleeps?: unknown };
    if (!Array.isArray(body?.sleeps)) {
      res.status(400).json({ error: 'Očakáva sa pole sleeps.' });
      return;
    }
    let stored = 0;
    for (const raw of body.sleeps) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const uid = typeof rec.userId === 'string' ? rec.userId : 'default';
      const normalized = normalizeGarminSleepPayload(rec);
      if (!normalized) continue;
      const list = webhookSleepBuffer.get(uid) ?? [];
      const existingIdx = list.findIndex((s) => s.date === normalized.date);
      if (existingIdx >= 0) {
        list[existingIdx] = normalized;
      } else {
        list.push(normalized);
        if (list.length > MAX_BUFFER_PER_USER) list.shift();
      }
      webhookSleepBuffer.set(uid, list);
      stored += 1;
    }
    res.status(200).json({ received: stored });
  });

  app.post('/api/garmin/webhook/activities', (req, res) => {
    if (!verifyWebhookSecret(req)) {
      res.status(403).json({ error: 'Neplatný webhook kľúč.' });
      return;
    }
    const body = req.body as { activities?: unknown; activityDetails?: unknown };
    const listRaw = Array.isArray(body?.activities)
      ? body.activities
      : Array.isArray(body?.activityDetails)
        ? body.activityDetails
        : null;
    if (!listRaw) {
      res.status(400).json({ error: 'Očakáva sa pole activities.' });
      return;
    }
    let stored = 0;
    for (const raw of listRaw) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const uid = typeof rec.userId === 'string' ? rec.userId : 'default';
      const normalized = normalizeGarminActivityPayload(rec);
      if (!normalized) continue;
      const list = webhookActivityBuffer.get(uid) ?? [];
      const existingIdx = list.findIndex((a) => a.id === normalized.id);
      if (existingIdx >= 0) {
        list[existingIdx] = normalized;
      } else {
        list.push(normalized);
        if (list.length > MAX_BUFFER_PER_USER) list.shift();
      }
      webhookActivityBuffer.set(uid, list);
      stored += 1;
    }
    res.status(200).json({ received: stored });
  });

  app.post('/api/garmin/webhook/dailies', (req, res) => {
    if (!verifyWebhookSecret(req)) {
      res.status(403).json({ error: 'Neplatný webhook kľúč.' });
      return;
    }
    const body = req.body as { dailies?: unknown };
    if (!Array.isArray(body?.dailies)) {
      res.status(400).json({ error: 'Očakáva sa pole dailies.' });
      return;
    }
    // Enrich buffered sleep records with resting HR / stress from dailies when dates match
    let updated = 0;
    for (const raw of body.dailies) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const uid = typeof rec.userId === 'string' ? rec.userId : 'default';
      const date = typeof rec.calendarDate === 'string' ? rec.calendarDate : null;
      if (!date) continue;
      const list = webhookSleepBuffer.get(uid);
      if (!list) continue;
      const target = list.find((s) => s.date === date);
      if (target) {
        const rhr = toFiniteNumber(rec.restingHeartRateInBeatsPerMinute);
        if (rhr !== null && target.restingHeartRate === null) {
          target.restingHeartRate = Math.round(rhr);
          updated += 1;
        }
      }
    }
    res.status(200).json({ updated });
  });

  // Frontend Vite middleware in dev, static dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kadencia server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

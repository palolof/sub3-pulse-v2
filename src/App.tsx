import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  LayoutDashboard,
  Link2,
  Menu,
  Moon,
  Plus,
  Sun,
  X,
} from 'lucide-react';
import type {
  ActivityRecord,
  GarminConnectionConfig,
  GarminSessionStatus,
  ImportSummary,
  SleepRecord,
} from './types/garmin';
import {
  buildDailySeries,
  computeAggregateStats,
  formatDateSk,
  mergeActivityRecords,
  mergeSleepRecords,
} from './utils/analytics';
import { parseUploadedGarminFiles, triggerFileDownload } from './utils/garminParsers';
import { EmptyOnboarding } from './components/EmptyOnboarding';
import { OverviewView } from './components/OverviewView';
import { SleepView } from './components/SleepView';
import { TrainingLoadView } from './components/TrainingLoadView';
import { ActivitiesView } from './components/ActivitiesView';
import { GarminConnectionView } from './components/GarminConnectionView';
import { ManualEntryModal } from './components/ManualEntryModal';

type NavView = 'overview' | 'sleep' | 'load' | 'activities' | 'connect';

const STORAGE_KEY = 'kadencia_garmin_records_v1';
const THEME_KEY = 'kadencia_theme_v1';

const NAV_ITEMS: { id: NavView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Prehľad', icon: LayoutDashboard },
  { id: 'sleep', label: 'Spánok', icon: Moon },
  { id: 'load', label: 'Tréningová záťaž', icon: BarChart3 },
  { id: 'activities', label: 'Aktivity', icon: Activity },
  { id: 'connect', label: 'Prepojenie Garmin', icon: Link2 },
];

const WINDOW_OPTIONS = [7, 14, 28, 90] as const;

interface StoredRecords {
  sleeps: SleepRecord[];
  activities: ActivityRecord[];
}

function loadStoredRecords(): StoredRecords {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { sleeps: [], activities: [] };
    const parsed = JSON.parse(raw) as Partial<StoredRecords>;
    return {
      sleeps: Array.isArray(parsed.sleeps) ? parsed.sleeps : [],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
    };
  } catch {
    return { sleeps: [], activities: [] };
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [windowDays, setWindowDays] = useState<number>(14);

  // Theme state (synced with <html class="dark">)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  // Real Garmin records (loaded from local storage, Garmin import, manual watch entry, or Garmin API)
  const [sleeps, setSleeps] = useState<SleepRecord[]>(() => loadStoredRecords().sleeps);
  const [activities, setActivities] = useState<ActivityRecord[]>(() => loadStoredRecords().activities);

  // Garmin OAuth state (sessionToken kept strictly in React memory — never localStorage)
  const [garminConfig, setGarminConfig] = useState<GarminConnectionConfig | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<GarminSessionStatus | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [lastImport, setLastImport] = useState<ImportSummary | null>(null);

  // Inline feedback notice (no window.alert)
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(null);

  // Manual entry modal
  const [manualModalTab, setManualModalTab] = useState<'sleep' | 'activity' | null>(null);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage write errors
    }
  }, [isDark]);

  // Persist user's non-secret imported/manual Garmin records locally
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ sleeps, activities }));
    } catch {
      // Ignore storage quota errors
    }
  }, [sleeps, activities]);

  // Fetch Garmin OAuth configuration status from server
  useEffect(() => {
    fetch('/api/auth/garmin/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: GarminConnectionConfig | null) => {
        if (data) setGarminConfig(data);
      })
      .catch(() => undefined);
  }, []);

  const syncWithGarminApi = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? sessionToken;
      if (!token) return;
      setIsSyncing(true);
      setNotice(null);
      try {
        const resp = await fetch('/api/garmin/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ days: Math.min(30, windowDays) }),
        });
        if (!resp.ok) {
          const err = (await resp.json().catch(() => ({}))) as { error?: string };
          if (resp.status === 401) {
            setSessionToken(null);
            setSessionStatus(null);
          }
          setNotice({
            tone: 'error',
            text: err.error ?? 'Synchronizácia s Garmin API zlyhala.',
          });
          return;
        }
        const data = (await resp.json()) as {
          sleeps: SleepRecord[];
          activities: ActivityRecord[];
          warnings?: string[];
          syncedAt?: string;
        };

        if (data.sleeps.length > 0) {
          setSleeps((prev) => mergeSleepRecords(prev, data.sleeps));
        }
        if (data.activities.length > 0) {
          setActivities((prev) => mergeActivityRecords(prev, data.activities));
        }

        const statusResp = await fetch('/api/garmin/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (statusResp.ok) {
          setSessionStatus((await statusResp.json()) as GarminSessionStatus);
        }

        if (data.sleeps.length === 0 && data.activities.length === 0 && data.warnings?.length) {
          setNotice({ tone: 'info', text: data.warnings[0] });
        } else {
          setNotice({
            tone: 'success',
            text: `Synchronizácia dokončená: ${data.sleeps.length} nocí spánku, ${data.activities.length} aktivít.`,
          });
        }
      } catch {
        setNotice({ tone: 'error', text: 'Nepodarilo sa spojiť so serverom pre synchronizáciu Garmin.' });
      } finally {
        setIsSyncing(false);
      }
    },
    [sessionToken, windowDays],
  );

  // Listen for Garmin OAuth popup postMessage callback
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      const validOrigin =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost');
      if (!validOrigin) return;

      const payload = event.data as {
        type?: string;
        sessionToken?: string;
        errorCode?: string;
      } | null;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'GARMIN_OAUTH_SUCCESS' && typeof payload.sessionToken === 'string') {
        const newToken = payload.sessionToken;
        setSessionToken(newToken);
        setIsConnecting(false);
        setNotice({ tone: 'success', text: 'Garmin Connect bol úspešne pripojený. Spúšťam synchronizáciu...' });
        void syncWithGarminApi(newToken);
      } else if (payload.type === 'GARMIN_OAUTH_ERROR') {
        setIsConnecting(false);
        setNotice({
          tone: 'error',
          text:
            payload.errorCode === 'access_denied'
              ? 'Prihlásenie do Garmin Connect bolo zrušené.'
              : 'Overenie Garmin Connect OAuth 2.0 zlyhalo. Skontrolujte Redirect URI a API kľúče.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [syncWithGarminApi]);

  const handleConnectGarmin = async () => {
    setNotice(null);
    setIsConnecting(true);
    try {
      const resp = await fetch('/api/auth/garmin/url');
      if (!resp.ok) {
        const err = (await resp.json().catch(() => ({}))) as { error?: string };
        setIsConnecting(false);
        setNotice({
          tone: 'error',
          text: err.error ?? 'Garmin OAuth nie je nakonfigurovaný.',
        });
        return;
      }
      const { url } = (await resp.json()) as { url: string };
      const popup = window.open(url, 'garmin_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setIsConnecting(false);
        setNotice({
          tone: 'error',
          text: 'Prehliadač zablokoval vyskakovacie okno. Povoľte pop-up okná pre prihlásenie do Garmin Connect.',
        });
      }
    } catch {
      setIsConnecting(false);
      setNotice({ tone: 'error', text: 'Nepodarilo sa získať autorizačnú adresu Garmin Connect.' });
    }
  };

  const handleDisconnectGarmin = async () => {
    if (sessionToken) {
      await fetch('/api/garmin/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionToken}` },
      }).catch(() => undefined);
    }
    setSessionToken(null);
    setSessionStatus(null);
    setNotice({ tone: 'info', text: 'Garmin Connect bol odpojený.' });
  };

  const handleImportFiles = async (files: FileList | File[]) => {
    setIsImporting(true);
    setNotice(null);
    try {
      const result = await parseUploadedGarminFiles(files);
      setLastImport(result.summary);
      if (result.sleeps.length > 0) {
        setSleeps((prev) => mergeSleepRecords(prev, result.sleeps));
      }
      if (result.activities.length > 0) {
        setActivities((prev) => mergeActivityRecords(prev, result.activities));
      }

      if (result.sleeps.length === 0 && result.activities.length === 0) {
        setNotice({
          tone: 'error',
          text:
            result.summary.warnings[0] ??
            'V nahraných súboroch sa nenašli rozpoznateľné záznamy spánku ani aktivít z Garmin Connect.',
        });
      } else {
        setNotice({
          tone: 'success',
          text: `Úspešne importované: ${result.sleeps.length} nocí spánku a ${result.activities.length} aktivít.`,
        });
        if (activeView === 'connect') {
          setActiveView('overview');
        }
      }
    } catch {
      setNotice({ tone: 'error', text: 'Pri čítaní súborov z Garminu nastala chyba.' });
    } finally {
      setIsImporting(false);
    }
  };

  const handleSaveManualSleep = (record: SleepRecord) => {
    setSleeps((prev) => mergeSleepRecords(prev, [record]));
    setNotice({ tone: 'success', text: `Spánok za ${formatDateSk(record.date)} bol uložený.` });
  };

  const handleSaveManualActivity = (record: ActivityRecord) => {
    setActivities((prev) => mergeActivityRecords(prev, [record]));
    setNotice({ tone: 'success', text: `Aktivita „${record.title}“ bola uložená.` });
  };

  const handleDeleteSleep = (id: string) => {
    setSleeps((prev) => prev.filter((s) => s.id !== id));
  };

  const handleDeleteActivity = (id: string) => {
    setActivities((prev) => prev.filter((a) => a.id !== id));
  };

  const handleExportBackupJson = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), sleeps, activities }, null, 2);
    triggerFileDownload('kadencia-garmin-zaloha.json', payload, 'application/json;charset=utf-8');
  };

  const handleClearAllData = () => {
    setSleeps([]);
    setActivities([]);
    setLastImport(null);
    setNotice({ tone: 'info', text: 'Všetky lokálne uložené dáta boli vymazané.' });
  };

  // Compute daily aligned time series and window stats
  const hasData = sleeps.length > 0 || activities.length > 0;

  const series = useMemo(
    () => buildDailySeries(sleeps, activities, windowDays),
    [sleeps, activities, windowDays],
  );

  const windowStartDate = series.length > 0 ? series[0].date : '';
  const windowEndDate = series.length > 0 ? series[series.length - 1].date : '';

  const sleepsInWindow = useMemo(
    () => (windowStartDate ? sleeps.filter((s) => s.date >= windowStartDate) : sleeps),
    [sleeps, windowStartDate],
  );

  const activitiesInWindow = useMemo(
    () => (windowStartDate ? activities.filter((a) => a.date >= windowStartDate) : activities),
    [activities, windowStartDate],
  );

  const stats = useMemo(
    () => computeAggregateStats(series, sleepsInWindow, activitiesInWindow),
    [series, sleepsInWindow, activitiesInWindow],
  );

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Prehľad';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation (248px desktop, collapsible mobile) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[248px] bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                setActiveView('overview');
                setMobileNavOpen(false);
              }}
              className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
            >
              Kadencia
            </a>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Zavrieť navigáciu"
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Hlavná navigácia">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quiet sidebar footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="px-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              {sessionStatus?.connected ? 'Garmin API pripojené' : 'Lokálny režim / Export'}
            </p>
            <p className="mt-0.5">
              {sleeps.length} nocí · {activities.length} aktivít
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <span>{isDark ? 'Svetlý režim' : 'Tmavý režim'}</span>
            {isDark ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="h-16 px-4 sm:px-8 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Otvoriť navigáciu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap hidden sm:inline">
                Kadencia
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-50 truncate">
                {activeNavLabel}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setManualModalTab(activeView === 'sleep' ? 'sleep' : 'activity')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Pridať záznam
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1280px] w-full mx-auto space-y-6">
          {/* Inline Notification Banner */}
          {notice && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-4 ${
                notice.tone === 'error'
                  ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                  : notice.tone === 'success'
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
              }`}
            >
              <span>{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Zavrieť správu"
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Workspace Toolbar (Date Range Segmented Selector) when viewing analytics with data */}
          {hasData && activeView !== 'connect' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {windowStartDate && windowEndDate
                  ? `Obdobie ${formatDateSk(windowStartDate)} – ${formatDateSk(windowEndDate)}`
                  : 'Vybrané obdobie'}
                {' · '}
                {sleepsInWindow.length} nocí · {activitiesInWindow.length} aktivít
              </div>

              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900 self-start sm:self-auto"
                role="group"
                aria-label="Časové obdobie"
              >
                {WINDOW_OPTIONS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setWindowDays(days)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      windowDays === days
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {days} dní
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Loading Skeleton during file parsing or API sync */}
          {(isImporting || isSyncing) && (
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-32 w-full rounded bg-slate-100 dark:bg-slate-900 animate-pulse" />
            </div>
          )}

          {/* Active View Router */}
          {activeView === 'connect' ? (
            <GarminConnectionView
              config={garminConfig}
              sessionStatus={sessionStatus}
              isConnecting={isConnecting}
              isSyncing={isSyncing}
              sleepCount={sleeps.length}
              activityCount={activities.length}
              lastImport={lastImport}
              onConnectGarmin={() => void handleConnectGarmin()}
              onSyncGarmin={() => syncWithGarminApi()}
              onDisconnectGarmin={handleDisconnectGarmin}
              onImportFiles={handleImportFiles}
              onExportBackupJson={handleExportBackupJson}
              onClearAllData={handleClearAllData}
            />
          ) : !hasData ? (
            <EmptyOnboarding
              garminConfig={garminConfig}
              isConnecting={isConnecting}
              onConnectGarmin={() => void handleConnectGarmin()}
              onImportFiles={handleImportFiles}
              onOpenManualEntry={(tab) => setManualModalTab(tab)}
              onGoToConnectionSettings={() => setActiveView('connect')}
            />
          ) : activeView === 'overview' ? (
            <OverviewView
              stats={stats}
              series={series}
              recentSleeps={sleepsInWindow}
              recentActivities={activitiesInWindow}
              windowDays={windowDays}
              isDark={isDark}
              onNavigate={(v) => setActiveView(v)}
            />
          ) : activeView === 'sleep' ? (
            <SleepView
              stats={stats}
              series={series}
              sleeps={sleepsInWindow}
              isDark={isDark}
              onDeleteSleep={handleDeleteSleep}
              onAddSleep={() => setManualModalTab('sleep')}
            />
          ) : activeView === 'load' ? (
            <TrainingLoadView
              stats={stats}
              series={series}
              windowDays={windowDays}
              isDark={isDark}
            />
          ) : (
            <ActivitiesView
              activities={activitiesInWindow}
              onDeleteActivity={handleDeleteActivity}
              onAddActivity={() => setManualModalTab('activity')}
            />
          )}
        </main>
      </div>

      {/* Manual Watch Entry Modal */}
      {manualModalTab && (
        <ManualEntryModal
          initialTab={manualModalTab}
          onClose={() => setManualModalTab(null)}
          onSaveSleep={handleSaveManualSleep}
          onSaveActivity={handleSaveManualActivity}
        />
      )}
    </div>
  );
}

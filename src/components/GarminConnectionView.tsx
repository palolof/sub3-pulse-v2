import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Link2,
  RefreshCw,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';
import type {
  GarminConnectionConfig,
  GarminSessionStatus,
  ImportSummary,
} from '../types/garmin';
import {
  downloadActivitiesCsvTemplate,
  downloadSleepCsvTemplate,
} from '../utils/garminParsers';

interface GarminConnectionViewProps {
  config: GarminConnectionConfig | null;
  sessionStatus: GarminSessionStatus | null;
  isConnecting: boolean;
  isSyncing: boolean;
  sleepCount: number;
  activityCount: number;
  lastImport: ImportSummary | null;
  onConnectGarmin: () => void;
  onSyncGarmin: () => Promise<void>;
  onDisconnectGarmin: () => Promise<void>;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onExportBackupJson: () => void;
  onClearAllData: () => void;
}

export const GarminConnectionView: React.FC<GarminConnectionViewProps> = ({
  config,
  sessionStatus,
  isConnecting,
  isSyncing,
  sleepCount,
  activityCount,
  lastImport,
  onConnectGarmin,
  onSyncGarmin,
  onDisconnectGarmin,
  onImportFiles,
  onExportBackupJson,
  onClearAllData,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard fallback ignored if blocked by permissions
    }
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Garmin OAuth 2.0 PKCE Live API */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Garmin Health API (OAuth 2.0 PKCE)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Priame prepojenie cez oficiálne Garmin Connect Developer API s podporou push webhookov pre spánok, denné súhrny a aktivity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {sessionStatus?.connected ? (
              <>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void onSyncGarmin()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {isSyncing ? 'Synchronizujem...' : 'Synchronizovať dáta'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectGarmin()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Unlink className="w-4 h-4" aria-hidden="true" />
                  Odpojiť
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!config?.configured || isConnecting}
                onClick={onConnectGarmin}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Link2 className="w-4 h-4" aria-hidden="true" />
                {isConnecting ? 'Pripájam Garmin...' : 'Pripojiť Garmin Connect'}
              </button>
            )}
          </div>
        </div>

        {/* Status summary text */}
        <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Stav OAuth konfigurácie</span>
            <span className={`mt-1 block font-medium ${config?.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {config?.configured
                ? 'Kľúče GARMIN_CLIENT_ID a SECRET sú nastavené'
                : 'Chýbajú tajné premenné GARMIN_CLIENT_ID / GARMIN_CLIENT_SECRET'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Stav relácie</span>
            <span className="mt-1 block font-medium text-slate-900 dark:text-slate-100">
              {sessionStatus?.connected
                ? `Pripojený účet${sessionStatus.garminUserId ? ` (${sessionStatus.garminUserId})` : ''}`
                : 'Nepripojené'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400 block">Posledná API synchronizácia</span>
            <span className="mt-1 block font-mono text-slate-700 dark:text-slate-300 tabular-nums">
              {sessionStatus?.lastSyncedAt
                ? new Date(sessionStatus.lastSyncedAt).toLocaleString('sk-SK')
                : 'Zatiaľ nesynchronizované'}
            </span>
          </div>
        </div>

        {/* Exact Redirect URI and Webhook URLs for Garmin Developer Portal */}
        {config && (
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              URL adresy pre Garmin Connect Developer Portal
            </h3>
            <div className="space-y-2">
              {([
                ['redirect', 'OAuth 2.0 Redirect URI', config.redirectUri],
                ['sleeps', 'Push Webhook — Spánok', config.webhookSleepsUrl],
                ['activities', 'Push Webhook — Aktivity', config.webhookActivitiesUrl],
                ['dailies', 'Push Webhook — Denné súhrny', config.webhookDailiesUrl],
              ] as const).map(([key, label, url]) => (
                <div
                  key={key}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0"
                >
                  <div className="min-w-0">
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">{label}</span>
                    <code className="text-xs font-mono text-slate-900 dark:text-slate-200 break-all">
                      {url}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(key, url)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    {copiedKey === key ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        Skopírované
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        Kopírovať
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Direct Garmin Export Import (.zip, .json, .csv) */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Import dát z Garmin Connect (bez API kľúčov)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Keďže oficiálne Garmin Developer API je dostupné len pre schválených partnerov, svoje reálne dáta môžete kedykoľvek nahrať priamo z exportu Garmin Connect. Spracovanie prebieha lokálne vo vašom prehliadači.
            </p>
          </div>
          <div className="shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".zip,.json,.csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void onImportFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Nahrať súbory (.zip / .json / .csv)
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-sm">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              01. Kompletný archív spánku a aktivít
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Na stránke <span className="font-mono">garmin.com/account/datamanagement</span> kliknite na Exportovať dáta. Stiahnutý <span className="font-mono">.zip</span> alebo súbory <span className="font-mono">*_sleepData.json</span> a <span className="font-mono">UDSFile_*.json</span> nahrajte priamo sem.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              02. Rýchly export aktivít (CSV)
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              V Garmin Connect Web otvorte Aktivity → Všetky aktivity a vpravo hore kliknite na Exportovať CSV. Aplikácia rozpozná slovenské aj anglické stĺpce vrátane tepu a tréningového efektu.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
              03. CSV šablóny pre vlastný import
            </h3>
            <div className="mt-2 flex flex-col items-start gap-2">
              <button
                type="button"
                onClick={downloadSleepCsvTemplate}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                Stiahnuť šablónu spánku (.csv)
              </button>
              <button
                type="button"
                onClick={downloadActivitiesCsvTemplate}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                Stiahnuť šablónu aktivít (.csv)
              </button>
            </div>
          </div>
        </div>

        {lastImport && (
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              Posledný import: {lastImport.sleepsAdded} nocí spánku · {lastImport.activitiesAdded} aktivít
            </p>
            <p>Súbory: {lastImport.fileNames.join(', ')}</p>
            {lastImport.warnings.map((w, i) => (
              <p key={i} className="text-amber-700 dark:text-amber-400">
                {w}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Local Data Backup & Management */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Správa uložených dát
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Aktuálne v aplikácii: {sleepCount} záznamov spánku · {activityCount} tréningových aktivít
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={sleepCount === 0 && activityCount === 0}
            onClick={onExportBackupJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Zálohovať JSON
          </button>

          {!confirmClear ? (
            <button
              type="button"
              disabled={sleepCount === 0 && activityCount === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Vymazať všetky dáta
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClear(false);
                }}
                className="px-3 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Potvrdiť vymazanie
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Zrušiť
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

import React, { useRef, useState } from 'react';
import { Upload, Link2, Plus, FileSpreadsheet, ArrowRight } from 'lucide-react';
import type { GarminConnectionConfig } from '../types/garmin';
import {
  downloadActivitiesCsvTemplate,
  downloadSleepCsvTemplate,
} from '../utils/garminParsers';

interface EmptyOnboardingProps {
  garminConfig: GarminConnectionConfig | null;
  isConnecting: boolean;
  onConnectGarmin: () => void;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onOpenManualEntry: (tab: 'sleep' | 'activity') => void;
  onGoToConnectionSettings: () => void;
}

export const EmptyOnboarding: React.FC<EmptyOnboardingProps> = ({
  garminConfig,
  isConnecting,
  onConnectGarmin,
  onImportFiles,
  onOpenManualEntry,
  onGoToConnectionSettings,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void onImportFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="space-y-8">
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Žiadne načítané záznamy z Garminu
          </p>
          <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Pripojte svoje dáta z Garmin Connect
          </h2>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Po načítaní reálnych záznamov sa automaticky vypočítajú fázy spánku (hlboký, ľahký, REM, bdenie),
            nočné HRV, 7-dňová akútna a 28-dňová chronická záťaž aj pomer ACWR. Aplikácia nepoužíva fiktívne dáta.
          </p>
        </div>

        {/* Drag & drop import zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mt-6 rounded-lg border border-dashed p-6 sm:p-8 transition-colors ${
            isDragging
              ? 'border-sky-600 bg-sky-50/60 dark:bg-sky-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40'
          }`}
        >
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
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Nahrať export z Garmin Connect (.zip, .json, .csv)
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Podporuje kompletný archív z garmin.com/account, súbory <span className="font-mono text-xs">*_sleepData.json</span>,{' '}
                <span className="font-mono text-xs">UDSFile_*.json</span> aj tabuľky <span className="font-mono text-xs">Activities.csv</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Vybrať súbory z Garminu
            </button>
          </div>
          <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span>Potrebujete vlastný CSV formát?</span>
            <button
              type="button"
              onClick={downloadSleepCsvTemplate}
              className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              Šablóna spánku (.csv)
            </button>
            <button
              type="button"
              onClick={downloadActivitiesCsvTemplate}
              className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              Šablóna aktivít (.csv)
            </button>
          </div>
        </div>

        {/* Secondary real pathways divided cleanly */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 pt-6">
          <div className="pb-6 md:pb-0 md:pr-6 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Priame prepojenie Garmin Health API (OAuth 2.0)
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                {garminConfig?.configured
                  ? 'Prihláste sa cez oficiálny Garmin OAuth 2.0 PKCE a synchronizujte spánok aj aktivity automaticky.'
                  : 'Vyžaduje kľúče z Garmin Connect Developer Programu (GARMIN_CLIENT_ID a GARMIN_CLIENT_SECRET).'}
              </p>
            </div>
            <div>
              {garminConfig?.configured ? (
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={onConnectGarmin}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                  {isConnecting ? 'Pripájam Garmin...' : 'Pripojiť Garmin účet'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToConnectionSettings}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Zobraziť návod a callback URL pre Garmin API
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="pt-6 md:pt-0 md:pl-6 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Zadať hodnoty z hodiniek Garmin
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Zapíšte si ranné hlásenie spánku (skóre, fázy, HRV, pokojový tep) alebo tréningovú záťaž po tréningu ručne.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenManualEntry('sleep')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Pridať spánok
              </button>
              <button
                type="button"
                onClick={() => onOpenManualEntry('activity')}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Pridať aktivitu
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

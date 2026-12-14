import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Cpu,
  History,
  MapPin,
  Menu,
  Radio,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { HowItWorksView } from './components/HowItWorksView';
import { ModelComparisonView } from './components/ModelComparisonView';
import { RecordingsHistoryView } from './components/RecordingsHistoryView';
import { SpectrogramModal } from './components/SpectrogramModal';
import { UploadAnalyzeView } from './components/UploadAnalyzeView';
import { fetchHealth } from './lib/api';
import type { HealthResponse, RecordingItem } from './types/api';

type NavTab = 'dashboard' | 'upload' | 'recordings' | 'models' | 'how-it-works';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  description: string;
  icon: typeof MapPin;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard Lokasi',
    description: 'Jam paling bising & sumber dominan',
    icon: MapPin,
  },
  {
    id: 'upload',
    label: 'Unggah & Analisis',
    description: 'Klasifikasi audio dan baku mutu',
    icon: UploadCloud,
  },
  {
    id: 'recordings',
    label: 'Riwayat Rekaman',
    description: 'Arsip, audio, dan spektrogram',
    icon: History,
  },
  {
    id: 'models',
    label: 'Perbandingan Model',
    description: 'Uji banding RF, SVM, dan CNN',
    icon: Cpu,
  },
  {
    id: 'how-it-works',
    label: 'Cara Kerja Sistem',
    description: 'How It Works · AI, Web & NoSQL',
    icon: BookOpen,
  },
];

const VALID_TABS: NavTab[] = ['dashboard', 'upload', 'recordings', 'models', 'how-it-works'];

function resolveInitialTab(): NavTab {
  if (typeof window === 'undefined') return 'dashboard';
  const hashVal = window.location.hash.replace(/^#\/?/, '').trim() as NavTab;
  if (VALID_TABS.includes(hashVal)) return hashVal;
  const slug = window.location.pathname.replace(/^\/+|\/+$/g, '') as NavTab;
  if (VALID_TABS.includes(slug)) return slug;
  return 'dashboard';
}

const VIEW_TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard Pemantauan Kebisingan',
    subtitle: 'Jam paling bising, sumber dominan, dan kepatuhan baku mutu per lokasi',
  },
  upload: {
    title: 'Unggah dan Analisis Rekaman Audio',
    subtitle: 'Identifikasi sumber suara dan kepatuhan KepmenLH No. 48 Tahun 1996',
  },
  recordings: {
    title: 'Riwayat dan Arsip Rekaman Lapangan',
    subtitle: 'Penelusuran rekaman tersimpan, pemutaran audio, dan inspeksi spektrogram',
  },
  models: {
    title: 'Evaluasi dan Perbandingan Model Klasifikasi',
    subtitle: 'Perbandingan performa Random Forest, SVM RBF, dan 2D-CNN Mel-Spectrogram',
  },
  'how-it-works': {
    title: 'Cara Kerja Sistem SiBising Kota',
    subtitle: 'Ringkasan arsitektur, pelatihan UrbanSound8K, alur audio, dan NoSQL',
  },
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(resolveInitialTab);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [modalRecording, setModalRecording] = useState<RecordingItem | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    fetchHealth()
      .then((res) => {
        setHealth(res);
        setHealthError(false);
      })
      .catch(() => {
        setHealthError(true);
      });
  }, [refreshTrigger]);

  const handleSelectNav = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab !== 'dashboard') {
      setSelectedLocationId(null);
    }
    if (typeof window !== 'undefined') {
      const nextUrl = tab === 'dashboard' ? window.location.pathname : `#${tab}`;
      window.history.replaceState(null, '', nextUrl);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSelectLocation = (locId: string | null) => {
    setSelectedLocationId(locId);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const pageHeader = VIEW_TITLES[activeTab];
  const dbBackendLabel = (health?.db_backend ?? 'MONGODB').toUpperCase().replace('-JSON', '');

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Top Horizontal Command Bar (Option A: Civic Acoustic Observatory) */}
      <header className="sticky top-0 z-30 h-14 border-b border-border bg-[#121821]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex h-full shrink-0 items-center gap-3 lg:gap-4">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded border border-border bg-surface text-ink hover:border-border-strong lg:hidden"
              aria-label="Buka navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => handleSelectNav('dashboard')}
              className="flex shrink-0 items-center gap-2 text-left"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded border border-accent-border bg-accent-soft text-accent shadow-[0_0_12px_rgba(16,217,160,0.25)]">
                <Activity className="h-4 w-4" />
              </span>
              <span className="truncate text-[15px] font-bold tracking-tight text-ink">
                SiBising Kota
              </span>
            </button>

            <nav aria-label="Navigasi utama" className="hidden h-full shrink-0 items-center gap-0.5 lg:flex">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={item.id === 'how-it-works' ? 'header-how-it-works-btn' : undefined}
                    onClick={() => handleSelectNav(item.id)}
                    className={`relative flex h-full items-center whitespace-nowrap border-b-2 px-2.5 text-[12.5px] transition-colors ${
                      active
                        ? 'border-accent font-semibold text-ink'
                        : 'border-transparent font-medium text-ink-muted hover:text-ink'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              data-testid="telemetry-pill"
              className="font-measure hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-border-strong bg-surface-subtle px-2.5 py-1 text-[11px] text-ink-secondary xl:inline-flex"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  healthError
                    ? 'bg-bising shadow-[0_0_6px_rgba(255,90,95,0.65)]'
                    : health
                      ? 'bg-normal shadow-[0_0_6px_rgba(16,217,160,0.65)]'
                      : 'bg-threshold'
                }`}
              />
              {healthError ? (
                <span className="font-semibold text-bising">API TERPUTUS</span>
              ) : (
                <span>
                  API · {dbBackendLabel} · <span className="hidden 2xl:inline">2D-CNN </span>
                  <span className="font-semibold text-accent">8.37ms</span>
                </span>
              )}
            </div>

            {activeTab !== 'upload' && (
              <button
                type="button"
                onClick={() => handleSelectNav('upload')}
                className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-bold text-accent-ink transition-colors hover:bg-accent-hover"
              >
                <Activity className="h-3.5 w-3.5" />
                Analisis Audio
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-72 flex-col border-r border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded border border-accent-border bg-accent-soft text-accent">
                  <Radio className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-ink">SiBising Kota</div>
                  <div className="text-[11px] text-ink-muted">Satpol PP &amp; DLH</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-ink-secondary hover:bg-surface-muted hover:text-ink"
                aria-label="Tutup menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi seluler">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`flex w-full items-start gap-3 rounded border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-accent-border bg-accent-soft text-accent'
                        : 'border-transparent text-ink-secondary hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{item.label}</div>
                      <div className="truncate text-[11px] text-ink-muted">{item.description}</div>
                    </div>
                  </button>
                );
              })}
            </nav>

            <div className="space-y-2.5 border-t border-border p-4 text-xs">
              <div className="rounded border border-border bg-surface-subtle p-3">
                <div className="flex items-center gap-1.5 font-semibold text-ink">
                  <ShieldCheck className="h-4 w-4 text-accent" />
                  KepmenLH No. 48/1996
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                  Ambang baku zona Pasar, Terminal, dan Wisata{' '}
                  <span className="font-measure font-semibold text-threshold">70.0 dB(A)</span>.
                </p>
              </div>
              <div className="font-measure flex items-center justify-between text-[11px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      healthError ? 'bg-bising' : health ? 'bg-normal' : 'bg-threshold'
                    }`}
                  />
                  {healthError ? 'Server Terputus' : health ? 'API Aktif' : 'Menghubungkan...'}
                </span>
                <span>{dbBackendLabel}</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6">
        {activeTab === 'dashboard' ? (
          <h1 className="sr-only">{pageHeader.title}</h1>
        ) : (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-ink sm:text-xl">
                {pageHeader.title}
              </h1>
              <p className="mt-0.5 truncate text-xs text-ink-muted">{pageHeader.subtitle}</p>
            </div>
            <div className="inline-flex shrink-0 items-center gap-1.5 rounded border border-threshold-border bg-threshold-bg px-2.5 py-1 text-xs font-semibold text-threshold">
              <BarChart3 className="h-3.5 w-3.5" />
              <span className="font-measure">Baku Mutu 70.0 dB(A)</span>
            </div>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            selectedLocationId={selectedLocationId}
            onSelectLocation={handleSelectLocation}
            onOpenSpectrogram={setModalRecording}
            onNavigateAnalyze={() => handleSelectNav('upload')}
          />
        )}

        {activeTab === 'upload' && (
          <UploadAnalyzeView
            onAnalysisSaved={() => {
              setRefreshTrigger((n) => n + 1);
            }}
            onNavigateHistory={() => handleSelectNav('recordings')}
          />
        )}

        {activeTab === 'recordings' && (
          <RecordingsHistoryView
            refreshTrigger={refreshTrigger}
            onOpenSpectrogram={setModalRecording}
            onRecordDeleted={() => setRefreshTrigger((n) => n + 1)}
          />
        )}

        {activeTab === 'models' && <ModelComparisonView />}

        {activeTab === 'how-it-works' && (
          <HowItWorksView
            onNavigateAnalyze={() => handleSelectNav('upload')}
            onNavigateModels={() => handleSelectNav('models')}
          />
        )}
      </main>

      <SpectrogramModal
        recording={modalRecording}
        onClose={() => setModalRecording(null)}
      />
    </div>
  );
}

export default App;

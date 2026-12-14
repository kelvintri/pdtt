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
    description: 'Pantau dB(A) 24 jam dan puncak',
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
    title: 'Dashboard Pemantauan Kebisingan Kota',
    subtitle: 'Evaluasi tingkat kebisingan 24 jam dan sumber dominan per lokasi pantau',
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
    subtitle: 'Penjelasan menyeluruh arsitektur web, pengolahan audio tidak terstruktur, AI, dan NoSQL',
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

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-surface-muted lg:flex">
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-white">
            <Radio className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-base font-bold tracking-tight text-ink">SiBising Kota</div>
            <div className="truncate text-[11px] font-medium text-ink-muted">
              Satpol PP dan DLH Kota
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-accent-border bg-surface text-accent shadow-2xs'
                    : 'border-transparent text-ink-secondary hover:bg-surface/70 hover:text-ink'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-accent' : 'text-ink-muted'
                  }`}
                />
                <div className="min-w-0">
                  <div className={`text-sm leading-tight ${active ? 'font-bold' : 'font-medium'}`}>
                    {item.label}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-ink-muted">
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-border p-4 text-xs">
          <div className="rounded-md border border-border bg-surface p-3">
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" />
              KepmenLH No. 48/1996
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
              Ambang baku tingkat kebisingan untuk zona Pasar, Terminal, dan Kawasan Wisata sebesar{' '}
              <span className="font-measure font-semibold text-ink">70.0 dB(A)</span>.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  healthError ? 'bg-bising' : health ? 'bg-normal' : 'bg-threshold'
                }`}
              />
              {healthError ? 'Server Terputus' : health ? 'Layanan API Aktif' : 'Menghubungkan...'}
            </span>
            {health?.db_backend && (
              <span className="font-measure shrink-0 uppercase">{health.db_backend}</span>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 flex-col border-r border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-white">
                  <Radio className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold text-ink">SiBising Kota</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded p-1 text-ink-secondary hover:bg-surface-muted"
                aria-label="Tutup menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm ${
                      active
                        ? 'bg-accent-soft font-semibold text-accent'
                        : 'text-ink-secondary hover:bg-surface-muted'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-border bg-surface px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-ink lg:hidden"
              aria-label="Buka navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-ink sm:text-lg">
                {pageHeader.title}
              </h1>
              <p className="hidden truncate text-xs text-ink-muted sm:block">
                {pageHeader.subtitle}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="hidden items-center gap-1.5 rounded-md border border-threshold-border bg-threshold-bg px-2.5 py-1 text-xs font-semibold text-threshold md:inline-flex">
              <BarChart3 className="h-3.5 w-3.5" />
              <span className="font-measure">Baku Mutu 70.0 dB(A)</span>
            </div>

            {activeTab !== 'how-it-works' && (
              <button
                type="button"
                data-testid="header-how-it-works-btn"
                onClick={() => handleSelectNav('how-it-works')}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-subtle px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent"
              >
                <BookOpen className="h-3.5 w-3.5 text-accent" />
                How It Works
              </button>
            )}

            {activeTab !== 'upload' && (
              <button
                type="button"
                onClick={() => handleSelectNav('upload')}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
              >
                <Activity className="h-3.5 w-3.5" />
                Analisis Audio Baru
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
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
      </div>

      <SpectrogramModal
        recording={modalRecording}
        onClose={() => setModalRecording(null)}
      />
    </div>
  );
}

export default App;

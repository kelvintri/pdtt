import type { ModelType, SoundClassKey, ZoneType } from '../types/api';

export const SOUND_CLASSES: Record<
  SoundClassKey,
  {
    id: number;
    label: string;
    shortLabel: string;
    description: string;
    color: string;
  }
> = {
  car_horn: {
    id: 0,
    label: 'Klakson Kendaraan',
    shortLabel: 'Klakson',
    description: 'Bunyi klakson mobil, motor, atau angkutan umum di persimpangan',
    color: '#FF5A5F',
  },
  siren: {
    id: 1,
    label: 'Sirene Darurat',
    shortLabel: 'Sirene',
    description: 'Sirene ambulans, pemadam kebakaran, atau kendaraan patroli',
    color: '#FB7185',
  },
  engine_idling: {
    id: 2,
    label: 'Mesin Kendaraan',
    shortLabel: 'Mesin',
    description: 'Deru mesin kendaraan berat, bus terminal, atau generator stasioner',
    color: '#F59E0B',
  },
  street_music: {
    id: 3,
    label: 'Musik Jalanan',
    shortLabel: 'Musik',
    description: 'Pengeras suara jalanan, pengamen, atau hiburan kawasan wisata',
    color: '#38BDF8',
  },
  jackhammer: {
    id: 4,
    label: 'Alat Berat / Konstruksi',
    shortLabel: 'Konstruksi',
    description: 'Bor beton, alat konstruksi jalan, atau pemecah aspal',
    color: '#A78BFA',
  },
  children_playing: {
    id: 5,
    label: 'Keramaian / Pengunjung',
    shortLabel: 'Keramaian',
    description: 'Aktivitas kerumunan pengunjung, pedagang pasar, atau taman wisata',
    color: '#10D9A0',
  },
};

export const SOUND_CLASS_ORDER: SoundClassKey[] = [
  'car_horn',
  'siren',
  'engine_idling',
  'street_music',
  'jackhammer',
  'children_playing',
];

export const ZONE_META: Record<
  ZoneType,
  {
    label: string;
    kepmenCategory: string;
    thresholdDb: number;
    peakHint: string;
  }
> = {
  pasar: {
    label: 'Pasar',
    kepmenCategory: 'Perdagangan dan Jasa',
    thresholdDb: 70.0,
    peakHint: 'Puncak aktivitas umumnya pukul 07:00–10:00 WIB',
  },
  terminal: {
    label: 'Terminal',
    kepmenCategory: 'Perdagangan dan Jasa (Angkutan Darat)',
    thresholdDb: 70.0,
    peakHint: 'Puncak kepadatan umumnya pukul 07:00–09:00 dan 16:00–19:00 WIB',
  },
  kawasan_wisata: {
    label: 'Kawasan Wisata',
    kepmenCategory: 'Rekreasi',
    thresholdDb: 70.0,
    peakHint: 'Puncak kunjungan umumnya pukul 16:00–21:00 WIB',
  },
};

export const MODEL_OPTIONS: Array<{
  key: ModelType;
  label: string;
  shortName: string;
  featureDesc: string;
}> = [
  {
    key: 'cnn',
    label: '2D-CNN (Mel-Spectrogram)',
    shortName: 'CNN',
    featureDesc: 'Tensor Mel-Spectrogram (128×173), GPU/CPU',
  },
  {
    key: 'svm',
    label: 'SVM RBF (MFCC)',
    shortName: 'SVM',
    featureDesc: 'Vektor MFCC 244 dimensi + StandardScaler',
  },
  {
    key: 'rf',
    label: 'Random Forest (MFCC)',
    shortName: 'RF',
    featureDesc: 'Ensemble pohon keputusan pada fitur MFCC 244-dim',
  },
];

export const KEPMENLH_REFERENCE_TABLE = [
  { kawasan: 'Perumahan dan Pemukiman', bakuMutu: 55, keterangan: 'Zona hunian warga' },
  { kawasan: 'Lingkungan Kegiatan (RS, Sekolah, Ibadah)', bakuMutu: 55, keterangan: 'Fasilitas sensitif' },
  { kawasan: 'Ruang Terbuka Hijau', bakuMutu: 50, keterangan: 'Taman kota dan ruang hijau' },
  { kawasan: 'Pemerintahan dan Fasilitas Umum', bakuMutu: 60, keterangan: 'Kantor pelayanan publik' },
  { kawasan: 'Perkantoran dan Perdagangan', bakuMutu: 65, keterangan: 'Koridor perkantoran' },
  { kawasan: 'Perdagangan dan Jasa (Pasar / Terminal)', bakuMutu: 70, keterangan: 'Zona pantau Pasar dan Terminal' },
  { kawasan: 'Rekreasi (Kawasan Wisata)', bakuMutu: 70, keterangan: 'Zona pantau Kawasan Wisata' },
  { kawasan: 'Industri / Pelabuhan Laut', bakuMutu: 70, keterangan: 'Kawasan industri dan pelabuhan' },
];

export function getSoundClassLabel(key: string | null | undefined): string {
  if (!key) return 'Belum terklasifikasi';
  const normalized = key.trim().toLowerCase() as SoundClassKey;
  if (normalized in SOUND_CLASSES) {
    return SOUND_CLASSES[normalized].label;
  }
  return key.replace(/_/g, ' ');
}

export function getSoundClassColor(key: string | null | undefined): string {
  if (!key) return '#8294A7';
  const normalized = key.trim().toLowerCase() as SoundClassKey;
  return SOUND_CLASSES[normalized]?.color ?? '#8294A7';
}

export function getZoneLabel(zone: string | null | undefined): string {
  if (!zone) return '-';
  const normalized = zone.trim().toLowerCase() as ZoneType;
  return ZONE_META[normalized]?.label ?? zone.replace(/_/g, ' ');
}

export function formatHourRange(hour: number | null | undefined): string {
  if (hour === null || hour === undefined || Number.isNaN(hour)) return '—';
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const start = String(h).padStart(2, '0');
  const end = String((h + 1) % 24).padStart(2, '0');
  return `${start}:00–${end}:00 WIB`;
}

export function formatHourShort(hour: number | null | undefined): string {
  if (hour === null || hour === undefined || Number.isNaN(hour)) return '—';
  return `${String(Math.max(0, Math.min(23, Math.floor(hour)))).padStart(2, '0')}:00`;
}

export function formatDateTimeID(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

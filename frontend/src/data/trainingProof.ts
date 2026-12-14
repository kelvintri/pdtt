export interface LaptopSpecItem {
  label: string;
  value: string;
  detail: string;
}

export interface CnnEpochPoint {
  epoch: number;
  trainLoss: number;
  valLoss: number;
  trainAcc: number;
  valAcc: number;
  valMacroF1: number;
  lr: number;
}

export interface ModelArtifactProof {
  filename: string;
  role: string;
  sizeBytes: number;
  sizeHuman: string;
  sha256Prefix: string;
  modifiedAt: string;
  trainingNote: string;
}

export interface ConfusionMatrixBundle {
  us8kTest: number[][];
  us8kTestAcc: number;
  us8kTestF1: number;
  fieldEval: number[][];
  fieldAcc: number;
  fieldF1: number;
}

export interface Us8kSampleClip {
  file: string;
  soundClass: string;
  label: string;
  fold: number;
  fsId: string;
  durationSec: number;
}

export const LAPTOP_HARDWARE_SPECS: LaptopSpecItem[] = [
  {
    label: 'Perangkat Laptop',
    value: 'ASUS TUF Gaming A14 (FA401UU)',
    detail: 'ASUSTeK COMPUTER INC.',
  },
  {
    label: 'Prosesor (CPU)',
    value: 'AMD Ryzen 7 8845HS w/ Radeon 780M',
    detail: '8 Cores / 16 Threads',
  },
  {
    label: 'GPU Pelatihan (CUDA)',
    value: 'NVIDIA GeForce RTX 4050 Laptop GPU',
    detail: '6.141 MiB GDDR6 · Driver 596.36',
  },
  {
    label: 'Memori Sistem (RAM)',
    value: '16 GB RAM (15,29 GB usable OS)',
    detail: 'Windows 11 Pro Build 26100',
  },
  {
    label: 'Penyimpanan NVMe',
    value: 'Dual NVMe SSD (2 x 512 GB)',
    detail: 'WD PC SN740 512 GB + Lexar NM620 512 GB',
  },
  {
    label: 'Runtime Python & ML',
    value: 'Python 3.13.9 · PyTorch 2.11.0+cu128',
    detail: 'CUDA 12.8 · scikit-learn 1.9.1 · librosa 1.0.1 · NumPy 2.5.5',
  },
];

export const CHECKPOINT_VERIFY_LOG = `> nvidia-smi --query-gpu=name,memory.total,driver_version
NVIDIA GeForce RTX 4050 Laptop GPU | 6141 MiB | 596.36

> torch.load('models/cnn_melspec.pt', map_location='cpu')
arch: UrbanNoiseCNN | channels: [32, 64, 128, 256]
device: NVIDIA GeForce RTX 4050 Laptop GPU
train_time: 210.12 s | epochs: 50 | best_epoch: 35
val_acc: 79.49% | val_macro_f1: 79.65%
mel_mean: -38.50 | mel_std: 17.91 | input: [1, 128, 173]`;

export const US8K_DATASET_PROOF = {
  datasetName: 'UrbanSound8K (6-Class Urban Noise Subset)',
  totalClips: 5355,
  uniqueFsId: 662,
  folds: 10,
  trainClips: 3892,
  valClips: 473,
  testClips: 990,
  fieldClips: 60,
  dedupNote:
    '3 slice duplikat lintas split (fsID=106905) pada Fold 8 telah dibuang sehingga overlap fsID antara Train (F1-7), Val (F8), dan Test (F9-10) = 0.',
  hfUrl: 'https://huggingface.co/datasets/danavery/urbansound8K',
  zenodoUrl: 'https://zenodo.org/records/1203745/files/UrbanSound8K.tar.gz',
  citation: 'Salamon, J., Jacoby, C., & Bello, J. P. (2014). ACM Multimedia.',
  sampleClips: [
    { file: '156194-1-0-0.wav', soundClass: 'car_horn', label: 'Klakson Kendaraan', fold: 1, fsId: '156194', durationSec: 0.25 },
    { file: '106905-8-0-0.wav', soundClass: 'siren', label: 'Sirene Darurat', fold: 1, fsId: '106905', durationSec: 4.0 },
    { file: '103258-5-0-0.wav', soundClass: 'engine_idling', label: 'Mesin Kendaraan', fold: 1, fsId: '103258', durationSec: 4.0 },
    { file: '108041-9-0-11.wav', soundClass: 'street_music', label: 'Musik Jalanan', fold: 1, fsId: '108041', durationSec: 4.0 },
    { file: '103074-7-0-0.wav', soundClass: 'jackhammer', label: 'Alat Berat / Konstruksi', fold: 1, fsId: '103074', durationSec: 4.0 },
    { file: '105415-2-0-1.wav', soundClass: 'children_playing', label: 'Keramaian / Pengunjung', fold: 1, fsId: '105415', durationSec: 4.0 },
  ] as Us8kSampleClip[],
};

export const MATRIX_CLASS_LABELS = [
  'Klakson',
  'Sirene',
  'Mesin',
  'Musik',
  'Konstruksi',
  'Keramaian',
] as const;

export const MODEL_ARTIFACTS_PROOF: ModelArtifactProof[] = [
  {
    "filename": "cnn_melspec.pt",
    "role": "2D-CNN (UrbanNoiseCNN)",
    "sizeBytes": 1707801,
    "sizeHuman": "1.63 MB",
    "sha256Prefix": "91d90f4b4e00b68b",
    "modifiedAt": "2026-12-07 13:52:37",
    "trainingNote": "210.12 s + 24.88 s ekstraksi Mel-Spec"
  },
  {
    "filename": "svm_mfcc.joblib",
    "role": "SVM-RBF + StandardScaler",
    "sizeBytes": 4536709,
    "sizeHuman": "4.33 MB",
    "sha256Prefix": "36ae313139e0b6ee",
    "modifiedAt": "2026-12-07 13:48:21",
    "trainingNote": "2.38 s fit + 53.70 s tuning Fold 8"
  },
  {
    "filename": "rf_mfcc.joblib",
    "role": "Random Forest (200 trees)",
    "sizeBytes": 15337193,
    "sizeHuman": "14.63 MB",
    "sha256Prefix": "1bb43a6f6db59fff",
    "modifiedAt": "2026-12-07 13:47:25",
    "trainingNote": "2.15 s fit + 49.68 s tuning Fold 8"
  },
  {
    "filename": "label_map.json",
    "role": "Skema Label 6 Kelas",
    "sizeBytes": 1386,
    "sizeHuman": "1.35 KB",
    "sha256Prefix": "729f823797c7a756",
    "modifiedAt": "2026-12-07 13:48:28",
    "trainingNote": "Statis JSON \u00b7 pemetaan ID dan label Indonesia"
  }
];

export const CNN_EPOCH_HISTORY: CnnEpochPoint[] = [
  {
    "epoch": 1,
    "trainLoss": 1.611,
    "valLoss": 1.402,
    "trainAcc": 32.81,
    "valAcc": 37.63,
    "valMacroF1": 32.97,
    "lr": 0.000999
  },
  {
    "epoch": 2,
    "trainLoss": 1.471,
    "valLoss": 1.4,
    "trainAcc": 39.95,
    "valAcc": 45.67,
    "valMacroF1": 43.37,
    "lr": 0.000997
  },
  {
    "epoch": 3,
    "trainLoss": 1.39,
    "valLoss": 1.263,
    "trainAcc": 44.91,
    "valAcc": 53.7,
    "valMacroF1": 53.56,
    "lr": 0.000994
  },
  {
    "epoch": 4,
    "trainLoss": 1.324,
    "valLoss": 1.199,
    "trainAcc": 48.38,
    "valAcc": 56.66,
    "valMacroF1": 57.28,
    "lr": 0.000989
  },
  {
    "epoch": 5,
    "trainLoss": 1.267,
    "valLoss": 1.188,
    "trainAcc": 52.06,
    "valAcc": 58.35,
    "valMacroF1": 57.66,
    "lr": 0.000983
  },
  {
    "epoch": 6,
    "trainLoss": 1.2,
    "valLoss": 1.191,
    "trainAcc": 55.04,
    "valAcc": 63.0,
    "valMacroF1": 63.06,
    "lr": 0.000976
  },
  {
    "epoch": 7,
    "trainLoss": 1.158,
    "valLoss": 1.145,
    "trainAcc": 57.79,
    "valAcc": 63.42,
    "valMacroF1": 64.72,
    "lr": 0.000967
  },
  {
    "epoch": 8,
    "trainLoss": 1.119,
    "valLoss": 1.135,
    "trainAcc": 59.3,
    "valAcc": 64.69,
    "valMacroF1": 64.51,
    "lr": 0.000957
  },
  {
    "epoch": 9,
    "trainLoss": 1.067,
    "valLoss": 1.059,
    "trainAcc": 63.08,
    "valAcc": 69.98,
    "valMacroF1": 70.65,
    "lr": 0.000946
  },
  {
    "epoch": 10,
    "trainLoss": 1.053,
    "valLoss": 1.165,
    "trainAcc": 63.03,
    "valAcc": 66.6,
    "valMacroF1": 65.97,
    "lr": 0.000934
  },
  {
    "epoch": 11,
    "trainLoss": 1.027,
    "valLoss": 1.002,
    "trainAcc": 64.13,
    "valAcc": 69.77,
    "valMacroF1": 70.31,
    "lr": 0.00092
  },
  {
    "epoch": 12,
    "trainLoss": 1.013,
    "valLoss": 1.035,
    "trainAcc": 63.95,
    "valAcc": 68.5,
    "valMacroF1": 69.35,
    "lr": 0.000905
  },
  {
    "epoch": 13,
    "trainLoss": 1.009,
    "valLoss": 0.996,
    "trainAcc": 66.7,
    "valAcc": 72.52,
    "valMacroF1": 73.3,
    "lr": 0.00089
  },
  {
    "epoch": 14,
    "trainLoss": 0.979,
    "valLoss": 1.046,
    "trainAcc": 67.16,
    "valAcc": 71.04,
    "valMacroF1": 72.24,
    "lr": 0.000873
  },
  {
    "epoch": 15,
    "trainLoss": 0.959,
    "valLoss": 1.102,
    "trainAcc": 68.78,
    "valAcc": 70.82,
    "valMacroF1": 71.6,
    "lr": 0.000855
  },
  {
    "epoch": 16,
    "trainLoss": 0.958,
    "valLoss": 0.985,
    "trainAcc": 68.06,
    "valAcc": 75.26,
    "valMacroF1": 75.67,
    "lr": 0.000836
  },
  {
    "epoch": 17,
    "trainLoss": 0.942,
    "valLoss": 1.003,
    "trainAcc": 69.68,
    "valAcc": 73.57,
    "valMacroF1": 73.99,
    "lr": 0.000817
  },
  {
    "epoch": 18,
    "trainLoss": 0.912,
    "valLoss": 0.977,
    "trainAcc": 70.73,
    "valAcc": 74.42,
    "valMacroF1": 73.91,
    "lr": 0.000796
  },
  {
    "epoch": 19,
    "trainLoss": 0.922,
    "valLoss": 0.946,
    "trainAcc": 70.35,
    "valAcc": 75.9,
    "valMacroF1": 76.16,
    "lr": 0.000775
  },
  {
    "epoch": 20,
    "trainLoss": 0.912,
    "valLoss": 1.022,
    "trainAcc": 71.15,
    "valAcc": 74.63,
    "valMacroF1": 75.57,
    "lr": 0.000753
  },
  {
    "epoch": 21,
    "trainLoss": 0.886,
    "valLoss": 0.905,
    "trainAcc": 72.69,
    "valAcc": 76.96,
    "valMacroF1": 77.77,
    "lr": 0.00073
  },
  {
    "epoch": 22,
    "trainLoss": 0.873,
    "valLoss": 1.02,
    "trainAcc": 72.56,
    "valAcc": 77.17,
    "valMacroF1": 77.01,
    "lr": 0.000706
  },
  {
    "epoch": 23,
    "trainLoss": 0.847,
    "valLoss": 0.924,
    "trainAcc": 74.0,
    "valAcc": 76.32,
    "valMacroF1": 77.02,
    "lr": 0.000682
  },
  {
    "epoch": 24,
    "trainLoss": 0.841,
    "valLoss": 0.977,
    "trainAcc": 74.49,
    "valAcc": 76.32,
    "valMacroF1": 76.76,
    "lr": 0.000658
  },
  {
    "epoch": 25,
    "trainLoss": 0.852,
    "valLoss": 0.933,
    "trainAcc": 74.54,
    "valAcc": 76.74,
    "valMacroF1": 76.74,
    "lr": 0.000633
  },
  {
    "epoch": 26,
    "trainLoss": 0.83,
    "valLoss": 0.906,
    "trainAcc": 75.69,
    "valAcc": 78.65,
    "valMacroF1": 78.88,
    "lr": 0.000608
  },
  {
    "epoch": 27,
    "trainLoss": 0.815,
    "valLoss": 0.926,
    "trainAcc": 75.69,
    "valAcc": 76.32,
    "valMacroF1": 76.67,
    "lr": 0.000582
  },
  {
    "epoch": 28,
    "trainLoss": 0.815,
    "valLoss": 0.99,
    "trainAcc": 76.59,
    "valAcc": 74.84,
    "valMacroF1": 74.84,
    "lr": 0.000557
  },
  {
    "epoch": 29,
    "trainLoss": 0.819,
    "valLoss": 0.927,
    "trainAcc": 76.23,
    "valAcc": 77.38,
    "valMacroF1": 77.35,
    "lr": 0.000531
  },
  {
    "epoch": 30,
    "trainLoss": 0.781,
    "valLoss": 0.936,
    "trainAcc": 77.93,
    "valAcc": 78.22,
    "valMacroF1": 78.58,
    "lr": 0.000505
  },
  {
    "epoch": 31,
    "trainLoss": 0.781,
    "valLoss": 0.927,
    "trainAcc": 77.34,
    "valAcc": 77.59,
    "valMacroF1": 78.1,
    "lr": 0.000479
  },
  {
    "epoch": 32,
    "trainLoss": 0.769,
    "valLoss": 0.912,
    "trainAcc": 78.47,
    "valAcc": 77.38,
    "valMacroF1": 77.44,
    "lr": 0.000453
  },
  {
    "epoch": 33,
    "trainLoss": 0.767,
    "valLoss": 0.876,
    "trainAcc": 78.21,
    "valAcc": 78.01,
    "valMacroF1": 78.57,
    "lr": 0.000428
  },
  {
    "epoch": 34,
    "trainLoss": 0.781,
    "valLoss": 0.982,
    "trainAcc": 78.31,
    "valAcc": 76.11,
    "valMacroF1": 76.02,
    "lr": 0.000402
  },
  {
    "epoch": 35,
    "trainLoss": 0.751,
    "valLoss": 0.907,
    "trainAcc": 80.14,
    "valAcc": 79.49,
    "valMacroF1": 79.65,
    "lr": 0.000377
  },
  {
    "epoch": 36,
    "trainLoss": 0.762,
    "valLoss": 0.923,
    "trainAcc": 78.6,
    "valAcc": 77.38,
    "valMacroF1": 77.9,
    "lr": 0.000352
  },
  {
    "epoch": 37,
    "trainLoss": 0.75,
    "valLoss": 0.93,
    "trainAcc": 80.11,
    "valAcc": 77.38,
    "valMacroF1": 77.86,
    "lr": 0.000328
  },
  {
    "epoch": 38,
    "trainLoss": 0.741,
    "valLoss": 0.95,
    "trainAcc": 80.32,
    "valAcc": 78.86,
    "valMacroF1": 79.0,
    "lr": 0.000304
  },
  {
    "epoch": 39,
    "trainLoss": 0.716,
    "valLoss": 0.931,
    "trainAcc": 81.53,
    "valAcc": 78.22,
    "valMacroF1": 77.9,
    "lr": 0.00028
  },
  {
    "epoch": 40,
    "trainLoss": 0.731,
    "valLoss": 0.906,
    "trainAcc": 80.37,
    "valAcc": 78.22,
    "valMacroF1": 78.02,
    "lr": 0.000258
  },
  {
    "epoch": 41,
    "trainLoss": 0.723,
    "valLoss": 0.892,
    "trainAcc": 81.06,
    "valAcc": 79.07,
    "valMacroF1": 78.97,
    "lr": 0.000235
  },
  {
    "epoch": 42,
    "trainLoss": 0.715,
    "valLoss": 0.915,
    "trainAcc": 81.32,
    "valAcc": 78.44,
    "valMacroF1": 78.84,
    "lr": 0.000214
  },
  {
    "epoch": 43,
    "trainLoss": 0.711,
    "valLoss": 0.887,
    "trainAcc": 80.37,
    "valAcc": 78.65,
    "valMacroF1": 78.74,
    "lr": 0.000193
  },
  {
    "epoch": 44,
    "trainLoss": 0.715,
    "valLoss": 0.902,
    "trainAcc": 80.6,
    "valAcc": 77.8,
    "valMacroF1": 78.03,
    "lr": 0.000174
  },
  {
    "epoch": 45,
    "trainLoss": 0.702,
    "valLoss": 0.923,
    "trainAcc": 81.99,
    "valAcc": 78.44,
    "valMacroF1": 78.69,
    "lr": 0.000155
  },
  {
    "epoch": 46,
    "trainLoss": 0.7,
    "valLoss": 0.904,
    "trainAcc": 81.55,
    "valAcc": 78.01,
    "valMacroF1": 78.27,
    "lr": 0.000137
  },
  {
    "epoch": 47,
    "trainLoss": 0.715,
    "valLoss": 0.887,
    "trainAcc": 81.14,
    "valAcc": 77.8,
    "valMacroF1": 78.42,
    "lr": 0.00012
  },
  {
    "epoch": 48,
    "trainLoss": 0.701,
    "valLoss": 0.888,
    "trainAcc": 82.17,
    "valAcc": 78.86,
    "valMacroF1": 78.98,
    "lr": 0.000105
  },
  {
    "epoch": 49,
    "trainLoss": 0.692,
    "valLoss": 0.893,
    "trainAcc": 82.27,
    "valAcc": 78.65,
    "valMacroF1": 78.49,
    "lr": 9e-05
  },
  {
    "epoch": 50,
    "trainLoss": 0.694,
    "valLoss": 0.885,
    "trainAcc": 81.96,
    "valAcc": 79.28,
    "valMacroF1": 79.41,
    "lr": 7.6e-05
  }
];

export const CONFUSION_MATRICES: Record<'cnn' | 'svm' | 'rf', ConfusionMatrixBundle> = {
  "cnn": {
    "us8kTest": [
      [
        59,
        0,
        0,
        6,
        0,
        0
      ],
      [
        1,
        93,
        2,
        5,
        3,
        61
      ],
      [
        0,
        2,
        123,
        2,
        53,
        2
      ],
      [
        1,
        8,
        0,
        170,
        0,
        21
      ],
      [
        0,
        0,
        7,
        0,
        171,
        0
      ],
      [
        0,
        5,
        2,
        2,
        1,
        190
      ]
    ],
    "us8kTestAcc": 81.41,
    "us8kTestF1": 82.06,
    "fieldEval": [
      [
        8,
        0,
        0,
        3,
        0,
        0
      ],
      [
        2,
        5,
        0,
        2,
        0,
        0
      ],
      [
        0,
        0,
        7,
        0,
        3,
        0
      ],
      [
        0,
        0,
        0,
        10,
        0,
        0
      ],
      [
        1,
        0,
        1,
        4,
        0,
        2
      ],
      [
        0,
        0,
        0,
        0,
        0,
        12
      ]
    ],
    "fieldAcc": 70.0,
    "fieldF1": 63.87
  },
  "svm": {
    "us8kTest": [
      [
        55,
        0,
        1,
        5,
        2,
        2
      ],
      [
        2,
        127,
        0,
        2,
        3,
        31
      ],
      [
        0,
        0,
        165,
        5,
        3,
        9
      ],
      [
        0,
        1,
        0,
        173,
        0,
        26
      ],
      [
        2,
        5,
        3,
        0,
        168,
        0
      ],
      [
        2,
        7,
        2,
        11,
        1,
        177
      ]
    ],
    "us8kTestAcc": 87.37,
    "us8kTestF1": 87.61,
    "fieldEval": [
      [
        8,
        0,
        0,
        3,
        0,
        0
      ],
      [
        1,
        3,
        0,
        5,
        0,
        0
      ],
      [
        0,
        0,
        7,
        0,
        3,
        0
      ],
      [
        0,
        0,
        0,
        8,
        0,
        2
      ],
      [
        1,
        0,
        1,
        2,
        3,
        1
      ],
      [
        0,
        0,
        0,
        6,
        0,
        6
      ]
    ],
    "fieldAcc": 58.33,
    "fieldF1": 58.5
  },
  "rf": {
    "us8kTest": [
      [
        48,
        0,
        4,
        9,
        4,
        0
      ],
      [
        1,
        119,
        7,
        0,
        9,
        29
      ],
      [
        0,
        0,
        163,
        9,
        7,
        3
      ],
      [
        0,
        5,
        0,
        172,
        0,
        23
      ],
      [
        0,
        0,
        9,
        0,
        169,
        0
      ],
      [
        0,
        9,
        6,
        10,
        0,
        175
      ]
    ],
    "us8kTestAcc": 85.45,
    "us8kTestF1": 85.24,
    "fieldEval": [
      [
        8,
        0,
        0,
        2,
        1,
        0
      ],
      [
        1,
        4,
        0,
        4,
        0,
        0
      ],
      [
        1,
        0,
        6,
        0,
        3,
        0
      ],
      [
        0,
        0,
        0,
        10,
        0,
        0
      ],
      [
        0,
        0,
        2,
        1,
        5,
        0
      ],
      [
        0,
        0,
        0,
        8,
        1,
        3
      ]
    ],
    "fieldAcc": 60.0,
    "fieldF1": 59.52
  }
};

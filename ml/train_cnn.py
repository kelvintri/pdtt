"""Train 2D-CNN on Mel-Spectrograms (128x173) with SpecAugment and Fold 8 early stopping."""

from __future__ import annotations

import json
import random
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import accuracy_score, f1_score
from sklearn.utils.class_weight import compute_class_weight
from torch.utils.data import DataLoader, TensorDataset
from tqdm import tqdm

from ml.config import (
    CALIBRATION_OFFSET_DB,
    CLASS_LABELS_ID,
    CLASS_NAMES,
    CLASS_TO_ID,
    CNN_MODEL_PATH,
    ID_TO_CLASS,
    ID_TO_LABEL_ID,
    KEPMENLH_THRESHOLDS_DB,
    LABEL_MAP_PATH,
    MEL_SPEC_SHAPE,
    METRICS_DIR,
    MFCC_FEATURE_DIM,
    N_MELS,
    N_MFCC,
    RANDOM_SEED,
    SAMPLE_RATE,
    SLIDING_HOP_SEC,
    TRAIN_FOLDS,
    VAL_FOLDS,
    WINDOW_SAMPLES,
    WINDOW_SEC,
    ensure_output_dirs,
)
from ml.features import extract_mel_spectrogram, load_audio, load_us8k_metadata


def set_reproducibility(seed: int = RANDOM_SEED) -> None:
    """Fix random seeds across Python, NumPy, and PyTorch."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)
        torch.backends.cudnn.deterministic = True
        torch.backends.cudnn.benchmark = False


class SpecAugment(nn.Module):
    """Apply SpecAugment frequency and time masking to normalized spectrograms."""

    def __init__(
        self,
        freq_mask_param: int = 16,
        time_mask_param: int = 24,
        num_freq_masks: int = 2,
        num_time_masks: int = 2,
        prob: float = 0.85,
    ) -> None:
        super().__init__()
        self.freq_mask_param = freq_mask_param
        self.time_mask_param = time_mask_param
        self.num_freq_masks = num_freq_masks
        self.num_time_masks = num_time_masks
        self.prob = prob

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        if not self.training or torch.rand(1).item() > self.prob:
            return x
        out = x.clone()
        batch_size, _, n_mels, n_frames = out.shape
        for b in range(batch_size):
            for _ in range(self.num_freq_masks):
                f = int(torch.randint(0, self.freq_mask_param + 1, (1,)).item())
                if 0 < f < n_mels:
                    f0 = int(torch.randint(0, n_mels - f + 1, (1,)).item())
                    out[b, :, f0 : f0 + f, :] = 0.0
            for _ in range(self.num_time_masks):
                t = int(torch.randint(0, self.time_mask_param + 1, (1,)).item())
                if 0 < t < n_frames:
                    t0 = int(torch.randint(0, n_frames - t + 1, (1,)).item())
                    out[b, :, :, t0 : t0 + t] = 0.0
        return out


class UrbanNoiseCNN(nn.Module):
    """4-block 2D-CNN with BatchNorm, MaxPool, Dropout, AdaptiveAvgPool, and SpecAugment."""

    def __init__(
        self,
        num_classes: int = len(CLASS_NAMES),
        mel_mean: float = 0.0,
        mel_std: float = 1.0,
        conv_channels: tuple[int, ...] = (32, 64, 128, 256),
        use_spec_augment: bool = True,
    ) -> None:
        super().__init__()
        self.num_classes = num_classes
        self.conv_channels = tuple(conv_channels)

        self.register_buffer("mel_mean", torch.tensor(float(mel_mean), dtype=torch.float32))
        self.register_buffer("mel_std", torch.tensor(float(mel_std), dtype=torch.float32))

        self.spec_augment = SpecAugment() if use_spec_augment else None

        dropouts = (0.10, 0.15, 0.20, 0.25)
        blocks: list[nn.Module] = []
        in_ch = 1
        for out_ch, drop_p in zip(self.conv_channels, dropouts):
            blocks.append(
                nn.Sequential(
                    nn.Conv2d(in_ch, out_ch, kernel_size=3, padding=1, bias=False),
                    nn.BatchNorm2d(out_ch),
                    nn.ReLU(inplace=True),
                    nn.MaxPool2d(kernel_size=2, stride=2),
                    nn.Dropout2d(p=drop_p),
                )
            )
            in_ch = out_ch

        self.features = nn.Sequential(*blocks)
        self.pool = nn.AdaptiveAvgPool2d((1, 1))
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Dropout(p=0.35),
            nn.Linear(self.conv_channels[-1], 128),
            nn.ReLU(inplace=True),
            nn.Dropout(p=0.25),
            nn.Linear(128, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        if x.ndim == 3:
            x = x.unsqueeze(1)
        x = (x - self.mel_mean) / (self.mel_std + 1e-6)
        if self.training and self.spec_augment is not None:
            x = self.spec_augment(x)
        x = self.features(x)
        x = self.pool(x)
        return self.classifier(x)


def extract_mel_dataset(df) -> tuple[np.ndarray, np.ndarray]:
    """Extract (N, 128, 173) Mel-Spectrogram array and integer labels for a DataFrame."""
    specs: list[np.ndarray] = []
    labels: list[int] = []
    for _, row in tqdm(df.iterrows(), total=len(df), desc="Extracting Mel-Spec", leave=False):
        y, _ = load_audio(row["audio_path"], sr=SAMPLE_RATE, mono=True)
        mel = extract_mel_spectrogram(y, sr=SAMPLE_RATE)
        specs.append(mel)
        labels.append(int(row["classID"]))
    return np.stack(specs, axis=0).astype(np.float32), np.asarray(labels, dtype=np.int64)


def save_label_map(output_path: Path = LABEL_MAP_PATH) -> dict:
    """Persist canonical label map and shared signal-processing contract to JSON."""
    payload = {
        "num_classes": len(CLASS_NAMES),
        "class_names": CLASS_NAMES,
        "id_to_class": {str(k): v for k, v in ID_TO_CLASS.items()},
        "class_to_id": CLASS_TO_ID,
        "id_to_label_id": {str(k): v for k, v in ID_TO_LABEL_ID.items()},
        "class_labels_id": CLASS_LABELS_ID,
        "kepmenlh_thresholds_db": KEPMENLH_THRESHOLDS_DB,
        "audio_contract": {
            "sample_rate": SAMPLE_RATE,
            "window_sec": WINDOW_SEC,
            "window_samples": WINDOW_SAMPLES,
            "sliding_hop_sec": SLIDING_HOP_SEC,
            "n_mfcc": N_MFCC,
            "mfcc_dim": MFCC_FEATURE_DIM,
            "n_mels": N_MELS,
            "mel_shape": list(MEL_SPEC_SHAPE),
            "calibration_offset_db": CALIBRATION_OFFSET_DB,
        },
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    return payload


def load_cnn_model(
    checkpoint_path: Path = CNN_MODEL_PATH,
    device: torch.device | str | None = None,
) -> tuple[UrbanNoiseCNN, dict, torch.device]:
    """Load trained UrbanNoiseCNN checkpoint safely for evaluation or API inference."""
    if device is None:
        resolved_device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    else:
        resolved_device = torch.device(device)

    ckpt = torch.load(checkpoint_path, map_location=resolved_device, weights_only=False)
    model = UrbanNoiseCNN(
        num_classes=int(ckpt.get("num_classes", len(CLASS_NAMES))),
        mel_mean=float(ckpt.get("mel_mean", 0.0)),
        mel_std=float(ckpt.get("mel_std", 1.0)),
        conv_channels=tuple(ckpt.get("conv_channels", (32, 64, 128, 256))),
        use_spec_augment=False,
    )
    model.load_state_dict(ckpt["model_state_dict"], strict=True)
    model.to(resolved_device)
    model.eval()
    return model, ckpt, resolved_device


@torch.no_grad()
def predict_cnn_probs(
    model: UrbanNoiseCNN,
    mel_batch: np.ndarray,
    device: torch.device | None = None,
    batch_size: int = 128,
) -> np.ndarray:
    """Compute softmax class probabilities (N, 6) for Mel-Spectrogram batch (N, 128, 173)."""
    if device is None:
        device = next(model.parameters()).device
    model.eval()
    probs_list: list[np.ndarray] = []
    arr = np.asarray(mel_batch, dtype=np.float32)
    if arr.ndim == 2:
        arr = arr[np.newaxis, :, :]

    for start in range(0, arr.shape[0], batch_size):
        chunk = torch.from_numpy(arr[start : start + batch_size]).unsqueeze(1).to(device)
        logits = model(chunk)
        probs = torch.softmax(logits, dim=-1).cpu().numpy()
        probs_list.append(probs)

    return np.concatenate(probs_list, axis=0).astype(np.float64)


def train_cnn_model(
    max_epochs: int = 60,
    batch_size: int = 64,
    lr: float = 1e-3,
    weight_decay: float = 1e-4,
    patience: int = 15,
) -> dict:
    """Train 2D-CNN on CUDA (RTX 4050) using Train=Folds 1..7 and EarlyStopping on Fold 8."""
    ensure_output_dirs()
    set_reproducibility(RANDOM_SEED)
    save_label_map(LABEL_MAP_PATH)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    device_name = torch.cuda.get_device_name(0) if device.type == "cuda" else "CPU"
    print(f"[CNN] Using device: {device} ({device_name})")

    df = load_us8k_metadata()
    train_df = df[df["fold"].isin(TRAIN_FOLDS)].reset_index(drop=True)
    val_df = df[df["fold"].isin(VAL_FOLDS)].reset_index(drop=True)

    feat_start = time.perf_counter()
    X_train, y_train = extract_mel_dataset(train_df)
    X_val, y_val = extract_mel_dataset(val_df)
    feat_time_sec = time.perf_counter() - feat_start
    print(
        f"[CNN] Extracted Mel-Spectrograms in {feat_time_sec:.2f}s | "
        f"train={X_train.shape}, val={X_val.shape}"
    )

    # Compute normalization statistics strictly on training folds (1..7)
    mel_mean = float(np.mean(X_train))
    mel_std = float(np.std(X_train))

    class_weights_np = compute_class_weight(
        class_weight="balanced",
        classes=np.arange(len(CLASS_NAMES)),
        y=y_train,
    )
    class_weights_t = torch.tensor(class_weights_np, dtype=torch.float32, device=device)

    train_ds = TensorDataset(torch.from_numpy(X_train), torch.from_numpy(y_train))
    val_ds = TensorDataset(torch.from_numpy(X_val), torch.from_numpy(y_val))

    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, drop_last=False)
    val_loader = DataLoader(val_ds, batch_size=batch_size, shuffle=False, drop_last=False)

    model = UrbanNoiseCNN(
        num_classes=len(CLASS_NAMES),
        mel_mean=mel_mean,
        mel_std=mel_std,
        conv_channels=(32, 64, 128, 256),
        use_spec_augment=True,
    ).to(device)

    criterion = nn.CrossEntropyLoss(weight=class_weights_t, label_smoothing=0.05)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
        optimizer, T_max=max_epochs, eta_min=1e-5
    )

    history: list[dict] = []
    best_val_f1 = -1.0
    best_val_acc = 0.0
    best_epoch = 0
    best_state_dict: dict | None = None
    no_improve_count = 0

    train_start = time.perf_counter()
    for epoch in range(1, max_epochs + 1):
        model.train()
        train_loss_sum = 0.0
        train_preds: list[np.ndarray] = []
        train_targets: list[np.ndarray] = []

        for xb, yb in train_loader:
            xb = xb.unsqueeze(1).to(device)
            yb = yb.to(device)
            optimizer.zero_grad(set_to_none=True)
            logits = model(xb)
            loss = criterion(logits, yb)
            loss.backward()
            optimizer.step()

            train_loss_sum += float(loss.item()) * xb.size(0)
            train_preds.append(torch.argmax(logits, dim=-1).detach().cpu().numpy())
            train_targets.append(yb.detach().cpu().numpy())

        scheduler.step()
        train_y_true = np.concatenate(train_targets)
        train_y_pred = np.concatenate(train_preds)
        train_loss = train_loss_sum / len(train_ds)
        train_acc = float(accuracy_score(train_y_true, train_y_pred))
        train_f1 = float(f1_score(train_y_true, train_y_pred, average="macro"))

        # Validation on Fold 8
        model.eval()
        val_loss_sum = 0.0
        val_preds: list[np.ndarray] = []
        val_targets: list[np.ndarray] = []
        with torch.no_grad():
            for xb, yb in val_loader:
                xb = xb.unsqueeze(1).to(device)
                yb = yb.to(device)
                logits = model(xb)
                loss = criterion(logits, yb)
                val_loss_sum += float(loss.item()) * xb.size(0)
                val_preds.append(torch.argmax(logits, dim=-1).cpu().numpy())
                val_targets.append(yb.cpu().numpy())

        val_y_true = np.concatenate(val_targets)
        val_y_pred = np.concatenate(val_preds)
        val_loss = val_loss_sum / len(val_ds)
        val_acc = float(accuracy_score(val_y_true, val_y_pred))
        val_f1 = float(f1_score(val_y_true, val_y_pred, average="macro"))
        current_lr = float(optimizer.param_groups[0]["lr"])

        history.append(
            {
                "epoch": epoch,
                "train_loss": float(train_loss),
                "val_loss": float(val_loss),
                "train_accuracy": train_acc,
                "val_accuracy": val_acc,
                "train_macro_f1": train_f1,
                "val_macro_f1": val_f1,
                "lr": current_lr,
            }
        )

        if val_f1 > best_val_f1:
            best_val_f1 = val_f1
            best_val_acc = val_acc
            best_epoch = epoch
            best_state_dict = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
            no_improve_count = 0
        else:
            no_improve_count += 1

        if epoch == 1 or epoch % 5 == 0 or no_improve_count == 0:
            print(
                f"[CNN] Epoch {epoch:02d}/{max_epochs} | "
                f"train_loss={train_loss:.4f} acc={train_acc:.4f} f1={train_f1:.4f} | "
                f"val_loss={val_loss:.4f} acc={val_acc:.4f} f1={val_f1:.4f} | "
                f"best_f1={best_val_f1:.4f} (ep {best_epoch})"
            )

        if no_improve_count >= patience:
            print(f"[CNN] Early stopping triggered at epoch {epoch} (best epoch {best_epoch}).")
            break

    train_time_sec = time.perf_counter() - train_start

    checkpoint = {
        "model_state_dict": best_state_dict,
        "arch": "UrbanNoiseCNN",
        "num_classes": len(CLASS_NAMES),
        "class_names": CLASS_NAMES,
        "class_labels_id": CLASS_LABELS_ID,
        "input_shape": [1, MEL_SPEC_SHAPE[0], MEL_SPEC_SHAPE[1]],
        "mel_mean": mel_mean,
        "mel_std": mel_std,
        "conv_channels": [32, 64, 128, 256],
        "best_epoch": int(best_epoch),
        "best_val_accuracy": float(best_val_acc),
        "best_val_macro_f1": float(best_val_f1),
        "train_time_sec": float(train_time_sec),
        "device": device_name,
        "history": history,
    }
    torch.save(checkpoint, CNN_MODEL_PATH)

    summary = {
        "model_path": str(CNN_MODEL_PATH),
        "label_map_path": str(LABEL_MAP_PATH),
        "device": device_name,
        "feature_extraction_time_sec": float(feat_time_sec),
        "train_time_sec": float(train_time_sec),
        "epochs_run": len(history),
        "best_epoch": int(best_epoch),
        "best_val_accuracy": float(best_val_acc),
        "best_val_macro_f1": float(best_val_f1),
        "mel_mean": mel_mean,
        "mel_std": mel_std,
        "history": history,
    }
    with open(METRICS_DIR / "cnn_training_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(
        f"[CNN] Saved best checkpoint -> {CNN_MODEL_PATH} | "
        f"best_epoch={best_epoch} | val_acc={best_val_acc:.4f} | val_macro_f1={best_val_f1:.4f} | "
        f"train_time={train_time_sec:.2f}s"
    )
    return summary


if __name__ == "__main__":
    train_cnn_model()

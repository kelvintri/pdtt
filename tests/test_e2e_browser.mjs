import assert from "node:assert/strict";
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "./node_modules/playwright-core/index.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const BACKEND_DIR = path.join(ROOT_DIR, "backend");
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");
const FIELD_AUDIO_DIR = path.join(ROOT_DIR, "data", "field_recordings", "audio");
const SEEDED_STORE = path.join(BACKEND_DIR, "data", "nosql_store.json");
const PYTHON_EXE = path.join(ROOT_DIR, ".venv", "Scripts", "python.exe");

const BACKEND_PORT = 8000;
const FRONTEND_PORT = 4173;
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const FRONTEND_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

const SOURCE_LABELS = [
  "Klakson Kendaraan",
  "Sirene Darurat",
  "Mesin Kendaraan",
  "Musik Jalanan",
  "Alat Berat / Konstruksi",
  "Keramaian / Pengunjung",
];

function killProcessTree(proc) {
  if (!proc || proc.pid == null) return;
  try {
    if (process.platform === "win32") {
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: "ignore" });
    } else {
      proc.kill("SIGKILL");
    }
  } catch {
    // Process already exited
  }
}

async function waitForHttp(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
      lastError = new Error(`HTTP ${resp.status} from ${url}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError?.message ?? "unknown"}`);
}

function pickSampleFieldWav() {
  const wavs = fs
    .readdirSync(FIELD_AUDIO_DIR)
    .filter((f) => f.toLowerCase().endsWith(".wav"))
    .sort();
  if (wavs.length === 0) {
    throw new Error(`No field WAV files found in ${FIELD_AUDIO_DIR}`);
  }
  return path.join(FIELD_AUDIO_DIR, wavs[0]);
}

async function main() {
  let backendProc = null;
  let frontendProc = null;
  let browser = null;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pdtt-e2e-"));

  try {
    assert.ok(
      fs.existsSync(path.join(FRONTEND_DIR, "dist", "index.html")),
      "Missing frontend/dist/index.html; run npm run build first."
    );
    assert.ok(fs.existsSync(SEEDED_STORE), `Missing seeded store: ${SEEDED_STORE}`);

    const tempStore = path.join(tempRoot, "nosql_store.json");
    const tempUploads = path.join(tempRoot, "uploads");
    fs.copyFileSync(SEEDED_STORE, tempStore);
    fs.mkdirSync(tempUploads, { recursive: true });

    const sampleWav = pickSampleFieldWav();

    // Start FastAPI backend against isolated copy of nosql_store.json
    backendProc = spawn(
      PYTHON_EXE,
      ["-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
      {
        cwd: ROOT_DIR,
        env: {
          ...process.env,
          PYTHONPATH: `${ROOT_DIR};${BACKEND_DIR}`,
          PDTT_USE_MONGOMOCK: "1",
          PDTT_NOSQL_STORE: tempStore,
          PDTT_UPLOADS_DIR: tempUploads,
        },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    // Start Vite preview server (proxies /api -> http://127.0.0.1:8000)
    const viteBin = path.join(FRONTEND_DIR, "node_modules", "vite", "bin", "vite.js");
    frontendProc = spawn(
      process.execPath,
      [viteBin, "preview", "--host", "127.0.0.1", "--port", String(FRONTEND_PORT), "--strictPort"],
      {
        cwd: FRONTEND_DIR,
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    await waitForHttp(`${BACKEND_URL}/api/v1/health`, 30000);
    await waitForHttp(FRONTEND_URL, 30000);

    browser = await chromium.launch({ channel: "chrome", headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const failedResponses = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Load Dashboard Overview & verify Option A dark observatory theme
    await page.goto(FRONTEND_URL, { waitUntil: "networkidle" });
    await page.getByText("SiBising Kota").first().waitFor({ timeout: 10000 });
    await page.locator("table tbody tr", { hasText: "Pasar Besar" }).waitFor({ timeout: 10000 });
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.equal(bodyBg, "rgb(11, 16, 21)", `Expected Option A dark obsidian canvas, got ${bodyBg}`);
    await page.locator('[data-testid="telemetry-pill"]').waitFor({ state: "visible", timeout: 10000 });

    // 2. Test Zone Filter ("Pasar") on Dashboard
    const pasarBtn = page.getByRole("button", { name: /^Pasar$/i }).first();
    const filterResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/dashboard/summary") && res.url().includes("zone_type=pasar")
    );
    await pasarBtn.click();
    const filterRes = await filterResponsePromise;
    assert.equal(filterRes.status(), 200);
    await page.waitForTimeout(400);

    const tableText = await page.locator("table").innerText();
    assert.ok(tableText.includes("Pasar Besar"), "Expected Pasar Besar visible under Pasar filter");
    assert.ok(
      !tableText.includes("Terminal Induk"),
      "Expected non-Pasar location Terminal Induk filtered out under Pasar filter"
    );

    // 3. Drill down into a Location Detail (Pasar Besar)
    await page
      .locator("table tbody tr", { hasText: "Pasar Besar" })
      .getByRole("button", { name: /Detail/i })
      .click();
    await page.locator("#location-switcher").waitFor({ timeout: 10000 });
    const detailText = await page.locator("body").innerText();
    assert.ok(detailText.includes("Jam Paling Bising"), "Expected Jam Paling Bising in location detail");
    assert.ok(
      detailText.includes("Sumber Suara Dominan"),
      "Expected Sumber Suara Dominan in location detail"
    );

    // 4. Navigate to Unggah & Analisis and upload a real field WAV
    await page.getByRole("button", { name: /Unggah & Analisis/i }).click();
    const fileInput = page.locator('[data-testid="audio-file-input"]');
    await fileInput.waitFor({ state: "attached", timeout: 10000 });
    await fileInput.setInputFiles(sampleWav);

    const analyzeRespPromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/analyze") && res.request().method() === "POST"
    );
    await page.locator('button[type="submit"]').click();
    const analyzeRes = await analyzeRespPromise;
    assert.equal(analyzeRes.status(), 200, "Expected HTTP 200 from /api/v1/analyze");

    // Wait for analysis result panel with dB(A) + NORMAL/BISING status + sumber suara
    const resultPanel = page.locator('[data-testid="analysis-result-panel"]');
    await resultPanel.waitFor({ timeout: 30000 });

    const resultText = await resultPanel.innerText();
    assert.match(resultText, /\d+(\.\d+)?\s*dB\(A\)/i, "Expected dB(A) readout after upload analysis");
    assert.match(resultText, /\b(NORMAL|BISING)\b/, "Expected NORMAL or BISING status badge");
    assert.ok(
      SOURCE_LABELS.some((lbl) => resultText.includes(lbl)),
      `Expected predicted Indonesian sound source label in analysis result, got:\n${resultText}`
    );

    // Confirm spectrogram image inside result panel loaded
    await page.waitForFunction(
      () => {
        const img = document.querySelector('[data-testid="analysis-result-panel"] img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      },
      { timeout: 10000 }
    );

    // 5. Visit Riwayat Rekaman & Perbandingan Model tabs to verify clean rendering
    await page.getByRole("button", { name: /Riwayat Rekaman/i }).click();
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: /Perbandingan Model/i }).click();
    await page.waitForTimeout(600);

    const modelsEvidence = page.locator('[data-testid="training-evidence-section"]');
    await modelsEvidence.waitFor({ state: "visible", timeout: 10000 });
    await page.locator('[data-testid="cm-model-svm"]').click();
    await page.locator('[data-testid="cm-split-field"]').click();
    const modelsEvidenceText = await modelsEvidence.innerText();
    assert.ok(modelsEvidenceText.includes("58.33%"), "Expected 58.33% SVM field eval accuracy after toggle");
    assert.ok(modelsEvidenceText.includes("RTX 4050"), "Expected RTX 4050 GPU proof");
    assert.ok(modelsEvidenceText.includes("FA401UU"), "Expected FA401UU laptop model proof");

    const headerHowItWorksBtn = page.locator('[data-testid="header-how-it-works-btn"]');
    await headerHowItWorksBtn.waitFor({ state: "visible", timeout: 10000 });
    assert.ok(
      (await headerHowItWorksBtn.innerText()).includes("Cara Kerja Sistem"),
      "Expected Cara Kerja Sistem tab button in top command bar"
    );

    // 6. Visit Cara Kerja Sistem tab and verify submenu, 5-layer breakdown, US8K learning, Archify diagrams + 6-stage walkthrough
    await page.getByRole("button", { name: /Cara Kerja Sistem/i }).click();
    await page.getByRole("heading", { name: /Cara Kerja Sistem SiBising Kota/i }).waitFor({ timeout: 10000 });

    const submenu = page.locator('[data-testid="how-it-works-submenu"]');
    await submenu.waitFor({ state: "visible", timeout: 10000 });
    const submenuText = await submenu.innerText();
    assert.ok(
      submenuText.includes("Animasi Model"),
      "Expected Animasi Model item in How It Works submenu"
    );
    assert.ok(
      submenuText.includes("Learning UrbanSound8K"),
      "Expected Learning UrbanSound8K item in How It Works submenu"
    );
    assert.ok(
      submenuText.includes("Bukti Training & Laptop"),
      "Expected Bukti Training & Laptop item in How It Works submenu"
    );

    const animRoot = page.locator('[data-testid="model-training-animation"]');
    await animRoot.waitFor({ state: "visible", timeout: 10000 });
    await page.locator('[data-testid="anim-step-4"]').click();
    const animViewport = page.locator('[data-testid="anim-stage-viewport"]');
    const stage4Text = await animViewport.innerText();
    assert.ok(stage4Text.includes("Epoch 35"), "Expected Epoch 35 in animation stage 4");
    assert.ok(stage4Text.includes("UrbanNoiseCNN"), "Expected UrbanNoiseCNN in animation stage 4");

    await page.locator('[data-testid="anim-next-btn"]').click();
    const stage5Text = await animViewport.innerText();
    assert.ok(stage5Text.includes("70,00%"), "Expected 70,00% in animation stage 5");
    assert.ok(stage5Text.includes("87,37%"), "Expected 87,37% in animation stage 5");

    const playToggle = page.locator('[data-testid="anim-play-toggle"]');
    const beforeLabel = await playToggle.innerText();
    await playToggle.click();
    const afterLabel = await playToggle.innerText();
    assert.notEqual(beforeLabel, afterLabel, "Expected play/pause label to toggle");

    const us8kSection = page.locator('[data-testid="us8k-learning-section"]');
    await us8kSection.waitFor({ state: "visible", timeout: 10000 });
    const us8kText = await us8kSection.innerText();
    assert.ok(us8kText.includes("3.892"), "Expected 3.892 train clips in US8K learning section");
    assert.ok(us8kText.includes("UrbanSound8K"), "Expected UrbanSound8K in US8K learning section");
    assert.ok(us8kText.includes("SpecAugment"), "Expected SpecAugment in US8K learning section");
    assert.ok(us8kText.includes("70,00%"), "Expected 70,00% field accuracy in US8K learning section");

    const evidenceSection = page.locator('[data-testid="training-evidence-section"]');
    await evidenceSection.waitFor({ state: "visible", timeout: 10000 });
    const evidenceText = await evidenceSection.innerText();
    assert.ok(evidenceText.includes("RTX 4050"), "Expected RTX 4050 in training evidence section");
    assert.ok(evidenceText.includes("Ryzen 7 8845HS"), "Expected Ryzen 7 8845HS in training evidence section");
    assert.ok(evidenceText.includes("91d90f4b4e00b68b"), "Expected SHA-256 prefix for cnn_melspec.pt");
    assert.ok(evidenceText.includes("662"), "Expected 662 unique fsID in training evidence section");
    assert.ok(evidenceText.includes("5.355"), "Expected 5.355 clips in training evidence section");

    const layerPanel = page.locator('[data-testid="layer-breakdown-panel"]');
    await layerPanel.waitFor({ timeout: 10000 });
    const frontendLayerText = await layerPanel.innerText();
    assert.ok(frontendLayerText.includes("URL.createObjectURL"), "Expected URL.createObjectURL in Frontend layer");
    assert.ok(frontendLayerText.includes("FormData"), "Expected FormData in Frontend layer");

    await page.locator('[data-testid="layer-tab-nginx"]').click();
    const nginxLayerText = await layerPanel.innerText();
    assert.ok(nginxLayerText.includes("proxy_pass"), "Expected proxy_pass in Nginx layer");
    assert.ok(nginxLayerText.includes("50M"), "Expected 50M in Nginx layer");

    await page.locator('[data-testid="layer-tab-backend"]').click();
    const backendLayerText = await layerPanel.innerText();
    assert.ok(backendLayerText.includes("lifespan"), "Expected lifespan in Backend layer");
    assert.ok(backendLayerText.includes("ffmpeg"), "Expected ffmpeg in Backend layer");

    await page.locator('[data-testid="layer-tab-ml"]').click();
    const mlLayerText = await layerPanel.innerText();
    assert.ok(mlLayerText.includes("IEC 61672-1"), "Expected IEC 61672-1 in ML layer");
    assert.ok(mlLayerText.includes("UrbanNoiseCNN"), "Expected UrbanNoiseCNN in ML layer");

    await page.locator('[data-testid="layer-tab-infra"]').click();
    const infraLayerText = await layerPanel.innerText();
    assert.ok(infraLayerText.includes("mongo:7"), "Expected mongo:7 in Infra layer");
    assert.ok(infraLayerText.includes("mongomock"), "Expected mongomock in Infra layer");

    const frame = page.locator('iframe[data-testid="archify-diagram-frame"]');
    await frame.waitFor({ timeout: 10000 });
    assert.ok((await frame.getAttribute("src"))?.includes("/archify/01-arsitektur.html"));
    await page.waitForFunction(
      () => {
        const f = document.querySelector('iframe[data-testid="archify-diagram-frame"]');
        return Boolean(f && f.contentDocument && f.contentDocument.body && f.contentDocument.body.innerText.trim().length > 50);
      },
      { timeout: 10000 }
    );

    await page.getByRole("tab", { name: /Alur Analisis Audio/i }).click();
    assert.ok((await frame.getAttribute("src"))?.includes("/archify/02-alur-analisis-sequence.html"));
    await page.waitForFunction(
      () => {
        const f = document.querySelector('iframe[data-testid="archify-diagram-frame"]');
        return Boolean(f && f.contentDocument && f.contentDocument.querySelector("svg"));
      },
      { timeout: 10000 }
    );

    await page.getByRole("tab", { name: /Ringkasan Satu Halaman/i }).click();
    assert.ok((await frame.getAttribute("src"))?.includes("/archify/sibising-explainer.html"));
    await page.waitForFunction(
      () => {
        const f = document.querySelector('iframe[data-testid="archify-diagram-frame"]');
        return Boolean(f && f.contentDocument && f.contentDocument.body && f.contentDocument.body.innerText.includes("SiBising Kota"));
      },
      { timeout: 10000 }
    );

    await page.getByRole("button", { name: /TAHAP 03/i }).click();
    const stageDetailText = await page.locator('[data-testid="pipeline-stage-detail"]').innerText();
    assert.ok(stageDetailText.includes("IEC 61672-1"), "Expected IEC 61672-1 formula in Stage 03");

    assert.equal(consoleErrors.length, 0, `Console errors found: ${consoleErrors.join(" | ")}`);
    assert.equal(pageErrors.length, 0, `Page errors found: ${pageErrors.join(" | ")}`);
    assert.equal(failedResponses.length, 0, `Server 5xx responses: ${failedResponses.join(" | ")}`);

    console.log(
      "E2E_PASS: Dashboard zone filtering, location drill-down, real WAV upload analysis (sumber suara + dB(A) + NORMAL/BISING), history, model comparison, and Cara Kerja Sistem (Archify diagrams) verified with 0 console/page errors."
    );
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    killProcessTree(frontendProc);
    killProcessTree(backendProc);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("E2E_FAIL:", err);
  process.exit(1);
});

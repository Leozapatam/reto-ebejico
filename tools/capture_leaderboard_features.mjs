import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const OUT_DIR = 'C:/Users/Leonardo/.gemini/antigravity/brain/956752b8-8ce9-4240-b159-b4dcd30a96e0/shots/leaderboard_features';
fs.mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
    '--headless',
    '--remote-debugging-port=9311',
    '--disable-gpu',
    '--window-size=1280,800',
    'http://127.0.0.1:5173/',
  ]);
  await sleep(2500);

  try {
    const res = await fetch('http://127.0.0.1:9311/json');
    const tabs = await res.json();
    const gameTab = tabs.find((t) => t.url.includes('5173'));
    const ws = new WebSocket(gameTab.webSocketDebuggerUrl);

    let id = 1;
    const callbacks = new Map();
    ws.onmessage = (evt) => {
      const d = JSON.parse(evt.data);
      if (d.id && callbacks.has(d.id)) {
        callbacks.get(d.id)(d);
        callbacks.delete(d.id);
      }
    };
    const send = (m, p = {}) =>
      new Promise((resolve) => {
        const cur = id++;
        callbacks.set(cur, resolve);
        ws.send(JSON.stringify({ id: cur, method: m, params: p }));
      });

    await new Promise((r) => (ws.onopen = r));
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 2,
      mobile: false,
    });

    const takeShot = async (filename) => {
      const res = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT_DIR, filename), Buffer.from(res.result.data, 'base64'));
      console.log(`[OK] ${filename}`);
    };

    const evalJs = async (expr) => {
      return await send('Runtime.evaluate', { expression: expr, awaitPromise: true });
    };

    await sleep(1500);

    // 1. Portada con botón de ranking
    await takeShot('01_desktop_cover_ranking_button.png');

    // 2. Abrir modal de ranking completo
    await evalJs(`document.querySelector('[data-el="btnMenuLeaderboard"]').click()`);
    await sleep(500);
    await takeShot('02_leaderboard_modal_real_track.png');

    // Cambiar a pestaña de pista de prueba
    await evalJs(`document.querySelector('[data-el="optLbTest"]').click()`);
    await sleep(400);
    await takeShot('03_leaderboard_modal_test_track.png');

    // Cerrar modal
    await evalJs(`document.querySelector('[data-el="btnLbModalClose"]').click()`);
    await sleep(300);

    // 3. Simular llegada a meta para ver el registro y podio
    // Disparamos showFinish directamente en el HUD
    await evalJs(`
      const mockSnapshot = {
        elapsedTimeMs: 301250,
        formattedTime: '05:01.25',
        totalMeters: 26150,
        splits: [35000, 72000, 110000],
        trackType: 'real',
        stats: {
          topSpeedKmh: 104,
          penaltyCount: 0,
          penaltyMs: 0,
          railHits: 0
        }
      };
      window.__GAME_HUD?.showFinish(mockSnapshot, { isRecord: true, previousBestMs: 312000 });
    `);
    await sleep(600);
    await takeShot('04_finish_screen_with_leaderboard_input.png');

    // 4. Inscribir nombre de piloto
    await evalJs(`
      const input = document.querySelector('[data-el="inputPilotName"]');
      if (input) input.value = "Mateo Campeón";
      document.querySelector('[data-el="btnSubmitScore"]').click();
    `);
    await sleep(600);
    await takeShot('05_finish_screen_score_submitted.png');

    // 5. Vista Móvil del Ranking
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
      hasTouch: true,
    });
    await evalJs(`document.querySelector('[data-el="btnFinishMenu"]').click()`);
    await sleep(800);
    await evalJs(`document.querySelector('[data-el="btnMenuLeaderboard"]').click()`);
    await sleep(500);
    await takeShot('06_mobile_leaderboard_modal.png');

    ws.close();
  } finally {
    edge.kill();
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

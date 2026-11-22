import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const OUT_DIR = 'C:/Users/Leonardo/.gemini/antigravity/brain/956752b8-8ce9-4240-b159-b4dcd30a96e0/shots/tester_features';
fs.mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
    '--headless',
    '--remote-debugging-port=9288',
    '--disable-gpu',
    '--window-size=1280,800',
    'http://127.0.0.1:5173/',
  ]);
  await sleep(2500);

  try {
    const res = await fetch('http://127.0.0.1:9288/json');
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

    // 1. Portada con botón de testers
    await takeShot('01_desktop_cover_tester_button.png');

    // 2. Abrir modal de feedback
    await evalJs(`document.querySelector('[data-el="btnMenuFeedback"]').click()`);
    await sleep(500);
    await takeShot('02_feedback_modal_opened.png');

    // Cerrar modal
    await evalJs(`document.querySelector('[data-el="btnFeedbackModalClose"]').click()`);
    await sleep(300);

    // 3. Iniciar carrera
    await evalJs(`document.querySelector('[data-el="btnStart"]').click()`);
    await sleep(2000);
    await takeShot('03_race_hud_fullscreen_btn.png');

    // 4. Pausa con opción de feedback
    await evalJs(`document.querySelector('[data-el="btnPause"]').click()`);
    await sleep(400);
    await takeShot('04_pause_menu_feedback_btn.png');

    // 5. Abrir feedback desde pausa
    await evalJs(`document.querySelector('[data-el="btnPauseFeedback"]').click()`);
    await sleep(400);
    await takeShot('05_pause_feedback_modal.png');

    // 6. Vista Móvil
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
      hasTouch: true,
    });
    // Salir al menú
    await evalJs(`document.querySelector('[data-el="btnFeedbackModalClose"]').click()`);
    await sleep(300);
    await evalJs(`document.querySelector('[data-el="btnPauseMenu"]').click()`);
    await sleep(1000);
    await takeShot('06_mobile_cover_tester.png');

    // Abrir feedback en móvil
    await evalJs(`document.querySelector('[data-el="btnMenuFeedback"]').click()`);
    await sleep(400);
    await takeShot('07_mobile_feedback_modal.png');

    ws.close();
  } finally {
    edge.kill();
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

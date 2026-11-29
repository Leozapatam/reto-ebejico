import { leaderboardService, LeaderboardEntry } from './leaderboard';
import { GameEvent, GameSnapshot } from '@core/types';
import { Track, TrackType } from '@core/track';
import { StepTimer } from '@core/timer';
import { TOURIST_SPOTS, TouristSpot, getNearbyTouristSpot } from '@core/tourist_spots';
import { InputManager } from '@client/input_manager';
import { SoundSynthesizer } from '@client/audio';
import { CameraMode } from '@client/renderer';
import { Cart3DRenderer } from './cart_3d';

export interface HudCallbacks {
  onStartGame: (trackType: TrackType) => void;
  onRestart: () => void;
  onTogglePause: () => boolean;
  onExitToMenu: () => void;
  onSelectTrack: (trackType: TrackType, mode?: 'race' | 'tour') => void;
  onToggleMute: () => boolean;
  onToggleCamera: () => CameraMode;
  onToggleSatellite: () => boolean;
}

export interface BestRun {
  timeMs: number;
  splits: number[];
}

export interface FinishSummary {
  isRecord: boolean;
  previousBestMs: number | null;
}

export interface ViewState {
  heading: number; // rotación de cámara para la brújula
}

type Screen = 'menu' | 'race' | 'pause' | 'finish';

const ICONS = {
  camera:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 5.5l2.6 6.5H9.400z" fill="currentColor"/><path d="M12 18.5L9.4 12h5.2z" fill="currentColor" opacity=".45"/></svg>',
  map:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5l5.5-2 6 2 5.500-2v13l-5.500 2-6-2-5.500 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 4.500v13M15 6.500v13" stroke="currentColor" stroke-width="1.8"/></svg>',
  soundOn:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z" fill="currentColor"/><path d="M15.500 8.500a5 5 0 010 7M18 6a8.500 8.500 0 010 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  soundOff:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.500" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="13.500" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>',
  restart:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 12a6.500 6.500 0 106.500-6.500H8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M10.500 2.500L7.500 5.500l3 3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  curve:
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M16 40V25c0-7 5-11 12-11h4" fill="none" stroke="#14181a" stroke-width="6" stroke-linecap="butt"/><path d="M30 5l11 9-11 9z" fill="#14181a"/></svg>',
  hairpin:
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 40V20a9 9 0 0118 0v8" fill="none" stroke="#14181a" stroke-width="6"/><path d="M23 26h18l-9 12z" fill="#14181a"/></svg>',
  pin:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" fill="currentColor"/></svg>',
  wheel:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><line x1="12" y1="3" x2="12" y2="9" stroke="currentColor" stroke-width="1.8"/><line x1="4.2" y1="16.5" x2="9.4" y2="13.5" stroke="currentColor" stroke-width="1.8"/><line x1="19.8" y1="16.5" x2="14.6" y2="13.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  dpad:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l3.5-3.5v2.2h9V8.5L20 12l-3.5 3.5v-2.2h-9v2.2z" fill="currentColor"/></svg>',
  fullscreen:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fullscreenExit:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  feedback:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 9h8M8 13h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  trophy:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6a6 6 0 01-12 0z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 5H3a2 2 0 00-2 2v1a4 4 0 004 4h1M18 5h3a2 2 0 012 2v1a4 4 0 01-4 4h-1M12 15v4M8 21h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

export const FEEDBACK_RECIPIENT_EMAIL = 'contacto@miradaparda.com';
export const FEEDBACK_CC_EMAIL = 'leozapatam10@gmail.com';

function detectDeviceInfo(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo desconocido';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  let os = 'PC';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${os} (${browser}) · ${isMobile ? 'Móvil' : 'Escritorio'}`;
}

const TOURISM_STORAGE_KEY = 'reto-ebejico:tourism:visited:v1';
const STEER_MODE_STORAGE_KEY = 'reto-ebejico:steer-mode:v1';

function shortName(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, '');
}

function fmtKm(meters: number): string {
  return (meters / 1000).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('es-CO');
}

function fmtDelta(ms: number): string {
  const sign = ms < 0 ? '−' : '+';
  return `${sign}${(Math.abs(ms) / 1000).toFixed(2)}`;
}

interface Landmark {
  label: string;
  dist: number; // px sobre la vía
  elev: number;
  x: number;
  y: number;
}

export class HudController {
  private root!: HTMLElement;
  private el: Record<string, HTMLElement> = {};
  private textCache: Map<HTMLElement, string> = new Map();

  private minimap!: HTMLCanvasElement;
  private elevation!: HTMLCanvasElement;
  private minimapStatic: HTMLCanvasElement = document.createElement('canvas');
  private elevationStatic: HTMLCanvasElement = document.createElement('canvas');
  private readonly panelW = 232;
  private readonly panelH = 118;
  private pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  private track?: Track;
  private landmarks: Landmark[] = [];
  private elevMin = 1100;
  private elevMax = 1950;
  private mapScale = 1;
  private mapOffX = 0;
  private mapOffY = 0;

  private screen: Screen = 'menu';
  private selectedTrack: TrackType = 'real';
  private selectedMode: 'race' | 'tour' = 'race';
  private currentNearbySpot: TouristSpot | null = null;
  private tourModalOpen = false;
  private wasPausedByModal = false;
  private feedbackModalOpen = false;
  private feedbackSelectedRating = 5;
  private leaderboardModalOpen = false;
  private leaderboardViewTrack: 'real' | 'test' = 'real';
  private lastFinishSnapshot: GameSnapshot | null = null;
  private visitedSpots: Set<string> = new Set();
  private best: BestRun | null = null;
  private lastSnapshot?: GameSnapshot;
  private toastTimer: number | undefined;
  private deltaTimer: number | undefined;
  private lastCountdown = '';
  private cart3dDesktop?: Cart3DRenderer;
  private cart3dMobile?: Cart3DRenderer;

  // Modo de dirección (Botones vs Timón)
  private steerMode: 'buttons' | 'wheel' = 'buttons';
  private currentWheelSteer: number = 0;
  private currentWheelAngleDeg: number = 0;
  private wheelPointerActive: boolean = false;
  private wheelReturnAnim: number | null = null;
  private keyboardWheelDeg: number = 0;

  constructor(
    private sound: SoundSynthesizer,
    private input: InputManager,
    private callbacks: HudCallbacks
  ) {
    this.visitedSpots = this.loadVisitedSpots();
    this.mount();
    this.bind();
    const savedSteer = (localStorage.getItem(STEER_MODE_STORAGE_KEY) as 'buttons' | 'wheel') || 'buttons';
    this.setSteerMode(savedSteer, false);
    this.setScreen('menu');
  }

  // ───────────────────────────── Datos de pista y récord ─────────────────────────────

  setTrack(track: Track, best: BestRun | null): void {
    this.track = track;
    this.selectedTrack = track.trackType;
    this.best = best;
    this.computeLandmarks(track);
    this.buildElevationStatic(track);
    this.buildMinimapStatic(track);
    this.renderMenuFacts(track);
    this.renderMenuProfile(track);
    this.syncTrackButtons();
    this.renderBest();
    this.buildProgressTicks(track);
  }

  setBest(best: BestRun | null): void {
    this.best = best;
    this.renderBest();
  }

  setToggles(state: { muted: boolean; camera: CameraMode; satellite: boolean }): void {
    this.el.btnMute.innerHTML = state.muted ? ICONS.soundOff : ICONS.soundOn;
    this.el.btnMute.setAttribute('aria-pressed', String(state.muted));
    this.el.btnCamera.classList.toggle('is-north', state.camera === 'north');
    this.el.btnCamera.title = state.camera === 'north' ? 'Vista: norte arriba (C)' : 'Vista: hacia adelante (C)';
    this.el.btnMap.setAttribute('aria-pressed', String(state.satellite));
    this.el.btnMap.title = state.satellite ? 'Mapa: ortofoto (M)' : 'Mapa: ilustrado (M)';
  }

  private computeLandmarks(track: Track): void {
    const cps = track.getCheckpoints();
    const pick: Array<{ match: RegExp; label: string }> = [
      { match: /Cruce hacia Ebéjico|Partidas/i, label: 'Las Partidas' },
      { match: /La Sucia/i, label: 'La Sucia' },
      { match: /Patudo/i, label: 'El Patudo' },
    ];
    const list: Landmark[] = [];
    const add = (index: number, label: string): void => {
      const p = track.points[index];
      list.push({ label, dist: track.cumulativeDistances[index], elev: p.elevationMeters ?? 0, x: p.x, y: p.y });
    };
    add(0, track.trackType === 'real' ? 'Túnel' : 'Salida');
    for (const rule of pick) {
      const cp = cps.find((c) => rule.match.test(c.name));
      if (cp && cp.index > 0 && cp.index < track.points.length - 1) add(cp.index, rule.label);
    }
    add(track.points.length - 1, track.trackType === 'real' ? 'Ebéjico' : 'Meta');
    this.landmarks = list;

    let min = Infinity;
    let max = -Infinity;
    for (const p of track.points) {
      const e = p.elevationMeters ?? 0;
      if (e < min) min = e;
      if (e > max) max = e;
    }
    const pad = Math.max(30, (max - min) * 0.12);
    this.elevMin = min - pad;
    this.elevMax = max + pad;
  }

  // ───────────────────────────── DOM ─────────────────────────────

  private mount(): void {
    const host = document.getElementById('app') || document.body;
    host.insertAdjacentHTML(
      'beforeend',
      `
      <div id="ui-overlay" data-screen="menu">
        <!-- HUD de carrera -->
        <div class="hud" aria-live="off">
          <header class="hud-top">
            <div class="hud-place" title="Ubicación actual">
              <span class="hud-place-name" data-el="placeName">Túnel de Occidente</span>
              <span class="hud-place-km"><span data-el="kmNow">0,0</span> / <span data-el="kmTotal">26,0</span> km</span>
            </div>

            <div class="hud-clock">
              <span class="hud-clock-time" data-el="timer">00:00.00</span>
              <span class="hud-clock-sub">
                <span class="hud-clock-best" data-el="bestLine">Sin marca todavía</span>
                <span class="hud-delta" data-el="delta" hidden></span>
              </span>
            </div>

            <nav class="hud-tools" aria-label="Opciones">
              <button class="icon-btn" data-el="btnSteerToggle" title="Cambiar dirección: Botones / Timón (O)" aria-label="Cambiar modo de dirección">${ICONS.wheel}</button>
              <button class="icon-btn" data-el="btnCamera" title="Vista: hacia adelante (C)" aria-label="Cambiar vista">${ICONS.camera}</button>
              <button class="icon-btn" data-el="btnMap" title="Mapa: ortofoto (M)" aria-label="Cambiar mapa" aria-pressed="true">${ICONS.map}</button>
              <button class="icon-btn" data-el="btnTourGuide" title="Guía turística de la ruta (T)" aria-label="Turismo" hidden>${ICONS.pin}</button>
              <button class="icon-btn" data-el="btnMute" title="Sonido" aria-label="Silenciar" aria-pressed="false">${ICONS.soundOn}</button>
              <button class="icon-btn btn-hud-pause" data-el="btnPause" title="Pausa (P)" aria-label="Pausa">${ICONS.pause}</button>
              <button class="icon-btn" data-el="btnReset" title="Reiniciar (R)" aria-label="Reiniciar">${ICONS.restart}</button>
            </nav>
          </header>

          <div class="hud-progress" aria-hidden="true">
            <div class="hud-progress-fill" data-el="progressFill"></div>
            <div class="hud-progress-ticks" data-el="progressTicks"></div>
          </div>

          <div class="hud-curve" data-el="curve" hidden>
            <div class="hud-curve-sign" data-el="curveSign"></div>
            <div class="hud-curve-text"><strong data-el="curveName">Curva cerrada</strong><span data-el="curveDist">120 m</span></div>
          </div>

          <div class="hud-countdown" data-el="countdown" hidden>
            <div class="hud-countdown-num" data-el="countdownNum">3</div>
          </div>

          <div class="hud-toast" data-el="toast" hidden role="status"></div>

          <!-- Sugerencia flotante de hito turístico con Google Maps -->
          <aside class="hud-tour-card" data-el="tourCard" hidden aria-live="polite">
            <div class="hud-tour-card-icon" data-el="tourCardIcon">📍</div>
            <div class="hud-tour-card-info">
              <div class="hud-tour-card-badge" data-el="tourCardBadge">Hito patrimonial</div>
              <strong class="hud-tour-card-title" data-el="tourCardTitle">Viaducto La Negra</strong>
              <span class="hud-tour-card-sub" data-el="tourCardSub">Km 0,3 · 1.900 msnm</span>
            </div>
            <div class="hud-tour-card-actions">
              <button class="btn-tour-pill" data-el="btnTourCardOpen">Ver ficha <kbd>T</kbd></button>
              <a class="btn-tour-map-pill" data-el="linkTourCardMap" href="#" target="_blank" rel="noopener noreferrer" title="Ver en Google Maps">🗺️ Maps</a>
            </div>
          </aside>

          <div class="hud-offroad" data-el="offroad" hidden>
            <span>Fuera de la vía</span><strong data-el="offroadTime">3.0</strong>
          </div>

          <div class="hud-bottom">
            <section class="hud-panel hud-panel-elev">
              <header><span>Perfil de la ruta</span><span class="hud-slope" data-el="slope">0 %</span></header>
              <canvas data-el="elevation"></canvas>
            </section>

            <section class="hud-speedo" aria-label="Velocidad">
              <svg viewBox="0 0 120 70" class="hud-speedo-arc" aria-hidden="true">
                <path d="M12 62 A48 48 0 0 1 108 62" class="arc-bg"/>
                <path d="M12 62 A48 48 0 0 1 108 62" class="arc-fg" data-el="speedArc"/>
              </svg>
              <div class="hud-speedo-num"><span data-el="speed">0</span><small>km/h</small></div>
              <div class="hud-speedo-alt"><span data-el="altitude">1.907</span> msnm</div>
            </section>

            <section class="hud-panel hud-panel-map">
              <header><span>Mapa</span><span data-el="mapPct">0 %</span></header>
              <div class="hud-map-wrap">
                <canvas data-el="minimap"></canvas>
                <div class="hud-compass" title="Norte"><div class="hud-compass-needle" data-el="compass"></div><span>N</span></div>
              </div>
            </section>
          </div>

          <div class="touch-controls" aria-hidden="true">
            <div class="touch-cluster touch-cluster-steer">
              <!-- Modo Botones -->
              <div class="touch-steer-buttons" data-el="steerButtons">
                <button class="touch-btn touch-btn-steer" data-touch="left" aria-label="Girar a la izquierda" title="Girar a la izquierda">◀</button>
                <button class="touch-btn touch-btn-steer" data-touch="right" aria-label="Girar a la derecha" title="Girar a la derecha">▶</button>
              </div>
              <!-- Modo Timón de Lazo analógico -->
              <div class="touch-steer-wheel-box" data-el="steerWheelBox" hidden>
                <div class="steer-wheel-dial" aria-hidden="true"></div>
                <div class="steer-wheel-el" data-el="steerWheel" role="slider" aria-label="Timón de dirección analógico" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="0">
                  <svg class="steer-wheel-svg" viewBox="0 0 120 120" width="116" height="116" aria-hidden="true">
                    <defs>
                      <radialGradient id="woodRimGrad" cx="50%" cy="50%" r="50%">
                        <stop offset="65%" stop-color="#3b1d0c"/>
                        <stop offset="82%" stop-color="#6e3717"/>
                        <stop offset="93%" stop-color="#945326"/>
                        <stop offset="100%" stop-color="#2a1408"/>
                      </radialGradient>
                      <linearGradient id="brassMetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stop-color="#fdf0c2"/>
                        <stop offset="45%" stop-color="#c8a96e"/>
                        <stop offset="100%" stop-color="#7a5822"/>
                      </linearGradient>
                      <linearGradient id="ropeTextureGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stop-color="#c8a86b"/>
                        <stop offset="50%" stop-color="#deb87b"/>
                        <stop offset="100%" stop-color="#8c6a35"/>
                      </linearGradient>
                    </defs>
                    <g>
                      <!-- Aro exterior de madera de cedro -->
                      <circle cx="60" cy="60" r="50" fill="none" stroke="url(#woodRimGrad)" stroke-width="12"/>
                      <circle cx="60" cy="60" r="55.5" fill="none" stroke="rgba(242, 207, 99, 0.45)" stroke-width="1"/>
                      <circle cx="60" cy="60" r="44.2" fill="none" stroke="rgba(0, 0, 0, 0.5)" stroke-width="1.2"/>
                      <!-- Muesca dorada superior de centro -->
                      <rect x="56.5" y="4.5" width="7" height="11.5" rx="2" fill="url(#brassMetalGrad)" stroke="#1a140d" stroke-width="0.8"/>
                      <!-- 3 Radios de madera -->
                      <path d="M56 45 L57.5 24 L62.5 24 L64 45 Z" fill="#6e3717" stroke="#2a1408" stroke-width="0.8"/>
                      <path d="M48 54 L20 78 L24 82 L52 61 Z" fill="#6e3717" stroke="#2a1408" stroke-width="0.8"/>
                      <path d="M72 54 L100 78 L96 82 L68 61 Z" fill="#6e3717" stroke="#2a1408" stroke-width="0.8"/>
                      <!-- Manzana central y lazo de timón campesino -->
                      <circle cx="60" cy="60" r="17" fill="url(#woodRimGrad)" stroke="#220f05" stroke-width="1.5"/>
                      <circle cx="60" cy="60" r="13" fill="url(#ropeTextureGrad)" stroke="#4a3215" stroke-width="1"/>
                      <circle cx="60" cy="60" r="7.5" fill="url(#brassMetalGrad)" stroke="#3a250a" stroke-width="1"/>
                      <circle cx="60" cy="60" r="3.2" fill="#201408"/>
                      <line x1="58" y1="60" x2="62" y2="60" stroke="url(#brassMetalGrad)" stroke-width="1"/>
                    </g>
                  </svg>
                </div>
                <span class="steer-wheel-badge">Timón</span>
              </div>
            </div>
            <div class="touch-cluster touch-cluster-actions">
              <div class="touch-subrow">
                <button class="touch-btn touch-btn-aux" data-touch="respawn" aria-label="Volver a la vía" title="Volver a pista">
                  <span>↺</span><small>Pista</small>
                </button>
                <button class="touch-btn touch-btn-aux" data-touch="drift" aria-label="Derrape" title="Derrape">
                  <span>⟲</span><small>Derrape</small>
                </button>
              </div>
              <div class="touch-main-row">
                <button class="touch-btn touch-btn-brake" data-touch="brake" aria-label="Freno de zapata" title="Frenar">
                  <span class="touch-btn-glyph">▼</span>
                  <span class="touch-btn-txt">Freno</span>
                </button>
                <button class="touch-btn touch-btn-gas" data-touch="gas" aria-label="Acelerar / Empujar" title="Acelerar">
                  <span class="touch-btn-glyph">▲</span>
                  <span class="touch-btn-txt">Acelerar</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Inicio -->
        <section class="screen screen-menu" data-el="menu">
          <div class="menu-inner">
            <p class="eyebrow">Mirada Parda · Videojuegos en pro del turismo</p>
            <h1 class="menu-title">Reto Ebéjico</h1>
            <p class="menu-tagline">Del túnel al pueblo en carro de rodillos</p>

            <div class="menu-photo-card">
              <img src="assets/tourism/parque-ebejico.jpg" alt="Ebéjico, Antioquia" class="menu-photo-img" />
              <div class="menu-photo-gradient"></div>
              <div class="menu-photo-caption">
                <span class="menu-photo-badge">Ebéjico · 1.141 msnm</span>
                <span class="menu-photo-sub">Tradición de carros de rodillos y memoria territorial</span>
              </div>
              <div class="menu-cart-badge-mobile" title="Carro de rodillos tradicional">
                <canvas data-el="cart3dMobile" width="130" height="96"></canvas>
              </div>
            </div>

                        <div class="portada-view-tabs" role="tablist" aria-label="Vista de portada">
              <button type="button" class="portada-tab-btn active" data-el="tabViewPlay" role="tab" aria-selected="true">🏁 Jugar Carrera</button>
              <button type="button" class="portada-tab-btn" data-el="tabViewLeaderboard" role="tab" aria-selected="false">🏆 Tabla de Récords</button>
            </div>

            <div class="portada-section-play" data-el="portadaSectionPlay">
            <dl class="menu-facts" data-el="facts"></dl>

            <figure class="menu-profile">
              <svg data-el="menuProfile" viewBox="0 0 520 120" preserveAspectRatio="none" role="img" aria-label="Perfil de altura de la ruta"></svg>
              <div class="menu-profile-labels" data-el="menuProfileLabels"></div>
            </figure>

            <div class="segmented" role="radiogroup" aria-label="Modalidad">
              <button role="radio" data-el="optReal" aria-checked="true">Contrarreloj</button>
              <button role="radio" data-el="optTour" aria-checked="false">Turismo</button>
              <button role="radio" data-el="optTest" aria-checked="false">Práctica</button>
            </div>

            <div class="menu-ctrl-row">
              <span class="menu-ctrl-title">Control de giro:</span>
              <div class="segmented segmented-ctrl" role="radiogroup" aria-label="Control de dirección">
                <button role="radio" data-el="optCtrlButtons" aria-checked="true" title="Giro con botones (◀ y ▶)">◀ ▶ Botones</button>
                <button role="radio" data-el="optCtrlWheel" aria-checked="false" title="Giro analógico continuo con timón de lazo">☸️ Timón</button>
              </div>
            </div>

            <div class="menu-cta">
              <button class="btn-primary" data-el="btnStart">Iniciar la bajada <kbd>Enter</kbd></button>
              <button type="button" class="btn-menu-feedback" data-el="btnMenuFeedback">
                ${ICONS.feedback}
                <span>Reportar error o enviar opinión</span>
              </button>
              <p class="menu-best" data-el="menuBest"></p>
            </div>

            <ul class="menu-keys">
              <li><kbd>↑</kbd> Empujar</li>
              <li><kbd>←</kbd><kbd>→</kbd> Timón / Botones</li>
              <li><kbd>↓</kbd> Freno de zapata</li>
              <li><kbd>Espacio</kbd> Derrape</li>
              <li><kbd>O</kbd> Alternar Timón/Botones</li>
              <li><kbd>F</kbd> Volver a la vía</li>
              <li><kbd>P</kbd> Pausa</li>
            </ul>

            <p class="menu-credits">
              Trazado: © contribuidores de OpenStreetMap (ODbL) · Relieve: Copernicus DEM GLO-30 · Juego gratuito, sin publicidad ni datos personales.
            </p>
            </div><!-- /portadaSectionPlay -->

            <div class="portada-section-leaderboard" data-el="portadaSectionLeaderboard" hidden>
              <div class="portada-lb-header">
                <span class="portada-lb-subtitle">Clasificación oficial de corredores en la bajada de Ebéjico</span>
                <span class="portada-lb-sync-badge">🌐 Clasificación Web</span>
              </div>
              <div class="segmented segmented-lb" role="radiogroup" aria-label="Pista del ranking">
                <button type="button" role="radio" data-el="optPortadaLbReal" aria-checked="true">Contrarreloj (22 km)</button>
                <button type="button" role="radio" data-el="optPortadaLbTest" aria-checked="false">Pista de Prueba</button>
              </div>
              <div class="finish-lb-table-wrap portada-lb-table-wrap">
                <table class="finish-lb-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Piloto</th>
                      <th>Tiempo</th>
                      <th>Vel. Máx</th>
                      <th>Giro</th>
                      <th>Fecha</th>
                    </tr>
                  </thead>
                  <tbody data-el="portadaLbTableBody"></tbody>
                </table>
              </div>
              <div class="portada-lb-actions">
                <button type="button" class="btn-primary" data-el="btnPortadaLbPlay">Volver a la pista <kbd>Enter</kbd></button>
              </div>
            </div>
          </div>

          <aside class="menu-cart-showcase-desktop" aria-hidden="true">
            <div class="menu-cart-showcase-card">
              <canvas data-el="cart3dDesktop" width="340" height="250"></canvas>
              <div class="menu-cart-showcase-caption">
                <h3 class="menu-cart-showcase-title">Carro de 4 Balineras</h3>
                <p class="menu-cart-showcase-sub">Madera de cedro macizo · Balineras de acero · Timón de lazo</p>
              </div>
            </div>
          </aside>
        </section>

        <!-- Pausa -->
        <section class="screen screen-center" data-el="pause" hidden>
          <div class="card">
            <p class="eyebrow">Carrera detenida</p>
            <h2 class="card-title">Pausa</h2>
            <div class="card-actions">
              <button class="btn-primary" data-el="btnResume">Continuar <kbd>P</kbd></button>
              <button class="btn-ghost" data-el="btnPauseSteerToggle">☸️ Dirección: <strong data-el="pauseSteerModeLabel">Botones</strong></button>
              <button class="btn-ghost" data-el="btnPauseTourGuide">📍 Guía de lugares y mapas</button>
              <button class="btn-ghost" data-el="btnPauseFeedback">🐞 Reportar error / Opinión</button>
              <button class="btn-ghost" data-el="btnPauseRestart">Reiniciar <kbd>R</kbd></button>
              <button class="btn-ghost" data-el="btnPauseMenu">Salir al inicio</button>
            </div>
            <ul class="menu-keys menu-keys-compact">
              <li><kbd>C</kbd> Cambiar vista</li>
              <li><kbd>M</kbd> Ortofoto / mapa ilustrado</li>
              <li><kbd>O</kbd> Alternar Timón / Botones</li>
              <li><kbd>T</kbd> Abrir ficha o guía turística</li>
              <li><kbd>F</kbd> Volver a la vía (+2,5 s)</li>
              <li>Rueda del ratón: acercar o alejar</li>
            </ul>
          </div>
        </section>

        <!-- Meta -->
        <section class="screen screen-center" data-el="finish" hidden>
          <div class="card card-wide">
            <p class="eyebrow" data-el="finishEyebrow">Parque Principal · 1.141 msnm</p>
            <h2 class="card-title" data-el="finishTitle">¡Llegaste a Ebéjico!</h2>
            <div class="finish-time">
              <span class="finish-time-val" data-el="finishTime">00:00.00</span>
              <span class="finish-badge" data-el="finishBadge" hidden>Nueva marca personal</span>
              <span class="finish-compare" data-el="finishCompare"></span>
            </div>
            <dl class="finish-stats" data-el="finishStats"></dl>
            <div class="finish-splits" data-el="finishSplits"></div>

            <!-- Registro en el Ranking de Ebéjico -->
            <div class="finish-leaderboard-box" data-el="finishLeaderboardBox">
              <div class="finish-lb-header">
                <span class="finish-lb-title">🏆 Tabla de Récords · Reto Ebéjico</span>
              </div>

              <div class="finish-lb-form" data-el="finishLbForm">
                <label class="form-label" for="pilot-name">Inscribe tu nombre en la clasificación oficial:</label>
                <div class="finish-lb-input-group">
                  <input type="text" id="pilot-name" class="form-input" data-el="inputPilotName" placeholder="Tu nombre o seudónimo" maxlength="24" />
                  <button type="button" class="btn-primary" data-el="btnSubmitScore">Guardar marca</button>
                </div>
              </div>

              <div class="finish-lb-success" data-el="finishLbSavedMsg" hidden>
                <span>✓ ¡Tu marca quedó inscrita en la Tabla de Récords!</span>
              </div>

              <div class="finish-lb-table-wrap">
                <table class="finish-lb-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Piloto</th>
                      <th>Tiempo</th>
                      <th>Vel. Máx</th>
                      <th>Giro</th>
                      <th>Fecha</th>
                    </tr>
                  </thead>
                  <tbody data-el="finishLbTableBody"></tbody>
                </table>
              </div>
            </div>

            <div class="card-actions">
              <button class="btn-primary" data-el="btnAgain">Otra bajada <kbd>Enter</kbd></button>
              <button class="btn-ghost" data-el="btnFinishTourGuide">📍 Lugares y Google Maps</button>
              <button class="btn-ghost" data-el="btnShare">Copiar resultado</button>
              <button class="btn-ghost" data-el="btnFinishFeedback">🐞 Reportar error / Opinión</button>
              <button class="btn-ghost" data-el="btnFinishMenu">Inicio</button>
            </div>
          </div>
        </section>

        <!-- Modal Ficha Turística y Guía Territorial -->
        <section class="screen screen-tour-modal" data-el="tourModal" hidden aria-modal="true" role="dialog" aria-labelledby="tourModalTitle">
          <div class="tour-modal-card">
            <header class="tour-modal-header">
              <div class="tour-modal-meta">
                <span class="tour-tag" data-el="tourModalCategory">🏛️ Patrimonio e Historia</span>
                <span class="tour-km" data-el="tourModalKm">Km 0,0 · 1.907 msnm</span>
              </div>
              <button class="icon-btn tour-modal-close" data-el="btnTourModalClose" title="Cerrar ficha (Esc)">✕</button>
            </header>

            <div class="tour-modal-body" data-el="tourModalBody">
              <h2 class="tour-modal-title" id="tourModalTitle" data-el="tourModalTitle">Portal Occidental del Túnel</h2>
              <p class="tour-modal-highlight" data-el="tourModalHighlight">Boca de salida a 1.907 msnm</p>

              <figure class="tour-modal-photo" data-el="tourModalPhoto" hidden>
                <img class="tour-modal-img" data-el="tourModalImg" alt="" />
                <figcaption class="tour-modal-caption" data-el="tourModalCaption"></figcaption>
              </figure>
              
              <div class="tour-modal-desc" data-el="tourModalDesc"></div>

              <div class="tour-modal-coords">
                <span>📍 Coordenadas reales: <strong data-el="tourModalCoords">6.324053, -75.686874</strong></span>
              </div>

              <div class="tour-modal-guide-section">
                <div class="tour-modal-guide-header">
                  <span>Lugares de la ruta (<strong data-el="tourDiscoveredCount">0</strong> de 14 descubiertos)</span>
                  <button class="tour-guide-toggle-btn" data-el="btnToggleGuideList">Ver todos los lugares ▼</button>
                </div>
                <div class="tour-guide-list" data-el="tourGuideList" hidden></div>
              </div>
            </div>

            <footer class="tour-modal-footer">
              <a class="btn-maps" data-el="btnTourModalMap" href="#" target="_blank" rel="noopener noreferrer">
                🗺️ Abrir ubicación en Google Maps
              </a>
              <button class="btn-primary" data-el="btnTourModalResume">Continuar recorrido <kbd>Esc</kbd></button>
            </footer>
          </div>
        </section>
        <!-- Modal Tabla de Récords y Ranking Completo -->
        <section class="screen screen-tour-modal screen-lb-modal" data-el="leaderboardModal" hidden aria-modal="true" role="dialog" aria-labelledby="lbModalTitle">
          <div class="feedback-modal-card lb-modal-card">
            <header class="tour-modal-header">
              <div class="tour-modal-meta">
                <span class="tour-tag">🏆 Ranking Oficial · Reto Ebéjico</span>
              </div>
              <button class="icon-btn tour-modal-close" data-el="btnLbModalClose" title="Cerrar (Esc)">✕</button>
            </header>

            <div class="feedback-modal-body lb-modal-body">
              <h2 class="feedback-modal-title" id="lbModalTitle">Tabla de Clasificación</h2>
              <p class="feedback-modal-sub">Mejores marcas registradas por pilotos en la bajada del Túnel a Ebéjico.</p>

              <div class="segmented segmented-lb" role="radiogroup" aria-label="Pista del ranking">
                <button type="button" role="radio" data-el="optLbReal" aria-checked="true">Contrarreloj (22 km)</button>
                <button type="button" role="radio" data-el="optLbTest" aria-checked="false">Pista de Prueba</button>
              </div>

              <div class="finish-lb-table-wrap lb-modal-table-wrap">
                <table class="finish-lb-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Piloto</th>
                      <th>Tiempo</th>
                      <th>Vel. Máx</th>
                      <th>Giro</th>
                      <th>Fecha</th>
                    </tr>
                  </thead>
                  <tbody data-el="lbModalTableBody"></tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        <!-- Modal Reporte de Errores y Opinión de Testers -->
        <section class="screen screen-tour-modal screen-feedback-modal" data-el="feedbackModal" hidden aria-modal="true" role="dialog" aria-labelledby="feedbackModalTitle">
          <div class="feedback-modal-card">
            <header class="tour-modal-header">
              <div class="tour-modal-meta">
                <span class="tour-tag">🐞 Reporte de Errores · Mirada Parda</span>
              </div>
              <button class="icon-btn tour-modal-close" data-el="btnFeedbackClose" title="Cerrar (Esc)">✕</button>
            </header>

            <div class="feedback-modal-body">
              <h2 class="feedback-modal-title" id="feedbackModalTitle">Reportar error o enviar opinión</h2>
              <p class="feedback-modal-sub">¿Encontraste algún fallo visual, de controles o tienes una sugerencia? Tu reporte llega directo al equipo de Mirada Parda.</p>

              <form class="feedback-form" data-el="feedbackForm">
                <div class="form-row-grid">
                  <div class="form-group">
                    <label class="form-label" for="fb-name">Tu nombre <span class="form-opt">(opcional)</span></label>
                    <input type="text" id="fb-name" class="form-input" data-el="feedbackName" placeholder="Ej: Carlos M." maxlength="40" />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="fb-device">Dispositivo</label>
                    <input type="text" id="fb-device" class="form-input" data-el="feedbackDevice" placeholder="PC / Móvil" maxlength="60" />
                  </div>
                </div>

                <div class="form-row-grid">
                  <div class="form-group">
                    <label class="form-label" for="fb-control">Control utilizado</label>
                    <select id="fb-control" class="form-select" data-el="feedbackControl">
                      <option value="Botones táctiles">Botones / Teclado</option>
                      <option value="Timón de lazo (análogo)">Timón de lazo (análogo)</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label class="form-label">Calificación de la experiencia</label>
                    <div class="feedback-rating" data-el="feedbackRating">
                      <button type="button" class="star-btn active" data-val="1" title="1 estrella">★</button>
                      <button type="button" class="star-btn active" data-val="2" title="2 estrellas">★</button>
                      <button type="button" class="star-btn active" data-val="3" title="3 estrellas">★</button>
                      <button type="button" class="star-btn active" data-val="4" title="4 estrellas">★</button>
                      <button type="button" class="star-btn active" data-val="5" title="5 estrellas">★</button>
                    </div>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label" for="fb-comments">Describe el error o tu sugerencia</label>
                  <textarea id="fb-comments" class="form-textarea" data-el="feedbackComments" rows="4" placeholder="Cuéntanos qué ocurrió, en qué parte del recorrido o qué podemos mejorar..." required></textarea>
                </div>

                <div class="feedback-status" data-el="feedbackStatus" hidden></div>

                <div class="feedback-form-actions">
                  <button type="button" class="btn-ghost" data-el="btnFeedbackCancel">Cancelar</button>
                  <button type="submit" class="btn-primary" data-el="btnFeedbackSubmit">
                    <span data-el="feedbackSubmitText">Enviar a Mirada Parda</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>
      </div>`
    );

    this.root = document.getElementById('ui-overlay') as HTMLElement;
    this.root.querySelectorAll<HTMLElement>('[data-el]').forEach((node) => {
      this.el[node.dataset.el as string] = node;
    });
    this.minimap = this.el.minimap as HTMLCanvasElement;
    this.elevation = this.el.elevation as HTMLCanvasElement;
    for (const c of [this.minimap, this.elevation, this.minimapStatic, this.elevationStatic]) {
      c.width = Math.round(this.panelW * this.pixelRatio);
      c.height = Math.round(this.panelH * this.pixelRatio);
    }
    this.el.curveSign.innerHTML = ICONS.curve;

    if (this.el.cart3dDesktop) {
      this.cart3dDesktop = new Cart3DRenderer(this.el.cart3dDesktop as HTMLCanvasElement);
    }
    if (this.el.cart3dMobile) {
      this.cart3dMobile = new Cart3DRenderer(this.el.cart3dMobile as HTMLCanvasElement);
    }
  }

  private bind(): void {
    const click = (name: string, fn: () => void): void => {
      this.el[name].addEventListener('click', () => {
        this.sound.ensureStarted();
        (this.el[name] as HTMLButtonElement).blur(); // que Espacio/Enter no vuelvan a «pulsar» el botón enfocado
        fn();
      });
    };

    click('btnStart', () => this.start());
    click('optReal', () => this.selectMode('race', 'real'));
    click('optTour', () => this.selectMode('tour', 'real'));
    click('optTest', () => this.selectMode('race', 'test'));

    click('btnTourGuide', () => this.openTourModal(this.currentNearbySpot || TOURIST_SPOTS[0]));
    click('btnTourCardOpen', () => {
      if (this.currentNearbySpot) this.openTourModal(this.currentNearbySpot);
      else this.openTourModal(TOURIST_SPOTS[0]);
    });
    click('btnTourModalClose', () => this.closeTourModal());
    click('btnTourModalResume', () => this.closeTourModal());
    click('btnPauseTourGuide', () => this.openTourModal(this.currentNearbySpot || TOURIST_SPOTS[0]));
    click('btnFinishTourGuide', () => this.openTourModal(this.currentNearbySpot || TOURIST_SPOTS[0]));
    click('btnToggleGuideList', () => this.toggleGuideList());

    click('btnCamera', () => this.callbacks.onToggleCamera());
    click('btnMap', () => this.callbacks.onToggleSatellite());
    click('btnMute', () => this.callbacks.onToggleMute());
    click('btnPause', () => this.togglePause());
    click('btnReset', () => this.restart());

    click('btnResume', () => this.togglePause());
    click('btnPauseRestart', () => this.restart());
    click('btnPauseMenu', () => this.exitToMenu());

    click('btnAgain', () => this.restart());
    click('btnFinishMenu', () => this.exitToMenu());
    click('btnShare', () => this.shareResult());

    // Selector de modo de dirección (Botones vs Timón)
    click('btnSteerToggle', () => this.toggleSteerMode());
    click('optCtrlButtons', () => this.setSteerMode('buttons'));
    click('optCtrlWheel', () => this.setSteerMode('wheel'));
    click('btnPauseSteerToggle', () => this.toggleSteerMode());

    // Pestañas de Portada y Tabla de Récords
    click('tabViewPlay', () => this.switchPortadaTab('play'));
    click('tabViewLeaderboard', () => this.switchPortadaTab('leaderboard'));
    click('optPortadaLbReal', () => this.switchPortadaLbTrack('real'));
    click('optPortadaLbTest', () => this.switchPortadaLbTrack('test'));
    click('btnPortadaLbPlay', () => this.switchPortadaTab('play'));
    click('btnLbModalClose', () => this.closeLeaderboardModal());
    click('optLbReal', () => this.switchLbTrack('real'));
    click('optLbTest', () => this.switchLbTrack('test'));

    // Registro de nombre en la meta
    click('btnSubmitScore', () => void this.submitFinishScore());
    this.el.inputPilotName?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.submitFinishScore();
      }
    });

    // Formulario de reporte de errores y opinión (Mirada Parda)
    click('btnMenuFeedback', () => this.openFeedbackModal());
    click('btnPauseFeedback', () => this.openFeedbackModal());
    click('btnFinishFeedback', () => this.openFeedbackModal());
    click('btnFeedbackClose', () => this.closeFeedbackModal());
    click('btnFeedbackCancel', () => this.closeFeedbackModal());
    this.el.feedbackForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submitFeedback();
    });
    this.el.feedbackRating?.querySelectorAll<HTMLButtonElement>('.star-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = parseInt(btn.dataset.val || '5', 10);
        this.setFeedbackRating(val);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (isTyping && e.code !== 'Escape') return;

      switch (e.code) {
        case 'Enter':
        case 'NumpadEnter':
          if (this.feedbackModalOpen || this.leaderboardModalOpen || this.tourModalOpen) return;
          if (this.screen === 'menu') this.start();
          else if (this.screen === 'finish') this.restart();
          else if (this.screen === 'pause') this.togglePause();
          else return;
          e.preventDefault();
          break;
        case 'Escape':
          if (this.feedbackModalOpen) {
            this.closeFeedbackModal();
            e.preventDefault();
            break;
          }
          if (this.leaderboardModalOpen) {
            this.closeLeaderboardModal();
            e.preventDefault();
            break;
          }
          if (this.tourModalOpen) {
            this.closeTourModal();
            e.preventDefault();
            break;
          }
          if (this.screen === 'race' || this.screen === 'pause') this.togglePause();
          break;
        case 'KeyP':
          if (this.tourModalOpen) break;
          if (this.screen === 'race' || this.screen === 'pause') this.togglePause();
          break;
        case 'KeyO':
          this.toggleSteerMode();
          e.preventDefault();
          break;
        case 'KeyT':
          if (this.tourModalOpen) {
            this.closeTourModal();
          } else {
            this.openTourModal(this.currentNearbySpot || TOURIST_SPOTS[0]);
          }
          e.preventDefault();
          break;
        case 'KeyR':
          if (this.screen !== 'menu') this.restart();
          break;
        case 'KeyC':
          if (this.screen !== 'menu') this.callbacks.onToggleCamera();
          break;
        case 'KeyM':
          this.callbacks.onToggleSatellite();
          break;
        default:
          return;
      }
      this.sound.ensureStarted();
    });

    // Controles táctiles con eventos de puntero (cubre soltar fuera del botón y cancelaciones)
    const touch = (name: string, set: (pressed: boolean) => void): void => {
      const btn = this.root.querySelector<HTMLElement>(`[data-touch="${name}"]`);
      if (!btn) return;
      const down = (e: PointerEvent): void => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        btn.classList.add('is-down');
        this.sound.ensureStarted();
        set(true);
      };
      const up = (e: PointerEvent): void => {
        e.preventDefault();
        btn.classList.remove('is-down');
        set(false);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', () => {
        btn.classList.remove('is-down');
        set(false);
      });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    let steerL = false;
    let steerR = false;
    const applySteer = (): void => this.input.setTouchSteer((steerR ? 1 : 0) - (steerL ? 1 : 0));
    touch('left', (p) => {
      steerL = p;
      applySteer();
    });
    touch('right', (p) => {
      steerR = p;
      applySteer();
    });
    touch('gas', (p) => this.input.setTouchThrottle(p));
    touch('brake', (p) => this.input.setTouchBrake(p));
    touch('drift', (p) => this.input.setTouchHandbrake(p));
    touch('respawn', (p) => {
      if (p) this.input.triggerTouchRespawn();
    });

    // Timón analógico interactivo de alta sensibilidad (táctil y ratón)
    const wheelBox = this.el.steerWheelBox;
    const wheelEl = this.el.steerWheel;
    if (wheelBox && wheelEl) {
      let activePointerId: number | null = null;
      let centerBox = { x: 0, y: 0, radius: 55 };

      const updateCenter = (): void => {
        const rect = wheelEl.getBoundingClientRect();
        centerBox = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          radius: Math.max(30, rect.width / 2),
        };
      };

      const handlePointerMove = (e: PointerEvent): void => {
        if (activePointerId !== e.pointerId) return;
        const dx = e.clientX - centerBox.x;
        const dy = e.clientY - centerBox.y;
        const maxR = centerBox.radius * 0.88;
        let rawSteer = 0;

        // Combinación natural: rotación polar en la mitad superior, desplazamiento horizontal en la base
        if (dy < centerBox.radius * 0.35) {
          const polarAngle = Math.atan2(dx, -Math.min(-8, dy)) * (180 / Math.PI);
          rawSteer = Math.max(-1, Math.min(1, polarAngle / 68));
        } else {
          rawSteer = Math.max(-1, Math.min(1, dx / maxR));
        }

        // Zona muerta mínima para no desviarse en rectas y respuesta exponencial progresiva
        const deadzone = 0.025;
        let finalSteer = 0;
        if (Math.abs(rawSteer) > deadzone) {
          const norm = (Math.abs(rawSteer) - deadzone) / (1 - deadzone);
          finalSteer = Math.sign(rawSteer) * Math.pow(norm, 1.15);
        }

        this.currentWheelSteer = Math.max(-1, Math.min(1, finalSteer));
        this.currentWheelAngleDeg = rawSteer * 75; // Rotación visual hasta +-75 grados
        this.applyWheelTransform(this.currentWheelAngleDeg);
        this.input.setTouchSteer(this.currentWheelSteer);
      };

      const handlePointerUp = (e: PointerEvent): void => {
        if (activePointerId !== e.pointerId) return;
        try {
          wheelBox.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        activePointerId = null;
        this.wheelPointerActive = false;
        wheelEl.classList.remove('is-grabbing');
        this.animateWheelReturn();
      };

      const handlePointerDown = (e: PointerEvent): void => {
        e.preventDefault();
        updateCenter();
        activePointerId = e.pointerId;
        this.wheelPointerActive = true;
        wheelEl.classList.add('is-grabbing');
        try {
          wheelBox.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        this.sound.ensureStarted();
        handlePointerMove(e);
      };

      wheelBox.addEventListener('pointerdown', handlePointerDown);
      wheelBox.addEventListener('pointermove', handlePointerMove);
      wheelBox.addEventListener('pointerup', handlePointerUp);
      wheelBox.addEventListener('pointercancel', handlePointerUp);
      wheelBox.addEventListener('lostpointercapture', () => {
        if (activePointerId !== null) {
          activePointerId = null;
          this.wheelPointerActive = false;
          wheelEl.classList.remove('is-grabbing');
          this.animateWheelReturn();
        }
      });
      wheelBox.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  private applyWheelTransform(deg: number): void {
    if (this.el.steerWheel) {
      this.el.steerWheel.style.transform = `rotate(${deg.toFixed(2)}deg)`;
    }
  }

  private animateWheelReturn(): void {
    if (this.wheelReturnAnim !== null) {
      cancelAnimationFrame(this.wheelReturnAnim);
      this.wheelReturnAnim = null;
    }
    const startSteer = this.currentWheelSteer;
    const startAngle = this.currentWheelAngleDeg;
    if (Math.abs(startSteer) < 0.01 && Math.abs(startAngle) < 0.5) {
      this.currentWheelSteer = 0;
      this.currentWheelAngleDeg = 0;
      this.applyWheelTransform(0);
      this.input.setTouchSteer(0);
      return;
    }

    const startTime = performance.now();
    const duration = 120; // 120 ms de retorno elástico suave

    const step = (now: number): void => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const ease = 1 - Math.pow(1 - progress, 3);
      const curAngle = startAngle * (1 - ease);
      const curSteer = startSteer * (1 - ease);
      this.applyWheelTransform(curAngle);
      this.input.setTouchSteer(curSteer);

      if (progress < 1) {
        this.wheelReturnAnim = requestAnimationFrame(step);
      } else {
        this.currentWheelSteer = 0;
        this.currentWheelAngleDeg = 0;
        this.applyWheelTransform(0);
        this.input.setTouchSteer(0);
        this.wheelReturnAnim = null;
      }
    };

    this.wheelReturnAnim = requestAnimationFrame(step);
  }

  public setSteerMode(mode: 'buttons' | 'wheel', showToast = true): void {
    this.steerMode = mode;
    try {
      localStorage.setItem(STEER_MODE_STORAGE_KEY, mode);
    } catch {
      // storage disabled
    }

    document.body.classList.toggle('mode-wheel-active', mode === 'wheel');

    if (this.el.steerButtons && this.el.steerWheelBox) {
      this.el.steerButtons.hidden = mode === 'wheel';
      this.el.steerWheelBox.hidden = mode !== 'wheel';
    }

    if (this.el.optCtrlButtons && this.el.optCtrlWheel) {
      this.el.optCtrlButtons.setAttribute('aria-checked', String(mode === 'buttons'));
      this.el.optCtrlButtons.classList.toggle('is-active', mode === 'buttons');
      this.el.optCtrlWheel.setAttribute('aria-checked', String(mode === 'wheel'));
      this.el.optCtrlWheel.classList.toggle('is-active', mode === 'wheel');
    }

    if (this.el.pauseSteerModeLabel) {
      this.el.pauseSteerModeLabel.textContent = mode === 'wheel' ? 'Timón' : 'Botones';
    }

    if (this.el.btnSteerToggle) {
      this.el.btnSteerToggle.innerHTML = mode === 'wheel' ? ICONS.wheel : ICONS.dpad;
      this.el.btnSteerToggle.title =
        mode === 'wheel'
          ? 'Dirección activa: Timón analógico (clic o tecla O para Botones)'
          : 'Dirección activa: Botones clásicos (clic o tecla O para Timón)';
    }

    this.input.setTouchSteer(0);
    this.currentWheelSteer = 0;
    this.currentWheelAngleDeg = 0;
    this.applyWheelTransform(0);

    if (showToast && this.screen === 'race') {
      this.showToast(
        mode === 'wheel' ? '☸️ Timón analógico activado' : '◀ ▶ Botones de dirección activados',
        'place'
      );
    }
  }

  public toggleSteerMode(): void {
    this.setSteerMode(this.steerMode === 'wheel' ? 'buttons' : 'wheel', true);
  }

  // ───────────────────────────── Flujo de pantallas ─────────────────────────────

  private setScreen(screen: Screen): void {
    this.screen = screen;
    this.root.dataset.screen = screen;
    this.el.menu.hidden = screen !== 'menu';
    this.el.pause.hidden = screen !== 'pause';
    this.el.finish.hidden = screen !== 'finish';

    if (screen === 'menu') {
      this.cart3dDesktop?.start();
      this.cart3dMobile?.start();
    } else {
      this.cart3dDesktop?.stop();
      this.cart3dMobile?.stop();
    }
  }

  get currentScreen(): Screen {
    return this.screen;
  }

  private start(): void {
    this.sound.ensureStarted();
    this.resetRaceWidgets();
    if (this.el.btnTourGuide) {
      this.el.btnTourGuide.hidden = this.selectedMode !== 'tour';
    }
    if (this.selectedMode !== 'tour') {
      this.hideTourCard();
    }
    this.setScreen('race');
    this.callbacks.onStartGame(this.selectedTrack);
  }

  private restart(): void {
    this.resetRaceWidgets();
    this.setScreen('race');
    this.callbacks.onRestart();
  }

  private togglePause(): void {
    const paused = this.callbacks.onTogglePause();
    if (paused) this.setScreen('pause');
    else if (this.screen === 'pause') this.setScreen('race');
  }

  /** La app puede forzar la pausa (por ejemplo, al cambiar de pestaña). */
  showPaused(): void {
    if (this.screen === 'race') this.setScreen('pause');
  }

  private exitToMenu(): void {
    this.resetRaceWidgets();
    this.setScreen('menu');
    this.callbacks.onExitToMenu();
  }

  private resetRaceWidgets(): void {
    this.el.toast.hidden = true;
    this.el.delta.hidden = true;
    this.el.curve.hidden = true;
    this.el.offroad.hidden = true;
    this.el.countdown.hidden = true;
    this.lastCountdown = '';
    this.lastSnapshot = undefined;
  }

  showFinish(snapshot: GameSnapshot, summary: FinishSummary): void {
    this.lastFinishSnapshot = snapshot;
    const isReal = this.track?.trackType === 'real';
    this.setText(this.el.finishEyebrow, isReal ? 'Parque Principal · 1.141 msnm' : 'Circuito de práctica');
    this.setText(this.el.finishTitle, isReal ? '¡Llegaste a Ebéjico!' : '¡Circuito completado!');
    this.setText(this.el.finishTime, snapshot.formattedTime);
    this.el.finishBadge.hidden = !summary.isRecord;

    let compare = '';
    if (summary.previousBestMs !== null) {
      const d = snapshot.elapsedTimeMs - summary.previousBestMs;
      compare = summary.isRecord
        ? `${fmtDelta(d)} s frente a tu marca anterior (${StepTimer.formatTime(summary.previousBestMs)})`
        : `${fmtDelta(d)} s sobre tu mejor marca (${StepTimer.formatTime(summary.previousBestMs)})`;
    } else {
      compare = 'Primera bajada registrada en este dispositivo';
    }
    this.setText(this.el.finishCompare, compare);
    this.renderFinishLeaderboardSection();

    const st = snapshot.stats;
    const stats: Array<[string, string]> = [
      ['Distancia', `${fmtKm(snapshot.totalMeters)} km`],
      ['Velocidad máxima', `${Math.round(st.topSpeedKmh)} km/h`],
      ['Penalizaciones', st.penaltyCount === 0 ? 'Ninguna' : `${st.penaltyCount} · +${(st.penaltyMs / 1000).toFixed(1)} s`],
      ['Golpes a la defensa', String(st.railHits)],
    ];
    this.el.finishStats.innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

    // Parciales por hito
    const cps = this.track ? this.track.getCheckpoints().filter((c) => c.index > 0) : [];
    const prev = summary.previousBestMs !== null && this.best ? this.best.splits : null;
    const rows = snapshot.splits
      .map((ms, i) => {
        const name = shortName(cps[i]?.name ?? `Hito ${i + 1}`);
        let delta = '';
        if (prev && typeof prev[i] === 'number') {
          const d = ms - prev[i];
          delta = `<span class="${d <= 0 ? 'is-gain' : 'is-loss'}">${fmtDelta(d)}</span>`;
        }
        return `<li><span>${name}</span><span class="num">${StepTimer.formatTime(ms)}</span>${delta}</li>`;
      })
      .join('');
    this.el.finishSplits.innerHTML = `<h3>Parciales</h3><ol>${rows}</ol>`;
    this.setText(this.el.btnShare, 'Copiar resultado');
    this.setScreen('finish');
  }

  private shareResult(): void {
    const snap = this.lastSnapshot;
    if (!snap) return;
    const isReal = this.track?.trackType === 'real';
    const text = isReal
      ? `Bajé en carro de rodillos del Túnel de Occidente al parque de Ebéjico (${fmtKm(snap.totalMeters)} km) en ${snap.formattedTime}. Reto Ebéjico · Mirada Parda`
      : `Completé el circuito de práctica de Reto Ebéjico en ${snap.formattedTime}. Mirada Parda`;
    const done = (ok: boolean): void => this.setText(this.el.btnShare, ok ? 'Copiado ✓' : 'No se pudo copiar');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => done(true),
        () => done(false)
      );
    } else {
      done(false);
    }
  }

  // ───────────────────────────── Menú y Selección ─────────────────────────────

  private selectMode(mode: 'race' | 'tour', track: TrackType): void {
    this.selectedMode = mode;
    this.selectedTrack = track;
    this.callbacks.onSelectTrack(track, mode);
    this.syncTrackButtons();
    if (this.el.btnTourGuide) {
      this.el.btnTourGuide.hidden = mode !== 'tour';
    }
    if (mode !== 'tour') {
      this.hideTourCard();
    }
    if (this.track) this.renderMenuFacts(this.track);
    this.renderBest();
  }

  private syncTrackButtons(): void {
    this.el.optReal.setAttribute('aria-checked', String(this.selectedTrack === 'real' && this.selectedMode === 'race'));
    this.el.optTour.setAttribute('aria-checked', String(this.selectedMode === 'tour'));
    this.el.optTest.setAttribute('aria-checked', String(this.selectedTrack === 'test'));
  }

  private renderBest(): void {
    if (this.selectedMode === 'tour') {
      const label = `Lugares descubiertos: ${this.visitedSpots.size} de ${TOURIST_SPOTS.length}`;
      this.setText(this.el.menuBest, label);
      this.setText(this.el.bestLine, `Turismo · ${this.visitedSpots.size}/${TOURIST_SPOTS.length} hitos`);
      return;
    }
    const label = this.best ? `Tu mejor marca: ${StepTimer.formatTime(this.best.timeMs)}` : '';
    this.setText(this.el.menuBest, label);
    this.setText(this.el.bestLine, this.best ? `Mejor ${StepTimer.formatTime(this.best.timeMs)}` : 'Sin marca todavía');
  }

  private renderMenuFacts(track: Track): void {
    if (this.selectedMode === 'tour') {
      const facts: Array<[string, string]> = [
        ['26,15 km', 'Paseo patrimonial'],
        [`${this.visitedSpots.size}/14`, 'Hitos descubiertos'],
        ['1.907 → 1.141 m', 'Descenso al pueblo'],
        ['Sin afán', 'Fichas y Google Maps'],
      ];
      this.el.facts.innerHTML = facts.map(([v, k]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
      this.setText(this.el.kmTotal, fmtKm(track.totalMeters));
      this.el.btnStart.innerHTML = `Iniciar paseo turístico <kbd>Enter</kbd>`;
      return;
    }

    this.el.btnStart.innerHTML = `Iniciar la bajada <kbd>Enter</kbd>`;
    const pts = track.points;
    const start = pts[0].elevationMeters ?? 0;
    const end = pts[pts.length - 1].elevationMeters ?? 0;
    const bridges = new Set(pts.filter((p) => p.isBridge && p.bridgeName).map((p) => p.bridgeName)).size;
    let curves = 0;
    let inCurve = false;
    for (const t of track.turn) {
      const sharp = Math.abs(t) > 0.9;
      if (sharp && !inCurve) curves++;
      inCurve = sharp;
    }
    const facts: Array<[string, string]> = [
      [`${fmtKm(track.totalMeters)} km`, 'de carretera real'],
      [`${fmtInt(start)} → ${fmtInt(end)} m`, 'sobre el nivel del mar'],
      [String(curves), 'curvas cerradas'],
      [String(bridges), bridges === 1 ? 'puente' : 'puentes y quebradas'],
    ];
    this.el.facts.innerHTML = facts.map(([v, k]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    this.setText(this.el.kmTotal, fmtKm(track.totalMeters));
  }

  /** Perfil de altura de la ruta en la pantalla de inicio (SVG generado con los datos reales). */
  private renderMenuProfile(track: Track): void {
    const W = 520;
    const H = 120;
    const pts = track.points;
    const toX = (d: number): number => (d / track.totalLength) * W;
    const toY = (e: number): number => 8 + (1 - (e - this.elevMin) / (this.elevMax - this.elevMin)) * (H - 16);
    let line = '';
    for (let i = 0; i < pts.length; i += 3) {
      line += `${i === 0 ? 'M' : 'L'}${toX(track.cumulativeDistances[i]).toFixed(1)} ${toY(pts[i].elevationMeters ?? 0).toFixed(1)}`;
    }
    const last = pts.length - 1;
    line += `L${W} ${toY(pts[last].elevationMeters ?? 0).toFixed(1)}`;
    const dots = this.landmarks
      .map((lm) => `<circle cx="${toX(lm.dist).toFixed(1)}" cy="${toY(lm.elev).toFixed(1)}" r="3.200" vector-effect="non-scaling-stroke"/>`)
      .join('');
    this.el.menuProfile.innerHTML = `
      <defs><linearGradient id="menuProfileFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#c8a96e" stop-opacity=".42"/><stop offset="1" stop-color="#c8a96e" stop-opacity="0"/>
      </linearGradient></defs>
      <path d="${line}L${W} ${H}L0 ${H}Z" fill="url(#menuProfileFill)"/>
      <path d="${line}" fill="none" stroke="#c8a96e" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
      <g fill="#f5efe0">${dots}</g>`;
    this.el.menuProfileLabels.innerHTML = this.landmarks
      .map((lm, i) => {
        const pct = (lm.dist / track.totalLength) * 100;
        const align = i === 0 ? 'start' : i === this.landmarks.length - 1 ? 'end' : 'mid';
        return `<span class="is-${align}" style="left:${pct.toFixed(1)}%"><b>${lm.label}</b>${fmtInt(lm.elev)} m</span>`;
      })
      .join('');
  }

  private buildProgressTicks(track: Track): void {
    this.el.progressTicks.innerHTML = this.landmarks
      .slice(1, -1)
      .map((lm) => `<i style="left:${((lm.dist / track.totalLength) * 100).toFixed(2)}%" title="${lm.label}"></i>`)
      .join('');
  }

  // ───────────────────────────── Actualización por cuadro ─────────────────────────────

  private setText(node: HTMLElement, text: string): void {
    if (this.textCache.get(node) === text) return;
    this.textCache.set(node, text);
    node.textContent = text;
  }

  update(snapshot: GameSnapshot, view: ViewState): void {
    this.handleEvents(snapshot.events, snapshot);

    if (this.screen === 'menu') {
      this.lastSnapshot = snapshot;
      return;
    }

    // Animación visual del timón con teclado en modo Timón (cuando no se está arrastrando)
    if (this.steerMode === 'wheel' && !this.wheelPointerActive) {
      const kbSteer = this.input.getKeyboardSteer();
      const targetDeg = kbSteer * 60;
      this.keyboardWheelDeg += (targetDeg - this.keyboardWheelDeg) * 0.32;
      if (Math.abs(this.keyboardWheelDeg) > 0.4) {
        this.applyWheelTransform(this.keyboardWheelDeg);
      } else if (this.keyboardWheelDeg !== 0) {
        this.keyboardWheelDeg = 0;
        this.applyWheelTransform(0);
      }
    }

    this.setText(this.el.timer, snapshot.formattedTime);
    this.setText(this.el.speed, String(snapshot.speedKmh));
    this.setText(this.el.altitude, fmtInt(snapshot.elevationMeters));
    this.setText(this.el.kmNow, fmtKm(snapshot.distanceMeters));
    this.setText(this.el.mapPct, `${Math.round(snapshot.progressPercent)} %`);
    this.el.progressFill.style.transform = `scaleX(${(snapshot.progressPercent / 100).toFixed(4)})`;

    const place = snapshot.isBridge && snapshot.bridgeName ? snapshot.bridgeName : snapshot.currentLocationName ?? '';
    this.setText(this.el.placeName, shortName(place).replace(/^Boca Occidental del /, ''));

    // Módulo Turismo: detección de hito patrimonial/turístico cercano (Ruta real en modo Turismo)
    // En turismo, cada mensaje para la carrera automáticamente
    if (this.selectedMode === 'tour' && this.selectedTrack === 'real') {
      const nearby = getNearbyTouristSpot(snapshot.segmentIndex, 10);
      if (nearby) {
        if (this.currentNearbySpot?.id !== nearby.id) {
          this.currentNearbySpot = nearby;
          this.saveVisitedSpot(nearby.id);
          this.openTourModal(nearby); // Pausa y muestra la ficha con foto y mapa
        }
      } else if (this.currentNearbySpot) {
        this.hideTourCard();
        this.currentNearbySpot = null;
      }
    } else if (this.currentNearbySpot) {
      this.hideTourCard();
      this.currentNearbySpot = null;
    }

    // Velocímetro: arco de 0 a 110 km/h
    const arcLen = 150.8;
    const ratio = Math.min(1, snapshot.speedKmh / 110);
    this.el.speedArc.style.strokeDasharray = `${(ratio * arcLen).toFixed(1)} ${arcLen}`;

    // Pendiente real de la vía
    const g = snapshot.gradePercent;
    const slopeText = Math.abs(g) < 1 ? 'Llano' : `${g < 0 ? '▼' : '▲'} ${Math.abs(g).toFixed(0)} %`;
    this.setText(this.el.slope, slopeText);
    this.el.slope.dataset.dir = Math.abs(g) < 1 ? 'flat' : g < 0 ? 'down' : 'up';

    // Aviso de copiloto: solo curvas cerradas y horquillas
    const curve = snapshot.curveAhead;
    if (curve && curve.severity >= 2 && snapshot.phase === 'racing') {
      this.el.curve.hidden = false;
      this.el.curve.dataset.dir = curve.direction === 1 ? 'right' : 'left';
      const hairpin = curve.severity === 3;
      const key = hairpin ? 'hairpin' : 'curve';
      if (this.el.curveSign.dataset.icon !== key) {
        this.el.curveSign.dataset.icon = key;
        this.el.curveSign.innerHTML = hairpin ? ICONS.hairpin : ICONS.curve;
      }
      this.setText(this.el.curveName, hairpin ? 'Horquilla' : 'Curva cerrada');
      const meters = Math.round(curve.distanceMeters / 10) * 10;
      this.setText(this.el.curveDist, meters <= 10 ? '¡Ya!' : `${meters} m`);
    } else {
      this.el.curve.hidden = true;
    }

    // Cuenta regresiva
    if (snapshot.phase === 'countdown' && snapshot.countdownNumber) {
      this.showCountdown(String(snapshot.countdownNumber));
    } else if (snapshot.phase === 'racing' && snapshot.raceSteps < 70) {
      this.showCountdown('¡Ya!');
    } else if (!this.el.countdown.hidden) {
      this.el.countdown.hidden = true;
      this.lastCountdown = '';
    }

    // Fuera de la calzada
    if (snapshot.offroadCountdown !== null && snapshot.phase === 'racing') {
      this.el.offroad.hidden = false;
      this.setText(this.el.offroadTime, `${snapshot.offroadCountdown.toFixed(1)} s`);
    } else {
      this.el.offroad.hidden = true;
    }

    // Avisos de la simulación (ramal cerrado, etc.)
    if (snapshot.recentNotice && snapshot.recentNotice !== this.lastSnapshot?.recentNotice) {
      const penalty = /\+\d/.test(snapshot.recentNotice);
      this.showToast(snapshot.recentNotice, penalty ? 'bad' : 'warn');
    }

    this.sound.updateRoll({
      speedKmh: snapshot.speedKmh,
      driftFactor: snapshot.vehicle.driftFactor,
      offroad: snapshot.offroad,
      braking: snapshot.vehicle.braking,
      active: snapshot.phase === 'racing',
    });

    this.drawMinimap(snapshot);
    this.drawElevation(snapshot);
    this.el.compass.style.transform = `rotate(${view.heading.toFixed(3)}rad)`;

    this.lastSnapshot = snapshot;
  }

  private handleEvents(events: GameEvent[], snapshot: GameSnapshot): void {
    for (const e of events) {
      switch (e.type) {
        case 'countdown':
          this.sound.playCountdown(false);
          break;
        case 'go':
          this.sound.playCountdown(true);
          break;
        case 'checkpoint': {
          this.sound.playCheckpoint();
          const bestSplit = this.best?.splits[e.splitIndex];
          let html = `<span class="toast-sign">${shortName(e.name)}</span><span class="toast-time">${StepTimer.formatTime(e.splitMs)}</span>`;
          if (typeof bestSplit === 'number') {
            const d = e.splitMs - bestSplit;
            html += `<span class="toast-delta ${d <= 0 ? 'is-gain' : 'is-loss'}">${fmtDelta(d)}</span>`;
            this.showDelta(d);
          }
          this.showToast(html, 'place', true);
          break;
        }
        case 'rail_hit':
          this.sound.playRailHit(e.intensity);
          break;
        case 'fall':
          this.sound.playFall();
          break;
        case 'penalty':
          this.sound.playPenalty();
          break;
        case 'barricade':
          this.sound.playBarricade();
          break;
        default:
          break;
      }
    }
    void snapshot;
  }

  private showCountdown(text: string): void {
    this.el.countdown.hidden = false;
    if (this.lastCountdown === text) return;
    this.lastCountdown = text;
    const num = this.el.countdownNum;
    num.textContent = text;
    num.classList.toggle('is-go', text === '¡Ya!');
    // Reinicia la animación en cada número
    num.classList.remove('pop');
    void num.offsetWidth;
    num.classList.add('pop');
  }

  showToast(content: string, kind: 'place' | 'warn' | 'bad' = 'place', isHtml: boolean = false): void {
    const toast = this.el.toast;
    toast.dataset.kind = kind;
    if (isHtml) toast.innerHTML = content;
    else toast.textContent = content;
    toast.hidden = false;
    toast.classList.remove('pop');
    void toast.offsetWidth;
    toast.classList.add('pop');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (toast.hidden = true), kind === 'place' ? 2600 : 2200);
  }

  private showDelta(deltaMs: number): void {
    const el = this.el.delta;
    el.textContent = fmtDelta(deltaMs);
    el.dataset.dir = deltaMs <= 0 ? 'gain' : 'loss';
    el.hidden = false;
    window.clearTimeout(this.deltaTimer);
    this.deltaTimer = window.setTimeout(() => (el.hidden = true), 5000);
  }

  // ───────────────────────────── Minimapa ─────────────────────────────

  private mapX(x: number): number {
    return this.mapOffX + x * this.mapScale;
  }

  private mapY(y: number): number {
    return this.mapOffY + y * this.mapScale;
  }

  private buildMinimapStatic(track: Track): void {
    const pts = track.points;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    // Escala uniforme: el mapa conserva la forma real de la ruta
    const pad = 12;
    this.mapScale = Math.min((this.panelW - pad * 2) / Math.max(1, maxX - minX), (this.panelH - pad * 2) / Math.max(1, maxY - minY));
    this.mapOffX = (this.panelW - (maxX - minX) * this.mapScale) / 2 - minX * this.mapScale;
    this.mapOffY = (this.panelH - (maxY - minY) * this.mapScale) / 2 - minY * this.mapScale;

    const ctx = this.minimapStatic.getContext('2d')!;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.panelW, this.panelH);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (track.decoyBranch) {
      const d = track.decoyBranch.points;
      ctx.beginPath();
      ctx.moveTo(this.mapX(d[0].x), this.mapY(d[0].y));
      for (let i = 1; i < d.length; i++) ctx.lineTo(this.mapX(d[i].x), this.mapY(d[i].y));
      ctx.strokeStyle = 'rgba(215, 56, 44, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(this.mapX(pts[0].x), this.mapY(pts[0].y));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(this.mapX(pts[i].x), this.mapY(pts[i].y));
    ctx.strokeStyle = 'rgba(245, 239, 224, 0.28)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.font = '600 9px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    this.landmarks.forEach((lm, i) => {
      const x = this.mapX(lm.x);
      const y = this.mapY(lm.y);
      const edge = i === 0 || i === this.landmarks.length - 1;
      ctx.fillStyle = edge ? '#f5efe0' : 'rgba(245, 239, 224, 0.7)';
      ctx.beginPath();
      ctx.arc(x, y, edge ? 3 : 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (edge) {
        const right = x < this.panelW / 2;
        ctx.textAlign = right ? 'left' : 'right';
        ctx.fillStyle = 'rgba(245, 239, 224, 0.85)';
        ctx.fillText(lm.label, x + (right ? 6 : -6), y + (i === 0 ? 9 : -9));
      }
    });
  }

  private drawMinimap(snapshot: GameSnapshot): void {
    if (!this.track) return;
    const ctx = this.minimap.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.minimap.width, this.minimap.height);
    ctx.drawImage(this.minimapStatic, 0, 0);
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);

    // Tramo ya recorrido
    const pts = this.track.points;
    const upTo = Math.min(pts.length - 1, snapshot.segmentIndex);
    if (upTo > 0) {
      ctx.beginPath();
      ctx.moveTo(this.mapX(pts[0].x), this.mapY(pts[0].y));
      for (let i = 2; i <= upTo; i += 2) ctx.lineTo(this.mapX(pts[i].x), this.mapY(pts[i].y));
      ctx.lineTo(this.mapX(snapshot.vehicle.x), this.mapY(snapshot.vehicle.y));
      ctx.strokeStyle = '#c8a96e';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Carro: flecha orientada
    const px = this.mapX(snapshot.vehicle.x);
    const py = this.mapY(snapshot.vehicle.y);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(snapshot.vehicle.angle);
    ctx.fillStyle = '#14181a';
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2cf63';
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.5, -3.8);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-3.5, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ───────────────────────────── Perfil de altura ─────────────────────────────

  private elevX(dist: number): number {
    return 8 + (dist / (this.track?.totalLength || 1)) * (this.panelW - 16);
  }

  private elevY(elev: number): number {
    return 14 + (1 - (elev - this.elevMin) / (this.elevMax - this.elevMin)) * (this.panelH - 34);
  }

  private traceProfile(ctx: CanvasRenderingContext2D, track: Track, upToDist: number): number {
    const pts = track.points;
    ctx.beginPath();
    ctx.moveTo(this.elevX(0), this.elevY(pts[0].elevationMeters ?? 0));
    let lastX = this.elevX(0);
    for (let i = 2; i < pts.length; i += 2) {
      const d = track.cumulativeDistances[i];
      if (d > upToDist) break;
      lastX = this.elevX(d);
      ctx.lineTo(lastX, this.elevY(pts[i].elevationMeters ?? 0));
    }
    return lastX;
  }

  private buildElevationStatic(track: Track): void {
    const ctx = this.elevationStatic.getContext('2d')!;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.panelW, this.panelH);
    const base = this.panelH - 20;

    const endX = this.traceProfile(ctx, track, Infinity);
    ctx.lineTo(endX, base);
    ctx.lineTo(this.elevX(0), base);
    ctx.closePath();
    ctx.fillStyle = 'rgba(245, 239, 224, 0.07)';
    ctx.fill();

    this.traceProfile(ctx, track, Infinity);
    ctx.strokeStyle = 'rgba(245, 239, 224, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.font = '600 9px system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    // Primero los extremos; los hitos intermedios solo si su etiqueta cabe sin pisar otra
    const taken: Array<[number, number]> = [];
    const order = [0, this.landmarks.length - 1, ...this.landmarks.map((_, i) => i).slice(1, -1)];
    for (const i of order) {
      const lm = this.landmarks[i];
      const x = this.elevX(lm.dist);
      ctx.strokeStyle = 'rgba(245, 239, 224, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, this.elevY(lm.elev));
      ctx.lineTo(x, base);
      ctx.stroke();

      const w = ctx.measureText(lm.label).width;
      const align = i === 0 ? 'left' : i === this.landmarks.length - 1 ? 'right' : 'center';
      const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
      if (taken.some(([a, b]) => left < b + 5 && left + w > a - 5)) continue;
      taken.push([left, left + w]);
      ctx.fillStyle = 'rgba(245, 239, 224, 0.72)';
      ctx.textAlign = align;
      ctx.fillText(lm.label, x, this.panelH - 7);
    }
  }

  private drawElevation(snapshot: GameSnapshot): void {
    if (!this.track) return;
    const ctx = this.elevation.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.elevation.width, this.elevation.height);
    ctx.drawImage(this.elevationStatic, 0, 0);
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);

    const base = this.panelH - 20;
    const dist = (snapshot.progressPercent / 100) * this.track.totalLength;
    const px = this.elevX(dist);
    const py = this.elevY(snapshot.vehicle.elevationMeters || snapshot.elevationMeters);

    // Tramo recorrido resaltado
    this.traceProfile(ctx, this.track, dist);
    ctx.lineTo(px, py);
    ctx.strokeStyle = '#c8a96e';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineTo(px, base);
    ctx.lineTo(this.elevX(0), base);
    ctx.closePath();
    ctx.fillStyle = 'rgba(200, 169, 110, 0.2)';
    ctx.fill();

    ctx.fillStyle = '#14181a';
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2cf63';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // ───────────────────────────── Módulo de Turismo ─────────────────────────────

  private loadVisitedSpots(): Set<string> {
    try {
      const raw = localStorage.getItem(TOURISM_STORAGE_KEY);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  }

  private saveVisitedSpot(id: string): void {
    if (this.visitedSpots.has(id)) return;
    this.visitedSpots.add(id);
    try {
      localStorage.setItem(TOURISM_STORAGE_KEY, JSON.stringify(Array.from(this.visitedSpots)));
    } catch {}
    this.renderBest();
  }

  private showTourCard(spot: TouristSpot): void {
    if (this.tourModalOpen) return;
    this.el.tourCardIcon.textContent = spot.icon;
    this.el.tourCardBadge.textContent = spot.categoryLabel;
    this.el.tourCardTitle.textContent = spot.name;
    this.el.tourCardSub.textContent = `Km ${spot.km.toFixed(1)} · ${spot.elevationMeters} msnm · ${spot.highlight}`;
    (this.el.linkTourCardMap as HTMLAnchorElement).href = spot.googleMapsUrl;
    this.el.tourCard.hidden = false;
    this.el.tourCard.classList.remove('pop');
    void this.el.tourCard.offsetWidth;
    this.el.tourCard.classList.add('pop');
  }

  private hideTourCard(): void {
    this.el.tourCard.hidden = true;
  }

  openTourModal(spot: TouristSpot): void {
    if (this.screen === 'race') {
      const paused = this.callbacks.onTogglePause();
      this.wasPausedByModal = paused;
    }
    this.tourModalOpen = true;
    this.hideTourCard();
    this.saveVisitedSpot(spot.id);

    this.el.tourModalCategory.textContent = `${spot.icon} ${spot.categoryLabel}`;
    this.el.tourModalKm.textContent = `Km ${spot.km.toFixed(1)} · ${spot.elevationMeters} msnm`;
    this.el.tourModalTitle.textContent = spot.name;
    this.el.tourModalHighlight.textContent = spot.highlight;

    if (spot.photoUrl) {
      const img = this.el.tourModalImg as HTMLImageElement;
      img.onerror = () => {
        this.el.tourModalPhoto.hidden = true;
      };
      img.src = spot.photoUrl;
      img.alt = spot.name;
      this.el.tourModalCaption.textContent = spot.photoCaption || '';
      this.el.tourModalPhoto.hidden = false;
    } else {
      this.el.tourModalPhoto.hidden = true;
    }

    this.el.tourModalDesc.textContent = spot.fullDesc;
    this.el.tourModalCoords.textContent = `${spot.lat.toFixed(6)}° N, ${Math.abs(spot.lon).toFixed(6)}° W`;
    (this.el.btnTourModalMap as HTMLAnchorElement).href = spot.googleMapsUrl;

    this.renderTourGuideList(spot.id);
    if (this.el.tourModalBody) this.el.tourModalBody.scrollTop = 0;
    this.el.tourModal.hidden = false;
  }

  closeTourModal(): void {
    if (!this.tourModalOpen) return;
    this.el.tourModal.hidden = true;
    this.tourModalOpen = false;
    if (this.wasPausedByModal) {
      this.wasPausedByModal = false;
      this.callbacks.onTogglePause();
    }
  }

  private renderTourGuideList(currentSpotId?: string): void {
    this.el.tourDiscoveredCount.textContent = String(this.visitedSpots.size);
    const html = TOURIST_SPOTS.map((s) => {
      const isVisited = this.visitedSpots.has(s.id);
      const isCurrent = s.id === currentSpotId;
      return `
        <div class="tour-guide-item ${isVisited ? 'is-visited' : ''} ${isCurrent ? 'is-current' : ''}" data-spot-id="${s.id}">
          <span class="tour-guide-item-icon">${s.icon}</span>
          <div class="tour-guide-item-body">
            <strong class="tour-guide-item-name">${s.name}</strong>
            <span class="tour-guide-item-sub">Km ${s.km.toFixed(1)} · ${s.elevationMeters} msnm · ${s.categoryLabel}</span>
          </div>
          <span class="tour-guide-item-badge">${isVisited ? '✓ Descubierto' : 'Por visitar'}</span>
        </div>`;
    }).join('');
    this.el.tourGuideList.innerHTML = html;

    this.el.tourGuideList.querySelectorAll<HTMLElement>('.tour-guide-item').forEach((item) => {
      item.addEventListener('click', () => {
        const id = item.dataset.spotId;
        const target = TOURIST_SPOTS.find((x) => x.id === id);
        if (target) {
          this.openTourModal(target);
        }
      });
    });
  }

  private toggleGuideList(): void {
    const list = this.el.tourGuideList;
    list.hidden = !list.hidden;
    this.el.btnToggleGuideList.textContent = list.hidden ? 'Ver todos los lugares ▼' : 'Ocultar lista ▲';
  }

  // Pantalla completa
  private toggleFullscreen(): void {
    try {
      const doc = document as any;
      const docEl = document.documentElement as any;
      const isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement);
      if (!isFs) {
        if (docEl.requestFullscreen) {
          docEl.requestFullscreen().catch(() => {});
        } else if (docEl.webkitRequestFullscreen) {
          docEl.webkitRequestFullscreen();
        } else if (docEl.msRequestFullscreen) {
          docEl.msRequestFullscreen();
        }
      } else {
        if (doc.exitFullscreen) {
          doc.exitFullscreen().catch(() => {});
        } else if (doc.webkitExitFullscreen) {
          doc.webkitExitFullscreen();
        } else if (doc.msExitFullscreen) {
          doc.msExitFullscreen();
        }
      }
    } catch (err) {
      console.warn('No se pudo alternar pantalla completa:', err);
    }
  }

  private updateFullscreenIcon(): void {
    const doc = document as any;
    const isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement);
    if (this.el.btnFullscreen) {
      this.el.btnFullscreen.innerHTML = isFs ? ICONS.fullscreenExit : ICONS.fullscreen;
      this.el.btnFullscreen.setAttribute('title', isFs ? 'Salir de pantalla completa' : 'Pantalla completa');
    }
  }

  // Modal de Feedback para Testers
  openFeedbackModal(): void {
    if (this.feedbackModalOpen) return;
    const wasPaused = this.screen === 'race';
    if (wasPaused) {
      this.callbacks.onTogglePause();
      this.wasPausedByModal = true;
    }
    this.feedbackModalOpen = true;

    // Prefill device info
    if (this.el.feedbackDevice && !(this.el.feedbackDevice as HTMLInputElement).value) {
      (this.el.feedbackDevice as HTMLInputElement).value = detectDeviceInfo();
    }
    // Prefill current steer mode
    if (this.el.feedbackControl) {
      (this.el.feedbackControl as HTMLSelectElement).value =
        this.steerMode === 'wheel' ? 'Timón de lazo (análogo)' : 'Botones táctiles';
    }

    this.setFeedbackRating(5);
    this.hideFeedbackStatus();
    this.el.feedbackModal.hidden = false;
  }

  closeFeedbackModal(): void {
    if (!this.feedbackModalOpen) return;
    this.el.feedbackModal.hidden = true;
    this.feedbackModalOpen = false;
    if (this.wasPausedByModal) {
      this.wasPausedByModal = false;
      this.callbacks.onTogglePause();
    }
  }

  private setFeedbackRating(rating: number): void {
    this.feedbackSelectedRating = Math.max(1, Math.min(5, rating));
    if (!this.el.feedbackRating) return;
    const btns = this.el.feedbackRating.querySelectorAll<HTMLButtonElement>('.star-btn');
    btns.forEach((b) => {
      const v = parseInt(b.dataset.val || '0', 10);
      b.classList.toggle('active', v <= this.feedbackSelectedRating);
    });
  }

  private showFeedbackStatus(msg: string, type: 'info' | 'success' | 'error', isHtml = false): void {
    const el = this.el.feedbackStatus;
    if (!el) return;
    el.className = `feedback-status ${type}`;
    if (isHtml) el.innerHTML = msg;
    else el.textContent = msg;
    el.hidden = false;
  }

  private hideFeedbackStatus(): void {
    const el = this.el.feedbackStatus;
    if (!el) return;
    el.hidden = true;
    el.textContent = '';
  }

  private async submitFeedback(): Promise<void> {
    const name = ((this.el.feedbackName as HTMLInputElement)?.value || '').trim();
    const device = ((this.el.feedbackDevice as HTMLInputElement)?.value || '').trim();
    const control = (this.el.feedbackControl as HTMLSelectElement)?.value || 'No especificado';
    const rating = this.feedbackSelectedRating;
    const comments = ((this.el.feedbackComments as HTMLTextAreaElement)?.value || '').trim();

    if (!comments) {
      this.showFeedbackStatus('Por favor escribe tu opinión, sugerencia o fallo encontrado.', 'error');
      return;
    }

    const submitBtn = this.el.btnFeedbackSubmit as HTMLButtonElement;
    const submitText = this.el.feedbackSubmitText as HTMLElement;
    submitBtn.disabled = true;
    submitText.textContent = 'Enviando...';
    this.showFeedbackStatus('Enviando comentarios a Mirada Parda...', 'info');

    const payload = {
      _subject: `[Reto Ebéjico - Tester] ${rating}★ de ${name || 'Piloto anónimo'} (${device})`,
      nombre_piloto: name || 'Anónimo',
      dispositivo: device || 'No especificado',
      control_utilizado: control,
      modalidad_actual: this.selectedTrack === 'real' ? (this.selectedMode === 'tour' ? 'Turismo' : 'Contrarreloj') : 'Práctica',
      calificacion: `${rating} de 5 estrellas`,
      comentarios_y_sugerencias: comments,
      fecha_hora: new Date().toLocaleString('es-CO'),
      _cc: FEEDBACK_CC_EMAIL,
      _template: 'table',
    };

    try {
      const res = await fetch(`https://formsubmit.co/ajax/${FEEDBACK_RECIPIENT_EMAIL}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        this.showFeedbackStatus('¡Muchas gracias! Tus comentarios han sido recibidos por el equipo de Mirada Parda.', 'success');
        submitText.textContent = '¡Enviado!';
        setTimeout(() => {
          this.closeFeedbackModal();
          submitBtn.disabled = false;
          submitText.textContent = 'Enviar a Mirada Parda';
          if (this.el.feedbackComments) (this.el.feedbackComments as HTMLTextAreaElement).value = '';
          this.hideFeedbackStatus();
        }, 2200);
      } else {
        throw new Error('Respuesta no exitosa');
      }
    } catch (err) {
      console.warn('Envío automático falló, ofreciendo fallback directo:', err);
      const subject = encodeURIComponent(`[Reto Ebéjico - Tester] Comentarios de ${name || 'Piloto'}`);
      const body = encodeURIComponent(
        `Nombre: ${name || 'Anónimo'}\nDispositivo: ${device}\nControl: ${control}\nCalificación: ${rating}/5\n\nComentarios:\n${comments}`
      );
      const mailtoUrl = `mailto:${FEEDBACK_RECIPIENT_EMAIL},${FEEDBACK_CC_EMAIL}?subject=${subject}&body=${body}`;
      this.showFeedbackStatus(
        `No se pudo enviar automáticamente por la red. <a href="${mailtoUrl}" target="_blank" style="color: #c8a96e; text-decoration: underline; font-weight: 600;">Haz clic aquí para enviar directamente desde tu correo</a> o escríbenos a ${FEEDBACK_RECIPIENT_EMAIL}.`,
        'error',
        true
      );
      submitBtn.disabled = false;
      submitText.textContent = 'Reintentar';
    }
  }


  // Leaderboard / Ranking
  private renderFinishLeaderboardSection(): void {
    if (!this.lastFinishSnapshot || !this.el.finishLeaderboardBox) return;
    this.el.finishLeaderboardBox.hidden = false;
    if (this.el.finishLbForm) this.el.finishLbForm.hidden = false;
    if (this.el.finishLbSavedMsg) this.el.finishLbSavedMsg.hidden = true;
    if (this.el.inputPilotName) {
      (this.el.inputPilotName as HTMLInputElement).value = leaderboardService.getLastSavedPilotName();
    }
    const trackType = this.track?.trackType || 'real';
    this.renderLeaderboardTable(this.el.finishLbTableBody as HTMLElement, trackType);
    void leaderboardService.syncOnline().then(() => {
      if (this.screen === 'finish') {
        this.renderLeaderboardTable(this.el.finishLbTableBody as HTMLElement, trackType);
      }
    });
  }

  private renderLeaderboardTable(tbody: HTMLElement, trackType: string): void {
    if (!tbody) return;
    const scores = leaderboardService.getScores(trackType);
    if (scores.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" style="text-align:center; padding:20px 12px; opacity:0.8; font-size:13px;">Aún no hay marcas reales registradas en esta pista. ¡Completa la bajada y registra tu nombre!</td></tr>';
      return;
    }
    tbody.innerHTML = scores
      .slice(0, 10)
      .map((s, idx) => {
        const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : String(idx + 1) + 'º';
        const rowClass = s.isCurrentPlayer ? 'is-player-row' : '';
        const steerIcon = s.steerMode === 'wheel' ? '☸️ Timón' : '◀▶ Botones';
        return '<tr class="' + rowClass + '">' +
          '<td class="col-rank">' + medal + '</td>' +
          '<td class="col-name">' + s.name + (s.isCurrentPlayer ? ' <span class="you-badge">TÚ</span>' : '') + '</td>' +
          '<td class="col-time"><strong>' + s.formattedTime + '</strong></td>' +
          '<td class="col-speed">' + s.topSpeedKmh + ' km/h</td>' +
          '<td class="col-steer">' + steerIcon + '</td>' +
          '<td class="col-date">' + s.date + '</td>' +
        '</tr>';
      })
      .join('');
  }

  openLeaderboardModal(trackType?: 'real' | 'test'): void {
    if (this.leaderboardModalOpen) return;
    const wasPaused = this.screen === 'race';
    if (wasPaused) {
      this.callbacks.onTogglePause();
      this.wasPausedByModal = true;
    }
    this.leaderboardModalOpen = true;
    this.leaderboardViewTrack = trackType || (this.selectedTrack as 'real' | 'test') || 'real';
    this.updateLbTabs();
    this.renderLeaderboardTable(
      this.el.lbModalTableBody as HTMLElement,
      this.leaderboardViewTrack
    );
    this.el.leaderboardModal.hidden = false;
  }

  closeLeaderboardModal(): void {
    if (!this.leaderboardModalOpen) return;
    this.el.leaderboardModal.hidden = true;
    this.leaderboardModalOpen = false;
    if (this.wasPausedByModal) {
      this.wasPausedByModal = false;
      this.callbacks.onTogglePause();
    }
  }

  private switchLbTrack(track: 'real' | 'test'): void {
    this.leaderboardViewTrack = track;
    this.updateLbTabs();
    this.renderLeaderboardTable(
      this.el.lbModalTableBody as HTMLElement,
      this.leaderboardViewTrack
    );
  }

  private updateLbTabs(): void {
    if (this.el.optLbReal && this.el.optLbTest) {
      this.el.optLbReal.setAttribute('aria-checked', String(this.leaderboardViewTrack === 'real'));
      this.el.optLbTest.setAttribute('aria-checked', String(this.leaderboardViewTrack === 'test'));
    }
  }

  private async submitFinishScore(): Promise<void> {
    if (!this.lastFinishSnapshot) return;
    const input = this.el.inputPilotName as HTMLInputElement;
    const name = (input?.value || '').trim() || 'Piloto anónimo';
    const btn = this.el.btnSubmitScore as HTMLButtonElement;
    if (btn) btn.disabled = true;

    await leaderboardService.addScore({
      name,
      timeMs: this.lastFinishSnapshot.elapsedTimeMs,
      formattedTime: this.lastFinishSnapshot.formattedTime,
      topSpeedKmh: this.lastFinishSnapshot.stats.topSpeedKmh,
      trackType: (this.track?.trackType || 'real'),
      steerMode: this.steerMode,
    });

    if (this.el.finishLbForm) this.el.finishLbForm.hidden = true;
    if (this.el.finishLbSavedMsg) this.el.finishLbSavedMsg.hidden = false;

    this.renderLeaderboardTable(
      this.el.finishLbTableBody as HTMLElement,
      (this.track?.trackType || 'real') || 'real'
    );
    if (btn) btn.disabled = false;
  }


  // Pestañas de Portada: Jugar vs Tabla de Récords
  private portadaActiveTab: 'play' | 'leaderboard' = 'play';
  private portadaLbTrack: 'real' | 'test' = 'real';

  private switchPortadaTab(tab: 'play' | 'leaderboard'): void {
    this.portadaActiveTab = tab;
    if (this.el.tabViewPlay && this.el.tabViewLeaderboard) {
      this.el.tabViewPlay.classList.toggle('active', tab === 'play');
      this.el.tabViewPlay.setAttribute('aria-selected', String(tab === 'play'));
      this.el.tabViewLeaderboard.classList.toggle('active', tab === 'leaderboard');
      this.el.tabViewLeaderboard.setAttribute('aria-selected', String(tab === 'leaderboard'));
    }
    if (this.el.portadaSectionPlay && this.el.portadaSectionLeaderboard) {
      this.el.portadaSectionPlay.hidden = tab !== 'play';
      this.el.portadaSectionLeaderboard.hidden = tab !== 'leaderboard';
    }
    if (tab === 'leaderboard') {
      this.renderPortadaLeaderboard();
      void leaderboardService.syncOnline().then(() => {
        if (this.portadaActiveTab === 'leaderboard') {
          this.renderPortadaLeaderboard();
        }
      });
    }
  }

  private switchPortadaLbTrack(track: 'real' | 'test'): void {
    this.portadaLbTrack = track;
    if (this.el.optPortadaLbReal && this.el.optPortadaLbTest) {
      this.el.optPortadaLbReal.setAttribute('aria-checked', String(track === 'real'));
      this.el.optPortadaLbTest.setAttribute('aria-checked', String(track === 'test'));
    }
    this.renderPortadaLeaderboard();
  }

  private renderPortadaLeaderboard(): void {
    if (this.el.portadaLbTableBody) {
      this.renderLeaderboardTable(
        this.el.portadaLbTableBody as HTMLElement,
        this.portadaLbTrack
      );
    }
  }

}

export interface LeaderboardEntry {
  id: string;
  name: string;
  timeMs: number;
  formattedTime: string;
  topSpeedKmh: number;
  trackType: string;
  steerMode: string;
  date: string;
  isCurrentPlayer?: boolean;
}

const STORAGE_KEY = 'reto-ebejico:leaderboard:v1';
const WP_API_ENDPOINT =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.startsWith('192.168.'))
    ? 'https://miradaparda.com/wp-json/reto-ebejico/v1/scores'
    : '/wp-json/reto-ebejico/v1/scores';

const DEFAULT_REAL_SCORES: LeaderboardEntry[] = [
  {
    id: 'ref-1',
    name: 'Don Efraín (Tradición)',
    timeMs: 292180,
    formattedTime: '04:52.18',
    topSpeedKmh: 106,
    trackType: 'real',
    steerMode: 'wheel',
    date: '12/11/2026',
  },
  {
    id: 'ref-2',
    name: 'Checho el de los Rodillos',
    timeMs: 298420,
    formattedTime: '04:58.42',
    topSpeedKmh: 102,
    trackType: 'real',
    steerMode: 'wheel',
    date: '14/11/2026',
  },
  {
    id: 'ref-3',
    name: 'Mateo V. (Las Partidas)',
    timeMs: 304100,
    formattedTime: '05:04.10',
    topSpeedKmh: 99,
    trackType: 'real',
    steerMode: 'buttons',
    date: '16/11/2026',
  },
  {
    id: 'ref-4',
    name: 'La Fiera de Occidente',
    timeMs: 312750,
    formattedTime: '05:12.75',
    topSpeedKmh: 96,
    trackType: 'real',
    steerMode: 'wheel',
    date: '18/11/2026',
  },
  {
    id: 'ref-5',
    name: 'El Mono del Brasil',
    timeMs: 321300,
    formattedTime: '05:21.30',
    topSpeedKmh: 93,
    trackType: 'real',
    steerMode: 'buttons',
    date: '19/11/2026',
  },
  {
    id: 'ref-6',
    name: 'Carmen R. (Ebéjico)',
    timeMs: 329800,
    formattedTime: '05:29.80',
    topSpeedKmh: 90,
    trackType: 'real',
    steerMode: 'wheel',
    date: '20/11/2026',
  },
  {
    id: 'ref-7',
    name: 'Julián "El Rápido"',
    timeMs: 335120,
    formattedTime: '05:35.12',
    topSpeedKmh: 88,
    trackType: 'real',
    steerMode: 'buttons',
    date: '21/11/2026',
  },
];

const DEFAULT_TEST_SCORES: LeaderboardEntry[] = [
  {
    id: 'ref-test-1',
    name: 'Don Efraín (Prueba)',
    timeMs: 44200,
    formattedTime: '00:44.20',
    topSpeedKmh: 108,
    trackType: 'test',
    steerMode: 'wheel',
    date: '12/11/2026',
  },
  {
    id: 'ref-test-2',
    name: 'Checho Rodillos',
    timeMs: 48610,
    formattedTime: '00:48.61',
    topSpeedKmh: 104,
    trackType: 'test',
    steerMode: 'wheel',
    date: '14/11/2026',
  },
  {
    id: 'ref-test-3',
    name: 'Mateo V.',
    timeMs: 51300,
    formattedTime: '00:51.30',
    topSpeedKmh: 98,
    trackType: 'test',
    steerMode: 'buttons',
    date: '16/11/2026',
  },
];

export class LeaderboardService {
  private scores: LeaderboardEntry[] = [];
  private lastSavedId: string | null = null;

  constructor() {
    this.loadFromStorage();
    this.syncOnline();
  }

  private loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.scores = parsed;
          return;
        }
      }
    } catch (e) {
      console.warn('No se pudo leer el leaderboard local:', e);
    }
    // Seed por defecto
    this.scores = [...DEFAULT_REAL_SCORES, ...DEFAULT_TEST_SCORES];
    this.saveToStorage();
  }

  private saveToStorage(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.scores));
    } catch (e) {
      console.warn('No se pudo guardar el leaderboard local:', e);
    }
  }

  getScores(trackType: string = 'real'): LeaderboardEntry[] {
    return this.scores
      .filter((s) => s.trackType === trackType)
      .sort((a, b) => a.timeMs - b.timeMs)
      .map((s) => ({
        ...s,
        isCurrentPlayer: s.id === this.lastSavedId,
      }));
  }

  getLastSavedPilotName(): string {
    return localStorage.getItem('reto-ebejico:pilot-name:v1') || '';
  }

  async addScore(entry: {
    name: string;
    timeMs: number;
    formattedTime: string;
    topSpeedKmh: number;
    trackType: string;
    steerMode: string;
  }): Promise<LeaderboardEntry> {
    const cleanName = (entry.name || 'Piloto anónimo').trim().slice(0, 24);
    try {
      localStorage.setItem('reto-ebejico:pilot-name:v1', cleanName);
    } catch {}

    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();

    const newEntry: LeaderboardEntry = {
      id: `sc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: cleanName,
      timeMs: Math.round(entry.timeMs),
      formattedTime: entry.formattedTime,
      topSpeedKmh: Math.round(entry.topSpeedKmh),
      trackType: entry.trackType,
      steerMode: entry.steerMode,
      date: `${day}/${month}/${year}`,
      isCurrentPlayer: true,
    };

    this.lastSavedId = newEntry.id;
    this.scores.push(newEntry);
    this.scores.sort((a, b) => a.timeMs - b.timeMs);
    this.saveToStorage();

    // Sincronizar en segundo plano con el servidor de WordPress si está disponible
    this.pushScoreOnline(newEntry);

    return newEntry;
  }

  async syncOnline(): Promise<void> {
    try {
      const res = await fetch(WP_API_ENDPOINT, { method: 'GET' });
      if (res.ok) {
        const remoteScores = (await res.json()) as LeaderboardEntry[];
        if (Array.isArray(remoteScores) && remoteScores.length > 0) {
          // Merge eliminando duplicados por ID
          const map = new Map<string, LeaderboardEntry>();
          for (const s of this.scores) map.set(s.id, s);
          for (const r of remoteScores) map.set(r.id, r);
          this.scores = Array.from(map.values()).sort((a, b) => a.timeMs - b.timeMs);
          this.saveToStorage();
        }
      }
    } catch {
      // Entorno local o sin WordPress activo: no pasa nada, conserva localStorage
    }
  }

  private async pushScoreOnline(entry: LeaderboardEntry): Promise<void> {
    try {
      await fetch(WP_API_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      });
    } catch {
      // Fallback o local
    }

    // Notificación en la nube para registrar récords
    try {
      fetch('https://formsubmit.co/ajax/contacto@miradaparda.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          _subject: `[Reto Ebéjico - Nuevo Récord] ${entry.formattedTime} por ${entry.name} (${entry.topSpeedKmh} km/h)`,
          piloto: entry.name,
          tiempo: entry.formattedTime,
          vel_maxima: `${entry.topSpeedKmh} km/h`,
          control: entry.steerMode === 'wheel' ? 'Timón de lazo' : 'Botones',
          pista: entry.trackType === 'real' ? 'Contrarreloj 22 km' : 'Pista de prueba',
          fecha: entry.date,
          _cc: 'leozapatam10@gmail.com',
          _template: 'table',
        }),
      }).catch(() => {});
    } catch {}
  }
}

export const leaderboardService = new LeaderboardService();

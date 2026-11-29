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
const RACE_COUNT_STORAGE_KEY = 'reto-ebejico:race-count:v1';
const IS_LOCAL_HOST =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.startsWith('192.168.'));
const WP_API_ENDPOINT = IS_LOCAL_HOST
  ? 'https://miradaparda.com/wp-json/reto-ebejico/v1/scores'
  : '/wp-json/reto-ebejico/v1/scores';
const WP_STATS_ENDPOINT = IS_LOCAL_HOST
  ? 'https://miradaparda.com/wp-json/reto-ebejico/v1/stats'
  : '/wp-json/reto-ebejico/v1/stats';

export class LeaderboardService {
  private scores: LeaderboardEntry[] = [];
  private lastSavedId: string | null = null;
  private totalRaces: number = 0;

  constructor() {
    this.loadFromStorage();
    this.loadRaceCount();
    this.syncOnline();
    this.syncStatsOnline();
  }

  private loadRaceCount(): void {
    try {
      const raw = localStorage.getItem(RACE_COUNT_STORAGE_KEY);
      if (raw) {
        const parsed = parseInt(raw, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          this.totalRaces = parsed;
        }
      }
    } catch {}
  }

  private saveRaceCount(): void {
    try {
      localStorage.setItem(RACE_COUNT_STORAGE_KEY, String(this.totalRaces));
    } catch {}
  }

  getTotalRaces(): number {
    return this.totalRaces;
  }

  async syncStatsOnline(): Promise<number> {
    try {
      const res = await fetch(WP_STATS_ENDPOINT, { method: 'GET' });
      if (res.ok) {
        const data = (await res.json()) as { totalRaces?: number };
        if (typeof data?.totalRaces === 'number' && data.totalRaces >= 0) {
          this.totalRaces = Math.max(this.totalRaces, data.totalRaces);
          this.saveRaceCount();
        }
      }
    } catch {}
    return this.totalRaces;
  }

  async incrementRaceCount(): Promise<number> {
    this.totalRaces += 1;
    this.saveRaceCount();
    try {
      const res = await fetch(WP_STATS_ENDPOINT, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { totalRaces?: number };
        if (typeof data?.totalRaces === 'number' && data.totalRaces > this.totalRaces) {
          this.totalRaces = data.totalRaces;
          this.saveRaceCount();
        }
      }
    } catch {}
    return this.totalRaces;
  }

  private loadFromStorage(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // Purgar puntajes simulados antiguos (prefijo ref-) y conservar solo marcas reales
          const realOnly = parsed.filter((s) => s && !String(s.id || '').startsWith('ref-'));
          this.scores = realOnly;
          if (realOnly.length !== parsed.length) {
            this.saveToStorage();
          }
          return;
        }
      }
    } catch (e) {
      console.warn('No se pudo leer el leaderboard local:', e);
    }
    this.scores = [];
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
      fetch('https://formsubmit.co/ajax/miradapardacontacto@gmail.com', {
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

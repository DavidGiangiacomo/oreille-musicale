import type { InstrumentId, NoteEvent } from '../core/exercise/rendition';
import { renditionDuration } from '../core/exercise/rendition';
import type { ClockReading } from '../core/rhythm/taps';
import type { AudioEngine, PlaybackHandle } from './engine';

/**
 * Moteur silencieux pour les tests de bout en bout (docs/DESIGN.md §10.10) : rien
 * n'est chargé ni joué, mais les durées sont respectées, si bien que le temps de
 * réponse se mesure comme avec le vrai moteur. Son horloge audio suit
 * `performance.now()`, sans latence de sortie.
 */
export class FakeAudioEngine implements AudioEngine {
  readonly played: NoteEvent[][] = [];
  /** Début de chaque lecture, sur l'horloge de `performance.now()` (ms). */
  readonly startedAt: number[] = [];
  readonly #origin = performance.now();
  #loaded = new Set<InstrumentId>();
  #running = false;

  get running(): boolean {
    return this.#running;
  }

  unlock(): Promise<void> {
    this.#running = true;
    return Promise.resolve();
  }

  load(instrument: InstrumentId, onProgress?: (ratio: number) => void): Promise<void> {
    this.#loaded.add(instrument);
    onProgress?.(1);
    return Promise.resolve();
  }

  isLoaded(instrument: InstrumentId): boolean {
    return this.#loaded.has(instrument);
  }

  play(notes: readonly NoteEvent[]): PlaybackHandle {
    this.played.push([...notes]);
    const now = performance.now();
    this.startedAt.push(now);
    const duration = renditionDuration(notes);
    return {
      startTime: (now - this.#origin) / 1000,
      duration,
      notesEndAt: now + duration * 1000,
      finished: Promise.resolve(),
      stop: () => {},
    };
  }

  stopAll(): void {}

  suspend(): Promise<void> {
    this.#running = false;
    return Promise.resolve();
  }

  setVolume(): void {}

  clockReading(): ClockReading {
    const now = performance.now();
    const contextTime = (now - this.#origin) / 1000;
    return {
      performanceTime: now,
      contextTime,
      output: { contextTime, performanceTime: now },
      baseLatency: 0,
      outputLatency: 0,
    };
  }
}

import { useEffect, useRef } from 'react';
import type { PlaybackHandle } from '../../audio';
import type { NoteEvent } from '../../core/exercise/rendition';
import { clockOrigins, type ClockOrigins, type ClockReading } from '../../core/rhythm/taps';
import { audioEngine } from '../audio';
import type { Tap } from './TapPad';

/** Une lecture avec ses frappes, et de quoi les situer sur l'horloge des sons (§12.8). */
export interface Recording {
  taps: Tap[];
  readings: ClockReading[];
  origins: ClockOrigins;
  /** Début de la lecture sur l'horloge audio, en secondes. */
  startTime: number;
}

/** Instant (`performance.now()`, ms) où un son planifié à `seconds` du début est joué. */
export function recordingMs(recording: Recording, seconds: number): number {
  return recording.origins.scheduledMs + (recording.startTime + seconds) * 1000;
}

interface Running {
  handle: PlaybackHandle;
  taps: Tap[];
  readings: ClockReading[];
  frame: number;
  timer: number;
}

/**
 * Joue des clics et recueille les frappes, avec des relevés des deux horloges tout au
 * long de la lecture : le plus juste l'emportera (`clockOrigins`). La lecture s'arrête
 * d'elle-même `endSeconds` après son début, ou à l'appel de `stop`.
 */
export function useTapRecorder() {
  const running = useRef<Running | null>(null);

  function read(current: Running) {
    const reading = audioEngine.clockReading();
    if (reading) current.readings.push(reading);
  }

  function stop() {
    const current = running.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    window.clearTimeout(current.timer);
    current.handle.stop();
    running.current = null;
  }

  useEffect(() => () => stop(), []);

  /** Lance la lecture ; false si l'horloge audio est illisible (son non démarré). */
  function start(
    events: readonly NoteEvent[],
    endSeconds: number,
    onEnd: (recording: Recording | null) => void,
  ): boolean {
    stop();
    const handle = audioEngine.play(events);
    const current: Running = { handle, taps: [], readings: [], frame: 0, timer: 0 };
    read(current);
    const origins = clockOrigins(current.readings);
    if (!origins) {
      handle.stop();
      return false;
    }
    running.current = current;
    const loop = () => {
      read(current);
      current.frame = requestAnimationFrame(loop);
    };
    current.frame = requestAnimationFrame(loop);
    const end = origins.scheduledMs + (handle.startTime + endSeconds) * 1000;
    current.timer = window.setTimeout(
      () => {
        cancelAnimationFrame(current.frame);
        read(current);
        running.current = null;
        const final = clockOrigins(current.readings);
        onEnd(
          final
            ? {
                taps: current.taps,
                readings: current.readings,
                origins: final,
                startTime: handle.startTime,
              }
            : null,
        );
      },
      Math.max(0, end - performance.now()) + 50,
    );
    return true;
  }

  function tap(value: Tap) {
    const current = running.current;
    if (!current) return;
    current.taps.push(value);
    read(current);
  }

  return { start, stop, tap };
}

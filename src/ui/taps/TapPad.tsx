import { useEffect, useEffectEvent, useRef } from 'react';
import type { TapInput } from './latencyRuns';

export interface Tap {
  /** Horodatage de l'événement, sur l'horloge de `performance.now()` (ms). */
  time: number;
  input: TapInput;
}

const FLASH_MS = 90;

function inputOf(pointerType: string): TapInput {
  return pointerType === 'mouse' || pointerType === 'pen' ? pointerType : 'touch';
}

/**
 * Pavé de frappe (§12.5, §12.8) : on y tape du doigt, ou avec la barre d'espace. Aucun
 * son à la frappe, qui arriverait en retard ; le pavé s'allume, c'est tout. L'instant
 * retenu est celui de l'événement, pas celui de son traitement.
 */
export function TapPad({
  active,
  onTap,
  label,
}: {
  active: boolean;
  onTap: (tap: Tap) => void;
  label: string;
}) {
  const pad = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  function tap(time: number, input: TapInput) {
    onTap({ time, input });
    // Directement sur le pavé : pas de rendu React à chaque frappe.
    const element = pad.current;
    if (!element) return;
    element.dataset.lit = 'true';
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => delete element.dataset.lit, FLASH_MS);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.code !== 'Space' && event.key !== ' ') return;
    // Ni défilement, ni bouton activé par la barre d'espace.
    event.preventDefault();
    if (!event.repeat) tap(event.timeStamp, 'keyboard');
  });

  useEffect(() => {
    if (!active) return;
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [active]);

  return (
    <div
      ref={pad}
      onPointerDown={(event) => {
        if (!active) return;
        event.preventDefault();
        tap(event.timeStamp, inputOf(event.pointerType));
      }}
      onContextMenu={(event) => event.preventDefault()}
      data-active={active}
      className="flex min-h-56 touch-none items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-100 p-4 text-center text-lg font-medium text-slate-600 transition-colors duration-75 select-none data-[active=true]:border-solid data-[active=true]:border-amber-500 data-[active=true]:bg-amber-50 data-[active=true]:text-slate-900 data-[lit=true]:bg-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:data-[active=true]:bg-amber-950 dark:data-[active=true]:text-slate-100 dark:data-[lit=true]:bg-amber-500"
    >
      {label}
    </div>
  );
}

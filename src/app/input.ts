export interface InputHandlers {
  step(dx: number, dy: number): void;
  wait(): void;
  number(n: number): void;
  cycle(): void;
  confirm(): void;
  cancel(): void;
  restart(): void;
  /** the status window */
  sheet(): void;
  hover(e: MouseEvent): void;
  click(e: MouseEvent): void;
  wheel(delta: number): void;
}

const STEP_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0],
  KeyQ: [-1, -1], KeyE: [1, -1], KeyZ: [-1, 1], KeyC: [1, 1],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0],
  Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
};

/**
 * Keyboard and mouse: 8-way steps (arrows, WASD+QEZC, numpad), 1–4 skills or picks, Tab/Enter/Esc for aiming.
 * Returns the step key held down right now (the last pressed), so the game can keep walking without the OS key repeat's pause.
 */
export function bindInput(h: InputHandlers): () => [number, number] | null {
  const held: string[] = [];
  addEventListener('keyup', (e) => { const i = held.indexOf(e.code); if (i >= 0) held.splice(i, 1); });
  addEventListener('blur', () => { held.length = 0; });
  addEventListener('keydown', (e) => {
    const step = STEP_KEYS[e.code];
    if (step) {
      e.preventDefault();
      if (e.repeat) return;
      if (!held.includes(e.code)) held.push(e.code);
      h.step(step[0], step[1]);
      return;
    }
    if (e.code === 'Space' || e.code === 'Numpad5' || e.code === 'Period') { e.preventDefault(); h.wait(); return; }
    const digit = /^Digit([1-4])$/.exec(e.code);
    if (digit) { h.number(Number(digit[1])); return; }
    if (e.code === 'Tab') { e.preventDefault(); h.cycle(); return; }
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { h.confirm(); return; }
    if (e.code === 'Escape') { h.cancel(); return; }
    if (e.code === 'KeyR') h.restart();
    if (e.code === 'KeyI') h.sheet();
  });
  addEventListener('mousemove', h.hover);
  addEventListener('mousedown', (e) => { if (e.button === 0) h.click(e); else if (e.button === 2) h.cancel(); });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => h.wheel(e.deltaY), { passive: true });
  return () => {
    const code = held[held.length - 1];
    return code ? STEP_KEYS[code] ?? null : null;
  };
}

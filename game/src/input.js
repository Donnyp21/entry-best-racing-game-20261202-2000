// Keyboard and pointer input. Held keys drive the car; one-shot presses
// (start, restart, pause, mute) are latched as bit flags and consumed once by
// the game loop, so a press between frames is never lost or doubled.

export const ACT_START = 1;
export const ACT_RESTART = 2;
export const ACT_PAUSE = 4;
export const ACT_MUTE = 8;

const GAME_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyR', 'KeyM',
]);

export function makeInput(target) {
  const held = new Set();
  let latched = 0;
  let pointerHeld = false;

  function latchFor(code) {
    if (code === 'Space' || code === 'Enter') latched |= ACT_START;
    if (code === 'KeyR') latched |= ACT_RESTART;
    if (code === 'KeyP' || code === 'Escape') latched |= ACT_PAUSE;
    if (code === 'KeyM') latched |= ACT_MUTE;
  }

  window.addEventListener('keydown', (ev) => {
    if (GAME_KEYS.has(ev.code)) ev.preventDefault();
    if (!ev.repeat) latchFor(ev.code);
    held.add(ev.code);
  });
  window.addEventListener('keyup', (ev) => {
    held.delete(ev.code);
  });
  window.addEventListener('blur', () => held.clear());
  target.addEventListener('pointerdown', () => {
    pointerHeld = true;
    latched |= ACT_START;
  });
  window.addEventListener('pointerup', () => { pointerHeld = false; });

  /** The player's driving controls right now. steer is -1 (left) .. 1 (right). */
  function read() {
    const left = held.has('ArrowLeft') || held.has('KeyA');
    const right = held.has('ArrowRight') || held.has('KeyD');
    return {
      up: held.has('ArrowUp') || held.has('KeyW') || pointerHeld,
      down: held.has('ArrowDown') || held.has('KeyS'),
      left,
      right,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
    };
  }

  /** Take the latched one-shot actions (reading them clears the latch). */
  function takeActions() {
    const out = latched;
    latched = 0;
    return out;
  }

  return { read, takeActions };
}

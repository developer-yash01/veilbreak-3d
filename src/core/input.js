// Unified Keyboard (P1 WASD+FGH+Space+E+Q, P2 Arrows+JKL+Shift+O+U) & Gamepad InputFrame source

const ACTIONS = ['punch', 'kick', 'grab', 'dodge', 'special', 'burst'];
const PREVENT_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

const KEYMAPS = [
  {
    right: ['KeyD'], left: ['KeyA'], far: ['KeyW'], near: ['KeyS'], crouch: ['KeyS'],
    punch: ['KeyF'], kick: ['KeyG'], grab: ['KeyH'], dodge: ['Space'], special: ['KeyE'], burst: ['KeyQ'],
  },
  {
    right: ['ArrowRight'], left: ['ArrowLeft'], far: ['ArrowUp'], near: ['ArrowDown'], crouch: ['ArrowDown'],
    punch: ['KeyJ'], kick: ['KeyK'], grab: ['KeyL'], dodge: ['ShiftRight', 'ShiftLeft'], special: ['KeyO'], burst: ['KeyU'],
  },
];

// Standard Gamepad button mapping (X=punch, A=kick, B=grab, RB/LB=dodge, Y=special, LT/RT=burst)
const PAD_MAP = {
  punch: [2],
  kick: [0],
  grab: [1],
  dodge: [4, 5],
  special: [3],
  burst: [6, 7],
};

function hasAny(codes, set) {
  for (let i = 0; i < codes.length; i++) {
    if (set.has(codes[i])) return true;
  }
  return false;
}

export function createInput() {
  const heldKeys = new Set();
  const pressedKeys = new Set();
  const prevPadButtons = [new Set(), new Set()];

  let onPause = null;
  let onMute = null;

  function onKeyDown(e) {
    if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
    if (e.repeat) return;

    if (e.code === 'Escape') {
      if (typeof onPause === 'function') onPause();
      return;
    }
    if (e.code === 'KeyM') {
      if (typeof onMute === 'function') onMute();
      return;
    }

    if (!heldKeys.has(e.code)) pressedKeys.add(e.code);
    heldKeys.add(e.code);
  }

  function onKeyUp(e) {
    heldKeys.delete(e.code);
  }

  function onBlur() {
    heldKeys.clear();
    pressedKeys.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  function pollSide(side, facing, pad) {
    const map = KEYMAPS[side];
    let worldX = (hasAny(map.right, heldKeys) ? 1 : 0) - (hasAny(map.left, heldKeys) ? 1 : 0);
    let dirZ = (hasAny(map.near, heldKeys) ? 1 : 0) - (hasAny(map.far, heldKeys) ? 1 : 0);
    let crouch = hasAny(map.crouch, heldKeys);

    const pressed = {};
    const held = {};
    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i];
      pressed[a] = hasAny(map[a], pressedKeys);
      held[a] = hasAny(map[a], heldKeys);
    }

    // Merge Gamepad if connected
    if (pad) {
      const axX = pad.axes?.[0] ?? 0;
      const axY = pad.axes?.[1] ?? 0;
      if (Math.abs(axX) > 0.35) worldX = axX > 0 ? 1 : -1;
      if (Math.abs(axY) > 0.35) {
        dirZ = axY > 0 ? 1 : -1;
        if (axY > 0.55) crouch = true;
      }
      if (pad.buttons?.[15]?.pressed) worldX = 1;
      if (pad.buttons?.[14]?.pressed) worldX = -1;
      if (pad.buttons?.[13]?.pressed) { dirZ = 1; crouch = true; }
      if (pad.buttons?.[12]?.pressed) dirZ = -1;

      const prevSet = prevPadButtons[side];
      const nextSet = new Set();
      for (let i = 0; i < ACTIONS.length; i++) {
        const a = ACTIONS[i];
        const idxs = PAD_MAP[a];
        const isDown = idxs.some((bi) => Boolean(pad.buttons?.[bi]?.pressed));
        if (isDown) {
          nextSet.add(a);
          held[a] = true;
          if (!prevSet.has(a)) pressed[a] = true;
        }
      }
      prevPadButtons[side] = nextSet;
    }

    return {
      moveX: worldX * facing,
      crouch,
      dirZ,
      pressed,
      held,
    };
  }

  function getFrames(snapshot = null) {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads
      ? Array.from(navigator.getGamepads() || []).filter(Boolean)
      : [];

    const f0 = snapshot?.fighters?.[0]?.facing ?? 1;
    const f1 = snapshot?.fighters?.[1]?.facing ?? -1;

    const frame0 = pollSide(0, f0, pads[0] || null);
    const frame1 = pollSide(1, f1, pads[1] || null);
    pressedKeys.clear();
    return [frame0, frame1];
  }

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  }

  return {
    getFrames,
    setPauseCallback: (fn) => { onPause = fn; },
    setMuteCallback: (fn) => { onMute = fn; },
    dispose,
  };
}
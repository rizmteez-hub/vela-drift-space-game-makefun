// Unified keyboard, pointer steering, clickable HUD buttons, and star-map click target handling.

import { VIEW } from './config.js';

export function createInput(canvas, handlers) {
  const keys = new Set();
  const state = {
    left: false,
    right: false,
    thrust: false,
    brake: false,
    aimAngle: null,
    pointerDown: false,
    pointerDrive: false,
    mouseX: VIEW.width / 2,
    mouseY: VIEW.height / 2,
    buttons: [], // populated by renderHud each frame: [{ id, x, y, w, h }]
  };

  function toLogicalCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * VIEW.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * VIEW.height;
    return { x, y };
  }

  function syncHeld() {
    state.left = keys.has('KeyA') || keys.has('ArrowLeft');
    state.right = keys.has('KeyD') || keys.has('ArrowRight');
    state.thrust = keys.has('KeyW') || keys.has('ArrowUp') || state.pointerDown;
    state.brake = keys.has('KeyS') || keys.has('ArrowDown') || keys.has('ShiftLeft') || keys.has('ShiftRight');
  }

  window.addEventListener('keydown', (e) => {
    handlers.onAnyInput?.();
    keys.add(e.code);
    syncHeld();
    if (e.code === 'KeyW' || e.code === 'ArrowUp') {
      handlers.onMovementKey?.();
    }
    if (e.code === 'Space') {
      e.preventDefault();
      handlers.onScan();
    } else if (e.code === 'KeyE') {
      e.preventDefault();
      handlers.onInteract();
    } else if (e.code === 'KeyM' || e.code === 'Tab') {
      e.preventDefault();
      handlers.onToggleMap();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      handlers.onToggleMute();
    } else if (e.code === 'Enter') {
      e.preventDefault();
      handlers.onStartOrConfirm();
    } else if (e.code === 'Escape') {
      handlers.onEscape();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    syncHeld();
  });

  window.addEventListener('blur', () => {
    keys.clear();
    state.pointerDown = false;
    state.pointerDrive = false;
    syncHeld();
  });

  function findHitButton(x, y) {
    for (let i = state.buttons.length - 1; i >= 0; i -= 1) {
      const b = state.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    handlers.onAnyInput?.();
    const pt = toLogicalCoords(e.clientX, e.clientY);
    state.mouseX = pt.x;
    state.mouseY = pt.y;

    const hit = findHitButton(pt.x, pt.y);
    if (hit) {
      handlers.onHudClick(hit.id, hit.payload);
      return;
    }

    if (handlers.onCanvasClick(pt.x, pt.y)) return;

    state.pointerDown = true;
    state.pointerDrive = true;
    state.aimAngle = Math.atan2(pt.y - VIEW.height / 2, pt.x - VIEW.width / 2);
    syncHeld();
  });

  canvas.addEventListener('pointermove', (e) => {
    const pt = toLogicalCoords(e.clientX, e.clientY);
    state.mouseX = pt.x;
    state.mouseY = pt.y;
    canvas.style.cursor = findHitButton(pt.x, pt.y) ? 'pointer' : 'crosshair';
    if (state.pointerDown) {
      state.aimAngle = Math.atan2(pt.y - VIEW.height / 2, pt.x - VIEW.width / 2);
    }
  });

  const clearPointer = () => {
    state.pointerDown = false;
    state.pointerDrive = false;
    state.aimAngle = null;
    syncHeld();
  };
  window.addEventListener('pointerup', clearPointer);
  window.addEventListener('pointercancel', clearPointer);

  return state;
}

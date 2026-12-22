// Minimal state machine (learned from YIERBUBU main.ts, core only):
// global input -> key depths / mouse offset / button depths -> rAF draw.
// No character switching, no idle mini-games, no accessories.
import './style.css';
import { scene } from './drawUtils';
import { keyForCode, keyPosition, type KeyPlacement } from './keyboard';
import {
  addMouseClickEffect, emptyMouseButtonDepths, mouseHomeFor,
  type MouseButton, type MouseClickEffect,
} from './mouse';
import { addCanvasKeyProjection, type CanvasKeyProjection } from './keyProjection';
import { drawScene, DEVICES_FACE_PET, LAYOUT } from './scene';

type PetAction =
  | { kind: 'key' | 'backgroundKey'; code: string; down: boolean }
  | { kind: 'mouse'; dx: number; dy: number }
  | { kind: 'mouseButton'; button: MouseButton; down: boolean }
  | { kind: 'activity' }
  | { kind: 'reset' };

interface TauriGlobal {
  window: { getCurrentWindow(): { listen<T>(e: string, cb: (ev: { payload: T }) => void): Promise<() => void> } };
  core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
}
const tauri = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;
if (tauri) document.documentElement.classList.add('desktop-pet');

const canvas = document.querySelector<HTMLCanvasElement>('#bear-scene')!;
const ctx = canvas.getContext('2d')!;

// --- core state -----------------------------------------------------------
const depths = new Map<KeyPlacement, number>();
const held = new Set<KeyPlacement>();
const home = mouseHomeFor(LAYOUT);
const mouse = { ...home };
const buttons = { ...emptyMouseButtonDepths };
const buttonHeld: Record<MouseButton, boolean> = { left: false, right: false, middle: false };
const projections: CanvasKeyProjection[] = [];
const clickEffects: MouseClickEffect[] = [];
let lastKeyAt = 0;
const lastKeyByHand: Partial<Record<'left' | 'right', { key: KeyPlacement; at: number }>> = {};
let lastAnyKey: { key: KeyPlacement; at: number } | undefined;
let lastMouseAt = 0;
let petUntil = 0;
let scale = 1;

function onKey(code: string, down: boolean): void {
  const key = keyForCode(code, LAYOUT);
  if (!key) return;
  const now = performance.now();
  if (down) {
    if (!held.has(key)) {
      held.add(key);
      addCanvasKeyProjection(projections, key, 'warm', DEVICES_FACE_PET, LAYOUT);
    }
    lastKeyAt = now;
    const hand = keyPosition(key, DEVICES_FACE_PET).hand;
    lastKeyByHand[hand] = { key, at: now };
    lastAnyKey = { key, at: now };
  } else {
    held.delete(key);
  }
}

function onMouseDelta(dx: number, dy: number): void {
  // Same pad limits as upstream: accumulate around home, clamp small.
  mouse.x = Math.max(home.x - 10, Math.min(home.x + 10, mouse.x + dx * 0.35));
  mouse.y = Math.max(home.y - 12, Math.min(home.y + 12, mouse.y + dy * 0.35));
  lastMouseAt = performance.now();
}

function onMouseButton(button: MouseButton, down: boolean): void {
  buttonHeld[button] = down;
  lastMouseAt = performance.now();
  if (down) addMouseClickEffect(clickEffects, button, mouse, DEVICES_FACE_PET);
}

function onReset(): void {
  held.clear();
  buttonHeld.left = buttonHeld.right = buttonHeld.middle = false;
}

// --- input sources --------------------------------------------------------
// Background (other apps focused): Rust Raw Input hook via Tauri event.
void tauri?.window.getCurrentWindow().listen<PetAction>('pet-input', ({ payload }) => {
  switch (payload.kind) {
    case 'key':
    case 'backgroundKey': onKey(payload.code, payload.down); break;
    case 'mouse': onMouseDelta(payload.dx, payload.dy); break;
    case 'mouseButton': onMouseButton(payload.button, payload.down); break;
    case 'reset': onReset(); break;
    case 'activity': break;
  }
});
// Foreground (pet focused / browser): DOM events. The hook skips foreground
// key-downs, so there is no double reporting.
window.addEventListener('keydown', (e) => { if (!e.repeat) onKey(e.code, true); });
window.addEventListener('keyup', (e) => onKey(e.code, false));
window.addEventListener('blur', onReset);

// --- window interaction: drag, click-pet, wheel scale ---------------------
let dragStart: { x: number; y: number } | null = null;
let dragging = false;
canvas.addEventListener('pointerdown', (e) => {
  dragStart = { x: e.clientX, y: e.clientY };
  dragging = false;
});
canvas.addEventListener('pointermove', (e) => {
  if (dragStart && !dragging && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 4) {
    dragging = true;
    void tauri?.core.invoke('start_pet_dragging').catch(() => undefined);
  }
  if (!tauri && e.movementX !== undefined) onMouseDelta(e.movementX, e.movementY);
});
canvas.addEventListener('pointerup', () => {
  if (dragStart && !dragging) petUntil = performance.now() + 1200; // click: wave
  dragStart = null;
  dragging = false;
});
canvas.addEventListener('wheel', (e) => {
  if (!tauri) return;
  e.preventDefault();
  scale = Math.max(0.6, Math.min(1.6, scale + (e.deltaY < 0 ? 0.05 : -0.05)));
  void tauri.core.invoke('set_scale', { scale }).catch(() => undefined);
}, { passive: false });

// --- settings bootstrap ---------------------------------------------------
interface PetSettings { scale: number; clickThrough: boolean; autostart: boolean }
void tauri?.core.invoke<PetSettings>('get_settings')
  .then((s) => { scale = s.scale || 1; })
  .catch(() => undefined);

// --- render loop ----------------------------------------------------------
function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const box = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(box.width * dpr));
  canvas.height = Math.max(1, Math.round(box.height * dpr));
}
window.addEventListener('resize', resize);
resize();

let lastFrame = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  // Key depths: press ~0.098s to bottom, release ~0.14s back (upstream rates).
  for (const key of new Set([...depths.keys(), ...held])) {
    const target = held.has(key) ? 1 : 0;
    const rate = target ? dt / 0.098 : dt / 0.14;
    const next = Math.max(0, Math.min(1, (depths.get(key) ?? 0) + (target ? rate : -rate)));
    if (next <= 0 && !held.has(key)) depths.delete(key);
    else depths.set(key, next);
  }
  for (const b of ['left', 'right', 'middle'] as MouseButton[]) {
    const target = buttonHeld[b] ? 1 : 0;
    buttons[b] = Math.max(0, Math.min(1, buttons[b] + (target ? dt / 0.07 : -dt / 0.12)));
  }
  // Mouse drifts back home when idle.
  if (now - lastMouseAt > 600) {
    mouse.x += (home.x - mouse.x) * Math.min(1, dt * 5);
    mouse.y += (home.y - mouse.y) * Math.min(1, dt * 5);
  }
  const typing = lastKeyAt > 0 && now - lastKeyAt < 450;
  const mousing = lastMouseAt > 0 && now - lastMouseAt < 350;
  let keysDown = 0;
  for (const d of depths.values()) if (d > 0.3) keysDown++;

  ctx.setTransform(canvas.width / scene.width, 0, 0, canvas.height / scene.height, 0, 0);
  ctx.clearRect(0, 0, scene.width, scene.height);
  drawScene(ctx, {
    pressDepths: depths,
    mouse,
    mouseButtons: buttons,
    projections,
    clickEffects,
    bear: {
      typing: typing && !mousing,
      mousing,
      keysDown,
      buttonDepth: Math.max(buttons.left, buttons.right),
      petAmount: now < petUntil ? 1 : 0,
      mouse,
    },
    paws: {
      mousing,
      lastMouseAt,
      mouse,
      mouseButtons: buttons,
      buttonDepth: Math.max(buttons.left, buttons.right),
      lastKeyByHand: {
        left: lastKeyByHand.left && { ...lastKeyByHand.left, depth: depths.get(lastKeyByHand.left.key) ?? 0 },
        right: lastKeyByHand.right && { ...lastKeyByHand.right, depth: depths.get(lastKeyByHand.right.key) ?? 0 },
      },
      lastAnyKey: lastAnyKey && { ...lastAnyKey, depth: depths.get(lastAnyKey.key) ?? 0 },
    },
  }, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

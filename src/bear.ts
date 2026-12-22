// Mascot bear: user cutout poses behind the keyboard + spring lively layer.
// Layout identical to cutouts v2 (user-approved): bearToScene transform,
// sprite rect (12.5,2,215,215) in bear coords, keyboard back-edge clip.
// Paw sync layer (paws.ts) draws separate fluffy paws over keyboard/mouse;
// frame 1 is the split body layer (pillow hug, side arms erased).
import { clamp, clipAboveKeyboard } from './drawUtils';
import { keyboardCenterX } from './keyboard';
import type { MousePosition } from './mouse';

const cutoutUrls = import.meta.glob('./assets/cutouts/bear_*.png', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;
import bodyUrl from './assets/paws/body.png?url';
let bodyImage = (() => { const img = new Image(); img.src = bodyUrl; return img; })();
export function setBodyImage(img: HTMLImageElement): void { bodyImage = img; }

const cutouts: HTMLImageElement[] = Array.from({ length: 24 }, (_, i) => {
  const img = new Image();
  img.src = cutoutUrls[`./assets/cutouts/bear_${String(i + 1).padStart(2, '0')}.png`] ?? '';
  return img;
});

// For headless preview rendering: inject preloaded images.
export function setCutoutImages(images: HTMLImageElement[]): void {
  for (let i = 0; i < Math.min(24, images.length); i++) cutouts[i] = images[i];
}

export const bearToScene = new DOMMatrix()
  .translate(keyboardCenterX - 7, 318)
  .scale(2)
  .translate(-120, -150);

export interface BearInput {
  typing: boolean;
  mousing: boolean;
  keysDown: number;
  buttonDepth: number;
  /** 0..1, >0.25 triggers pet/click reaction + wave frame. */
  petAmount: number;
  mouse: MousePosition;
}

interface Spring { x: number; v: number }
const spring = (x = 0): Spring => ({ x, v: 0 });
function stepSpring(s: Spring, target: number, stiffness: number, damping: number, dt: number): void {
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += (stiffness * (target - s.x) - damping * s.v) * h;
    s.x += s.v * h;
  }
}

const state = {
  current: 1,
  prev: 1,
  fadeAt: 0,
  lastActiveAt: performance.now(),
  randomFrame: 0,
  randomUntil: 0,
  nextRandomAt: performance.now() + 9000,
  squash: spring(),
  lean: spring(),
  bob: spring(),
  pop: spring(1),
  mouseX: spring(-1),
  mouseY: spring(-1),
  lastAt: performance.now(),
  prevKeysDown: 0,
  prevButton: 0,
  prevPet: 0,
  prevMouse: { x: 0, y: 0 },
  mouseVelX: 0,
  lastKeyImpulseAt: 0,
  nodSide: 1,
};
const randomPool = [5, 10, 19, 23, 24, 15, 14, 4, 17, 18, 16];

function pickFrame(input: BearInput, now: number): number {
  if (input.typing || input.mousing || input.petAmount > 0.05) state.lastActiveAt = now;
  if (input.petAmount > 0.05) return 5; // clicked: blink-wave
  if (input.mousing || input.typing) return 1; // body layer; paws do the work, lean/bob nod along
  if (now - state.lastActiveAt > 180000) return 7; // long idle: sleep
  if (now < state.randomUntil) return state.randomFrame;
  if (now >= state.nextRandomAt && now - state.lastActiveAt > 8000) {
    state.randomFrame = randomPool[Math.floor(Math.random() * randomPool.length)];
    state.randomUntil = now + 3500;
    state.nextRandomAt = now + 14000 + Math.random() * 8000;
    return state.randomFrame;
  }
  if (now % 4300 > 4140) return 5; // quick blink-wave, never frozen
  return now % 7000 > 5800 ? 2 : 1; // pillow hug, occasional head tilt
}

function updateSprings(input: BearInput, frameChanged: boolean, randomAction: boolean, now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - state.lastAt) / 1000));
  state.lastAt = now;
  if (input.keysDown > state.prevKeysDown && now - state.lastKeyImpulseAt > 55) {
    state.lastKeyImpulseAt = now;
    state.nodSide *= -1;
    state.squash.v += 1.2;
    state.bob.v -= 16;
    state.lean.v += state.nodSide * 0.34;
  }
  state.prevKeysDown = input.keysDown;
  if (input.buttonDepth > 0.45 && state.prevButton <= 0.45) {
    state.squash.v += 1.6;
    state.bob.v -= 22;
  }
  state.prevButton = input.buttonDepth;
  if (input.petAmount > 0.25 && state.prevPet <= 0.25) {
    state.squash.v += 2.2;
    state.bob.v -= 30;
    state.pop.v += 0.7;
  }
  state.prevPet = input.petAmount;
  if (frameChanged) {
    state.pop.x = randomAction ? 0.94 : 0.98;
    state.pop.v = randomAction ? 1.6 : 0.8;
    if (randomAction) state.bob.v -= 18;
  }
  const rawVelX = dt > 0 ? (input.mouse.x - state.prevMouse.x) / dt : 0;
  state.prevMouse = { x: input.mouse.x, y: input.mouse.y };
  state.mouseVelX += (rawVelX - state.mouseVelX) * Math.min(1, dt * 14);
  const leanTarget = input.mousing
    ? clamp(state.mouseVelX * 0.00011, -0.07, 0.07) - 0.025
    : input.typing ? Math.sin(now / 300) * 0.018 : 0;
  stepSpring(state.lean, leanTarget, 62, 7.5, dt);
  stepSpring(state.squash, 0, 190, 9.5, dt);
  stepSpring(state.bob, 0, 170, 10, dt);
  stepSpring(state.pop, 1, 150, 10.5, dt);
  if (state.mouseX.x < 0) { state.mouseX.x = input.mouse.x; state.mouseY.x = input.mouse.y; }
  stepSpring(state.mouseX, input.mouse.x, 120, 15, dt);
  stepSpring(state.mouseY, input.mouse.y, 120, 15, dt);
  state.squash.x = clamp(state.squash.x, -0.055, 0.075);
  state.lean.x = clamp(state.lean.x, -0.11, 0.11);
  state.bob.x = clamp(state.bob.x, -6, 4);
  state.pop.x = clamp(state.pop.x, 0.92, 1.06);
}

/** Elastic-lag mouse position for drawing the pink mouse. */
export function laggedMouse(fallback: MousePosition): MousePosition {
  return state.mouseX.x >= 0 ? { x: state.mouseX.x, y: state.mouseY.x } : fallback;
}

/** Force a pose (preview rendering / tests). */
export function forceFrame(frame: number, now: number): void {
  state.prev = state.current;
  state.current = frame;
  state.fadeAt = now - 1000;
  state.lastActiveAt = now;
  state.randomFrame = frame;
  state.randomUntil = now + 60000;
}

export const pawActiveFor = (frame: number): boolean => frame === 1 || frame === 2;

export function drawBear(ctx: CanvasRenderingContext2D, input: BearInput, now: number): number {
  const frameNo = pickFrame(input, now);
  const frameChanged = frameNo !== state.current;
  if (frameChanged) {
    state.prev = state.current;
    state.current = frameNo;
    state.fadeAt = now;
  }
  const fade = Math.min(1, (now - state.fadeAt) / 150);
  const sleeping = frameNo === 7;
  const randomAction = frameNo === state.randomFrame && now < state.randomUntil;
  updateSprings(input, frameChanged, randomAction, now);

  ctx.save();
  clipAboveKeyboard(ctx, 20);
  ctx.transform(bearToScene.a, bearToScene.b, bearToScene.c, bearToScene.d, bearToScene.e, bearToScene.f);
  const breathAmp = sleeping ? 0.014 : 0.010;
  const breathRate = sleeping ? 2600 : 1250;
  const breath = 1 + Math.sin(now / breathRate) * breathAmp;
  const sway = sleeping ? Math.sin(now / 3400) * 0.006
    : Math.sin(now / 1750) * 0.013 + Math.sin(now / 2900 + 1.3) * 0.007;
  const floatY = randomAction ? Math.sin(now / 420) * 1.6 : 0;
  const squash = state.squash.x;
  ctx.translate(120, 217 + state.bob.x + floatY);
  ctx.rotate(sway + state.lean.x);
  ctx.scale(state.pop.x * (1 + squash * 0.55), state.pop.x * breath * (1 - squash));
  ctx.translate(-120, -217);
  const flip = frameNo === 6 && input.mouse.x < 120;
  const drawSprite = (no: number, alpha: number) => {
    const img = no === 1 ? bodyImage : cutouts[no - 1];
    if (!img || !(img.naturalWidth || (img as unknown as { width?: number }).width)) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (flip && no === 6) { ctx.translate(240, 0); ctx.scale(-1, 1); }
    ctx.drawImage(img, 12.5, 2, 215, 215);
    ctx.restore();
  };
  if (fade < 1) drawSprite(state.prev, 1 - fade);
  drawSprite(state.current, fade < 1 ? fade : 1);
  if (sleeping) {
    ctx.save();
    ctx.fillStyle = '#8b7fd4';
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const t = ((now / 2400) + i / 3) % 1;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.85;
      ctx.font = `bold ${11 + t * 13}px sans-serif`;
      ctx.fillText('z', 182 + Math.sin(t * 5 + i) * 5 + t * 14, 58 - t * 44);
    }
    ctx.restore();
  }
  ctx.restore();
  return frameNo;
}

// Bongo-Cat style paw sync (Claude's split-image approach):
// body layer (pillow hug, side arms erased) + separate left/right fluffy
// paw PNGs cropped from the user's own cutouts, all on the same 320 canvas
// so they align at rest beside the pillow. Paws spring toward their target:
// left paw grips/slides with the mouse, paws press the actual key position
// (split by hand; while mousing the left paw stays on the mouse and the
// right paw covers typing). Idle paws rest at the pillow sides.
import { clamp } from './drawUtils';
import { keyPoint, type KeyPlacement } from './keyboard';
import { mouseGripPoint, type MouseButtonDepths, type MousePosition } from './mouse';
import { bearToScene, laggedMouse } from './bear';
import pawLeftUrl from './assets/paws/paw_left.png?url';
import pawRightUrl from './assets/paws/paw_right.png?url';

function load(url: string): HTMLImageElement {
  const img = new Image();
  img.src = url;
  return img;
}
const pawImages = { left: load(pawLeftUrl), right: load(pawRightUrl) };
// For headless preview rendering: inject preloaded images.
export function setPawImages(left: HTMLImageElement, right: HTMLImageElement): void {
  pawImages.left = left;
  pawImages.right = right;
}

// Paw centres in bear coords (sprite rect 12.5,2,215,215 maps the 320 canvas).
const PAW_CENTER = {
  left: { x: 12.5 + (64 / 320) * 215, y: 2 + (228 / 320) * 215 },
  right: { x: 12.5 + (256 / 320) * 215, y: 2 + (228 / 320) * 215 },
} as const;
type Side = keyof typeof PAW_CENTER;

function restScene(side: Side): MousePosition {
  const p = bearToScene.transformPoint(PAW_CENTER[side]);
  return { x: p.x, y: p.y };
}

export interface PawKeyHit { key: KeyPlacement; at: number; depth: number }
export interface PawInput {
  mousing: boolean;
  lastMouseAt: number;
  mouse: MousePosition;
  mouseButtons: MouseButtonDepths;
  buttonDepth: number;
  /** Most recent key per screen-side hand (devices face pet). */
  lastKeyByHand: Partial<Record<Side, PawKeyHit>>;
  lastAnyKey?: PawKeyHit;
  /** False during sleep / random pose / pet reaction: whole-frame poses. */
  active: boolean;
}

interface PawState { x: number; y: number; vx: number; vy: number; press: number; alpha: number }
const paws: Record<Side, PawState> = {
  left: { ...restScene('left'), vx: 0, vy: 0, press: 0, alpha: 1 },
  right: { ...restScene('right'), vx: 0, vy: 0, press: 0, alpha: 1 },
};
let lastAt = performance.now();

function stepPaw(p: PawState, tx: number, ty: number, pressTarget: number, alphaTarget: number, dt: number): void {
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    p.vx += (300 * (tx - p.x) - 24 * p.vx) * h;
    p.vy += (300 * (ty - p.y) - 24 * p.vy) * h;
    p.x += p.vx * h;
    p.y += p.vy * h;
    p.press += (pressTarget - p.press) * Math.min(1, h * 22);
    p.alpha += (alphaTarget - p.alpha) * Math.min(1, h * 14);
  }
}

function keyTarget(hit: PawKeyHit): { x: number; y: number; press: number } {
  const pt = keyPoint(hit.key, hit.depth, true, '87');
  return { x: pt.x, y: pt.y - 10 + hit.depth * 6, press: hit.depth };
}

export function drawPaws(ctx: CanvasRenderingContext2D, input: PawInput, now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastAt) / 1000));
  lastAt = now;
  const mouseActive = input.mousing || input.buttonDepth > 0.05 || now - input.lastMouseAt < 900;
  const fresh = (hit?: PawKeyHit) => (hit && now - hit.at < 750 ? hit : undefined);
  const leftKey = fresh(input.lastKeyByHand.left);
  const rightKey = fresh(input.lastKeyByHand.right);
  const anyKey = fresh(input.lastAnyKey);

  const targets: Record<Side, { x: number; y: number; press: number }> = {
    left: mouseActive
      ? (() => { const g = mouseGripPoint(laggedMouse(input.mouse), true, input.mouseButtons);
          return { x: g.x + 15, y: g.y - 15, press: input.buttonDepth }; })()
      : leftKey ? keyTarget(leftKey)
      : { ...restScene('left'), press: 0 },
    right: rightKey ? keyTarget(rightKey)
      : mouseActive && anyKey ? keyTarget(anyKey)
      : !mouseActive && anyKey && !leftKey ? keyTarget(anyKey)
      : { ...restScene('right'), press: 0 },
  };

  for (const side of ['left', 'right'] as Side[]) {
    const p = paws[side];
    const t = targets[side];
    stepPaw(p, t.x, t.y, t.press, input.active ? 1 : 0, dt);
    if (p.alpha < 0.02) continue;
    const rest = restScene(side);
    const dx = (p.x - rest.x) / 2; // scene -> bear coords (bearToScene scale 2)
    const dy = (p.y - rest.y) / 2;
    const tilt = clamp((p.x - rest.x) * 0.0016, -0.38, 0.38)
      + (side === 'left' && mouseActive ? -0.18 : side === 'right' && t.press > 0 ? 0.1 : 0);
    ctx.save();
    ctx.globalAlpha *= p.alpha;
    // soft contact shadow on keyboard / mouse
    ctx.fillStyle = 'rgba(90,40,60,0.20)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 20, 30, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.transform(bearToScene.a, bearToScene.b, bearToScene.c, bearToScene.d, bearToScene.e, bearToScene.f);
    const c = PAW_CENTER[side];
    ctx.translate(c.x + dx, c.y + dy);
    ctx.rotate(tilt);
    ctx.scale(1 + p.press * 0.07, 1 - p.press * 0.13);
    ctx.translate(-c.x, -c.y);
    const img = pawImages[side];
    if (img.naturalWidth || (img as unknown as { width?: number }).width) {
      ctx.drawImage(img, 12.5, 2, 215, 215);
    }
    ctx.restore();
  }
}


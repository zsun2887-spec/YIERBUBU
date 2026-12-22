// Headless preview: real drawScene code on @napi-rs/canvas.
import { createCanvas, loadImage, DOMMatrix, Path2D, Image } from '@napi-rs/canvas';
import * as fs from 'node:fs';
(globalThis as any).DOMMatrix = DOMMatrix;
(globalThis as any).Path2D = Path2D;
(globalThis as any).Image = Image;
(globalThis as any).window = globalThis;
(globalThis as any).devicePixelRatio = 1;
(globalThis as any).document = { createElement: () => createCanvas(10, 10) };

const SRC = '/home/hatch/workspace/yierbubu-bear-fork/src';
async function main() {
  const bear = await import('../src/bear');
  const paws = await import('../src/paws');
  const scene = await import('../src/scene');
  const kb = await import('../src/keyboard');
  const mouseMod = await import('../src/mouse');
  const proj = await import('../src/keyProjection');

  const cutouts = [];
  for (let i = 1; i <= 24; i++) {
    cutouts.push(await loadImage(`${SRC}/assets/cutouts/bear_${String(i).padStart(2, '0')}.png`));
  }
  bear.setCutoutImages(cutouts as any);
  bear.setBodyImage(await loadImage(`${SRC}/assets/paws/body.png`) as any);
  paws.setPawImages(
    await loadImage(`${SRC}/assets/paws/paw_left.png`) as any,
    await loadImage(`${SRC}/assets/paws/paw_right.png`) as any,
  );

  const home = mouseMod.mouseHomeFor('87');
  const keyF = kb.keyForCode('KeyF', '87')!;
  const keyJ = kb.keyForCode('KeyJ', '87')!;
  console.log('F hand', kb.keyPosition(keyF, true).hand, 'J hand', kb.keyPosition(keyJ, true).hand);
  console.log('F point', kb.keyPoint(keyF, 1, true, '87'), 'mouse home', home);

  type State = ReturnType<typeof baseState>;
  function baseState(now: number) {
    return {
      pressDepths: new Map(),
      mouse: { ...home },
      mouseButtons: { left: 0, right: 0, middle: 0 },
      projections: [] as any[],
      clickEffects: [] as any[],
      bear: { typing: false, mousing: false, keysDown: 0, buttonDepth: 0, petAmount: 0, mouse: { ...home } },
      paws: {
        mousing: false, lastMouseAt: 0, mouse: { ...home },
        mouseButtons: { left: 0, right: 0, middle: 0 }, buttonDepth: 0,
        lastKeyByHand: {}, lastAnyKey: undefined,
      },
      _now: now,
    };
  }
  function typingState(now: number, key: any, depth = 1): State {
    const s = baseState(now);
    s.pressDepths.set(key, depth);
    const hand = kb.keyPosition(key, true).hand as 'left' | 'right';
    const hit = { key, at: now, depth };
    (s.paws.lastKeyByHand as any)[hand] = hit;
    s.paws.lastAnyKey = hit as any;
    s.bear.typing = true; s.bear.keysDown = 1;
    proj.addCanvasKeyProjection(s.projections, key, 'warm', true, '87');
    return s;
  }
  function mousingState(now: number, dx: number, dy: number, click = 0): State {
    const s = baseState(now);
    s.mouse = { x: home.x + dx, y: home.y + dy };
    s.bear.mouse = s.mouse; s.paws.mouse = s.mouse;
    s.bear.mousing = true; s.paws.mousing = true; s.paws.lastMouseAt = now;
    s.mouseButtons.left = click; s.paws.mouseButtons.left = click;
    s.bear.buttonDepth = click; s.paws.buttonDepth = click;
    return s;
  }

  // Render a sequence: settle springs by stepping time, capture frames.
  const W = 600, H = 500;
  function renderSeq(steps: { state: (now: number) => State; frames: number }[], captureLast = true) {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    let now = 100000;
    const shots: Buffer[] = [];
    for (const step of steps) {
      for (let i = 0; i < step.frames; i++) {
        now += 16.7;
        const s = step.state(now);
        ctx.clearRect(0, 0, W, H);
        scene.drawScene(ctx as any, s as any, now);
        if (!captureLast) shots.push(canvas.toBuffer('image/png'));
      }
      if (captureLast) shots.push(canvas.toBuffer('image/png'));
    }
    return shots;
  }

  bear.forceFrame(1, 100000);
  const idle = (now: number) => baseState(now);
  // 1) stills: idle -> F press (right paw) -> J press (left paw) -> mouse grip+slide -> sleep
  const stills = renderSeq([
    { state: idle, frames: 40 },
    { state: (n) => typingState(n, keyF), frames: 40 },
    { state: idle, frames: 40 },
    { state: (n) => typingState(n, keyJ), frames: 40 },
    { state: idle, frames: 40 },
    { state: (n) => mousingState(n, 9, -8, 1), frames: 40 },
    { state: idle, frames: 40 },
    { state: (n) => { bear.forceFrame(7, n); return baseState(n); }, frames: 40 },
  ]);
  stills.forEach((buf, i) => fs.writeFileSync(`/tmp/preview/still_${i}.png`, buf));
  console.log('stills', stills.length);

  // 2) GIF frames: idle -> type F/J alternating -> mouse slide -> rest
  bear.forceFrame(1, 200000);
  const gifSteps: { state: (now: number) => State; frames: number }[] = [
    { state: idle, frames: 18 },
  ];
  for (let i = 0; i < 6; i++) {
    const key = i % 2 ? keyJ : keyF;
    gifSteps.push({ state: (n) => typingState(n, key, 1), frames: 7 });
    gifSteps.push({ state: (n) => typingState(n, key, 0.2), frames: 4 });
  }
  gifSteps.push({ state: idle, frames: 10 });
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    gifSteps.push({ state: (n) => mousingState(n, Math.sin(t * Math.PI * 2) * 9, Math.cos(t * Math.PI * 2) * 8, i === 5 ? 1 : 0), frames: 3 });
  }
  gifSteps.push({ state: idle, frames: 24 });
  const frames = renderSeq(gifSteps, false);
  frames.forEach((buf, i) => fs.writeFileSync(`/tmp/preview/gif_${String(i).padStart(3, '0')}.png`, buf));
  console.log('gif frames', frames.length);
}
main().catch((e) => { console.error(e); process.exit(1); });

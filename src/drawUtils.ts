// 场景、待机动作与出场动画共用的插值、缓动和绘图小工具。

export const scene = { width: 600, height: 500 } as const;

// 只在姿态切换时解析对应的 SVG 路径。相邻重绘复用同一姿态，旧姿态可立即回收。
export function poseSequence<T extends object>(frames: readonly (() => T)[]) {
  let lastIndex = -1;
  let last: T | undefined;
  return {
    length: frames.length,
    get(index: number): T {
      if (index !== lastIndex || !last) {
        last = frames[index]();
        lastIndex = index;
      }
      return last;
    },
  };
}

export const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const mix = (from: number, to: number, weight: number) => from + (to - from) * weight;

export function smoothStep(value: number): number {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(value: number): number {
  return 1 - (1 - clamp(value)) ** 3;
}

export function easeInCubic(value: number): number {
  return clamp(value) ** 3;
}

export function easeInOutCubic(value: number): number {
  const t = clamp(value);
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function easeOutBack(value: number, overshoot = 1.70158): number {
  const t = clamp(value) - 1;
  return 1 + t * t * ((overshoot + 1) * t + overshoot);
}

export function bell(progress: number, start: number, peak: number, end: number): number {
  if (progress <= start || progress >= end) return 0;
  return progress < peak
    ? smoothStep((progress - start) / (peak - start))
    : 1 - smoothStep((progress - peak) / (end - peak));
}

export function plateau(progress: number, inStart: number, inEnd: number, outStart: number, outEnd: number): number {
  if (progress <= inStart || progress >= outEnd) return 0;
  if (progress < inEnd) return smoothStep((progress - inStart) / (inEnd - inStart));
  if (progress <= outStart) return 1;
  return 1 - smoothStep((progress - outStart) / (outEnd - outStart));
}

// 旧版 WKWebView 没有 roundRect。只追加子路径，保留同一路径中已画好的另一只眼睛。
export function appendRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, width: number, height: number, radius: number,
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius);
    return;
  }

  // 场景中均为正宽高、四角等半径，半径不能超过短边的一半。
  const r = Math.min(radius, width / 2, height / 2);
  const right = x + width;
  const bottom = y + height;
  ctx.moveTo(x + r, y);
  ctx.arcTo(right, y, right, bottom, r);
  ctx.arcTo(right, bottom, x, bottom, r);
  ctx.arcTo(x, bottom, x, y, r);
  ctx.arcTo(x, y, right, y, r);
  ctx.closePath();
}

// 与 oval 一样，填充后可以继续用 ctx.stroke() 描边。
export function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, width: number, height: number, radius: number,
): void {
  ctx.beginPath();
  appendRoundRect(ctx, x, y, width, height, radius);
  ctx.fill();
}

export function oval(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  tilt = 0,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY, tilt, 0, Math.PI * 2);
  ctx.fill();
}

// 裁掉键盘后沿（略向右下倾斜的透视线）以下的区域。
export const keyboardBackY = (x: number): number => 350 + (x - 328) * 0.047;

export function clipAboveKeyboard(ctx: CanvasRenderingContext2D, extraY = 0): void {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(600, 0);
  ctx.lineTo(600, keyboardBackY(600) + extraY);
  ctx.lineTo(0, keyboardBackY(0) + extraY);
  ctx.closePath();
  ctx.clip();
}

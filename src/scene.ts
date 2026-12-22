// Scene composition: bear (behind) -> keyboard -> mouse -> keycap pop-ups.
// Layout = cutouts v2: 600x500 scene, 87-key board facing the pet,
// pink mouse on the left. Do not change geometry here.
import { drawBear, laggedMouse, pawActiveFor, type BearInput } from './bear';
import { drawPaws, type PawInput } from './paws';
import { drawKeyboard, type KeyPlacement } from './keyboard';
import {
  drawMouse, drawMouseClickEffects,
  type MouseButtonDepths, type MouseClickEffect, type MousePosition,
} from './mouse';
import { drawCanvasKeyProjections, type CanvasKeyProjection } from './keyProjection';

export const DEVICES_FACE_PET = true;
export const LAYOUT = '87' as const;

export interface SceneState {
  pressDepths: ReadonlyMap<KeyPlacement, number>;
  mouse: MousePosition;
  mouseButtons: MouseButtonDepths;
  projections: CanvasKeyProjection[];
  clickEffects: MouseClickEffect[];
  bear: BearInput;
  paws: Omit<PawInput, 'active'>;
}

export function drawScene(ctx: CanvasRenderingContext2D, s: SceneState, now: number): void {
  const frame = drawBear(ctx, s.bear, now);
  drawKeyboard(ctx, s.pressDepths, 'warm', DEVICES_FACE_PET, LAYOUT);
  drawMouse(ctx, laggedMouse(s.mouse), true, DEVICES_FACE_PET, s.mouseButtons);
  drawMouseClickEffects(ctx, s.clickEffects, true, now);
  drawPaws(ctx, { ...s.paws, active: pawActiveFor(frame) }, now);
  drawCanvasKeyProjections(ctx, s.projections, now);
}

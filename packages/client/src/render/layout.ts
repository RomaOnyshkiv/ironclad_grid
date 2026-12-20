import { WORLD_SIZE } from '@ironclad/shared';

/** One art pixel is 3 screen pixels; a cell (32 world units) is 8 art pixels = 24 px. */
export const PX = 3;
export const SCALE = 0.75; // world units → screen pixels
export const ARENA_PX = WORLD_SIZE * SCALE; // 624
export const PANEL_PX = 144;
export const CANVAS_WIDTH = ARENA_PX + PANEL_PX;
export const CANVAS_HEIGHT = ARENA_PX;

export const toScreen = (world: number): number => world * SCALE;

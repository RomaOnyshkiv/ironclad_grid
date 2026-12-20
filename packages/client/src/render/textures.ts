import type Phaser from 'phaser';
import { ENEMY_TYPES, type EnemyType } from '@ironclad/shared';
import { ENEMY_COLORS, PLAYER_COLORS, TREAD, TREAD_LIGHT } from './palette.ts';
import { PX } from './layout.ts';

type G = Phaser.GameObjects.Graphics;

/** Fills a rectangle measured in art pixels. */
function px(g: G, x: number, y: number, w: number, h: number, color: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillRect(x * PX, y * PX, w * PX, h * PX);
}

function bake(scene: Phaser.Scene, key: string, size: number, draw: (g: G) => void): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, size * PX, size * PX);
  g.destroy();
}

export const tankKey = (owner: string, frame: 0 | 1) => `tank-${owner}-${frame}`;

/**
 * A 16×16 art-pixel tank facing up. Sprites are rotated for other directions.
 * `frame` shifts the tread stripes to animate movement.
 */
function drawTank(
  g: G,
  colors: { body: number; light: number; dark: number },
  frame: 0 | 1,
  variant: 'standard' | 'scout' | 'gunner' | 'juggernaut',
): void {
  const treadW = variant === 'scout' ? 3 : 4;
  for (const x of [0, 16 - treadW]) {
    px(g, x, 1, treadW, 15, TREAD);
    for (let y = 1 + frame; y < 16; y += 2) px(g, x, y, treadW, 1, TREAD_LIGHT);
  }
  // Hull with a darker outline.
  const hullX = treadW - 1;
  const hullW = 16 - 2 * hullX;
  px(g, hullX, 3, hullW, 12, colors.dark);
  px(g, hullX + 1, 4, hullW - 2, 10, colors.body);
  if (variant === 'juggernaut') {
    // Armor plates along the hull.
    px(g, hullX + 1, 4, hullW - 2, 1, colors.light);
    px(g, hullX + 1, 13, hullW - 2, 1, colors.light);
    px(g, hullX + 1, 8, 1, 2, colors.light);
    px(g, hullX + hullW - 2, 8, 1, 2, colors.light);
  }
  if (variant === 'scout') px(g, hullX + 1, 11, hullW - 2, 1, colors.light); // racing stripe
  // Turret.
  px(g, 5, 6, 6, 6, colors.light);
  px(g, 6, 7, 4, 4, colors.body);
  px(g, 7, 8, 2, 2, colors.dark);
  // Barrel(s).
  if (variant === 'gunner') {
    px(g, 6, 0, 1, 7, colors.light);
    px(g, 9, 0, 1, 7, colors.light);
  } else {
    px(g, 7, 0, 2, 7, colors.light);
    px(g, 7, 0, 2, 1, colors.dark);
  }
}

function variantOf(type: EnemyType) {
  return type === 'trooper' ? 'standard' : type;
}

export function generateTextures(scene: Phaser.Scene): void {
  for (const frame of [0, 1] as const) {
    for (const slot of ['P1', 'P2'] as const) {
      bake(scene, tankKey(slot, frame), 16, (g) =>
        drawTank(g, PLAYER_COLORS[slot], frame, 'standard'),
      );
    }
    for (const type of ENEMY_TYPES) {
      bake(scene, tankKey(type, frame), 16, (g) =>
        drawTank(g, ENEMY_COLORS[type], frame, variantOf(type)),
      );
    }
  }

  bake(scene, 'tile-brick', 8, (g) => {
    px(g, 0, 0, 8, 8, 0x9c4a2c);
    px(g, 0, 3, 8, 1, 0x3b1d12);
    px(g, 0, 7, 8, 1, 0x3b1d12);
    px(g, 3, 0, 1, 3, 0x3b1d12);
    px(g, 7, 4, 1, 3, 0x3b1d12);
    px(g, 0, 0, 3, 1, 0xc0704c);
    px(g, 4, 4, 3, 1, 0xc0704c);
  });

  bake(scene, 'tile-steel', 8, (g) => {
    px(g, 0, 0, 8, 8, 0x8d969e);
    px(g, 0, 0, 8, 1, 0xc9d0d6);
    px(g, 0, 0, 1, 8, 0xc9d0d6);
    px(g, 0, 7, 8, 1, 0x4d545a);
    px(g, 7, 0, 1, 8, 0x4d545a);
    px(g, 3, 3, 2, 2, 0xc9d0d6);
  });

  for (const frame of [0, 1] as const) {
    bake(scene, `tile-water-${frame}`, 8, (g) => {
      px(g, 0, 0, 8, 8, 0x1f4f8a);
      const o = frame * 3;
      px(g, (1 + o) % 8, 1, 3, 1, 0x4f86c6);
      px(g, (5 + o) % 8, 4, 2, 1, 0x4f86c6);
      px(g, (2 + o) % 8, 6, 3, 1, 0x3a6fae);
    });
  }

  bake(scene, 'tile-bush', 8, (g) => {
    // Dense foliage with a few see-through gaps, so a tank underneath is mostly hidden.
    const gaps = new Set(['1,1', '5,2', '2,5', '6,6', '4,0', '0,4']);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if (gaps.has(`${x},${y}`)) continue;
        const shade = (x * 3 + y * 5) % 7;
        px(g, x, y, 1, 1, shade < 2 ? 0x6fbf5a : shade < 5 ? 0x3f8a3a : 0x2a5f28);
      }
    }
  });

  // Original base emblem: a radar bunker (16×16 art pixels = 2×2 cells).
  bake(scene, 'base', 16, (g) => {
    px(g, 2, 10, 12, 6, 0x5d6452);
    px(g, 3, 11, 10, 4, 0x8d969e);
    px(g, 7, 12, 2, 3, 0x2a2d26);
    px(g, 7, 5, 2, 5, 0x8d969e);
    px(g, 3, 2, 10, 2, 0xe0a526);
    px(g, 2, 1, 2, 2, 0xe0a526);
    px(g, 12, 1, 2, 2, 0xe0a526);
    px(g, 6, 4, 4, 1, 0xe0a526);
    px(g, 7, 0, 2, 1, 0xfff4c0);
  });
  bake(scene, 'base-destroyed', 16, (g) => {
    px(g, 1, 11, 14, 5, 0x3a3a34);
    px(g, 3, 9, 4, 3, 0x55554c);
    px(g, 9, 10, 5, 2, 0x55554c);
    px(g, 6, 12, 1, 4, 0x1a1a16);
    px(g, 11, 13, 2, 1, 0x1a1a16);
  });

  bake(scene, 'bullet', 2, (g) => {
    px(g, 0, 0, 2, 2, 0xe0a526);
    g.fillStyle(0xfff4c0, 1);
    g.fillRect(PX / 2, PX / 2, PX, PX);
  });

  for (let f = 0; f < 4; f++) {
    bake(scene, `sparkle-${f}`, 16, (g) => {
      const r = [2, 4, 6, 4][f] ?? 2;
      px(g, 8 - 1, 8 - r, 2, r * 2, 0xfff4c0);
      px(g, 8 - r, 8 - 1, r * 2, 2, 0xfff4c0);
      px(g, 7, 7, 2, 2, 0xe0a526);
    });
  }

  for (let f = 0; f < 3; f++) {
    bake(scene, `boom-${f}`, 16, (g) => {
      const r = [3, 6, 8][f] ?? 3;
      g.fillStyle(0xe05a4f, 1);
      g.fillCircle(8 * PX, 8 * PX, r * PX);
      g.fillStyle(0xe0a526, 1);
      g.fillCircle(8 * PX, 8 * PX, Math.max(1, r - 2) * PX);
      g.fillStyle(0xfff4c0, 1);
      g.fillCircle(8 * PX, 8 * PX, Math.max(1, r - 4) * PX);
    });
  }

  // Barrel stub for photo-skinned tanks (the photo itself never rotates).
  bake(scene, 'barrel', 5, (g) => {
    px(g, 2, 0, 1, 5, 0xd9d5c3);
    px(g, 1, 0, 3, 1, 0x3a4232);
  });

  // Reserve icon for the side panel (6×6 art pixels).
  bake(scene, 'reserve', 6, (g) => {
    px(g, 0, 1, 1, 5, 0x1a1e17);
    px(g, 5, 1, 1, 5, 0x1a1e17);
    px(g, 1, 2, 4, 3, 0x1a1e17);
    px(g, 2, 0, 2, 3, 0x1a1e17);
  });

  bake(scene, 'shield', 18, (g) => {
    g.lineStyle(PX, 0x9fe3ff, 0.9);
    g.strokeCircle(9 * PX, 9 * PX, 8 * PX);
  });
}

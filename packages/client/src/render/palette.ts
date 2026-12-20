import type { EnemyType, Slot } from '@ironclad/shared';

/** Original palette. Hex numbers for Phaser. */
export const PLAYER_COLORS: Record<Slot, { body: number; light: number; dark: number }> = {
  P1: { body: 0x4fb3a9, light: 0x8fe0d6, dark: 0x22625c },
  P2: { body: 0xd9734e, light: 0xf2ab8c, dark: 0x7a3520 },
};

export const ENEMY_COLORS: Record<EnemyType, { body: number; light: number; dark: number }> = {
  scout: { body: 0xb8c0a8, light: 0xe4ead6, dark: 0x5d6452 },
  trooper: { body: 0x9a8f5c, light: 0xc9be86, dark: 0x4e4729 },
  gunner: { body: 0x9a5c8f, light: 0xc98ab9, dark: 0x4e2947 },
  juggernaut: { body: 0x7d8792, light: 0xb3bcc5, dark: 0x3a4048 },
};

/** Juggernaut tint by remaining armor (4 → 1). */
export const ARMOR_TINTS: Record<number, number> = {
  4: 0xffffff,
  3: 0xe8d9a0,
  2: 0xe8a878,
  1: 0xe87868,
};

export const TREAD = 0x2a2d26;
export const TREAD_LIGHT = 0x50554a;

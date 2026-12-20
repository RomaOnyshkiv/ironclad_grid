import Phaser from 'phaser';
import {
  BASE_CELL,
  CELL,
  GAME_TITLE,
  GRID_CELLS,
  Tile,
  type Direction,
  type SimEvent,
  type SnapshotTank,
} from '@ironclad/shared';
import type { RenderFrame, SnapshotBuffer } from '../net/snapshotBuffer.ts';
import { ARENA_PX, CANVAS_HEIGHT, CANVAS_WIDTH, PANEL_PX, toScreen } from '../render/layout.ts';
import { ARMOR_TINTS } from '../render/palette.ts';
import { generateTextures, tankKey } from '../render/textures.ts';
import { Hud } from './Hud.ts';

/** How far behind the newest snapshot we render, to interpolate smoothly. */
export const RENDER_DELAY_MS = 100;

const CELL_PX = toScreen(CELL);
const TANK_PX = CELL_PX * 2;
const BULLET_PX = toScreen(8);

const DEPTH = {
  ground: 0,
  base: 1,
  sparkle: 2,
  tank: 3,
  bullet: 4,
  shield: 5,
  bush: 6,
  fx: 7,
  panel: 10,
};
const ROTATION: Record<Direction, number> = { up: 0, right: 90, down: 180, left: 270 };

export interface GameSceneDeps {
  buffer: SnapshotBuffer;
  now: () => number;
  onFrame?: (frame: RenderFrame | null) => void;
  onEvents?: (events: SimEvent[]) => void;
  /** Which slot this client controls, for the HUD marker. */
  you?: () => string | null;
}

const STAGE_CARD_MS = 2200;

interface Effect {
  sprite: Phaser.GameObjects.Image;
  start: number;
  frames: string[];
  frameMs: number;
}

/** Draws the arena from interpolated snapshots. Holds no game rules. */
export class GameScene extends Phaser.Scene {
  private readonly deps: GameSceneDeps;
  private ground: Phaser.GameObjects.Image[] = [];
  private bushes: Phaser.GameObjects.Image[] = [];
  private lastTiles: readonly Tile[] | null = null;
  private base!: Phaser.GameObjects.Image;
  private title!: Phaser.GameObjects.Text;
  private tanks = new Map<number, Phaser.GameObjects.Image>();
  private shields = new Map<number, Phaser.GameObjects.Image>();
  private bullets = new Map<number, Phaser.GameObjects.Image>();
  private sparkles: Phaser.GameObjects.Image[] = [];
  private effects: Effect[] = [];
  private hud!: Hud;
  private stageCard!: Phaser.GameObjects.Container;
  private stageCardText!: Phaser.GameObjects.Text;
  private shownStage: number | null = null;
  private stageCardUntil = 0;

  constructor(deps: GameSceneDeps) {
    super('Game');
    this.deps = deps;
  }

  create(): void {
    generateTextures(this);
    this.add
      .rectangle(0, 0, ARENA_PX, ARENA_PX, 0x000000)
      .setOrigin(0)
      .setDepth(DEPTH.ground - 1);
    this.add
      .rectangle(ARENA_PX, 0, PANEL_PX, CANVAS_HEIGHT, 0x5d6452)
      .setOrigin(0)
      .setDepth(DEPTH.panel);

    for (let i = 0; i < GRID_CELLS * GRID_CELLS; i++) {
      const x = (i % GRID_CELLS) * CELL_PX;
      const y = Math.floor(i / GRID_CELLS) * CELL_PX;
      this.ground.push(
        this.add.image(x, y, 'tile-brick').setOrigin(0).setDepth(DEPTH.ground).setVisible(false),
      );
      this.bushes.push(
        this.add.image(x, y, 'tile-bush').setOrigin(0).setDepth(DEPTH.bush).setVisible(false),
      );
    }
    this.base = this.add
      .image(BASE_CELL.x * CELL_PX, BASE_CELL.y * CELL_PX, 'base')
      .setOrigin(0)
      .setDepth(DEPTH.base)
      .setVisible(false);
    this.title = this.add
      .text(ARENA_PX / 2, CANVAS_HEIGHT / 2, GAME_TITLE.toUpperCase(), {
        fontFamily: 'monospace',
        fontSize: '40px',
        color: '#3a4232',
      })
      .setOrigin(0.5);
    this.hud = new Hud(this, DEPTH.panel + 1);
    this.stageCardText = this.add
      .text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: '28px',
        color: '#e0a526',
        align: 'center',
      })
      .setOrigin(0.5);
    this.stageCard = this.add
      .container(ARENA_PX / 2, CANVAS_HEIGHT / 2, [
        this.add.rectangle(0, 0, ARENA_PX, 96, 0x1a1e17, 0.92),
        this.stageCardText,
      ])
      .setDepth(DEPTH.fx + 1)
      .setVisible(false);
    this.cameras.main.setSize(CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  override update(time: number): void {
    const renderAt = this.deps.now() - RENDER_DELAY_MS;
    const frame = this.deps.buffer.sample(renderAt);
    this.deps.onFrame?.(frame);
    this.title.setVisible(frame === null);
    this.base.setVisible(frame !== null);
    this.hud.update(frame?.hud ?? null, this.deps.you?.() ?? null, time);
    if (!frame) {
      this.clearDynamic();
      this.shownStage = null;
      this.stageCard.setVisible(false);
      return;
    }
    if (frame.hud.stage !== this.shownStage) {
      this.shownStage = frame.hud.stage;
      this.stageCardUntil = time + STAGE_CARD_MS;
      this.stageCardText.setText(`STAGE ${frame.hud.stage}\n${frame.hud.levelName.toUpperCase()}`);
    }
    this.stageCard.setVisible(time < this.stageCardUntil);
    this.syncTiles(frame.tiles, time);
    this.base.setTexture(frame.hud.baseDestroyed ? 'base-destroyed' : 'base');
    this.syncTanks(frame.tanks, time);
    this.syncBullets(frame);
    this.syncSparkles(frame, time);

    const events = this.deps.buffer.takeEvents(renderAt);
    if (events.length > 0) {
      this.spawnEffects(events, time);
      this.deps.onEvents?.(events);
    }
    this.tickEffects(time);
  }

  private syncTiles(tiles: readonly Tile[], time: number): void {
    const waterFrame = Math.floor(time / 600) % 2;
    tiles.forEach((tile, i) => {
      const ground = this.ground[i];
      const bush = this.bushes[i];
      if (!ground || !bush) return;
      if (tiles !== this.lastTiles) {
        bush.setVisible(tile === Tile.BUSH);
        const key =
          tile === Tile.BRICK
            ? 'tile-brick'
            : tile === Tile.STEEL
              ? 'tile-steel'
              : tile === Tile.WATER
                ? 'tile-water-0'
                : null;
        ground.setVisible(key !== null);
        if (key) ground.setTexture(key);
      }
      if (tile === Tile.WATER) ground.setTexture(`tile-water-${waterFrame}`);
    });
    this.lastTiles = tiles;
  }

  private syncTanks(tanks: readonly SnapshotTank[], time: number): void {
    const seen = new Set<number>();
    for (const t of tanks) {
      seen.add(t.id);
      const owner = t.slot ?? t.enemyType ?? 'trooper';
      const treadFrame: 0 | 1 = t.moving && Math.floor(time / 90) % 2 === 1 ? 1 : 0;
      let sprite = this.tanks.get(t.id);
      if (!sprite) {
        sprite = this.add.image(0, 0, tankKey(owner, 0)).setDepth(DEPTH.tank);
        this.tanks.set(t.id, sprite);
      }
      sprite
        .setTexture(tankKey(owner, treadFrame))
        .setPosition(toScreen(t.x) + TANK_PX / 2, toScreen(t.y) + TANK_PX / 2)
        .setAngle(ROTATION[t.dir])
        .setTint(t.enemyType === 'juggernaut' ? (ARMOR_TINTS[t.hp] ?? 0xffffff) : 0xffffff);

      let shield = this.shields.get(t.id);
      if (t.shielded) {
        if (!shield) {
          shield = this.add.image(0, 0, 'shield').setDepth(DEPTH.shield);
          this.shields.set(t.id, shield);
        }
        shield.setPosition(sprite.x, sprite.y).setAlpha(Math.floor(time / 80) % 2 ? 0.9 : 0.4);
      } else if (shield) {
        shield.destroy();
        this.shields.delete(t.id);
      }
    }
    for (const [id, sprite] of this.tanks) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.tanks.delete(id);
      this.shields.get(id)?.destroy();
      this.shields.delete(id);
    }
  }

  private syncBullets(frame: RenderFrame): void {
    const seen = new Set<number>();
    for (const b of frame.bullets) {
      seen.add(b.id);
      let sprite = this.bullets.get(b.id);
      if (!sprite) {
        sprite = this.add.image(0, 0, 'bullet').setOrigin(0).setDepth(DEPTH.bullet);
        this.bullets.set(b.id, sprite);
      }
      sprite.setPosition(toScreen(b.x), toScreen(b.y));
    }
    for (const [id, sprite] of this.bullets) {
      if (!seen.has(id)) {
        sprite.destroy();
        this.bullets.delete(id);
      }
    }
  }

  private syncSparkles(frame: RenderFrame, time: number): void {
    while (this.sparkles.length < frame.sparkles.length) {
      this.sparkles.push(this.add.image(0, 0, 'sparkle-0').setDepth(DEPTH.sparkle));
    }
    this.sparkles.forEach((sprite, i) => {
      const s = frame.sparkles[i];
      sprite.setVisible(s !== undefined);
      if (s) {
        sprite
          .setPosition(toScreen(s.x) + TANK_PX / 2, toScreen(s.y) + TANK_PX / 2)
          .setTexture(`sparkle-${Math.floor(time / 100) % 4}`);
      }
    });
  }

  private spawnEffects(events: SimEvent[], time: number): void {
    for (const e of events) {
      if (e.type === 'enemyDestroyed' || e.type === 'playerDestroyed') {
        this.effect(
          toScreen(e.x) + TANK_PX / 2,
          toScreen(e.y) + TANK_PX / 2,
          ['boom-0', 'boom-1', 'boom-2', 'boom-1'],
          90,
          time,
        );
      } else if (e.type === 'baseDestroyed') {
        const x = BASE_CELL.x * CELL_PX + CELL_PX;
        const y = BASE_CELL.y * CELL_PX + CELL_PX;
        this.effect(x, y, ['boom-0', 'boom-1', 'boom-2', 'boom-2', 'boom-1'], 120, time);
      } else if (e.type === 'brickHit' || e.type === 'bulletBlocked' || e.type === 'armorHit') {
        const size = e.type === 'armorHit' ? TANK_PX / 2 : BULLET_PX / 2;
        this.effect(toScreen(e.x) + size, toScreen(e.y) + size, ['boom-0'], 70, time).setScale(0.6);
      }
    }
  }

  private effect(x: number, y: number, frames: string[], frameMs: number, time: number) {
    const sprite = this.add.image(x, y, frames[0] ?? 'boom-0').setDepth(DEPTH.fx);
    this.effects.push({ sprite, start: time, frames, frameMs });
    return sprite;
  }

  private tickEffects(time: number): void {
    this.effects = this.effects.filter((fx) => {
      const index = Math.floor((time - fx.start) / fx.frameMs);
      const key = fx.frames[index];
      if (key === undefined) {
        fx.sprite.destroy();
        return false;
      }
      fx.sprite.setTexture(key);
      return true;
    });
  }

  private clearDynamic(): void {
    for (const map of [this.tanks, this.shields, this.bullets]) {
      for (const sprite of map.values()) sprite.destroy();
      map.clear();
    }
    for (const s of this.sparkles) s.setVisible(false);
    for (const fx of this.effects) fx.sprite.destroy();
    this.effects = [];
    for (const img of [...this.ground, ...this.bushes]) img.setVisible(false);
    this.lastTiles = null;
  }
}

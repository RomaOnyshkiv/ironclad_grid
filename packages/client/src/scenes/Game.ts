import Phaser from 'phaser';
import {
  BASE_CELL,
  CELL,
  GAME_TITLE,
  GRID_CELLS,
  Tile,
  type Direction,
  type SimEvent,
  type Skin,
  type Slot,
  type SnapshotTank,
} from '@ironclad/shared';
import type { RenderFrame, SnapshotBuffer } from '../net/snapshotBuffer.ts';
import { ARENA_PX, CANVAS_HEIGHT, CANVAS_WIDTH, PANEL_PX, toScreen } from '../render/layout.ts';
import { ARMOR_TINTS, PLAYER_COLORS } from '../render/palette.ts';
import { centerCrop, photoUrl } from '../render/photoSkin.ts';
import { generateTextures, tankKey } from '../render/textures.ts';
import { tallyModel } from '../render/hudModel.ts';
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
  /** Each player's resolved skin and name (from the lobby state). */
  skins?: () => Partial<Record<Slot, { name: string; skin: Skin }>>;
  /** Bumped per game so replaced photos are fetched again. */
  photoVersion?: () => number;
  /** Called when a new stage's intro card appears. */
  onStageStart?: (stage: number) => void;
  /** Whether sound is muted (shown in the side panel). */
  muted?: () => boolean;
  /** Slots currently drawn with their photo (for E2E checks). */
  onPhotoTanks?: (slots: Slot[]) => void;
}

const DIR_VECTOR: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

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
  private barrels = new Map<number, Phaser.GameObjects.Image>();
  private photoLoading = new Set<string>();
  private photoFailed = new Set<string>();
  private hud!: Hud;
  private stageCard!: Phaser.GameObjects.Container;
  private stageCardText!: Phaser.GameObjects.Text;
  private shownStage: number | null = null;
  private tallyCard!: Phaser.GameObjects.Container;
  private tallyTitle!: Phaser.GameObjects.Text;
  private tallyText!: Phaser.GameObjects.Text;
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
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      this.photoLoading.delete(file.key);
      this.photoFailed.add(file.key);
    });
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
    this.tallyTitle = this.add
      .text(0, -92, '', { fontFamily: 'monospace', fontSize: '28px', color: '#e0a526' })
      .setOrigin(0.5);
    this.tallyText = this.add
      .text(0, 10, '', { fontFamily: 'monospace', fontSize: '18px', color: '#d9d5c3' })
      .setOrigin(0.5)
      .setLineSpacing(6);
    this.tallyCard = this.add
      .container(ARENA_PX / 2, CANVAS_HEIGHT / 2, [
        this.add.rectangle(0, 0, ARENA_PX - 80, 260, 0x1a1e17, 0.95).setStrokeStyle(2, 0x3a4232),
        this.tallyTitle,
        this.tallyText,
      ])
      .setDepth(DEPTH.fx + 2)
      .setVisible(false);
    this.cameras.main.setSize(CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  override update(time: number): void {
    const renderAt = this.deps.now() - RENDER_DELAY_MS;
    const frame = this.deps.buffer.sample(renderAt);
    this.deps.onFrame?.(frame);
    this.title.setVisible(frame === null);
    this.base.setVisible(frame !== null);
    this.hud.update(
      frame?.hud ?? null,
      this.deps.you?.() ?? null,
      time,
      this.deps.muted?.() ?? false,
    );
    if (!frame) {
      this.clearDynamic();
      this.shownStage = null;
      this.stageCard.setVisible(false);
      this.tallyCard.setVisible(false);
      return;
    }
    if (frame.hud.stage !== this.shownStage) {
      this.shownStage = frame.hud.stage;
      this.stageCardUntil = time + STAGE_CARD_MS;
      this.deps.onStageStart?.(frame.hud.stage);
      this.stageCardText.setText(`STAGE ${frame.hud.stage}\n${frame.hud.levelName.toUpperCase()}`);
    }
    this.stageCard.setVisible(time < this.stageCardUntil && !frame.hud.stageCleared);
    this.tallyCard.setVisible(frame.hud.stageCleared);
    if (frame.hud.stageCleared) {
      const tally = tallyModel(frame.hud);
      this.tallyTitle.setText(tally.title);
      this.tallyText.setText(tally.text);
    }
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
    const photoTanks: Slot[] = [];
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

      const photo = t.slot ? this.photoTexture(t.slot) : null;
      let barrel = this.barrels.get(t.id);
      if (photo && t.slot) {
        // The photo stays upright; a barrel stub on the facing side shows direction.
        photoTanks.push(t.slot);
        sprite.setTexture(photo).setAngle(0);
        if (!barrel) {
          barrel = this.add.image(0, 0, 'barrel').setDepth(DEPTH.tank + 0.5);
          this.barrels.set(t.id, barrel);
        }
        const v = DIR_VECTOR[t.dir];
        barrel
          .setPosition(sprite.x + v.x * (TANK_PX / 2 - 6), sprite.y + v.y * (TANK_PX / 2 - 6))
          .setAngle(ROTATION[t.dir]);
      } else if (barrel) {
        barrel.destroy();
        this.barrels.delete(t.id);
      }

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
    this.deps.onPhotoTanks?.(photoTanks);
    for (const [id, sprite] of this.tanks) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.tanks.delete(id);
      this.barrels.get(id)?.destroy();
      this.barrels.delete(id);
      this.shields.get(id)?.destroy();
      this.shields.delete(id);
    }
  }

  /**
   * Key of the ready-made photo texture for a slot, or null (then the classic tank is
   * drawn). Starts loading the photo the first time it is needed.
   */
  private photoTexture(slot: Slot): string | null {
    const info = this.deps.skins?.()[slot];
    if (!info || info.skin !== 'photo') return null;
    const version = this.deps.photoVersion?.() ?? 0;
    const source = `photo-src-${slot}-${info.name}-${version}`;
    const key = `photo-${slot}-${info.name}-${version}`;
    if (this.textures.exists(key)) return key;
    if (this.photoFailed.has(source) || this.photoLoading.has(source)) return null;
    if (this.textures.exists(source)) {
      this.buildPhotoTexture(source, key, slot);
      return key;
    }
    this.photoLoading.add(source);
    this.load.image(source, photoUrl(info.name));
    this.load.once(`filecomplete-image-${source}`, () => this.photoLoading.delete(source));
    this.load.start();
    return null;
  }

  /** Center-crops the photo into a circle with the player's colored ring. */
  private buildPhotoTexture(source: string, key: string, slot: Slot): void {
    const image = this.textures.get(source).getSourceImage() as HTMLImageElement;
    const canvas = this.textures.createCanvas(key, TANK_PX, TANK_PX);
    const ctx = canvas?.getContext();
    if (!canvas || !ctx) return;
    const { sx, sy, size } = centerCrop(image.width, image.height);
    const c = TANK_PX / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, c - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(image, sx, sy, size, size, 3, 3, TANK_PX - 6, TANK_PX - 6);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = `#${PLAYER_COLORS[slot].body.toString(16).padStart(6, '0')}`;
    ctx.beginPath();
    ctx.arc(c, c, c - 2, 0, Math.PI * 2);
    ctx.stroke();
    canvas.refresh();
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
    for (const map of [this.tanks, this.shields, this.bullets, this.barrels]) {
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

import type Phaser from 'phaser';
import type { SnapshotMessage } from '@ironclad/shared';
import { ARENA_PX, CANVAS_HEIGHT } from '../render/layout.ts';
import { hudModel } from '../render/hudModel.ts';

const TEXT = { fontFamily: 'monospace', fontSize: '16px', color: '#1a1e17' };
const SMALL = { ...TEXT, fontSize: '12px' };
const ICON = 18;

/** Side panel: enemy reserve icons, players' lives and scores, stage number. */
export class Hud {
  private readonly scene: Phaser.Scene;
  private readonly icons: Phaser.GameObjects.Image[] = [];
  private readonly playerTexts: Phaser.GameObjects.Text[] = [];
  private readonly stage: Phaser.GameObjects.Text;
  private readonly banner: Phaser.GameObjects.Text;
  private readonly bannerBg: Phaser.GameObjects.Rectangle;
  private readonly sound: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, depth: number) {
    this.scene = scene;
    const left = ARENA_PX + 24;
    for (let i = 0; i < 20; i++) {
      const x = left + (i % 4) * (ICON + 6) + ICON / 2;
      const y = 24 + Math.floor(i / 4) * (ICON + 6) + ICON / 2;
      this.icons.push(scene.add.image(x, y, 'reserve').setDepth(depth).setVisible(false));
    }
    for (let i = 0; i < 2; i++) {
      this.playerTexts.push(
        scene.add
          .text(left, 190 + i * 80, '', TEXT)
          .setDepth(depth)
          .setLineSpacing(4),
      );
    }
    this.stage = scene.add.text(left, CANVAS_HEIGHT - 60, '', TEXT).setDepth(depth);
    this.sound = scene.add.text(left, CANVAS_HEIGHT - 30, '', SMALL).setDepth(depth);
    this.bannerBg = scene.add
      .rectangle(ARENA_PX / 2, 18, ARENA_PX - 40, 26, 0x000000, 0.7)
      .setDepth(depth)
      .setVisible(false);
    this.banner = scene.add
      .text(ARENA_PX / 2, 18, '', { ...SMALL, color: '#e0a526', fontSize: '14px' })
      .setOrigin(0.5)
      .setDepth(depth + 1);
  }

  update(
    hud: SnapshotMessage['hud'] | null,
    you: string | null,
    time: number,
    muted = false,
  ): void {
    this.sound.setText(muted ? 'M: sound off' : 'M: sound on');
    if (!hud) {
      this.setVisible(false);
      return;
    }
    const model = hudModel(hud, you);
    this.icons.forEach((icon, i) => icon.setVisible(i < model.reserve));
    this.playerTexts.forEach((text, i) => {
      const p = model.players[i];
      text.setVisible(p !== undefined);
      if (!p) return;
      const marker = p.you ? ' ◀' : '';
      text
        .setText(`${p.slot}${marker}\n♥ ${p.lives}\n${p.score}`)
        .setColor(p.slot === 'P1' ? '#174a45' : '#6b2a15')
        .setAlpha(p.away ? 0.45 : 1);
    });
    this.stage.setVisible(true).setText(model.stage);
    const showBanner = model.banner !== null;
    this.bannerBg.setVisible(showBanner);
    this.banner
      .setVisible(showBanner)
      .setText(model.banner ?? '')
      .setAlpha(Math.floor(time / 600) % 2 ? 1 : 0.6);
  }

  private setVisible(visible: boolean): void {
    for (const o of [
      ...this.icons,
      ...this.playerTexts,
      this.stage,
      this.banner,
      this.bannerBg,
      this.sound,
    ]) {
      o.setVisible(visible);
    }
  }
}

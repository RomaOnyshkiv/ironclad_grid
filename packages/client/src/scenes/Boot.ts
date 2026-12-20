import Phaser from 'phaser';
import { GAME_TITLE } from '@ironclad/shared';

/** Backdrop shown behind the menus until a game starts. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2, GAME_TITLE.toUpperCase(), {
        fontFamily: 'monospace',
        fontSize: '40px',
        color: '#3a4232',
      })
      .setOrigin(0.5);
  }
}

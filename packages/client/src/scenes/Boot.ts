import Phaser from 'phaser';
import { GAME_TITLE } from '@ironclad/shared';
import { debugState } from '../debug.ts';
import { wsUrl } from '../net/url.ts';

export class BootScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;

  constructor() {
    super('Boot');
  }

  create(): void {
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2 - 24, GAME_TITLE, { fontFamily: 'monospace', fontSize: '28px' })
      .setOrigin(0.5);
    this.status = this.add
      .text(width / 2, height / 2 + 16, 'Connecting…', {
        fontFamily: 'monospace',
        fontSize: '14px',
      })
      .setOrigin(0.5);

    const socket = new WebSocket(wsUrl(window.location));
    socket.addEventListener('open', () => {
      debugState.connection = 'connected';
      this.status.setText(`Connected · ${__RELEASE__}`);
    });
    socket.addEventListener('close', () => {
      debugState.connection = 'closed';
      this.status.setText('Disconnected');
    });
  }
}

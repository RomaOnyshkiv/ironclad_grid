import Phaser from 'phaser';
import { exposeDebugState } from './debug.ts';
import { BootScene } from './scenes/Boot.ts';

exposeDebugState();

const footer = document.getElementById('release');
if (footer) footer.textContent = `Ironclad Grid · ${__RELEASE__}`;

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 832,
  height: 624,
  backgroundColor: '#000000',
  pixelArt: true,
  scene: [BootScene],
});

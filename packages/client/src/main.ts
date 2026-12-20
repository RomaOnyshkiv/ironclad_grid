import Phaser from 'phaser';
import { debugState, exposeDebugState } from './debug.ts';
import { NetClient, type NetEvent } from './net/client.ts';
import { BootScene } from './scenes/Boot.ts';
import { initialState, reduce, screenOf, type ClientState } from './state/clientState.ts';
import { Screens } from './ui/screens.ts';
import './ui/styles.css';

exposeDebugState();

const footer = document.getElementById('release');
if (footer) footer.textContent = `Ironclad Grid · ${__RELEASE__}`;

const overlay = document.getElementById('overlay');
if (!overlay) throw new Error('#overlay missing');

let state: ClientState = initialState();

const net = new NetClient(onNetEvent);
const screens = new Screens(overlay, {
  join: (name, secret, skin) => net.send({ type: 'join', name, secret, skin }),
  configure: (mode, lives) => net.send({ type: 'configure', mode, lives }),
  playAgain: () => net.send({ type: 'playAgain' }),
  reconnect: () => {
    state = initialState();
    render();
    net.connect();
  },
});

function onNetEvent(event: NetEvent): void {
  state = reduce(state, event);
  render();
}

function render(): void {
  const screen = screenOf(state);
  screens.render(screen);
  debugState.connection =
    state.connection === 'open'
      ? 'connected'
      : state.connection === 'closed'
        ? 'closed'
        : 'connecting';
  debugState.screen = screen.kind;
  debugState.phase = state.lobby?.phase ?? null;
  debugState.you = state.lobby?.you ?? null;
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 832,
  height: 624,
  backgroundColor: '#000000',
  pixelArt: true,
  scene: [BootScene],
});

render();
net.connect();

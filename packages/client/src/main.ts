import Phaser from 'phaser';
import type { SnapshotMessage } from '@ironclad/shared';
import { jinglesFor, presenceSounds, soundsFor } from './audio/events.ts';
import { EngineLoops, loopTargets } from './audio/loops.ts';
import { Sfx } from './audio/sfx.ts';
import { debugState, exposeDebugState } from './debug.ts';
import { attachKeyboard } from './input/keyboard.ts';
import { NetClient, type NetEvent } from './net/client.ts';
import { SnapshotBuffer } from './net/snapshotBuffer.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './render/layout.ts';
import { GameScene } from './scenes/Game.ts';
import { initialState, reduce, screenOf, type ClientState } from './state/clientState.ts';
import { Screens } from './ui/screens.ts';
import './ui/styles.css';

exposeDebugState();

const footer = document.getElementById('release');
if (footer) footer.textContent = `Ironclad Grid · ${__RELEASE__}`;

const overlay = document.getElementById('overlay');
if (!overlay) throw new Error('#overlay missing');

let state: ClientState = initialState();
const buffer = new SnapshotBuffer();
let photoVersion = 0;
let lastHudPlayers: SnapshotMessage['hud']['players'] | null = null;

const sfx = new Sfx(() => new AudioContext(), localStorage);
const engines = new EngineLoops(sfx);
// Browsers allow audio only after a user gesture.
window.addEventListener('pointerdown', () => sfx.unlock());
window.addEventListener('keydown', (event) => {
  sfx.unlock();
  const typing = event.target instanceof HTMLInputElement;
  if (event.code === 'KeyM' && !typing && !event.repeat) sfx.toggleMute();
});
const now = () => performance.now();

const net = new NetClient(onNetEvent);
const screens = new Screens(overlay, {
  join: (name, secret, skin) => net.send({ type: 'join', name, secret, skin }),
  configure: (mode, lives) => net.send({ type: 'configure', mode, lives }),
  playAgain: () => net.send({ type: 'playAgain' }),
  sound: (kind) => sfx.play(kind === 'move' ? 'menuMove' : 'menuConfirm'),
  reconnect: () => {
    state = initialState();
    buffer.clear();
    render();
    net.connect();
  },
});

attachKeyboard(
  window,
  () => screenOf(state).kind === 'playing',
  (message) => net.send(message),
);

function onNetEvent(event: NetEvent): void {
  if (event.type === 'snapshot') {
    buffer.push(event, now());
    return; // snapshots don't change menus; the scene samples the buffer
  }
  if (
    event.type === 'gameStart' ||
    event.type === 'sessionReset' ||
    event.type === 'socketClosed'
  ) {
    buffer.clear();
    lastHudPlayers = null;
    photoVersion++; // a new game fetches photos again (they may have been replaced)
  }
  if (event.type === 'gameOver') sfx.play(event.victory ? 'victory' : 'gameOver');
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
  width: CANVAS_WIDTH,
  height: CANVAS_HEIGHT,
  backgroundColor: '#000000',
  pixelArt: true,
  scene: [
    new GameScene({
      buffer,
      now,
      you: () => state.lobby?.you ?? null,
      skins: () =>
        Object.fromEntries(
          (state.lobby?.players ?? []).map((p) => [p.slot, { name: p.name, skin: p.skin }]),
        ),
      photoVersion: () => photoVersion,
      muted: () => sfx.muted,
      onEvents: (events) => {
        for (const sound of soundsFor(events)) sfx.play(sound);
        for (const tune of jinglesFor(events)) sfx.play(tune);
      },
      onStageStart: () => sfx.play('stageStart'),
      onPhotoTanks: (slots) => {
        debugState.photoTanks = slots;
      },
      onFrame: (frame) => {
        const playing = screenOf(state).kind === 'playing';
        engines.update(loopTargets(playing ? frame : null, state.lobby?.you ?? null));
        if ((frame?.tick ?? null) === debugState.tick) return; // only on new ticks
        if (frame) {
          for (const sound of presenceSounds(lastHudPlayers, frame.hud.players)) sfx.play(sound);
          lastHudPlayers = frame.hud.players;
        }
        debugState.tick = frame?.tick ?? null;
        debugState.tiles = frame ? [...frame.tiles] : null;
        debugState.hud = frame
          ? {
              stage: frame.hud.stage,
              enemyReserve: frame.hud.enemyReserve,
              players: frame.hud.players.map((p) => ({
                slot: p.slot,
                lives: p.lives,
                present: p.present,
              })),
            }
          : null;
        debugState.playerTanks = (frame?.tanks ?? []).flatMap((t) =>
          t.slot ? [{ slot: t.slot, x: t.x, y: t.y, dir: t.dir }] : [],
        );
      },
    }),
  ],
});

render();
net.connect();

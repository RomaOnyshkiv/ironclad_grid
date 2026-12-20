import {
  isValidName,
  isValidSecret,
  type GameSettings,
  type Lives,
  type Mode,
  type Skin,
} from '@ironclad/shared';
import { photoExists, PhotoProbe } from '../render/photoSkin.ts';
import type { Screen } from '../state/clientState.ts';

export interface ScreenActions {
  join(name: string, secret: string, skin: Skin): void;
  configure(mode: Mode, lives: Lives): void;
  playAgain(): void;
  reconnect(): void;
  /** Optional UI feedback sounds. */
  sound?(kind: 'move' | 'confirm'): void;
}

const NAME_KEY = 'ironclad.name';

/**
 * Renders menu screens as plain HTML over the game canvas: real form controls give
 * keyboard and screen-reader support, and make the UI easy to drive in E2E tests.
 */
export class Screens {
  private readonly root: HTMLElement;
  private readonly actions: ScreenActions;
  private readonly checkPhoto: (name: string) => Promise<boolean>;
  private current = '';

  constructor(
    root: HTMLElement,
    actions: ScreenActions,
    checkPhoto: (name: string) => Promise<boolean> = photoExists,
  ) {
    this.root = root;
    this.actions = actions;
    this.checkPhoto = checkPhoto;
  }

  render(screen: Screen): void {
    const key = JSON.stringify(screen);
    if (key === this.current) return;
    this.current = key;

    if (screen.kind === 'playing') {
      this.root.hidden = true;
      this.root.replaceChildren();
      return;
    }
    this.root.hidden = false;
    const content = this.build(screen);
    content.addEventListener('change', () => this.actions.sound?.('move'));
    content.addEventListener('submit', () => this.actions.sound?.('confirm'));
    content.addEventListener('click', (e) => {
      if (e.target instanceof HTMLButtonElement && e.target.type === 'button') {
        this.actions.sound?.('confirm');
      }
    });
    this.root.replaceChildren(content);
    this.root.querySelector<HTMLElement>('[autofocus]')?.focus();
  }

  private build(screen: Exclude<Screen, { kind: 'playing' }>): HTMLElement {
    switch (screen.kind) {
      case 'connecting':
        return panel('Connecting…', [para('Reaching the game server.', 'pulse')]);
      case 'disconnected':
        return panel('Disconnected', [
          para('The connection to the game server was lost.'),
          para(
            'Reconnect, then join with the same name and secret to get back into your game.',
            'hint',
          ),
          button('Reconnect', () => this.actions.reconnect()),
        ]);
      case 'join':
        return this.joinForm(screen.error);
      case 'hostSetup':
        return this.hostSetup(screen.notice);
      case 'waitingForP2':
        return panel('Waiting for Player 2…', [
          para(describe(screen.settings)),
          para(
            'Player 2 joins by opening this same page and entering their name and secret.',
            'hint pulse',
          ),
        ]);
      case 'guestLobby':
        return panel('Lobby', [
          para(`${screen.hostName} is the host.`),
          para(
            screen.settings
              ? describe(screen.settings)
              : 'Waiting for the host to choose the mode and lives…',
            'pulse',
          ),
        ]);
      case 'gameOver':
        return panel(
          screen.victory ? 'Victory!' : 'Game over',
          [
            ...screen.results.map((r) =>
              para(
                `${r.name} (${r.slot}): ${r.score} points${r.slot === screen.you ? ' · you' : ''}`,
                r.slot.toLowerCase(),
              ),
            ),
            button('Play again', () => this.actions.playAgain(), true),
          ],
          screen.victory ? 'All stages cleared' : 'The base has fallen or no lives remain',
        );
    }
  }

  private joinForm(error: string | null): HTMLElement {
    const form = document.createElement('form');
    form.noValidate = true;
    form.setAttribute('aria-label', 'Join game');

    const name = input('text', 'name', 'Name', localStorage.getItem(NAME_KEY) ?? '');
    name.input.maxLength = 16;
    name.input.autocomplete = 'username';
    name.input.autofocus = true;
    const secret = input('password', 'secret', 'Secret', '');
    secret.input.maxLength = 32;
    secret.input.autocomplete = 'off';
    const skin = choices('skin', 'Tank skin', [
      ['classic', 'Classic', true],
      ['photo', 'Photo', false],
    ]);
    // "Photo" is only offered when the server has user_photo/<name>.png.
    const photoOption = skin.querySelector<HTMLInputElement>('input[value="photo"]');
    const classicOption = skin.querySelector<HTMLInputElement>('input[value="classic"]');
    const photoHint = para('', 'hint');
    photoHint.id = 'photo-hint';
    const setPhoto = (available: boolean, forName: string) => {
      if (!photoOption || !classicOption || forName !== name.input.value) return;
      photoOption.disabled = !available;
      if (!available && photoOption.checked) classicOption.checked = true;
      photoHint.textContent = available
        ? 'A photo was found for this name.'
        : forName
          ? 'No photo for this name, so the classic tank will be used.'
          : '';
    };
    if (photoOption) photoOption.disabled = true;
    const probe = new PhotoProbe(this.checkPhoto, (n, ok) => setPhoto(ok, n));
    name.input.addEventListener('input', () => probe.update(name.input.value));
    if (name.input.value) probe.update(name.input.value);

    const message = para(error ?? '', 'message error');
    message.setAttribute('role', 'alert');

    form.append(
      name.label,
      name.input,
      secret.label,
      secret.input,
      para('Your secret lets you rejoin this game if you get disconnected.', 'hint'),
      skin,
      photoHint,
      submit('Join'),
      message,
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const n = name.input.value;
      const s = secret.input.value;
      if (!isValidName(n)) {
        message.textContent =
          'Name: 1–16 letters, digits, spaces, _ or -, no leading/trailing space.';
        return;
      }
      if (!isValidSecret(s)) {
        message.textContent = 'Secret: 4–32 characters.';
        return;
      }
      localStorage.setItem(NAME_KEY, n);
      this.actions.join(n, s, checked(form, 'skin') === 'photo' ? 'photo' : 'classic');
    });
    return panel('Ironclad Grid', [form], 'Co-op tank defense');
  }

  private hostSetup(notice: string | null): HTMLElement {
    const form = document.createElement('form');
    form.setAttribute('aria-label', 'Game setup');
    form.append(
      choices('mode', 'Players', [
        ['1', '1 player', true],
        ['2', '2 players', false],
      ]),
      choices('lives', 'Lives', [
        ['3', '3', true],
        ['5', '5', false],
        ['unlimited', 'Unlimited', false],
      ]),
      submit('Start'),
    );
    if (notice) form.append(para(notice, 'message'));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const mode: Mode = checked(form, 'mode') === '2' ? 2 : 1;
      const livesValue = checked(form, 'lives');
      const lives: Lives = livesValue === '5' ? 5 : livesValue === 'unlimited' ? 'unlimited' : 3;
      this.actions.configure(mode, lives);
    });
    return panel('You are the host', [form], 'Choose how to play');
  }
}

export function describe(settings: GameSettings | null): string {
  if (!settings) return '';
  const players = settings.mode === 2 ? '2 players' : '1 player';
  const lives = settings.lives === 'unlimited' ? 'unlimited lives' : `${settings.lives} lives each`;
  return `${players} · ${lives}`;
}

// ---- tiny DOM helpers ----------------------------------------------------------

function panel(title: string, children: HTMLElement[], subtitle?: string): HTMLElement {
  const section = document.createElement('section');
  section.className = 'panel';
  const h1 = document.createElement('h1');
  h1.textContent = title;
  section.append(h1);
  if (subtitle) {
    const h2 = document.createElement('h2');
    h2.textContent = subtitle;
    section.append(h2);
  }
  section.append(...children);
  return section;
}

function para(text: string, className = ''): HTMLElement {
  const p = document.createElement('p');
  p.textContent = text;
  if (className) p.className = className;
  return p;
}

function input(type: string, id: string, labelText: string, value: string) {
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = labelText;
  const el = document.createElement('input');
  el.type = type;
  el.id = id;
  el.name = id;
  el.value = value;
  return { label, input: el };
}

function choices(name: string, legendText: string, options: [string, string, boolean][]) {
  const fieldset = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = legendText;
  const row = document.createElement('div');
  row.className = 'choices';
  for (const [value, text, isChecked] of options) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = name;
    radio.value = value;
    radio.checked = isChecked;
    label.append(radio, document.createTextNode(text));
    row.append(label);
  }
  fieldset.append(legend, row);
  return fieldset;
}

function checked(form: HTMLFormElement, name: string): string | undefined {
  return form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;
}

function submit(text: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'submit';
  b.className = 'primary';
  b.textContent = text;
  return b;
}

function button(text: string, onClick: () => void, autofocus = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'primary';
  b.textContent = text;
  b.autofocus = autofocus;
  b.addEventListener('click', onClick);
  return b;
}

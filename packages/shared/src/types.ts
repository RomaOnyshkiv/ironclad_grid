/** Domain primitives shared by the protocol, the simulation and the UI. */
export type Direction = 'up' | 'down' | 'left' | 'right';
export type Slot = 'P1' | 'P2';
export type Mode = 1 | 2;
export type Lives = 3 | 5 | 'unlimited';
export type Skin = 'classic' | 'photo';
export type EnemyType = 'scout' | 'trooper' | 'gunner' | 'juggernaut';

export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];
export const SLOTS: readonly Slot[] = ['P1', 'P2'];
export const LIVES_OPTIONS: readonly Lives[] = [3, 5, 'unlimited'];
export const ENEMY_TYPES: readonly EnemyType[] = ['scout', 'trooper', 'gunner', 'juggernaut'];

export interface GameSettings {
  mode: Mode;
  lives: Lives;
}

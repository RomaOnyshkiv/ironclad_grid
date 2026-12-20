import type { Recipe, Segment } from './synth.ts';

/** Note name → frequency (equal temperament, A4 = 440 Hz). */
export function noteHz(note: string): number {
  const match = /^([A-G])(#?)(\d)$/.exec(note);
  if (!match) throw new Error(`bad note ${note}`);
  const [, letter = 'A', sharp, octave = '4'] = match;
  const semis = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[letter] ?? 0;
  return 440 * 2 ** ((semis + (sharp ? 1 : 0) + (Number(octave) - 4) * 12) / 12);
}

/** A simple two-voice melody: square lead plus a triangle an octave below. */
function melody(notes: [note: string, beats: number][], beat = 0.11, vol = 0.18): Recipe {
  const segments: Segment[] = [];
  let t = 0;
  for (const [note, beats] of notes) {
    const hz = noteHz(note);
    const dur = beats * beat;
    segments.push({ wave: 'square', start: t, dur: dur * 0.95, f0: hz, f1: hz, vol });
    segments.push({
      wave: 'triangle',
      start: t,
      dur: dur * 0.95,
      f0: hz / 2,
      f1: hz / 2,
      vol: vol * 0.8,
    });
    t += dur;
  }
  return segments;
}

/** Original short tunes. */
export const JINGLES = {
  stageStart: melody([
    ['C5', 1],
    ['E5', 1],
    ['G5', 1],
    ['C6', 3],
  ]),
  stageClear: melody([
    ['G4', 1],
    ['C5', 1],
    ['E5', 1],
    ['G5', 2],
    ['E5', 1],
    ['G5', 4],
  ]),
  gameOver: melody(
    [
      ['E4', 2],
      ['D4', 2],
      ['C4', 2],
      ['G3', 6],
    ],
    0.14,
  ),
  victory: melody([
    ['C5', 1],
    ['E5', 1],
    ['G5', 1],
    ['C6', 2],
    ['G5', 1],
    ['C6', 2],
    ['D6', 1],
    ['E6', 5],
  ]),
} satisfies Record<string, Recipe>;

export type Jingle = keyof typeof JINGLES;

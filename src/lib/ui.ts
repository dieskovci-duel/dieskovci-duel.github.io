import type { Player, Side, View } from './engine.ts';

export const TEAM = ['Oranžoví', 'Modrí'] as const;

/** Jednotlivec vystupuje pod menom, viacerí ako tím. */
export function teamName(players: Player[], side: Side): string {
  const team = players.filter((p) => p.side === side);
  return team.length === 1 ? team[0].name : TEAM[side];
}

export const points = (n: number) => (n < 0 ? `−${-n}` : `${n}`);
export const signed = (n: number) => (n < 0 ? points(n) : `+${n}`);
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const ROUNDS = {
  1: { name: '1. kolo', text: '10 otázok za 60 sekúnd. Správna odpoveď je za 30 bodov, všetkých desať pridá ďalších 100.' },
  2: { name: '2. kolo', text: 'Vyber si kategóriu a stav 20 až 100 bodov. Buď ich získaš, alebo o ne prídeš. Po chybe môže za rovnakú stávku riskovať súper.' },
  3: { name: '3. kolo', text: 'Kategóriu ti vyberie súper. Stávka je 20 až 350 bodov a súper už odpovedať nemôže.' },
} as const satisfies Record<View['round'], { name: string; text: string }>;

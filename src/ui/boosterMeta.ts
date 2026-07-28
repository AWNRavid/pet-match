import { PowerUp } from '../game/types';

/**
 * Presentation for each booster: a child-readable name and an emoji icon.
 *
 * Emoji rather than custom art keeps the booster bar simple and instantly
 * recognisable, and needs no new asset pipeline. The icon direction matches
 * what the booster does on the board.
 */
export interface BoosterMeta {
  power: PowerUp;
  name: string;
  icon: string;
  color: string;
}

export const BOOSTER_META: Record<number, BoosterMeta> = {
  [PowerUp.RocketH]: { power: PowerUp.RocketH, name: 'Roket Datar', icon: '↔️', color: '#4CAF50' },
  [PowerUp.RocketV]: { power: PowerUp.RocketV, name: 'Roket Tegak', icon: '↕️', color: '#4CAF50' },
  [PowerUp.Bomb]: { power: PowerUp.Bomb, name: 'Bom', icon: '💣', color: '#FF8A3D' },
  [PowerUp.Rainbow]: { power: PowerUp.Rainbow, name: 'Pelangi', icon: '🌈', color: '#9C27B0' },
};

export function boosterMeta(power: PowerUp): BoosterMeta | undefined {
  return BOOSTER_META[power];
}

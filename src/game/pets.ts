import { PetType } from './types';

/**
 * Visual identity for each pet.
 *
 * Colour alone is not enough: roughly 8% of boys have some form of colour
 * vision deficiency, and the players here are primary-school children. Every
 * pet therefore carries a distinct silhouette as well, so the board stays
 * readable when colour is stripped away entirely.
 */
export interface PetVisual {
  type: PetType;
  /** Indonesian name, shown in UI copy. */
  name: string;
  color: string;
  /** Darker shade for outlines and ears. */
  accent: string;
  /** Silhouette family — the redundant, colour-independent cue. */
  silhouette: 'pointyEars' | 'floppyEars' | 'longEars' | 'beak' | 'shell' | 'round';
}

export const PET_VISUALS: Record<PetType, PetVisual> = {
  [PetType.Cat]: {
    type: PetType.Cat,
    name: 'Kucing',
    color: '#FF8A3D',
    accent: '#D9641C',
    silhouette: 'pointyEars',
  },
  [PetType.Dog]: {
    type: PetType.Dog,
    name: 'Anjing',
    color: '#8B5A2B',
    accent: '#65401D',
    silhouette: 'floppyEars',
  },
  [PetType.Rabbit]: {
    type: PetType.Rabbit,
    name: 'Kelinci',
    color: '#FF7BA9',
    accent: '#D9527F',
    silhouette: 'longEars',
  },
  [PetType.Bird]: {
    type: PetType.Bird,
    name: 'Burung',
    color: '#3DA5FF',
    accent: '#1C79D9',
    silhouette: 'beak',
  },
  [PetType.Turtle]: {
    type: PetType.Turtle,
    name: 'Kura-kura',
    color: '#4CAF50',
    accent: '#2E7D32',
    silhouette: 'shell',
  },
  [PetType.Hamster]: {
    type: PetType.Hamster,
    name: 'Hamster',
    color: '#FFD23D',
    accent: '#D9A81C',
    silhouette: 'round',
  },
};

export function petVisual(pet: PetType): PetVisual {
  return PET_VISUALS[pet];
}

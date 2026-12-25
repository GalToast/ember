export const PUBLIC_PWA_DECKS: string[];
export const PWA_HEAT_CEILING: number;
export const ADULT_DECKS: string[];

export interface PwaArtAllowlist {
  allowed: string[];
  details: Array<{ id: string; deck: string; heat: number }>;
  excluded: Record<string, string[]>;
  countsByDeckHeat: Record<string, number>;
  totals: { files: number; allowed: number; excluded: number };
}

export function computePwaArtAllowlist(root?: string): PwaArtAllowlist;

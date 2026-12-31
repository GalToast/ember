import type { DeckId } from './schema';

/**
 * DECK_MOTIFS — the single source of every deck's signature stroke motif (card-face v4).
 *
 * Shared by DeckWatermark (the faint top-band texture) and DeckPlate (the authored art-less
 * upper field) so they can never drift apart. The old "keep these two in sync" comment-rule
 * is now an import. 'custom' has no motif by design; renders fall back to spark.
 *
 * Typed Partial (not a complete Record) on purpose: 'custom' genuinely has no
 * authored motif, and the render already does `DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark`. Making
 * this a complete Record was a baselined type error the type-check lane carried; keeping it
 * Partial keeps the source honest instead of re-baselining a lie. Every real deck has a motif:
 * mindfuck was the missing one (card fell back to spark, plate to ink — two identities).
 */
export const DECK_MOTIFS: Partial<Record<DeckId, string>> = {
  // Spark: scattered starbursts — easy laughs, light touches
  spark: 'M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',

  // Closer: interlocking circles — connection, conversation. Two r5.5 rings
  // centred (9,12)/(15,12) filling the viewBox like every other motif; the old
  // pair were near-concentric r4 rings that read as one tiny empty circle in
  // the DeckPlate medallion (grade 2026-12-31).
  closer: 'M3.5 12a5.5 5.5 0 1 1 11 0 5.5 5.5 0 1 1-11 0ZM9.5 12a5.5 5.5 0 1 1 11 0 5.5 5.5 0 1 1-11 0Z',

  // Slow Burn: flame wisps — sensual, building tension
  slowburn: 'M12 3c1 3-2 4.5-2 8a2 2 0 0 0 4 .2C14 8 16 9.5 15.5 13A4.5 4.5 0 0 1 6.6 12C6 7.5 10 6 12 3Z',

  // After Dark: crescent moon — explicit, invitation-only
  afterdark: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z',

  // Curious: the KEY half of "question mark that doubles as a key" — kink exploration.
  // Card-face v4 (Qwen4 local-vision grade 6/10): the motif was a bare "?" glyph that read as an
  // unfinished placeholder at card scale. It now draws a key (bow + stem + teeth): a deliberate
  // object, not a "?" — the deck's own comment said it was always meant to be "a key".
  curious: 'M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM12 11v9M12 15h3M12 18h2',

  // Inferno: abstract flame shards — all spice, no mercy
  inferno: 'M12 3c0 3-3 4-3 7M12 3c0 3 3 4 3 7M6 21c0-6 6-8 6-14 0 6 6 8 6 14M3 16c2-3 4-4 6-5M21 16c-2-3-4-4-6-5',

  // Extreme: a bolt — the deck begins where every other deck has stopped, at level 7
  extreme: 'M13 2 4 14h6l-1 8 9-12h-6l1-8Z',

  // Mindfuck: a spiral — narration and mind games, the thought that keeps circling back
  mindfuck: 'M12 12h.01M12 8a4 4 0 1 1-4 4M12 5a7 7 0 1 1-7 7M12 2a10 10 0 1 1-10 10',
};

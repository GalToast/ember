// Shared setup types. Created for ticket A2 #18 (Setup split): the names shape
// is shared between Setup.svelte (coordinator) and src/components/setup/*.svelte
// so sections extracted one at a time stay in sync with the props they receive.

export type Names = { a: string; b: string };

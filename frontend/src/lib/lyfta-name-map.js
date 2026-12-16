// Lyfta names that carry no equipment, so the word-bag matcher finds no catalogue entry and they
// would land as custom exercises. Used by matchLyftaName (import-csv.js) only when the source is
// Lyfta. Keys are the lowercased Lyfta name; each id was checked against its catalogue name.
export const LYFTA_NAME_MAP = {
  'cable one arm biceps curl': '2656', // catalogue: "cable one arm biceps curl v. 2"
  'one arm bent-over row': '0292',
  'seated lateral raise': '0396',
  'straight back seated row': '0239',
}

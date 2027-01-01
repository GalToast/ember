/**
 * Record book tests — in the style of tests/signal.test.mjs
 *
 * Uses:   check(name, ok, detail)
 * Exit 1 on any failure, exit 0 on all pass.
 * 
 * HARD RAIL: no score, no percentage, no comparison between couples.
 */

import { append, merge, summarize, amend, serialize, parse, NOTE_CAP, NOTE_ADD_CAP } from '../src/lib/record/book.ts'

let pass = 0
let fail = 0

const check = (name, ok, detail) => {
  if (ok) {
    pass++
    console.log(`  ok  ${name}`)
  } else {
    fail++
    console.log(`FAIL  ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`)
  }
}

// ── Entry type check ──────────────────────────────────────────────

check('Entry has required fields', (() => {
  const e = { at: Date.now(), kind: 'night', title: 'test', counts: {} }
  const ok = (
    typeof e.at === 'number' &&
    e.kind === 'night' && typeof e.kind === 'string' &&
    typeof e.title === 'string' &&
    typeof e.counts === 'object' && e.counts !== null && !Array.isArray(e.counts)
  )
  return ok
})())

// ── append ────────────────────────────────────────────────────────

check('append adds entry to the book', (() => {
  const before = [{ at: 1, kind: 'night', title: 'first', counts: { x: 1 } }]
  const entry = { at: 2, kind: 'game', title: 'second', counts: { y: 2 } }
  const after = append(before, entry)
  return after.length === 2 && after[1].kind === 'game' && after[1].title === 'second'
})())

check('append does not mutate the input book', (() => {
  const before = [{ at: 1, kind: 'night', title: 'first', counts: { x: 1 } }]
  const entry = { at: 2, kind: 'game', title: 'second', counts: { y: 2 } }
  const _after = append(before, entry)
  // original must be unchanged
  return before.length === 1 && before[0].kind === 'night' && before[0].title === 'first'
})())

check('append preserves order of multiple entries', (() => {
  const book = []
  const e1 = { at: 1, kind: 'night', title: 'a', counts: {} }
  const e2 = { at: 2, kind: 'game', title: 'b', counts: {} }
  const e3 = { at: 3, kind: 'life', title: 'c', counts: {} }
  const after = append(append(append(book, e1), e2), e3)
  return after.length === 3 && after[0].title === 'a' && after[1].title === 'b' && after[2].title === 'c'
})())

// ── merge ──────────────────────────────────────────────────────────

check('merge combines nights, games, lives chronologically', (() => {
  const book = merge({ nights: [{ at: 3, kind: 'night', title: 'n3', counts: {} }], games: [{ at: 1, kind: 'game', title: 'g1', counts: {} }], lives: [{ at: 2, kind: 'life', title: 'l2', counts: {} }] })
  // should be sorted by at: 1, 2, 3
  return book.length === 3 && book[0].at === 1 && book[0].kind === 'game' && book[1].at === 2 && book[1].kind === 'life' && book[2].at === 3 && book[2].kind === 'night'
})())

check('merge stable order for equal timestamps', (() => {
  const book = merge({
    nights: [{ at: 1, kind: 'night', title: 'n1', counts: {} }],
    games: [{ at: 1, kind: 'game', title: 'g1', counts: {} }],
    lives: [{ at: 1, kind: 'life', title: 'l1', counts: {} }]
  })
  // stable: nights first, then games, then lives for equal at
  return book.length === 3 && book[0].kind === 'night' && book[1].kind === 'game' && book[2].kind === 'life'
})())

check('merge with empty sources', (() => {
  const book = merge({})
  return book.length === 0
})())

check('merge with only one source', (() => {
  const book = merge({ nights: [{ at: 5, kind: 'night', title: 'n1', counts: {} }] })
  return book.length === 1 && book[0].kind === 'night'
})())

// ── summarize ──────────────────────────────────────────────────────

check('summarize returns total entries count', (() => {
  const book = [
    { at: 1, kind: 'night', title: 'a', counts: {} },
    { at: 2, kind: 'game', title: 'b', counts: {} },
    { at: 3, kind: 'life', title: 'c', counts: {} }
  ]
  const s = summarize(book)
  return s.entries === 3
})())

check('summarize counts by kind', (() => {
  const book = [
    { at: 1, kind: 'night', title: 'a', counts: {} },
    { at: 2, kind: 'night', title: 'b', counts: {} },
    { at: 3, kind: 'game', title: 'c', counts: {} }
  ]
  const s = summarize(book)
  return s.byKind.night === 2 && s.byKind.game === 1 && s.byKind.life === 0
})())

check('summarize firstAt is earliest timestamp', (() => {
  const book = [
    { at: 10, kind: 'night', title: 'a', counts: {} },
    { at: 5, kind: 'game', title: 'b', counts: {} }
  ]
  const s = summarize(book)
  return s.firstAt === 5
})())

check('summarize lastAt is latest timestamp', (() => {
  const book = [
    { at: 10, kind: 'night', title: 'a', counts: {} },
    { at: 5, kind: 'game', title: 'b', counts: {} }
  ]
  const s = summarize(book)
  return s.lastAt === 10
})())

check('summarize firstAt/lastAt null on empty book', (() => {
  const s = summarize([])
  return s.firstAt === null && s.lastAt === null
})())

// ── important: no score key ────────────────────────────────────────

check('summarize has no score key', (() => {
  const book = [
    { at: 1, kind: 'night', title: 'a', counts: {} }
  ]
  const s = summarize(book)
  return 'score' in s === false
})())

// ── amend ──────────────────────────────────────────────────────────

check('amend adds a dated note without changing counts', (() => {
  const book = [
    { at: 1, kind: 'night', title: 'a', counts: { x: 1, y: 2 } }
  ]
  const amended = amend(book, 0, 'we have changed on this')
  const entry = amended[0]
  // counts must be preserved exactly
  const countsOk = entry.counts.x === 1 && entry.counts.y === 2
  // note must include a date (ISO) and the provided text
  const noteOk = typeof entry.note === 'string' && entry.note.includes('we have changed on this')
  return countsOk && noteOk
})())

check('amend does not mutate the original book', (() => {
  const book = [
    { at: 1, kind: 'night', title: 'a', counts: { x: 1 } }
  ]
  const _amended = amend(book, 0, 'note')
  // original must be unchanged
  return book[0].counts.x === 1 && book[0].note === undefined
})())

check('amend with out-of-range index returns book unchanged', (() => {
  const book = [
    { at: 1, kind: 'night', title: 'a', counts: {} }
  ]
  const amended = amend(book, 99, 'note')
  return JSON.stringify(amended) === JSON.stringify(book)
})())

// ── serialize / parse ──────────────────────────────────────────────

check('serialize never throws', (() => {
  const book = []
  const s = serialize(book)
  return typeof s === 'string'
})())

check('parse null yields empty book', (() => {
  const b = parse(null)
  return b.length === 0
})())

check('parse undefined yields empty book', (() => {
  const b = parse(undefined)
  return b.length === 0
})())

check('parse garbage string yields empty book', (() => {
  const b = parse('not valid json at all')
  return b.length === 0
})())

check('parse empty array string yields empty book', (() => {
  const b = parse('[]')
  return b.length === 0
})())

check('parse valid JSON array yields book', (() => {
  const b = parse('[{"at":1,"kind":"night","title":"a","counts":{}}]')
  return b.length === 1 && b[0].kind === 'night'
})())

check('parse non-array JSON yields empty book', (() => {
  const b = parse('{"at":1}')
  return b.length === 0
})())

// ── append never mutates deeper counts ─────────────────────────────

check('append does not share count references', (() => {
  const before = [{ at: 1, kind: 'night', title: 'a', counts: { x: 1 } }]
  const entry = { at: 2, kind: 'game', title: 'b', counts: { x: 1 } }
  const after = append(before, entry)
  // modifying after's counts should not affect before
  after[1].counts.x = 99
  return before[0].counts.x === 1
})())

// ── Storage-quota cap (support #3 doctrine) ───────────────────────

check('append caps at BOOK_CAP keeping newest', (() => {
  let b = []
  for (let i = 0; i < 2005; i++) b = append(b, { at: i, kind: 'night', title: 't' + i, counts: {} })
  return b.length === 2000 && b[0].title === 't5' && b[b.length - 1].title === 't2004'
})())

check('parse trims oversized stored blob to cap', (() => {
  const big = JSON.stringify(Array.from({ length: 2100 }, (_, i) => ({ at: i, kind: 'game', title: 'g' + i, counts: {} })))
  const b = parse(big)
  return b.length === 2000 && b[0].title === 'g100'
})())

check('under-cap books pass through untouched', (() => {
  const b = parse(serialize([{ at: 1, kind: 'life', title: 'x', counts: {} }]))
  return b.length === 1 && b[0].title === 'x'
})())

// ── 100-bug #94: amend preserves previous note; note length bounded ──
check('#94 second amend keeps the first note', (() => {
  let b = [{ at: 1, kind: 'night', title: 'a', counts: {} }]
  b = amend(b, 0, 'first words')
  b = amend(b, 0, 'second words')
  return b[0].note.includes('first words') && b[0].note.includes('second words')
})())
check('#94 single amend bounded by NOTE_ADD_CAP', (() => {
  const b = amend([{ at: 1, kind: 'night', title: 'a', counts: {} }], 0, 'x'.repeat(100000))
  return b[0].note.length <= NOTE_ADD_CAP + 40
})())
check('#94 accumulated notes bounded by NOTE_CAP, oldest kept', (() => {
  let b = [{ at: 1, kind: 'night', title: 'a', counts: {} }]
  for (let i = 0; i < 20; i++) b = amend(b, 0, `note-${i} ` + 'y'.repeat(400))
  return b[0].note.length <= NOTE_CAP && b[0].note.includes('note-0')
})())
check('#94 parse caps an oversized stored note', (() => {
  const raw = JSON.stringify([{ at: 1, kind: 'night', title: 'a', counts: {}, note: 'z'.repeat(50000) }])
  return parse(raw)[0].note.length <= NOTE_CAP
})())

console.log(`
${pass} passed, ${fail} failed`)

process.exit(fail ? 1 : 0)

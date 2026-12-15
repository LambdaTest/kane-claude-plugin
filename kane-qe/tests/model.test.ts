import { describe, expect, test } from 'claude-code/testing'

import { adapt, splitLines } from '../hooks/adapter'
import type { Ev } from '../hooks/adapter'
import {
  band,
  latest,
  allPassed,
  cardFailures,
  cardFooter,
  firstLine,
  cardHeader,
  cardResult,
  isRunCommand,
  featureWords,
  fold,
  foldMember,
  gapsPrompt,
  historyDetail,
  historyEntry,
  onGrid,
  labelFromCommand,
  newRun,
  parseCoverGaps,
  rowText,
  rowWidth,
  savedTestsFor,
  tidyStep,
  isTrackedEdit,
} from '../hooks/model'
import { MASCOT, mascotSvg, pixelFrame } from '../hooks/mascot'
import type { Pose } from '../hooks/mascot'
import type { BandOptions } from '../hooks/model'
import type { Assurance, HistoryEntry, Kind, Run } from '../types'
import { runFailed, runPassed, testmdPassed, testrunFailed, testrunPassed, testrunPassedMember } from './fixtures/fixtures'

const T0 = Date.parse('2026-10-08T10:00:00.000Z')
const READY: Assurance = { state: 'ready', designedPct: 82, provenPct: 47, useCases: [1, 2, 3, 4].map(i => ({ id: `uc-${i}`, designed: 80, proven: 40, stale: 0, toDesign: 0, toCover: 1, pending: [] })) }
const opts = (o: Partial<BandOptions> = {}): BandOptions => ({ assurance: READY, now: T0 + 30_000, columns: 80, ...o })
const rows = (runs: Run[], o: Partial<BandOptions> = {}) => band(runs, opts(o)).rows.map(rowText)

const events = (stream: string): Ev[] => splitLines(stream).lines.flatMap(l => adapt(l).events)
const replay = (stream: string, kind: Kind, id = 'r'): Run => events(stream).reduce(fold, newRun(id, kind, `/s/${id}`, Date.parse(JSON.parse(stream.split('\n')[0]!).ts)))

/** A run built from a few events, timed from T0. */
function run(id: string, kind: Kind, evs: Ev[], start = T0): Run {
  return evs.reduce(fold, newRun(id, kind, `/s/${id}`, start))
}
const step = (n: number, status: 'running' | 'done' | 'failed', text: string, s = 0): Ev => ({ k: 'step', n, status, text, at: T0 + s * 1000 })
const label = (text: string): Ev => ({ k: 'label', text, rank: 4, at: T0 })
const passed = (s: number): Ev => ({ k: 'runEnd', status: 'passed', credits: 12.4, at: T0 + s * 1000 })
const failedEnd = (s: number, why = 'Postcode field rejects valid input'): Ev => ({ k: 'runEnd', status: 'failed', why, category: 'functional_defect', severity: 'major', confidence: 0.86, at: T0 + s * 1000 })

const one = () => run('one', 'run', [label('checkout_guest_test.md'), step(1, 'done', 'Open the cart', 5), step(2, 'running', 'Fill the shipping address', 6)])
const loginPassed = () => run('login', 'run', [label('login_test.md'), step(1, 'done', 'Sign in', 10), passed(20)], T0 - 600_000)
const checkoutFailed = () => run('co', 'run', [label('checkout_guest_test.md'), step(1, 'done', 'Open the cart', 5), step(2, 'failed', 'Fill the shipping address', 20), failedEnd(21)], T0 - 600_000)

function suite(states: ('pending' | 'running' | 'passed' | 'failed')[]): Run {
  const paths = states.map((_, i) => `/p/.testmuai/tests/t${i}_test.md`)
  let s = fold(newRun('suite', 'testrun', '/s/suite', T0), { k: 'plan', members: paths, at: T0 })
  s = fold(s, label('suite · --tags smoke'))
  states.forEach((st, i) => {
    if (st === 'pending') return
    s = fold(s, { k: 'memberStart', path: paths[i]!, at: T0 + 1000 })
    if (st === 'running') s = foldMember(s, paths[i]!, { k: 'mdStepStart', index: 1, heading: 'Open the page', at: T0 + 2000 })
    if (st === 'passed' || st === 'failed') {
      if (st === 'failed') s = foldMember(s, paths[i]!, { k: 'mdStepStart', index: 1, heading: 'Fill the shipping address', at: T0 + 2000 })
      s = fold(s, { k: 'memberEnd', path: paths[i]!, status: st, durationS: 9, at: T0 + 10_000 })
    }
  })
  return s
}

describe('the band, state by state, at 60, 80 and 120 columns', () => {
  for (const columns of [60, 80, 120]) {
    test(`nothing has run yet (${columns})`, () => {
      const r = rows([], { columns })
      expect(r[0]).toBe(' idle  [Open]')
      expect(r[1]).toBe('')
      expect(r[2]).toContain('47% proven · 4 use cases')
      expect(rows([], { columns, last: { label: 'login_test.md', status: 'passed', at: T0 - 7_200_000 } })[1]).toBe('last run ✓ login · 2h ago')
    })
    test(`idle, with results (${columns})`, () => {
      const r = rows([loginPassed(), checkoutFailed()], { columns })
      expect(r[0]).toContain('✓ 1 passed · ✗ 1 failed')
      expect(r[1]).toContain('✗ checkout_guest failed on Fill the shipping address')
    })
    test(`an untested change (${columns})`, () => {
      expect(rows([], { columns, change: { files: 2, mode: 'offer' } })[1]).toBe('⚠ 2 files changed, untested [Test this change]')
      expect(rows([], { columns, change: { files: 1, mode: 'auto' } })[1]).toBe(columns >= 80 ? '⚠ 1 file changed, untested · Claude will test this before it finishes' : '⚠ 1 file changed, untested · Claude will test it')
    })
    test(`one test running (${columns})`, () => {
      const r = rows([one()], { columns })
      expect(r[0]).toContain(' running  checkout_guest 30s [Open]')
      expect(r[1]).toBe('Fill the shipping address')
      expect(band([one()], opts({ columns })).think).toBe(true)
    })
    test(`several runs at once (${columns})`, () => {
      const r = rows([one(), run('b', 'run', [label('search_test.md'), step(1, 'running', 'Searching', 2)], T0 + 5000)], { columns })
      expect(r[0]).toContain(' 2 runs  ■■ 2 running')
      expect(r[1]).toMatch(/^now checkout_guest 30s/)
    })
    test(`a suite, midway, and a failure during it (${columns})`, () => {
      const mid = rows([suite(['passed', 'passed', 'running', 'pending'])], { columns })
      expect(mid[0]).toContain(' suite  ■■■□ 2 of 4 tests done · 1 running · 1 left [Open]')
      expect(mid[1]).toMatch(/^now t2 /)
      const bad = rows([suite(['passed', 'failed', 'running', 'pending'])], { columns })
      expect(bad[1]).toContain('✗ t1 failed on Fill the shipping address')
    })
  }

  test('a saved test keeps kane’s verdict over a later failure that has none', () => {
    let r = run('t', 'testmd', [label('cart_add_test.md'), { k: 'mdStepStart', index: 1, heading: 'Add an iPod to the cart', at: T0 }])
    r = fold(r, { k: 'runEnd', status: 'failed', why: 'The Edit cart button is gone; the drawer shows View Cart', category: 'locator_rot', at: T0 + 5000 })
    r = fold(r, { k: 'runEnd', status: 'failed', why: 'No start URL provided. Pass --url', at: T0 + 6000 })
    r = fold(r, { k: 'mdDone', status: 'failed', at: T0 + 6000 })
    expect(r.failure?.why).toBe('The Edit cart button is gone; the drawer shows View Cart')
    expect(r.failure?.category).toBe('locator_rot')
  })

  test('a run refused before any step shows kane’s reason', () => {
    const r = run('u', 'run', [label('Type a postcode'), { k: 'runEnd', status: 'failed', why: 'No start URL provided. Pass --url', at: T0 + 1000 }])
    expect(rows([r])[1]).toContain('✗ Type a postcode failed: No start URL provided')
  })

  test('every state fits its width: names are cut, then items drop from the right, [ Open ] stays', () => {
    const long = 'Search for wireless noise cancelling headphones and add the cheapest one to the cart then verify the subtotal'
    const states: [Run[], Partial<BandOptions>][] = [
      [[run('l', 'run', [label(long), step(1, 'running', long, 2)])], {}],
      [[suite(Array(12).fill('pending').map((x, i) => (i < 3 ? 'running' : i === 4 ? 'failed' : x)))], {}],
      [[one(), run('b', 'run', [label(long), step(1, 'running', 'x', 2)])], {}],
      [[run('f', 'run', [label(long), step(1, 'failed', long, 2), failedEnd(3)])], {}],
      [[], { change: { files: 12, mode: 'auto' } }],
      [[], { change: { files: 12, mode: 'offer' } }],
      [[], { last: { label: `${long}_test.md`, status: 'passed', at: T0 - 9e6 } }],
    ]
    for (const columns of [51, 71, 111]) {
      for (const [runs, o] of states) {
        for (const r of band(runs, opts({ ...o, columns })).rows) expect(rowWidth(r)).toBeLessThanOrEqual(columns)
        expect(band(runs, opts({ ...o, columns })).rows[0].button?.key).toBe('open')
      }
    }
  })

  test('assurance: not set up, nothing run yet, unknown', () => {
    expect(rows([], { assurance: { state: 'none' } })[2]).toBe('assurance not set up [Set up now]')
    expect(rows([], { assurance: { state: 'ready', designedPct: 82, useCases: [] } })[2]).toBe('assurance ━━━━━━━━━━━━━─── 82% designed · nothing run yet')
    expect(rows([], { assurance: { state: 'unknown' } })[2]).toBe('assurance')
  })

  test('a newer kane-cli shows the run and says so, nothing else', () => {
    const r = rows([run('n', 'run', [label('login_test.md'), { k: 'newer', at: T0 }])])
    expect(r[0]).toContain('running  login')
    expect(r[1]).toBe('this kane-cli is newer than the mod')
  })

  test('a run waiting on a question says so on row 2, in the warning colour', () => {
    const b = band([run('q', 'run', [label('login_test.md'), step(1, 'done', 'Open the sign-in page', 2), { k: 'ask', question: 'Which account should I use?', at: T0 + 3000 }])], opts())
    expect(rowText(b.rows[1])).toBe('waiting for an answer: Which account should I use?')
    expect((b.rows[1].items[0] as { c?: string }).c).toBe('#ffa45c')
  })

  test('a grid run replayed after the fact does not animate the mascot', () => {
    const replayed = run('g', 'run', [{ k: 'postHoc' }, label('login_test.md'), step(1, 'running', 'Open the page', 1)])
    expect(band([replayed], opts()).think).toBe(false)
    expect(rows([replayed])[0]).toContain('running')
  })

  test('the mascot thinks only while something runs', () => {
    expect(band([one()], opts()).think).toBe(true)
    expect(band([loginPassed()], opts()).think).toBe(false)
  })

  test('past 40 tests the cells become a proportional bar', () => {
    const r = rows([suite([...Array(30).fill('passed'), ...Array(20).fill('pending'), 'running'])])
    expect(r[0]).not.toContain('□')
    expect(r[0]).toContain('of 51 tests done')
  })
})

describe('a suite on the remote grid', () => {
  const remote = (evs: Ev[]): Run => evs.reduce(fold, suite(['pending', 'pending', 'pending']))
  const start: Ev = { k: 'remote', backend: 'hyperexecute', dispatched: false, at: T0 }
  const sent: Ev = { k: 'remote', jobId: 'j-42', jobUrl: 'https://grid.example/jobs/j-42', dispatched: true, at: T0 + 5_000 }

  for (const columns of [60, 80, 120]) {
    test(`before the job reports, the band says where the tests are (${columns})`, () => {
      const sending = rows([remote([start])], { columns })
      expect(sending[0]).toContain(' suite  □□□ 3 tests on the grid')
      const r = rows([remote([start, sent])], { columns })
      expect(r[0]).toContain(' suite  □□□ 3 tests on the grid')
      if (columns >= 80) {
        expect(sending[0]).toContain('· sending the job')
        expect(r[0]).toContain('· sent 25s ago [Open]')
        expect(r[1]).toBe('grid hyperexecute · each test is reported when the job ends')
      }
      for (const row of band([remote([start, sent])], opts({ columns })).rows) expect(rowWidth(row) <= columns).toBe(true)
    })
  }

  test('it keeps the job and its link, and the mascot keeps thinking', () => {
    const s = remote([start, sent])
    expect(s.remote).toEqual({ backend: 'hyperexecute', jobId: 'j-42', jobUrl: 'https://grid.example/jobs/j-42', dispatchedAt: T0 + 5_000 })
    expect(onGrid(s)).toBe(true)
    expect(band([s], opts()).think).toBe(true)
  })

  test('once the grid reports its tests, the band counts them as any suite', () => {
    const paths = (remote([]).members ?? []).map(m => m.id)
    const s = remote([start, sent, { k: 'postHoc' }, { k: 'memberStart', path: paths[0]!, at: T0 + 1000 }, { k: 'memberEnd', path: paths[0]!, status: 'passed', at: T0 + 9000 }])
    expect(onGrid(s)).toBe(false)
    expect(rows([s])[0]).toContain('1 of 3 tests done')
  })

  test('a job that fails before any test reports gives every test the job’s reason', () => {
    const s = remote([start, { k: 'error', message: 'No such grid: foo', at: T0 + 1000 }, { k: 'suiteDone', status: 'failed', at: T0 + 2000 }])
    expect((s.members ?? []).map(m => m.status)).toEqual(['failed', 'failed', 'failed'])
    expect(s.members?.[0]?.failure?.why).toBe('No such grid: foo')
    expect(rows([s], { now: T0 + 3000 })[0]).toContain('✗ 3 failed')
  })

  test('a local suite that ends early leaves its unstarted tests waiting', () => {
    const s = fold(suite(['passed', 'pending']), { k: 'suiteDone', status: 'failed', at: T0 + 2000 })
    expect((s.members ?? []).map(m => m.status)).toEqual(['passed', 'pending'])
  })
})

describe('the card in the chat', () => {
  const texts = (r: Run, now = T0 + 70_000) => cardResult(r, now).map(s => s.t)
  const cases: { name: string; run: Run; want: string[] }[] = [
    { name: 'a passed run: status, time, credits', run: run('a', 'run', [label('login_test.md'), step(1, 'done', 'Sign in', 3), passed(41)]), want: ['✓ passed', '41s', '12.4 credits'] },
    { name: 'a failed run with no credits reported shows none', run: run('b', 'run', [label('x'), step(1, 'failed', 'Open', 3), { k: 'runEnd', status: 'failed', why: 'boom', at: T0 + 66_000 }]), want: ['✗ failed', '1m 06s'] },
    { name: 'a finished suite: its counts and time', run: fold(suite(['passed', 'passed', 'failed']), { k: 'suiteDone', status: 'failed', at: T0 + 90_000 }), want: ['2 passed', '1 failed', '1m 30s'] },
    { name: 'a finished suite with no failure says so in one mark', run: fold(suite(['passed', 'passed', 'passed']), { k: 'suiteDone', status: 'passed', at: T0 + 90_000 }), want: ['✓ all 3 passed', '1m 30s'] },
    { name: 'a suite that ended failed with every reported test passed keeps its counts', run: fold(suite(['passed', 'passed']), { k: 'suiteDone', status: 'failed', at: T0 + 90_000 }), want: ['2 passed', '1m 30s'] },
    { name: 'a suite still going says what is left', run: suite(['passed', 'running', 'pending']), want: ['1 passed', '1 running', '1 left', '1m 10s'] },
  ]
  for (const c of cases) test(c.name, () => expect(texts(c.run)).toEqual(c.want))

  test('the header fits its room: the name is cut, then credits and time drop, the status stays', () => {
    const r = run('a', 'run', [label('a-very-long-test-name-that-will-not-fit-anywhere_test.md'), step(1, 'done', 'Sign in', 3), passed(41)])
    const wide = cardHeader(r, T0 + 50_000, 120)
    expect(wide.name).toBe('a-very-long-test-name-that-will-not-fit-anywhere_test.md')
    expect(wide.result.map(s => s.t)).toEqual(['✓ passed', '41s', '12.4 credits'])
    const mid = cardHeader(r, T0 + 50_000, 50)
    expect(mid.name.endsWith('…')).toBe(true)
    expect(mid.result[0]!.t).toBe('✓ passed')
    const narrow = cardHeader(r, T0 + 50_000, 30)
    expect(narrow.result.map(s => s.t)).toEqual(['✓ passed'])
  })

  test('everything passed only when the run ended passed, and for a suite every one of its tests did', () => {
    const done = (list: Parameters<typeof suite>[0], status: 'passed' | 'failed') => fold(suite(list), { k: 'suiteDone', status, at: T0 + 90_000 })
    const cases: { name: string; run: Run; all: boolean }[] = [
      { name: 'a passed run', run: run('a', 'run', [label('x'), step(1, 'done', 'Sign in', 3), passed(41)]), all: true },
      { name: 'a failed run', run: run('b', 'run', [label('x'), { k: 'runEnd', status: 'failed', why: 'boom', at: T0 + 66_000 }]), all: false },
      { name: 'a suite with every test passed', run: done(['passed', 'passed'], 'passed'), all: true },
      { name: 'a suite with one failure', run: done(['passed', 'failed'], 'failed'), all: false },
      { name: 'a suite that ended failed though every test it reported passed', run: done(['passed', 'passed'], 'failed'), all: false },
      { name: 'a suite that ended passed with a test unreported', run: done(['passed', 'pending'], 'passed'), all: false },
      { name: 'a suite still running', run: suite(['passed', 'running']), all: false },
    ]
    for (const c of cases) expect(allPassed(c.run), c.name).toBe(c.all)
  })

  test('the card closes with one solid badge naming who verified it', () => {
    expect(cardFooter().map(s => s.t)).toEqual([' ⛨ Verified with KaneAI '])
    expect(cardFooter().every(s => s.bg !== undefined && s.b === true)).toBe(true)
  })

  test('the first line of a reason or a step is its first line that is not blank', () => {
    const cases: [string, string][] = [
      ['Postcode rejected', 'Postcode rejected'],
      ['Postcode rejected\nmore detail', 'Postcode rejected'],
      ['\n  Postcode rejected  \nmore', 'Postcode rejected'],
      ['\n\n', ''],
    ]
    for (const [text, want] of cases) expect(firstLine(text), JSON.stringify(text)).toBe(want)
  })

  test('the mascot as a picture is its pixel frame: one square per coloured pixel, no image file or embedded data', () => {
    const cases: { pose: Pose; frame: Pose }[] = [
      { pose: 'c', frame: 'c' },
      { pose: 'lm', frame: 'l' },
      { pose: 'x', frame: 'x' },
    ]
    for (const c of cases) {
      const svg = mascotSvg(c.pose)
      const coloured = pixelFrame(c.frame).join('').split('').filter(k => k in MASCOT.palette).length
      expect(svg.match(/<rect /g)?.length, c.pose).toBe(coloured)
      expect(svg, c.pose).not.toMatch(/<image|base64|href/)
    }
    // The open eyes are white; a blink draws them grey.
    expect(mascotSvg('c')).toContain('fill="#ffffff"')
    expect(mascotSvg('x')).not.toContain('fill="#ffffff"')
  })

  test('a suite’s card names three failures at most, newest first, then how many more', () => {
    const s = fold(suite(['failed', 'failed', 'failed', 'failed', 'failed', 'passed']), { k: 'suiteDone', status: 'failed', at: T0 + 90_000 })
    const f = cardFailures(s)
    expect(f.rows.length).toBe(3)
    expect(f.more).toBe(2)
    expect(cardFailures(suite(['passed'])).rows).toEqual([])
  })

  test('only kane-cli test runs get a card', () => {
    const cases: [string, boolean][] = [
      ['kane-cli run "Search for iPod" --agent', true],
      ['cd app && kane-cli testmd run .testmuai/tests/login_test.md --agent', true],
      ['kane-cli testrun run --tags smoke', true],
      ['kane-cli cover gaps --json', false],
      ['kane-cli whoami', false],
      ['npm test', false],
    ]
    for (const [command, want] of cases) expect(isRunCommand(command)).toBe(want)
  })
})

describe('the running step', () => {
  const spins = (runs: Run[], o: Partial<BandOptions> = {}) => band(runs, opts(o)).rows.map(r => r.spin === true)

  test('one run: its step is drawn behind a spinner; nothing else is', () => {
    expect(spins([one()])).toEqual([false, true, false])
  })
  test('a run waiting on a question is not spinning', () => {
    expect(spins([fold(one(), { k: 'ask', question: 'Which account?', at: T0 + 7000 })])).toEqual([false, false, false])
  })
  test('a suite: the now row spins, a failure row does not', () => {
    expect(spins([suite(['passed', 'running', 'pending'])])).toEqual([false, true, false])
    expect(spins([suite(['failed', 'running', 'pending'])])).toEqual([false, false, false])
  })
  test('idle: nothing spins', () => {
    expect(spins([loginPassed()])).toEqual([false, false, false])
  })
  test('the spinner is part of the row’s width', () => {
    for (const columns of [60, 80, 120]) for (const row of band([one()], opts({ columns })).rows) expect(rowWidth(row) <= columns).toBe(true)
  })
})

describe('a test run more than once', () => {
  const failedThen = (later: Ev[]) => [checkoutFailed(), run('co2', 'run', [label('checkout_guest_test.md'), step(1, 'done', 'Open the cart', 5), ...later], T0 - 300_000)]

  test('counts once, by its latest result: a failure it has since passed is gone from the band', () => {
    const r = rows(failedThen([passed(40)]), { now: T0 + 60_000 })
    expect(r[0]).toContain('✓ 1 passed')
    expect(r[0]).not.toContain('failed')
    expect(r[1]).toBe('')
  })

  test('a pass it has since failed shows the failure', () => {
    const r = rows([loginPassed(), run('l2', 'run', [label('login_test.md'), step(1, 'failed', 'Sign in', 25), failedEnd(30)], T0 - 100_000)], { now: T0 + 60_000 })
    expect(r[0]).toContain('✗ 1 failed')
    expect(r[0]).not.toContain('passed')
    expect(r[1]).toContain('✗ login failed on Sign in')
  })

  test('different tests are all kept', () => {
    expect(latest([loginPassed(), checkoutFailed()]).length).toBe(2)
  })
})

describe('history', () => {
  const cases: { name: string; run: Run; want: HistoryEntry | undefined; detail?: string }[] = [
    { name: 'a run still going is not kept', run: run('a', 'run', [label('Search'), step(1, 'running', 'Open the page')]), want: undefined },
    { name: 'a passed run', run: run('b', 'run', [label('Search'), step(1, 'done', 'Open the page', 3), passed(41)]), want: { label: 'Search', status: 'passed', at: T0 + 41_000, kind: 'run', seconds: 41 }, detail: 'passed · 41s' },
    {
      name: 'a failed run keeps where it failed',
      run: run('c', 'run', [label('Checkout'), step(1, 'failed', 'Fill the shipping address', 30), failedEnd(66)]),
      want: { label: 'Checkout', status: 'failed', at: T0 + 66_000, kind: 'run', seconds: 66, where: 'Fill the shipping address' },
      detail: 'failed on Fill the shipping address · 1m 06s',
    },
    {
      name: 'a suite keeps its counts',
      run: fold(suite(['passed', 'passed', 'failed']), { k: 'suiteDone', status: 'failed', at: T0 + 90_000 }),
      want: { label: 'suite · --tags smoke', status: 'failed', at: T0 + 90_000, kind: 'testrun', seconds: 90, tests: { passed: 2, failed: 1 } },
      detail: '2 passed · 1 failed · 1m 30s',
    },
  ]
  for (const c of cases) {
    test(c.name, () => {
      const e = historyEntry(c.run)
      expect(e).toEqual(c.want)
      if (e && c.detail) expect(historyDetail(e)).toBe(c.detail)
    })
  }

  test('an entry kept by an earlier version still reads', () => {
    expect(historyDetail({ label: 'login_test.md', status: 'passed', at: T0 })).toBe('passed')
    expect(historyDetail({ label: 'x', status: 'failed', at: T0 })).toBe('failed')
  })
})

describe('recorded streams replayed', () => {
  test('surface run, failed: kane’s own root cause, where, and credits', () => {
    const r = replay(runFailed, 'run')
    expect(r.status).toBe('failed')
    expect(r.label).toContain('Click Enable Notification')
    expect(r.failure?.why).toContain('previous-step control accepted the click')
    expect(r.failure?.category).toBe('functional_defect')
    expect(Math.round((r.credits ?? 0) * 100) / 100).toBe(43.31)
    expect(r.steps.every(s => s.status !== 'running')).toBe(true)
    expect(rows([r])[1]).toContain('failed on')
  })

  test('surface run, while running then passed', () => {
    const lines = splitLines(runPassed).lines
    const half = lines.slice(0, 12).flatMap(l => adapt(l).events).reduce(fold, newRun('p', 'run', '/s/p', Date.parse(JSON.parse(lines[0]!).ts)))
    expect(half.status).toBe('running')
    expect(rows([half], { now: half.startedAt + 60_000 })[0]).toContain('running')
    const r = replay(runPassed, 'run')
    expect(r.status).toBe('passed')
    expect(r.steps.length).toBeGreaterThan(4)
    expect(r.steps.every(s => !/^Step \d+$/.test(s.text))).toBe(true)
  })

  test('surface testmd: file steps named from their objective, with think, act and checks', () => {
    const r = replay(testmdPassed, 'testmd')
    expect(r.status).toBe('passed')
    expect(r.steps).toHaveLength(2)
    expect(r.steps[0]?.text).toBe('locate the catalog product-name search box')
    expect(r.steps[1]?.checks?.[0]?.ok).toBe(true)
    expect(r.steps[1]?.act).toBeDefined()
    expect(r.credits).toBeGreaterThan(30)
  })

  test('surface testrun: plan, member stream, and the end', () => {
    let s = replay(testrunPassed, 'testrun', 'suite')
    const path = s.members?.[0]?.id ?? ''
    for (const ev of events(testrunPassedMember)) s = foldMember(s, path, ev)
    expect(s.status).toBe('passed')
    expect(s.members).toHaveLength(1)
    expect(s.members?.[0]?.status).toBe('passed')
    expect(s.members?.[0]?.steps.length).toBeGreaterThan(0)
    const failed = replay(testrunFailed, 'testrun', 'suite2')
    expect(failed.status).toBe('failed')
    expect(failed.members?.[0]?.status).toBe('failed')
  })
})

describe('labels, edits and drafts', () => {
  test('a run is named from the command Claude ran', () => {
    expect(labelFromCommand('cd shop && kane-cli testmd run .testmuai/tests/login_test.md --agent')).toEqual({ label: 'login_test.md', surface: 'testmd' })
    expect(labelFromCommand(`kane-cli run "Add a hoodie to the cart" --agent --headless`)).toEqual({ label: 'Add a hoodie to the cart', surface: 'run' })
    expect(labelFromCommand('kane-cli testrun run --tags smoke --parallel 3')).toEqual({ label: 'suite · --tags smoke', surface: 'testrun' })
    expect(labelFromCommand('npm test')).toBeUndefined()
  })

  test('planner noise is dropped from step text', () => {
    expect(tidyStep('click: PRIMARY: Enable Notification toggle; role=switch; text="Off" | HINTS: right side')).toBe('Enable Notification toggle')
    expect(tidyStep('click: Clicking Safari in the list')).toBe('Clicking Safari in the list')
    expect(tidyStep('analyze: The wizard did not advance')).toBe('analyze: The wizard did not advance')
  })

  test('docs and tool folders are not changes to test', () => {
    expect(isTrackedEdit('src/checkout/Address.tsx')).toBe(true)
    expect(isTrackedEdit('README.md')).toBe(false)
    expect(isTrackedEdit('docs/guide.html')).toBe(false)
    expect(isTrackedEdit('.testmuai/tests/a_test.md')).toBe(false)
    expect(isTrackedEdit('.omc/state/hud-stdin-cache.json')).toBe(false)
    expect(isTrackedEdit('src/.env.example')).toBe(true)
  })

  test('a saved test that mentions the changed feature is offered first', () => {
    expect(featureWords('src/checkout/AddressForm.tsx')).toEqual(['checkout', 'address', 'form'])
    const saved = [
      { name: 'login_test.md', text: 'Sign in as the test user' },
      { name: 'checkout_guest_test.md', text: 'Fill the shipping address and check out as a guest' },
    ]
    expect(savedTestsFor(['/p/src/checkout/AddressForm.tsx'], saved)).toEqual(['checkout_guest_test.md'])
    expect(savedTestsFor(['/p/src/utils/index.ts'], saved)).toEqual([])
    // Both mention search; the one named for it comes first.
    const both = [
      { name: 'cart_add_test.md', text: 'Search for iPod Nano and add it to the cart' },
      { name: 'search_ipod_test.md', text: 'Search for iPod and assert 4 products are listed' },
    ]
    expect(savedTestsFor(['/p/src/search/searchQuery.ts'], both)).toEqual(['search_ipod_test.md', 'cart_add_test.md'])
  })

  test('equal matches: the test that last failed comes first, then the one run most recently, then by name', () => {
    const saved = ['guest-checkout-places-order_test.md', 'guest-checkout-refuses-email_test.md', 'checkout_guest_test.md', 'checkout_express_test.md'].map(name => ({ name, text: 'Checkout as guest.' }))
    const changed = ['src/checkout/validate.js']
    expect(savedTestsFor(changed, saved)).toEqual(['checkout_express_test.md', 'checkout_guest_test.md', 'guest-checkout-places-order_test.md', 'guest-checkout-refuses-email_test.md'])
    const last = { 'checkout_guest_test.md': { status: 'failed' as const, at: T0 }, 'guest-checkout-refuses-email_test.md': { status: 'passed' as const, at: T0 + 5000 } }
    expect(savedTestsFor(changed, saved, last)).toEqual(['checkout_guest_test.md', 'guest-checkout-refuses-email_test.md', 'checkout_express_test.md', 'guest-checkout-places-order_test.md'])
    // A better match still outranks a failure.
    const better = [...saved, { name: 'validate_postcode_test.md', text: 'checkout validate' }]
    expect(savedTestsFor(changed, better, last)[0]).toBe('validate_postcode_test.md')
  })
})

describe('assurance from cover gaps', () => {
  test('a full document', () => {
    const a = parseCoverGaps(
      `noise\n${JSON.stringify({
        stage: 'all',
        design_completeness: { pct: 82, acs_designed: '13/16' },
        proven: { pct: 47, failing: 2, blocked: 1, not_run: 6, latest_run: { started_at: '2026-10-08T08:00:00Z' } },
        usecases: [
          {
            id: 'uc-buy-as-a-guest',
            title: 'Buy as a guest',
            risk: 'high',
            design_completeness: { pct: 75 },
            proven: { pct: 38 },
            stale_acs: 1,
            pending: [
              { stage: 'design', ref: 'ac-payment-declined', title: 'Declined card shows a message', why: 'no test verifies this AC', risk: 'high', kind: 'no-verifies', tag: 'create', ready_command: 'kane-cli design tests --use-case uc-buy-as-a-guest' },
              { stage: 'cover', ref: 'ac-guest-email', kind: 'covered-not-run', ready_command: 'kane-cli testrun run' },
              { stage: 'cover' },
              { stage: 'other', title: 'not a stage the mod knows' },
            ],
          },
          { id: null, title: 'Saved addresses', design_completeness: { pct: 100 }, stale_acs: 0, pending: [] },
        ],
      })}`,
    )
    expect(a).toEqual({
      state: 'ready',
      designedPct: 82,
      provenPct: 47,
      failing: 2,
      blocked: 1,
      lastRunAt: Date.parse('2026-10-08T08:00:00Z'),
      useCases: [
        {
          id: 'uc-buy-as-a-guest',
          title: 'Buy as a guest',
          risk: 'high',
          designed: 75,
          proven: 38,
          stale: 1,
          toDesign: 1,
          toCover: 2,
          pending: [
            { title: 'Declined card shows a message', why: 'no test verifies this AC', risk: 'high', stage: 'design', command: 'kane-cli design tests --use-case uc-buy-as-a-guest' },
            { title: 'ac-guest-email', why: undefined, risk: undefined, stage: 'cover', command: 'kane-cli testrun run' },
            { title: 'gap', why: undefined, risk: undefined, stage: 'cover', command: undefined },
          ],
        },
        { id: 'Saved addresses', title: undefined, risk: undefined, designed: 100, proven: undefined, stale: 0, toDesign: 0, toCover: 0, pending: [] },
      ],
    })
  })

  test('a rollup_version 2 document (kane-cli 0.10 and later)', () => {
    const v2 = (coverage: Record<string, unknown>, ucCoverage: Record<string, unknown>) =>
      JSON.stringify({
        stage: 'all',
        rollup_version: 2,
        coverage,
        designed: { usecases: 2, of: 2 },
        design_completeness: { acs_designed: '13/16', usecases_complete: '1/2', ucs_needing_scenarios: 1 },
        usecases: [
          {
            id: 'uc-3',
            title: 'Find a product by name',
            risk: 'med',
            coverage: ucCoverage,
            designed: { criteria: 5, of: 6 },
            design_completeness: { status: 'partial' },
            stale_acs: 0,
            pending: [{ ref: 'ac-24', id: 'ac-24', title: 'A nonblank search counts its results', stage: 'cover', kind: 'covered-not-run', why: 'a covering test exists but has not run yet', ready_command: 'kane-cli testrun run' }],
          },
          { id: null, title: 'Saved addresses', coverage: { pct: 0, state: 'not_designed', criteria: 0, proven: 0 }, designed: { criteria: 0, of: 0 }, stale_acs: 0, pending: [] },
        ],
        other: [],
      })
    const cases = [
      {
        name: 'with runs',
        doc: v2({ pct: 94.87, usecases: { total: 2, proven: 1, failing: 1 }, criteria: { total: 16, proven: 15 } }, { pct: 83.33, state: 'partial', criteria: 6, proven: 5 }),
        provenPct: 95,
        failing: 1,
        ucProven: 83,
      },
      {
        name: 'nothing run yet',
        doc: v2({ pct: 0, usecases: { total: 2, proven: 0, failing: 0 }, criteria: { total: 16, proven: 0 }, note: 'nothing_run_yet' }, { pct: 0, state: 'not_run', criteria: 6, proven: 0 }),
        provenPct: undefined,
        failing: 0,
        ucProven: undefined,
      },
    ]
    for (const c of cases) {
      expect(parseCoverGaps(c.doc)).toEqual({
        state: 'ready',
        designedPct: 81,
        provenPct: c.provenPct,
        failing: c.failing,
        useCases: [
          {
            id: 'uc-3',
            title: 'Find a product by name',
            risk: 'med',
            designed: 83,
            proven: c.ucProven,
            stale: 0,
            toDesign: 0,
            toCover: 1,
            pending: [{ title: 'A nonblank search counts its results', why: 'a covering test exists but has not run yet', risk: undefined, stage: 'cover', command: 'kane-cli testrun run' }],
          },
          { id: 'Saved addresses', title: undefined, risk: undefined, designed: 0, proven: 0, stale: 0, toDesign: 0, toCover: 0, pending: [] },
        ],
      })
    }
  })

  test('a use case lists at most 20 things it owes; its counts still cover them all', () => {
    const pending = Array.from({ length: 25 }, (_, i) => ({ stage: 'cover', title: `ac-${i}` }))
    const a = parseCoverGaps(JSON.stringify({ design_completeness: { pct: 50 }, usecases: [{ id: 'uc-big', design_completeness: { pct: 50 }, pending }] }))
    const u = a.state === 'ready' ? a.useCases[0]! : undefined
    expect(u?.pending.length).toBe(20)
    expect(u?.toCover).toBe(25)
  })

  test('closing a use case’s gaps hands Claude its first next command', () => {
    const cases = [
      { name: 'with a command', pending: [{ title: 'Declined card', stage: 'design' as const, command: 'kane-cli design tests --use-case uc-a' }], has: ['kane-cli cover gaps uc-a', 'Start with `kane-cli design tests --use-case uc-a` (Declined card)'], lacks: [] as string[] },
      { name: 'with none', pending: [{ title: 'x', stage: 'cover' as const }], has: ['kane-cli cover gaps uc-a'], lacks: ['Start with'] },
    ]
    for (const c of cases) {
      const p = gapsPrompt({ id: 'uc-a', designed: 50, stale: 0, toDesign: 1, toCover: 0, pending: c.pending })
      for (const h of c.has) expect(p).toContain(h)
      for (const l of c.lacks) expect(p).not.toContain(l)
    }
  })

  test('nothing run yet has no proven', () => {
    const a = parseCoverGaps(JSON.stringify({ design_completeness: { pct: 60 }, usecases: [] }))
    expect(a.state === 'ready' && a.provenPct).toBe(undefined)
  })

  test('text that is not JSON is unknown', () => {
    expect(parseCoverGaps('error: something')).toEqual({ state: 'unknown' })
  })
})

import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { THEMES, lookOf, sceneOf } from '../hooks/themes'

test('every theme paints on Desktop, and every scene fits', async () => {
  const unpainted = THEMES.flatMap(t => lookOf(t, .55).problems
    .filter(p => p.startsWith("Desktop won't paint")).map(p => `${t.id}: ${p.replace(/^.*?under 3:1: /, '')}`))
  expect(unpainted).toEqual([])
  for (const t of THEMES) {
    const scene = sceneOf(t)
    if (!t.sky) continue
    expect(scene!.length < 131072).toBe(true)
    // (a scene must stay pure vector: no pictures, fonts, links or CDATA)
    expect(/<image|<text|href|CDATA|@import|url\((?!#)/.test(scene!)).toBe(false)
  }
})

test('picking a wallpaper sets its scene, and the backdrop draws it', async ($, on) => {
  const sets: unknown[] = []
  on('command.register', () => ({ value: { command: 'looks' } }))
  on('env.get', () => ({ value: undefined }))
  on('theme.set', (_, e) => (sets.push(e), { value: { isDrawn: true, requestId: 'r' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'looks', args: '', origin: 'user', presentation: 'text' } as never)

  const strip = await $.ui.mount({ plugin: 'native-themes', surface: 'desktop', component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 100, scroll: { offset: 0, bodyRows: 40 }, view: {} } } as never)
  await strip.press({ key: 'use-moonlit' })
  expect(JSON.stringify(sets.at(-1))).toContain('"scene":"moonlit--')
  await strip.unmount()

  const back = await $.ui.mount({ plugin: 'native-themes', surface: 'desktop', component: 'Backdrop',
    props: { scene: 'moonlit--k3x9' } } as never)
  expect(await back.find({ type: 'Svg' })).toBeTruthy()
  await back.unmount()
})

// What the theme file and the app hold beneath the mod: the file's text, and every scene the app was given.
const world = (on: On, saved: object) => {
  const w = { file: JSON.stringify(saved), scenes: [] as string[], clears: 0 }
  on('command.register', () => ({ value: { command: 'looks' } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/home' : undefined }))
  on('fs.exists', (_, e) => ({ value: e.path.endsWith('native-themes.json') }))
  on('fs.read', () => ({ value: w.file }))
  on('fs.write', (_, e) => (w.file = String(e.text), { value: undefined }))
  on('theme.set', (_, e) => {
    const { backdrop } = e as { backdrop?: { scene?: string } }
    w.scenes.push(backdrop?.scene ?? '')
    return { value: { isDrawn: true, requestId: 'r' } }
  })
  on('theme.clear', () => (w.clears++, { value: undefined }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.run', () => ({ text: '' }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  return w
}
const start = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const turn = { turnId: 't1', text: 'hi' } as never
const strip = { plugin: 'native-themes', surface: 'desktop', component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 100, scroll: { offset: 0, bodyRows: 40 }, view: {} } } as never
const MOONLIT = { current: 'moonlit', veil: 0, isMoving: false }

test('each session start names the scene anew, so one the app dropped is drawn again', async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  const w = world(on, MOONLIT)
  await $.session.start(start)
  await clock.advance(5000)
  await $.session.start(start)
  expect(w.scenes.length).toBe(2)
  expect(w.scenes.every(s => /^moonlit--[0-9a-z]+$/.test(s))).toBe(true)
  expect(w.scenes[0] === w.scenes[1]).toBe(false)
})

test('Redraw names the scene anew, and tells the other sessions through the file', async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  const w = world(on, MOONLIT)
  await $.session.start(start)
  await $.command.run({ command: 'looks', args: '', origin: 'user', presentation: 'text' } as never)
  await clock.advance(5000)
  const s = await $.ui.mount(strip)
  await s.press({ key: 'redraw' })
  expect(w.scenes.length).toBe(2)
  expect(w.scenes[0] === w.scenes[1]).toBe(false)
  expect(JSON.parse(w.file)).toEqual({ ...MOONLIT, redrawnAt: 6000 })
  // a later change of another setting keeps the mark
  await s.press({ key: 'veil' })
  expect(JSON.parse(w.file).redrawnAt).toBe(6000)
  await s.unmount()
})

test('a turn redraws only after another session pressed Redraw, and only once', async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  const w = world(on, MOONLIT)
  await $.session.start(start)
  await $.turn.start(turn)
  expect(w.scenes.length).toBe(1)
  await clock.advance(5000)
  w.file = JSON.stringify({ ...MOONLIT, redrawnAt: 5000 })
  await $.turn.start(turn)
  await $.turn.start(turn)
  expect(w.scenes.length).toBe(2)
  expect(w.scenes[0] === w.scenes[1]).toBe(false)
})

test('a color theme has no wallpaper to redraw', async ($, on) => {
  mock.clock(on, { now: 1000 })
  world(on, { ...MOONLIT, current: 'night-sea' })
  await $.session.start(start)
  await $.command.run({ command: 'looks', args: '', origin: 'user', presentation: 'text' } as never)
  const s = await $.ui.mount(strip)
  expect(await s.find({ key: 'close' })).toBeTruthy()
  expect(await s.find({ key: 'redraw' })).toBeFalsy()
  await s.unmount()
})

test('Redraw keeps a theme another session picked since', async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  const w = world(on, MOONLIT)
  await $.session.start(start)
  await $.command.run({ command: 'looks', args: '', origin: 'user', presentation: 'text' } as never)
  const s = await $.ui.mount(strip)
  await clock.advance(5000)
  w.file = JSON.stringify({ ...MOONLIT, current: 'koi-pond' })
  await s.press({ key: 'redraw' })
  expect(JSON.parse(w.file).current).toBe('koi-pond')
  expect(w.scenes.at(-1)!.startsWith('koi-pond--')).toBe(true)
  await s.unmount()
})

test("a Redraw elsewhere never clears another mod's theme", async ($, on) => {
  const clock = mock.clock(on, { now: 1000 })
  const w = world(on, { ...MOONLIT, current: 'claude' })
  await $.session.start(start)
  await clock.advance(5000)
  w.file = JSON.stringify({ ...MOONLIT, current: 'claude', redrawnAt: 5000 })
  await $.turn.start(turn)
  expect(w.clears).toBe(0)
})

test('a Redraw stamped ahead of this clock redraws once, not every turn', async ($, on) => {
  mock.clock(on, { now: 1000 })
  const w = world(on, MOONLIT)
  await $.session.start(start)
  w.file = JSON.stringify({ ...MOONLIT, redrawnAt: 9000 })
  await $.turn.start(turn)
  await $.turn.start(turn)
  expect(w.scenes.length).toBe(2)
})

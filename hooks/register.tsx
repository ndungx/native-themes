import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { THEMES, idOfScene, lookOf, parseUserTheme, sceneName, sceneOf, skyOf, tile } from './themes'
import type { Theme } from './themes'

// 'claude' stands for the app's own look
const current = atom({ plugin: 'native-themes', key: 'current' } as const, 'claude')
const isStripOpen = atom({ plugin: 'native-themes', key: 'isStripOpen' } as const, false)
// false, the default: a wallpaper is drawn once, still, with no shader running on the GPU, since a moving
// one costs noticeably more power
const isMoving = atom({ plugin: 'native-themes', key: 'isMoving' } as const, false)
// 0: the app's panels go fully clear over a wallpaper, so the scene runs on under the message box
const veil = atom({ plugin: 'native-themes', key: 'veil' } as const, 0)
const VEILS = [0, .35, .55, .75]
// When this session last named its wallpaper anew (see sceneName), in the clock's milliseconds. Kept per
// session, so opening one doesn't make the wallpaper blink in the others.
const stamp = atom({ plugin: 'native-themes', key: 'stamp' } as const, 0)

// The pick is kept in a file, not $.store: every session reads the same file, whichever copy of the mod
// it loaded, and a session already open picks up a change at its next turn.
// redrawnAt: when Redraw was last pressed in any session, so the others redraw too.
type Saved = { current: string; veil: number; isMoving: boolean; redrawnAt: number }
const savedPath = async ($: EngineInterface) => {
  const home = await $.env.get('HOME') ?? await $.env.get('USERPROFILE')
  return home && `${home}/.claude/native-themes.json`
}
const readSaved = async ($: EngineInterface): Promise<Saved | undefined> => {
  const path = await savedPath($)
  if (!path || !(await $.fs.exists(path))) return undefined
  try {
    const v: unknown = JSON.parse(String(await $.fs.read(path)))
    if (!v || typeof v !== 'object') return undefined
    const { current, veil, isMoving, redrawnAt } = v as Record<string, unknown>
    return { current: typeof current === 'string' ? current : 'claude', veil: typeof veil === 'number' && VEILS.includes(veil) ? veil : 0,
      isMoving: isMoving === true, redrawnAt: typeof redrawnAt === 'number' ? redrawnAt : 0 }
  } catch {
    return undefined
  }
}
const writeSaved = async ($: EngineInterface, redrawn?: number) => {
  const path = await savedPath($)
  if (!path) return
  const redrawnAt = redrawn ?? (await readSaved($))?.redrawnAt ?? 0
  await $.fs.write(path, JSON.stringify({ current: await read($, current), veil: await read($, veil), isMoving: await read($, isMoving), redrawnAt }))
}
// atLeast: a Redraw this stamp has to cover, since the computer's clock may have been set back after it.
const restamp = async ($: EngineInterface, atLeast = 0) => {
  const now = Math.max(await $.clock.now(), atLeast)
  await update($, stamp, () => now)
  return now
}

// Brings this session in line with the file: puts on a theme another session picked, or takes it off. At
// start, and after a Redraw elsewhere, the wallpaper gets a new name, so one the app took down comes back.
const sync = async ($: EngineInterface, isStart: boolean) => {
  if (isStart) await restamp($)
  const saved = await readSaved($)
  if (!saved) return
  const was = { current: await read($, current), veil: await read($, veil), isMoving: await read($, isMoving) }
  const isRedrawn = !isStart && saved.redrawnAt > await read($, stamp)
  if (!isStart && !isRedrawn && was.current === saved.current && was.veil === saved.veil && was.isMoving === saved.isMoving) return
  if (isRedrawn) await restamp($, saved.redrawnAt)
  await update($, veil, () => saved.veil)
  await update($, isMoving, () => saved.isMoving)
  await update($, current, () => saved.current)
  if (saved.current === 'claude') {
    // (with no theme of ours on, as at start, a clear would wipe another mod's)
    if (!isStart && was.current !== 'claude') await $.theme.clear()
    return
  }
  await apply($, all().find(t => t.id === saved.current))
}

let mine: Theme[] = []
const loadMine = async ($: EngineInterface) => {
  const home = await $.env.get('HOME') ?? await $.env.get('USERPROFILE')
  const dir = home && `${home}/.claude/themes-for-claude`
  if (!dir || !(await $.fs.exists(dir))) return void (mine = [])
  const found: Theme[] = []
  for (const f of await $.fs.list(dir)) {
    if (f.kind !== 'file' || !f.name.endsWith('.json')) continue
    const t = parseUserTheme(String(await $.fs.read(`${dir}/${f.name}`)))
    if (t) found.push(t)
  }
  mine = found
}
const all = () => [...THEMES, ...mine]

const apply = async ($: EngineInterface, t: Theme | undefined) => {
  if (!t) return
  const { look, bare } = lookOf(t, await read($, veil), sceneName(t.id, await read($, stamp)))
  // The answer goes unread: "not drawn" mostly means no app window has attached yet, as at a session's
  // start, and the theme draws once one does.
  try {
    await $.theme.set(look)
  } catch {
    // an older build without `style`, or a style value out of range: the colors and wallpaper still go on
    await $.theme.set(bare)
  }
  // (clears the line earlier versions left on the status line)
  $.ui.status(undefined)
}

const redraw = async ($: EngineInterface) => {
  // first takes up what another session picked meanwhile, or the write below would undo it
  await sync($, false)
  const id = await read($, current)
  const t = all().find(x => x.id === id)
  if (!t?.sky) return
  await writeSaved($, await restamp($))
  await apply($, t)
  $.ui.toast('Wallpaper redrawn')
}

const pick = async ($: EngineInterface, id: string) => {
  await update($, current, () => id)
  await writeSaved($)
  if (id === 'claude') {
    await $.theme.clear()
    $.ui.toast('Theme: Claude')
    return
  }
  const t = all().find(x => x.id === id)
  await apply($, t)
  if (t) $.ui.toast(`Theme: ${t.name}`)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // (not /themes: themes-for-claude may still be installed and owns that name)
    await $.command.register({ name: 'looks', description: 'Pick a theme or live wallpaper for this app' })
    try {
      await loadMine($).catch(() => {})
      await sync($, true)
    } catch (error) {
      $.ui.log(String(error))
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (!e.agentId) await sync($, false).catch(error => $.ui.log(String(error)))
    return next(e)
  })

  on('command.run', { command: 'looks' }, async $ => {
    await loadMine($).catch(() => {})
    const open = await update($, isStripOpen, o => !o)
    return { text: open ? 'Theme strip opened above the prompt.' : 'Theme strip closed.' }
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const t = all().find(x => x.id === idOfScene(e.props.scene))
    const source = t && sceneOf(t)
    if (!source) return next(e)
    const els = $.ui.resolve(e)
    const { Svg } = els
    if (!(await read($, isMoving))) return <Svg source={sceneOf(t, true)!} alt={`${t.name}: ${t.tagline}`} />
    // The ASCII scene plays on the GPU over the bare sky; where it can't play, the SVG scene shows instead.
    // (Each `module` is written out whole: the engine reads the path off the element, never from a variable.)
    if ('Shader' in els) {
      const { Shader } = els
      const sky = <Svg source={skyOf(t)!} alt={`${t.name}: ${t.tagline}`} isInteractive />
      const values = { speed: 1.5 }
      switch (t.id) {
        case 'moonlit': return <Shader module="./moonlit.shader.ts" values={values}>{sky}</Shader>
        case 'clawd': return <Shader module="./clawd.shader.ts" values={values}>{sky}</Shader>
        case 'cloud-drift': return <Shader module="./cloud-drift.shader.ts" values={values}>{sky}</Shader>
        case 'honu-lagoon': return <Shader module="./honu-lagoon.shader.ts" values={values}>{sky}</Shader>
        case 'koi-pond': return <Shader module="./koi-pond.shader.ts" values={values}>{sky}</Shader>
        case 'jellyfish': return <Shader module="./jellyfish.shader.ts" values={values}>{sky}</Shader>
        case 'lantern-night': return <Shader module="./lantern-night.shader.ts" values={values}>{sky}</Shader>
        case 'fireflies': return <Shader module="./fireflies.shader.ts" values={values}>{sky}</Shader>
        case 'neon-rain': return <Shader module="./neon-rain.shader.ts" values={values}>{sky}</Shader>
        case 'sakura-dusk': return <Shader module="./sakura-dusk.shader.ts" values={values}>{sky}</Shader>
        case 'snow-cabin': return <Shader module="./snow-cabin.shader.ts" values={values}>{sky}</Shader>
        case 'star-voyage': return <Shader module="./star-voyage.shader.ts" values={values}>{sky}</Shader>
      }
    }
    return <Svg source={source} alt={`${t.name}: ${t.tagline}`} isInteractive />
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || !(await read($, isStripOpen))) return next(e)
    const els = $.ui.resolve(e)
    const { Box, Text, Button } = els
    const Svg = 'Svg' in els ? els.Svg : undefined
    const now = await read($, current)
    const shade = await read($, veil)
    const moving = await read($, isMoving)
    const worn = all().find(t => t.id === now)
    const row = (title: string, themes: (Theme | undefined)[]) => (
      <Box key={`row-${title}`} flexDirection="column" gap="xs">
        <Text dimColor>{title}</Text>
        <Box flexDirection="row" flexWrap="wrap" gap={1}>
          {themes.map(t => {
            const id = t?.id ?? 'claude', name = t?.name ?? 'Claude'
            return (
              <Box key={`tile-${id}`} flexDirection="column" alignItems="center" gap="xs">
                {Svg ? <Svg source={tile(t, id === now)} alt={`Preview of ${name}`} width={120} /> : null}
                <Button key={`use-${id}`} label={id === now ? `✓ ${name}` : name} dimColor={id !== now}
                  onPress={() => pick($, id)} />
              </Box>
            )
          })}
        </Box>
      </Box>
    )
    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text>
            <Text weight="semibold">Themes</Text>
            <Text dimColor>{`  ·  ${worn ? `${worn.name}: ${worn.tagline}` : "Claude's own colors"}`}</Text>
          </Text>
          <Box flexDirection="row" gap={1}>
            {worn?.sky ? <Text dimColor>motion</Text> : null}
            {worn?.sky ? (
              <Button key="motion" label={moving ? 'On' : 'Off'} onPress={async () => {
                await update($, isMoving, x => !x)
                await writeSaved($)
                await apply($, worn)
              }} />
            ) : null}
            {worn?.sky ? <Text dimColor>chat backdrop</Text> : null}
            {worn?.sky ? (
              <Button key="veil" label={shade ? `${Math.round(shade * 100)}%` : 'Off'} onPress={async () => {
                await update($, veil, x => VEILS[(VEILS.indexOf(x) + 1) % VEILS.length]!)
                await writeSaved($)
                await apply($, worn)
              }} />
            ) : null}
            {worn?.sky ? (
              <Button key="redraw" label="Redraw" onPress={() => redraw($)} />
            ) : null}
            <Button key="close" role="dismiss" label="Close" onPress={() => update($, isStripOpen, () => false)} />
          </Box>
        </Box>
        {row('Live wallpapers', THEMES.filter(t => t.sky))}
        {row('Color themes', [undefined, ...THEMES.filter(t => !t.sky)])}
        {mine.length ? row('Your themes', mine) : null}
      </Box>
    )
  })
}

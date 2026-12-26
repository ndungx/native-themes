import type { ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'

// What drifts across a wallpaper. Each kind is a few looping layers, cheap enough to run for hours.
// the generic families a theme's `style` may name
type Font = 'sans' | 'serif' | 'mono' | 'code' | 'cursive'

export type Drift = 'stars' | 'snow' | 'petals' | 'rain' | 'bubbles' | 'fireflies' | 'embers' | 'lanterns' | 'clouds'
// The one object a wallpaper keeps in a corner or along the ground.
export type Prop = 'moon' | 'planet' | 'cabin' | 'skyline' | 'grass' | 'spark' | 'pads' | 'branch' | 'wave'

export type Theme = {
  id: string
  name: string
  tagline: string
  bg: string
  text: string
  accent: string
  font?: Font
  radius?: number
  // a wallpaper's sky, top to bottom (or centre out when radial)
  sky?: { stops: string[]; shape?: 'linear' | 'radial' }
  drift?: Drift[]
  prop?: Prop
  // a status hue of its own, where the shared one sits too close to the theme's page
  roles?: Partial<Record<'danger' | 'success' | 'warning' | 'pro', string>>
}

const live = (id: string, name: string, tagline: string, [bg, text, accent]: [string, string, string],
  sky: string[], drift: Drift[], prop?: Prop, shape?: 'radial'): Theme =>
  ({ id, name, tagline, bg, text, accent, radius: 10, sky: { stops: sky, shape }, drift, prop })

// The same names, colors and skies as themes-for-claude, so a person's pick reads the same.
export const THEMES: Theme[] = [
  { id: 'sunset-cloud', name: 'Sunset Cloud', tagline: 'A violet dusk with a coral glow', bg: '#2b2030', text: '#f7e8e2', accent: '#ff8a6b', radius: 10 },
  { id: 'sakura', name: 'Sakura', tagline: 'Soft pink, round corners', bg: '#fff4f6', text: '#4b2a35', accent: '#e0567f', radius: 14 },
  { id: 'terminal', name: 'Terminal', tagline: 'Green phosphor, square corners', bg: '#0a110c', text: '#b9f6c6', accent: '#39e87a', font: 'mono', radius: 0 },
  { id: 'night-sea', name: 'Night Sea', tagline: 'Deep blue for long nights of code', bg: '#0f1a2c', text: '#dce6fa', accent: '#5aaeff', radius: 8 },
  { id: 'old-paper', name: 'Old Paper', tagline: 'Ivory paper and brown ink', bg: '#f2e9d6', text: '#3a2f22', accent: '#a5522c', font: 'serif', radius: 3 },
  live('moonlit', 'Moonlit', 'A crescent moon and twinkling stars', ['#0d1530', '#dbe2f5', '#d9c98f'],
    ['#1a2a5e', '#0d1530', '#090f24'], ['stars', 'clouds'], 'moon', 'radial'),
  live('clawd', 'Clawd', 'A turning orange spark and drifting embers', ['#1f1714', '#f2e6df', '#d97757'],
    ['#3a2219', '#1f1714', '#150f0d'], ['embers'], 'spark', 'radial'),
  live('cloud-drift', 'Cloud Drift', 'White clouds over a bright sky', ['#d8ecfa', '#1d3447', '#2f78bd'],
    ['#4fa3e8', '#86c3f0', '#b6dbf6'], ['clouds']),
  live('honu-lagoon', 'Honu Lagoon', 'A lagoon with light rays and bubbles', ['#0a2a33', '#e3f6f2', '#5fd0b8'],
    ['#35a6f0', '#1d7ad8', '#1650b2'], ['bubbles'], 'wave'),
  live('koi-pond', 'Koi Pond', 'Lily pads on still water', ['#11332d', '#e4f2ea', '#ef8a4a'],
    ['#4aa08c', '#2f8070', '#1f6156'], ['bubbles'], 'pads'),
  live('jellyfish', 'Jellyfish', 'Deep water and slow rising light', ['#0a1830', '#dfe7fb', '#a58cf0'],
    ['#174784', '#0c2b58', '#071a3a'], ['bubbles', 'fireflies']),
  live('lantern-night', 'Lantern Night', 'Paper lanterns drifting at night', ['#0b1424', '#efe6d2', '#f2a541'],
    ['#070c1c', '#24305e', '#0e1a30', '#050a14'], ['stars', 'lanterns']),
  live('fireflies', 'Fireflies', 'Fireflies blinking over tall grass', ['#0b130e', '#e3eedc', '#d8e86a'],
    ['#0c1710', '#0c1710', '#1b3522'], ['fireflies'], 'grass'),
  live('neon-rain', 'Neon Rain', 'Rain over a city at night', ['#0c1020', '#e3e8f6', '#ff5fa2'],
    ['#05070f', '#0b1024', '#1e1838', '#34203f'], ['rain'], 'skyline'),
  live('sakura-dusk', 'Sakura Dusk', 'Petals drifting through a violet evening', ['#231a2e', '#f6e9f0', '#f29bb8'],
    ['#17112b', '#2a1c44', '#523058', '#8c4a5e'], ['petals'], 'branch'),
  live('snow-cabin', 'Snow Cabin', 'A warm cabin window in falling snow', ['#0e1628', '#e6edf8', '#ffb85c'],
    ['#060b18', '#101c38', '#1c2a4a'], ['snow'], 'cabin'),
  live('star-voyage', 'Star Voyage', 'A ringed planet among the stars', ['#0d0a1f', '#e6ecff', '#ff6fb5'],
    ['#2a1a52', '#120d2e', '#08061a'], ['stars'], 'planet', 'radial'),
]

const hex = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))
export const mix = (a: string, b: string, k: number) =>
  '#' + hex(a).map((x, i) => Math.round(x + (hex(b)[i]! - x) * k).toString(16).padStart(2, '0')).join('')
const lum = (s: string) => {
  const [r, g, b] = hex(s).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  return .2126 * r! + .7152 * g! + .0722 * b!
}
export const isDark = (t: Theme) => lum(t.bg) < lum(t.text)
const rgba = (s: string, a: number) => `rgba(${hex(s).join(', ')}, ${a})`

// The status hues each theme keeps, pulled a little toward its accent so code doesn't fight the look.
const ROLES = { danger: '#d4493b', success: '#4f9a4a', warning: '#c58a1c', pro: '#8a63c9' }

// Grays from two colors. Muted text and the top surface are what most often trip Desktop's contrast
// check, so each later try pulls muted text toward the main text and the top surface toward the page.
const colorsOf = (t: Theme) => {
  const dark = isDark(t)
  const roles = { accent: t.accent, ...Object.fromEntries(Object.entries({ ...ROLES, ...t.roles }).map(([k, v]) => [k, t.roles?.[k as keyof typeof ROLES] ?? mix(v, t.accent, .15)])) }
  let last: ReturnType<typeof makeColors> | undefined
  for (const [muted, top] of [[.4, .12], [.32, .1], [.24, .08], [.16, .07]] as const) {
    const anchors = dark
      ? { 'surface-0': t.bg, 'surface-1': mix(t.bg, t.text, .04), 'surface-2': mix(t.bg, t.text, .07),
          'surface-3': mix(t.bg, t.text, top), 'text-primary': t.text, 'text-secondary': mix(t.text, t.bg, muted / 2),
          'text-muted': mix(t.text, t.bg, muted) }
      : { 'surface-0': mix(t.bg, t.text, .04), 'surface-1': t.bg, 'surface-2': mix(t.bg, '#ffffff', .5),
          'surface-3': mix(t.bg, '#ffffff', .5), 'text-primary': t.text, 'text-secondary': mix(t.text, t.bg, muted / 2),
          'text-muted': mix(t.text, t.bg, muted) }
    try {
      last = makeColors({ label: t.name, id: t.id, only: dark ? 'dark' : 'light', roles, [dark ? 'dark' : 'light']: { gray: { anchors } } })
    } catch (error) {
      if (!last && muted === .16) throw error
      continue
    }
    if (!last.problems.some(p => p.startsWith("Desktop won't paint"))) return last
  }
  return last!
}

// The name the app knows a wallpaper by. When the app loses the GPU it takes the wallpaper down and stores
// that name, so it stays down for good, restarts included. A new stamp makes a new name, which the app draws.
export const sceneName = (id: string, stamp: number) => `${id}--${stamp.toString(36)}`
export const idOfScene = (scene: string) => scene.replace(/--[0-9a-z]+$/, '')

// The whole look of a theme. veil: how opaque the frosted panels over a wallpaper are, 0 to 0.8.
export const lookOf = (t: Theme, veil: number, scene = t.id): { look: ThemeSetArgs; bare: ThemeSetArgs; problems: string[] } => {
  const { theme, problems } = colorsOf(t)
  const dark = isDark(t)
  const bare: ThemeSetArgs = {
    colors: theme,
    overrideColorScheme: dark ? 'dark' : 'light',
    ...(t.sky ? { backdrop: { scene, glass: veil ? { blur: 4, tint: rgba(t.sky.stops.at(-1) ?? t.bg, 1), opacity: veil * .6 } : { blur: 0, opacity: 0 } } } : {}),
  }
  const radius = t.radius ?? 10
  const look: ThemeSetArgs = {
    ...bare,
    style: {
      ...(t.font ? { Text: { fontFamily: [t.font] }, Heading: { fontFamily: [t.font] } } : {}),
      UserMessage: { radius, backgroundColor: 'surface-2' },
      ToolUse: { radius: Math.min(radius, 12), ...(t.font ? { fontFamily: [t.font] } : {}) },
    },
  }
  return { look, bare, problems }
}

// A seeded random, so a theme's scene is the same every time it is drawn.
const rand = (seed: string) => {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507), h = Math.imul(h ^ (h >>> 13), 3266489909), (h ^= h >>> 16) >>> 0) / 4294967296)
}
const W = 1600, H = 1000
const r1 = (n: number) => Math.round(n * 10) / 10

// One field of shapes, drawn twice a field apart so a group moving by one field loops with no seam.
// Its plain markup is its resting place, so a person who asked for reduced motion still sees a full field.
// (A sway goes on a wrapper: a CSS transform on the copy itself would replace its translate.)
const field = (cls: string, shapes: string, dx: number, dy: number, isSwaying = false) => {
  const g = `<g class="${cls}"><g>${shapes}</g><g transform="translate(${-dx} ${-dy})">${shapes}</g></g>`
  return isSwaying ? `<g class="sway">${g}</g>` : g
}

const layer = (t: Theme, d: Drift, i: number, r: () => number) => {
  const a = t.accent, txt = t.text
  const n = (k: number) => Array.from({ length: k }, () => [r() * W, r() * H] as const)
  switch (d) {
    case 'stars': {
      const s = n(90).map(([x, y], j) => `<circle class="tw${j % 3}" cx="${r1(x)}" cy="${r1(y * .75)}" r="${r1(.8 + r() * 1.8)}" fill="${txt}" opacity="${r1(.35 + r() * .5)}"/>`)
      return `<g>${s.join('')}</g>`
    }
    case 'snow':
      return [0, 1].map(k => field(`fall${k}`, n(k ? 40 : 70).map(([x, y]) =>
        `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1((k ? 3 : 1.6) + r() * 1.5)}" fill="#ffffff" opacity="${k ? .8 : .5}"/>`).join(''), 0, H)).join('')
    case 'petals':
      return [0, 1].map(k => field(`fall${k}`, n(k ? 22 : 34).map(([x, y]) =>
        `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${k ? 7 : 4.5}" ry="${k ? 4 : 2.6}" transform="rotate(${Math.round(r() * 180)} ${r1(x)} ${r1(y)})" fill="${mix(a, '#ffffff', .35)}" opacity="${k ? .8 : .55}"/>`).join(''), 0, H, true)).join('')
    case 'rain':
      return field('rain', n(70).map(([x, y]) =>
        `<line x1="${r1(x)}" y1="${r1(y)}" x2="${r1(x - 8)}" y2="${r1(y + 34)}" stroke="${mix(txt, a, .3)}" stroke-width="1.4" opacity=".22"/>`).join(''), 0, H)
    case 'bubbles':
      return [0, 1].map(k => field(`rise${k}`, n(k ? 14 : 26).map(([x, y]) =>
        `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1((k ? 7 : 3.5) + r() * 4)}" fill="none" stroke="${txt}" stroke-width="1.4" opacity="${k ? .35 : .25}"/>`).join(''), 0, -H)).join('')
    case 'embers':
      return [0, 1].map(k => field(`rise${k}`, n(k ? 18 : 30).map(([x, y]) =>
        `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1((k ? 3 : 1.8) + r() * 1.5)}" fill="${mix(a, '#ffd27a', r() * .5)}" opacity="${k ? .75 : .5}"/>`).join(''), 0, -H, true)).join('')
    case 'lanterns':
      return field('rise1', n(12).map(([x, y]) => {
        const s = 10 + r() * 10
        return `<g opacity=".85"><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(s * 2.6)}" fill="${a}" opacity=".12"/><rect x="${r1(x - s / 2)}" y="${r1(y - s * .7)}" width="${r1(s)}" height="${r1(s * 1.4)}" rx="${r1(s / 3)}" fill="${a}"/></g>`
      }).join(''), 0, -H, true)
    case 'fireflies': {
      const s = n(38).map(([x, y], j) =>
        `<g class="tw${j % 3}"><circle cx="${r1(x)}" cy="${r1(y)}" r="9" fill="${a}" opacity=".18"/><circle cx="${r1(x)}" cy="${r1(y)}" r="2.6" fill="${mix(a, '#ffffff', .4)}"/></g>`)
      return `<g class="hover">${s.join('')}</g>`
    }
    case 'clouds':
      return [0, 1].map(k => field(`drift${k}`, n(k ? 4 : 6).map(([x, y]) => {
        const w = (k ? 160 : 100) + r() * 120, cy = r1(y * .55)
        const puff = (dx: number, dy: number, s: number) => `<ellipse cx="${r1(x + dx)}" cy="${r1(+cy + dy)}" rx="${r1(w * s)}" ry="${r1(w * s * .45)}"/>`
        return `<g fill="#ffffff" opacity="${isDark(t) ? (k ? .1 : .06) : (k ? .7 : .45)}">${puff(0, 0, .5)}${puff(w * .35, -w * .12, .35)}${puff(-w * .3, w * .04, .32)}</g>`
      }).join(''), -W, 0)).join('')
  }
  void i
}

// The prop sits in its own nested drawing so it stays at its corner or along the ground on any screen.
const propOf = (t: Theme) => {
  const a = t.accent, bg = t.bg, txt = t.text
  const corner = (body: string) => `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMin meet">${body}</svg>`
  const ground = (body: string) => `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice">${body}</svg>`
  switch (t.prop) {
    case 'moon':
      return corner(`<circle cx="1380" cy="170" r="150" fill="${a}" opacity=".08"/><path d="M1400 90a90 90 0 1 0 60 160a72 72 0 1 1 -60 -160z" fill="${a}"/>`)
    case 'planet':
      return corner(`<g class="bob"><circle cx="1350" cy="200" r="80" fill="${mix(a, bg, .35)}"/><ellipse cx="1350" cy="200" rx="150" ry="28" fill="none" stroke="${mix(txt, a, .4)}" stroke-width="7" opacity=".7" transform="rotate(-18 1350 200)"/></g>`)
    case 'spark':
      return corner(`<g class="spin" style="transform-origin:1360px 200px">${Array.from({ length: 8 }, (_, i) =>
        `<rect x="1352" y="120" width="16" height="80" rx="8" fill="${a}" transform="rotate(${i * 45} 1360 200)"/>`).join('')}</g><circle cx="1360" cy="200" r="130" fill="${a}" opacity=".07"/>`)
    case 'cabin':
      return ground(`<path d="M0 760L300 470L520 700L800 420L1120 720L1380 520L1600 700V1000H0Z" fill="${mix(bg, txt, .12)}"/><path d="M0 860Q800 800 1600 860V1000H0Z" fill="${mix(bg, '#ffffff', .55)}"/><g transform="translate(1180 700)"><path d="M0 70L90 0L180 70V170H0Z" fill="${mix(bg, '#3a2414', .6)}"/><rect x="60" y="90" width="44" height="40" fill="${a}"/><circle cx="82" cy="110" r="70" fill="${a}" opacity=".12"/></g>`)
    case 'skyline': {
      const r = rand(t.id + 'city')
      let x = 0, s = ''
      while (x < W) {
        const w = 60 + r() * 90, h = 120 + r() * 260
        s += `<rect x="${r1(x)}" y="${r1(H - h)}" width="${r1(w)}" height="${r1(h)}" fill="${mix(bg, '#000000', .3)}"/>`
        if (r() > .6) s += `<rect x="${r1(x + 12)}" y="${r1(H - h + 20)}" width="${r1(w * .5)}" height="8" fill="${r() > .5 ? a : '#5fd7ff'}" opacity=".7"/>`
        x += w + 6
      }
      return ground(s)
    }
    case 'grass': {
      const r = rand(t.id + 'grass')
      const blades = Array.from({ length: 140 }, (_, i) => {
        const x = i * (W / 140) + r() * 8, h = 60 + r() * 140
        return `M${r1(x)} ${H}Q${r1(x + 6)} ${r1(H - h / 2)} ${r1(x + (r() - .5) * 40)} ${r1(H - h)}`
      }).join('')
      return ground(`<path d="${blades}" stroke="${mix(bg, '#3f7a3a', .45)}" stroke-width="5" fill="none"/>`)
    }
    case 'pads': {
      const r = rand(t.id + 'pads')
      return ground(Array.from({ length: 7 }, () => {
        const x = r() * W, y = 650 + r() * 300, s = 40 + r() * 40
        return `<path d="M${r1(x)} ${r1(y)}m${r1(s)} 0a${r1(s)} ${r1(s * .55)} 0 1 1 -${r1(s * .3)} -${r1(s * .4)}l-${r1(s * .7)} ${r1(s * .4)}z" fill="${mix(bg, '#3c8a3c', .5)}" opacity=".9"/>`
      }).join(''))
    }
    case 'branch':
      return corner(`<path d="M1600 40Q1420 90 1300 220M1450 110Q1420 180 1440 240" stroke="${mix(bg, '#000000', .45)}" stroke-width="12" fill="none" stroke-linecap="round"/>${
        [[1310, 210], [1360, 160], [1440, 240], [1500, 90], [1420, 120]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="20" fill="${mix(a, '#ffffff', .2)}" opacity=".9"/>`).join('')}`)
    case 'wave':
      return ground(`<path d="M0 900Q200 860 400 900T800 900T1200 900T1600 900V1000H0Z" fill="${txt}" opacity=".08"/>${
        [200, 520, 900, 1300].map(x => `<path d="M${x} 0L${x + 140} 0L${x + 360} ${H}L${x + 120} ${H}Z" fill="#ffffff" opacity=".045"/>`).join('')}`)
    default:
      return ''
  }
}

// Every loop is slow: the quickest, rain, crosses a spot about once every few seconds.
const STYLE = `
.fall0{animation:fall 70s linear infinite}.fall1{animation:fall 42s linear infinite}
.rain{animation:fall 9s linear infinite}
.rise0{animation:rise 80s linear infinite}.rise1{animation:rise 50s linear infinite}
.drift0{animation:drift 240s linear infinite}.drift1{animation:drift 150s linear infinite}
.sway{animation:sway 9s ease-in-out infinite alternate}
.hover{animation:hover 14s ease-in-out infinite alternate}
.tw0{animation:tw 5s ease-in-out infinite alternate}.tw1{animation:tw 7s ease-in-out -2s infinite alternate}
.tw2{animation:tw 9s ease-in-out -4s infinite alternate}
.spin{animation:spin 60s linear infinite}.bob{animation:bob 12s ease-in-out infinite alternate}
@keyframes fall{to{transform:translateY(${H}px)}}
@keyframes rise{to{transform:translateY(-${H}px)}}
@keyframes drift{to{transform:translateX(${W}px)}}
@keyframes sway{from{transform:translateX(-14px)}to{transform:translateX(14px)}}
@keyframes hover{from{transform:translate(-20px,10px)}to{transform:translate(20px,-14px)}}
@keyframes tw{from{opacity:1}to{opacity:.3}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes bob{to{transform:translateY(14px)}}
`

const gradOf = (t: Theme) => {
  const stops = t.sky!.stops.map((c, i, l) => `<stop offset="${r1(i / (l.length - 1))}" stop-color="${c}"/>`).join('')
  return t.sky!.shape === 'radial'
    ? `<radialGradient id="sky" cx="75%" cy="15%" r="110%">${stops}</radialGradient>`
    : `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>`
}

// The sky alone, under a scene a shader draws.
export const skyOf = (t: Theme) => t.sky && `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
<defs>${gradOf(t)}</defs><rect width="${W}" height="${H}" fill="url(#sky)"/></svg>`

// isStill: the scene with its animation left out, for a person who turned motion off to save power
export const sceneOf = (t: Theme, isStill = false) => {
  if (!t.sky) return undefined
  const r = rand(t.id)
  const grad = gradOf(t)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
${isStill ? '' : `<style>${STYLE}</style>`}<defs>${grad}</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
${(t.drift ?? []).filter(d => d === 'stars').map((d, i) => layer(t, d, i, r)).join('')}
${propOf(t)}
${(t.drift ?? []).filter(d => d !== 'stars').map((d, i) => layer(t, d, i, r)).join('')}
</svg>`
}

// The strip's tile: a little window in the theme's colors, over its sky when it has one.
export const tile = (t: Theme | undefined, on: boolean) => {
  const bg = t?.bg ?? '#262624', text = t?.text ?? '#f5f4ef', accent = t?.accent ?? '#d97757'
  const side = mix(bg, text, .06), bubble = mix(bg, text, .12), muted = mix(text, bg, .55)
  const sky = t?.sky ? t.sky.stops.map((c, i, l) => `<stop offset="${r1(i / (l.length - 1))}" stop-color="${c}"/>`).join('') : ''
  const r = Math.min(t?.radius ?? 6, 11)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="140" viewBox="0 0 240 140">
<defs><clipPath id="w"><rect width="240" height="140" rx="10"/></clipPath>${sky ? `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${sky}</linearGradient>` : ''}</defs>
<g clip-path="url(#w)"><rect width="240" height="140" fill="${sky ? 'url(#s)' : bg}"/>
<rect width="56" height="140" fill="${side}" opacity="${sky ? .75 : 1}"/>
<rect x="9" y="14" width="38" height="6" rx="3" fill="${accent}"/>
<rect x="9" y="28" width="32" height="5" rx="2.5" fill="${muted}"/><rect x="9" y="39" width="36" height="5" rx="2.5" fill="${muted}"/>
<rect x="148" y="12" width="82" height="22" rx="${r}" fill="${bubble}"/>
<rect x="66" y="50" width="120" height="6" rx="3" fill="${text}"/>
<rect x="66" y="62" width="150" height="5" rx="2.5" fill="${muted}"/><rect x="66" y="72" width="120" height="5" rx="2.5" fill="${muted}"/>
<rect x="66" y="102" width="164" height="28" rx="${Math.min(r + 4, 14)}" fill="${bubble}"/>
<circle cx="216" cy="116" r="8" fill="${accent}"/></g>
${on ? `<rect x="2" y="2" width="236" height="136" rx="10" fill="none" stroke="${accent}" stroke-width="5"/>` : ''}
</svg>`
}

// A person's own simple theme from ~/.claude/themes-for-claude/<id>.json: the colors and font carry over.
export const parseUserTheme = (json: string): Theme | undefined => {
  let t: Record<string, unknown>
  try { t = JSON.parse(json) } catch { return undefined }
  const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(t.id)) return undefined
  if (typeof t.name !== 'string' || !t.name || !isHex(t.bg) || !isHex(t.text) || !isHex(t.accent)) return undefined
  const font = typeof t.font === 'string' ? (/mono|consol|code/i.test(t.font) ? 'mono' : /serif|georgia|times/i.test(t.font) && !/sans/i.test(t.font) ? 'serif' : undefined) : undefined
  return { id: `mine-${t.id}`, name: t.name.slice(0, 60), tagline: typeof t.tagline === 'string' ? t.tagline.slice(0, 200) : '',
    bg: t.bg, text: t.text, accent: t.accent, font }
}

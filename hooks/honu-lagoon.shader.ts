// Honu Lagoon, drawn as the themes-for-claude ASCII scene was: a sea turtle and reef fish made of coloured
// glyph tiles in pixel-art, swaying weed, bubbles and specks of plankton rising, on an 18-point character grid.
//
// Two passes keep it light. `cells` composes the creatures once per grid cell (about 80 x 50 on a laptop
// window) and stores a palette index, an alpha and a glyph; `picture` only looks up each pixel's cell and draws
// its tile and 5 x 7 glyph.
import {
  abs, buffer, clamp, composer, floor, int, length, max, min, mod, picture, pow, px, range,
  shader, sin, cos, size, still, table, time, unsigned, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

// The old scene capped its cell at 18 points, so the pixel-art creatures keep their size on big screens.
const C = 18
const v = values({ speed: [0.25, 4] })

// 5 x 7 glyphs, rows 0-3 in the first int and rows 4-6 in the second, 5 bits a row, left column highest.
// 0-5 are the tile glyphs, then . o + - for loose cells.
const PAL = table([
  [0.169, 0.62, 0.902],
  [0.325, 0.867, 0.976],
  [0.024, 0.675, 0.922],
  [0.412, 0.922, 0.98],
  [0.882, 0.965, 0.961],
  [0.129, 0.733, 0.937],
  [0.188, 0.455, 0.933],
  [0, 0.486, 0.937],
  [0.016, 0.6, 0.922],
  [0.02, 0.745, 0.98],
  [0.11, 0.792, 0.976],
  [0.004, 0.71, 0.98],
  [0.008, 0.506, 0.882],
  [0.486, 0.302, 0.212],
  [0.012, 0.227, 0.604],
  [0.251, 0.725, 0.804],
  [0.898, 0.718, 0.498],
  [0.004, 0.678, 0.976],
  [0.004, 0.533, 0.957],
  [0.58, 0.416, 0.384],
  [0.796, 0.835, 0.675],
  [0.145, 0.38, 0.647],
  [0.063, 0.106, 0.161],
  [0.718, 0.663, 0.463],
  [0.208, 0.831, 0.976],
  [0.016, 0.227, 0.471],
  [0.004, 0.627, 0.976],
  [0.957, 0.914, 0.749],
  [0.004, 0.388, 0.855],
  [0.004, 0.651, 0.973],
  [0.004, 0.569, 0.973],
  [0.529, 0.31, 0.886],
  [0.004, 0.259, 0.663],
  [0.431, 0.486, 0.788],
  [0.004, 0.353, 0.824],
  [0.004, 0.424, 0.894],
  [0.004, 0.596, 0.973],
  [0.953, 0.408, 0.549],
  [0.016, 0.533, 0.722],
  [0.067, 0.424, 0.4],
  [0.608, 0.957, 0.969],
  [0.004, 0.333, 0.792],
  [0.004, 0.306, 0.757],
  [0.965, 0.8, 0.22],
  [0.216, 0.231, 0.584],
  [0.373, 0.753, 0.31],
  [0.031, 0.314, 0.545],
  [0.004, 0.282, 0.718],
  [0.933, 0.494, 0.227],
  [0.086, 0.231, 0.365],
  [0.659, 0.655, 0.89],
  [0.231, 0.588, 0.384],
  [0.333, 0.361, 0.729],
  [0.965, 0.898, 0.671],
  [0.592, 0.875, 0.31],
  [0.122, 0.176, 0.537],
])
// 20 cells a row, 6 bits each (0 empty, else palette index + 1), 5 to an int, first cell lowest
const ART = table([
  [0, 0, 0, 0],
  [0, 342466560, 13315185, 436207616],
  [0, 408099930, 339297166, 886677504],
  [835190784, 240182798, 238572430, 366177422],
  [288964608, 236213582, 882996494, 363029623],
  [238650624, 885580686, 934996520, 920243639],
  [439934976, 937389492, 920594984, 661227036],
  [920226304, 676666806, 477309480, 937379190],
  [409137152, 681740817, 289740328, 782401562],
  [0, 882989589, 21, 784859136],
  [872415232, 916540712, 0, 402653184],
  [886571008, 12543528, 0, 0],
  [212992, 1718, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 342466560, 13315185, 436207616],
  [0, 408099930, 339297166, 886677504],
  [835190784, 240182798, 238572430, 366177422],
  [288964608, 236213582, 882996494, 363029623],
  [238650624, 885580686, 934996520, 920243639],
  [439934976, 937389492, 920594984, 661227036],
  [920226304, 676666806, 477309480, 937379190],
  [409137152, 681740817, 289740328, 782401562],
  [352321536, 366118248, 0, 935010304],
  [684720128, 14320948, 0, 677380096],
  [684941312, 195992, 0, 285212672],
  [905972992, 26, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 342466560, 13315185, 436207616],
  [0, 408099930, 339297166, 886677504],
  [835190784, 240182798, 238572430, 366177422],
  [288964608, 236213582, 882996494, 363029623],
  [238650624, 885580686, 934996520, 920243639],
  [439934976, 937389492, 920594984, 661227036],
  [920226304, 676666806, 477309480, 937379190],
  [409137152, 681740817, 289740328, 782401562],
  [0, 0, 0, 0],
  [352321536, 366118248, 0, 935010304],
  [684720128, 14320948, 0, 677380096],
  [684941312, 195992, 0, 285212672],
  [905972992, 26, 0, 0],
  [0, 0, 0, 0],
  [0, 342466560, 13315185, 436207616],
  [0, 408099930, 339297166, 886677504],
  [835190784, 240182798, 238572430, 366177422],
  [288964608, 236213582, 882996494, 363029623],
  [238650624, 885580686, 934996520, 920243639],
  [439934976, 937389492, 920594984, 661227036],
  [920226304, 676666806, 477309480, 937379190],
  [409137152, 681740817, 289740328, 782401562],
  [0, 0, 0, 0],
  [0, 882989589, 21, 784859136],
  [872415232, 916540712, 0, 402653184],
  [886571008, 12543528, 0, 0],
  [212992, 1718, 0, 0],
  [0, 0, 0, 0],
  [828170240, 52, 0, 0],
  [96754752, 3141, 0, 0],
  [96789376, 3150, 0, 0],
  [0, 0, 0, 0],
  [57344, 0, 0, 0],
  [828136512, 52, 0, 0],
  [96789376, 3141, 0, 0],
  [96731136, 3150, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [828112896, 52, 0, 0],
  [96788480, 3141, 0, 0],
  [96754752, 3150, 0, 0],
  [58240, 0, 0, 0],
  [0, 0, 0, 0],
  [436207616, 49, 0, 0],
  [835021824, 162885, 0, 0],
  [823596480, 201073, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [449145856, 49, 0, 0],
  [823596480, 162885, 0, 0],
  [822083584, 201073, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [436207616, 49, 0, 0],
  [822083584, 162885, 0, 0],
  [835021824, 201073, 0, 0],
  [1512896, 0, 0, 0],
  [0, 0, 0, 0],
  [443023360, 0, 0, 0],
  [255621312, 215695, 0, 0],
  [119304640, 181895, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [443023360, 215680, 0, 0],
  [255621312, 181903, 0, 0],
  [119304640, 7, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [443023360, 0, 0, 0],
  [255621312, 15, 0, 0],
  [119304640, 215687, 0, 0],
  [0, 181888, 0, 0],
  [0, 0, 0, 0],
  [83886080, 0, 0, 0],
  [14249984, 0, 0, 0],
  [393310528, 44, 0, 0],
  [387281216, 0, 0, 0],
  [1404928, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [83886080, 0, 0, 0],
  [14249984, 44, 0, 0],
  [393310528, 0, 0, 0],
  [387281216, 0, 0, 0],
  [1404928, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [83886080, 0, 0, 0],
  [14249984, 0, 0, 0],
  [393310528, 0, 0, 0],
  [387281216, 44, 0, 0],
  [1404928, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [1310720, 0, 0, 0],
  [94208, 0, 0, 0],
  [385970496, 44, 0, 0],
  [840267520, 0, 0, 0],
  [85291008, 0, 0, 0],
  [0, 0, 0, 0],
  [215808, 0, 0, 0],
  [11717420, 0, 0, 0],
  [84736, 0, 0, 0],
  [11750144, 0, 0, 0],
  [183084, 0, 0, 0],
  [84736, 0, 0, 0],
  [215808, 0, 0, 0],
  [183084, 0, 0, 0],
  [11619072, 0, 0, 0],
  [182784, 0, 0, 0],
  [11717420, 0, 0, 0],
  [183040, 0, 0, 0],
  [11717120, 0, 0, 0],
  [183084, 0, 0, 0],
  [183040, 0, 0, 0],
  [182784, 0, 0, 0],
  [183084, 0, 0, 0],
  [11717376, 0, 0, 0],
  [183062, 0, 0, 0],
  [183084, 0, 0, 0],
  [183062, 0, 0, 0],
  [2860, 0, 0, 0],
  [2838, 0, 0, 0],
  [183084, 0, 0, 0],
  [827397606, 0, 0, 0],
  [247929920, 17, 0, 0],
  [827326513, 0, 0, 0],
  [20, 0, 0, 0],
  [0, 0, 0, 0],
  [247929920, 17, 0, 0],
  [827326513, 0, 0, 0],
  [1280, 0, 0, 0],
  [827397606, 0, 0, 0],
  [247929920, 17, 0, 0],
  [827326513, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 49, 0, 0],
  [0, 0, 0, 0],
  [835129344, 13048945, 0, 0],
  [835129344, 203569, 0, 0],
  [822083584, 203889, 0, 0],
  [834928640, 13045760, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 49, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [835129344, 13048945, 0, 0],
  [835129344, 203569, 0, 0],
  [822083584, 203889, 0, 0],
  [834928640, 13045760, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [3328, 0, 0, 0],
  [207744, 0, 0, 0],
  [188416, 0, 0, 0],
  [12058624, 0, 0, 0],
  [12058624, 40, 0, 0],
  [188416, 46, 0, 0],
  [771918720, 46, 0, 0],
  [872582016, 207360, 0, 0],
  [684933120, 225280, 0, 0],
  [12247040, 228224, 0, 0],
  [215936, 3560, 0, 0],
  [671255808, 55, 0, 0],
  [782241024, 225326, 0, 0],
  [13631488, 225332, 0, 0],
  [671088640, 191360, 0, 0],
  [0, 2944, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [188416, 0, 0, 0],
  [188416, 2984, 0, 0],
  [12058624, 3520, 0, 0],
  [12247040, 3374, 0, 0],
  [771940352, 52, 0, 0],
  [671301632, 163880, 0, 0],
  [13631488, 188468, 0, 0],
  [671088640, 167168, 0, 0],
  [0, 3368, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 12061568, 0, 0],
  [771751936, 12250368, 0, 0],
  [771751936, 10674176, 0, 0],
  [0, 12061614, 0, 0],
  [0, 12061568, 0, 0],
  [0, 3328, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
], 'int')
// cells 20 to 24 of the rows above, which only the turtle is wide enough to need
const ART_WIDE = table([
  [0, 0, 0, 0],
  [194223, 0, 0, 0],
  [13323671, 0, 0, 0],
  [6982167, 0, 0, 0],
  [224694, 0, 0, 0],
  [1685, 0, 0, 0],
  [0, 0, 0, 0],
  [39, 0, 0, 0],
  [1718, 0, 0, 0],
  [3511, 0, 0, 0],
  [208168, 0, 0, 0],
  [207377, 0, 0, 0],
  [161408, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [194223, 0, 0, 0],
  [13323671, 0, 0, 0],
  [6982167, 0, 0, 0],
  [224694, 0, 0, 0],
  [1685, 0, 0, 0],
  [0, 0, 0, 0],
  [39, 0, 0, 0],
  [1718, 0, 0, 0],
  [54, 0, 0, 0],
  [3252, 0, 0, 0],
  [3240, 0, 0, 0],
  [2522, 0, 0, 0],
  [0, 0, 0, 0],
  [0, 0, 0, 0],
  [194223, 0, 0, 0],
  [13323671, 0, 0, 0],
  [6982167, 0, 0, 0],
  [224694, 0, 0, 0],
  [1685, 0, 0, 0],
  [0, 0, 0, 0],
  [39, 0, 0, 0],
  [1718, 0, 0, 0],
  [0, 0, 0, 0],
  [54, 0, 0, 0],
  [3252, 0, 0, 0],
  [3240, 0, 0, 0],
  [2522, 0, 0, 0],
  [0, 0, 0, 0],
  [194223, 0, 0, 0],
  [13323671, 0, 0, 0],
  [6982167, 0, 0, 0],
  [224694, 0, 0, 0],
  [1685, 0, 0, 0],
  [0, 0, 0, 0],
  [39, 0, 0, 0],
  [1718, 0, 0, 0],
  [0, 0, 0, 0],
  [3511, 0, 0, 0],
  [208168, 0, 0, 0],
  [207377, 0, 0, 0],
  [161408, 0, 0, 0],
], 'int')
// first row, width, height, and which stored frame shows at each of four beats (2 bits each)
const META = table([
  [0, 25, 14, 228],
  [56, 8, 5, 132],
  [71, 9, 5, 132],
  [86, 9, 5, 132],
  [101, 7, 7, 132],
  [122, 8, 7, 0],
  [129, 4, 3, 132],
  [138, 4, 3, 132],
  [147, 3, 2, 132],
  [153, 6, 4, 132],
  [165, 12, 9, 64],
  [183, 8, 24, 0],
  [207, 10, 11, 0],
  [218, 10, 14, 0],
])
// which art is which row of META
const TURTLE = 0, CLOWN_A = 1, CLOWN_B = 2, TANG = 3, IDOL_A = 4, IDOL_B = 5, YELLOW_0 = 6, YELLOW_1 = 7, YELLOW_2 = 8, CRAB = 9, STAR = 10, WEEDL = 11, WEEDM = 12, WEEDR = 13
// 232 rows in ART, 56 in ART_WIDE
const GLYPHS = table([
  [476686, 1582], // S
  [271304, 8486], // t
  [845892, 8563], // %
  [12672, 12424], // ;
  [12672, 12672], // :
  [574788, 10801], // X
  [0, 396], // .
  [465, 17966], // o
  [4255, 4224], // +
  [31, 0], // -
], 'int')
// where each yellow part sits inside the old whole fish, in cells
const YELLOW_AT = table([[7, 1], [2, 3], [8, 5]])


// What a cell holds besides a creature tile, kept as the code in `cells` (1-56 are palette tiles).
const BUBBLE = 60, RISE = 61, TWINKLE = 62, MATRIX = 63, SHADOW = 64
const TILE_ALPHA = 0.96

const hash = (a: number, b: number, c: number): number => {
  let h = int(a) * 374761393 ^ int(b) * 668265263 ^ int(c) * 1442695041
  h = int(h ^ (h >>> 13)) * 1274126177
  return unsigned(h ^ (h >>> 16)) / 4294967296
}

const sceneTime = (): number => time * v.speed * (1 - still)
// Creatures flap their fins on a clock that stops speeding up past the default: faster beats would flash.
const beatTime = (): number => time * min(v.speed, 1.5) * (1 - still)

const pick = (sx: number, sy: number, t: number, n: number): number =>
  floor(hash(sx, sy, floor(t * 1.2 + hash(sy, sx, 0) * 7)) * n)

const keepAt = (x: number): number => {
  const inside = min(x - composer.x * size.x, composer.z * size.x - x)
  return 1 - 0.75 * clamp((inside + C) / (3 * C), 0, 1)
}

const round = (x: number): number => floor(x + 0.5)

// The palette index of one cell of a creature, 0 where it has none. `beat` picks the stored frame in the
// art's four-beat cycle, and `flip` mirrors it.
const artAt = (id: number, beat: number, flip: number, gx: number, gy: number): number => {
  const m = META.at(id)
  if (gx < 0 || gx >= m.y || gy < 0 || gy >= m.z) return 0
  const sx = flip > 0.5 ? m.y - 1 - gx : gx
  const stored = mod(floor(m.w / pow(4, mod(floor(beat), 4))), 4)
  const row = m.x + stored * m.z + gy
  const k = sx >= 20 ? sx - 20 : sx
  const slot = floor(k / 5)
  const ints = sx >= 20 ? ART_WIDE.at(row) : ART.at(row)
  const word = slot === 0 ? ints[0] : slot === 1 ? ints[1] : slot === 2 ? ints[2] : ints[3]
  return unsigned((word >> int(6 * (k - slot * 5))) & 63)
}

// Weed sways a column at a time, more toward its tip: x is the palette index, y the column of the art it came from.
const weedAt = (id: number, i: number, t: number, gx: number, gy: number): vec2 => {
  const m = META.at(id)
  if (gy < 0 || gy >= m.z) return vec2(0, 0)
  const off = round(sin(t * 1.2 + gy * 0.45 + i * 2) * 1.3 * (m.z - gy) / m.z)
  return vec2(artAt(id, 0, 0, gx - 2 - off, gy), gx - 2 - off)
}

// A creature that swims across and wraps round, as the old scene's drift did; w is its width in cells.
const swim = (w: number, home: number, speed: number, left: number, cols: number, t: number): number => {
  const span = cols + w * 2
  const f = (home * cols / 97 + w / 2 + w) / span
  const run = mod((left > 0.5 ? 1 - f : f) * span + t * speed, span) - w
  return (left > 0.5 ? cols - run : run) - w / 2
}

// reef pieces' home cell (column out of 97, row out of 47)
const WEEDS = table([[0, 10], [16, 31], [87, 17]])

const cells: Buffer = buffer({ scale: 1 / C, filter: 'nearest' }, p => {
  const t = sceneTime(), bt = beatTime()
  const cols = -floor(-size.x / C), rows = -floor(-size.y / C)
  // the grid is counted from the top, as the old scene's was
  const x = p.cell.x, y = floor(size.y / C) - p.cell.y
  let code = 0, a = 0, g = 0, sx = 0, sy = 0

  // nine bubbles wobbling up, plankton rising, a few glints, and a column of dashes at the right edge
  let bubble = 0
  for (const i of range(9)) {
    const bx = floor(hash(i, 31, 0) * cols) + round(sin(t + i))
    const by = round(rows - mod(t * 1.8 * (1 + hash(i, 32, 0)) + hash(i, 33, 0) * rows, rows + 4))
    if (x === bx && y === by) bubble = 1
  }
  const s = hash(x, y, 9)
  if (bubble > 0) {
    code = BUBBLE
    a = 0.65
    g = 7
  } else if (hash(x, floor(y + t * 0.5), 11) < 0.008) {
    code = RISE
    a = 0.35
    g = 6
  } else if (s < 0.006) {
    code = TWINKLE
    a = 0.2 + 0.5 * (0.5 + 0.5 * sin(t * (1 + s * 200) + s * 1000))
    g = s < 0.006 / 3 ? 8 : 6
  } else if (x > cols * 0.82 && mod(y, 2) === 0 && hash(x, y, 90) < 0.55) {
    code = MATRIX
    a = 0.14
    g = 9
  }

  // weed
  for (const i of range(3)) {
    const home = WEEDS.at(i)
    const ox = round(home.x * cols / 97 - 2), oy = round(home.y * rows / 47)
    const w = weedAt(WEEDL + i, i, t, x - ox, y - oy)
    if (w.x > 0) {
      code = w.x
      a = TILE_ALPHA
      sx = w.y + (150 + i) * 997
      sy = y - oy
    }
  }

  // starfish
  const stx = round(3 * cols / 97), sty = round(35 * rows / 47)
  const star = artAt(STAR, bt * 0.6, 0, x - stx, y - sty)
  if (star > 0) {
    code = star
    a = TILE_ALPHA
    sx = x - stx + 7 * 997
    sy = y - sty
  }

  // The turtle casts a shadow a cell down and right, over what is behind it.
  const tx = round(swim(25, 24, 0.8, 0, cols, t)), ty = round(10 * rows / 47 + sin(t * 0.6) * 0.8)
  const tbeat = bt * 1.4
  if ((code === 0 || code > 56) && artAt(TURTLE, tbeat, 0, x - 1 - tx, y - 1 - ty) > 0) {
    code = SHADOW
    a = 0.4
  }
  const turtle = artAt(TURTLE, tbeat, 0, x - tx, y - ty)
  if (turtle > 0) {
    code = turtle
    a = TILE_ALPHA
    sx = x - tx + 997
    sy = y - ty
  }

  // the yellow fish, its three pieces each bobbing on their own
  const yx = swim(12, 48, 1.3, 1, cols, t), yy = 20 * rows / 47
  for (const i of range(3)) {
    const at = YELLOW_AT.at(i)
    const ox = round(yx + at.x + sin(t * 0.9 + i * 2) * 0.8), oy = round(yy + at.y + sin(t * 1.1 + i) * 0.7)
    const part = artAt(YELLOW_0 + i, bt * 2.6 + i * 1.3, 0, x - ox, y - oy)
    if (part > 0) {
      code = part
      a = TILE_ALPHA
      sx = x - ox + (20 + i) * 997
      sy = y - oy
    }
  }

  // blue tang
  const gx = round(swim(9, 26, 1.5, 1, cols, t)), gy = round(27 * rows / 47 + sin(t * 1.4) * 0.5)
  const tang = artAt(TANG, bt * 2.6, 0, x - gx, y - gy)
  if (tang > 0) {
    code = tang
    a = TILE_ALPHA
    sx = x - gx + 3 * 997
    sy = y - gy
  }

  // clownfish swimming back and forth in place, turning at each end
  for (const i of range(2)) {
    const ang = t * 0.7 + i * 2.2
    const ox = round((11 + i * 5) * cols / 97 + sin(ang) * 2.5)
    const oy = round((20 + i * 4) * rows / 47 + sin(t * 1.3 + i) * 0.6)
    const fish = artAt(CLOWN_A + i, bt * 2.6 + i * 2, cos(ang) < 0 ? 1 : 0, x - ox, y - oy)
    if (fish > 0) {
      code = fish
      a = TILE_ALPHA
      sx = x - ox + (4 + i) * 997
      sy = y - oy
    }
  }

  // moorish idols
  for (const i of range(2)) {
    const ang = t * 0.45 + i * 1.7
    const ox = round((61 + i * 2) * cols / 97 + sin(ang) * 1.5)
    const oy = round((19 + i * 6) * rows / 47 + sin(t * 0.8 + i) * 0.8)
    const idol = artAt(IDOL_A + i, bt * 1.8 + i * 2, cos(ang) > 0 ? 1 : 0, x - ox, y - oy)
    if (idol > 0) {
      code = idol
      a = TILE_ALPHA
      sx = x - ox + (8 + i) * 997
      sy = y - oy
    }
  }

  // crab, scuttling along the sand
  const crx = round(29 * cols / 97 + sin(t * 0.9) * 4), cry = round(42 * rows / 47)
  const crab = artAt(CRAB, bt * 3, 0, x - crx, y - cry)
  if (crab > 0) {
    code = crab
    a = TILE_ALPHA
    sx = x - crx + 6 * 997
    sy = y - cry
  }

  if (code > 0 && code <= 56) g = pick(sx, sy, t, 6)
  return vec4(code / 128, clamp(a, 0, 1), g / 16, 1)
})

const out = picture(p => {
  const cell = vec2(floor(p.point / C))
  const local = vec2(p.point - cell * C)
  const d = cells.at(cell)
  const code = floor(d.x * 128 + 0.5), g = floor(d.z * 16 + 0.5)
  const a = d.y * keepAt((cell.x + 0.5) * C)

  // the faint grid
  let col = vec4(vec4(0.627, 0.706, 1, 1) * 0.05 * max(local.x < px ? 1 : 0, local.y < px ? 1 : 0))

  if (code > 0.5 && a > 0.01) {
    const tile = code <= 56 || code === SHADOW
    // a tile: a rounded square inset 2 points
    if (tile) {
      const bg = code === SHADOW ? vec3(0.043, 0.239, 0.478) : PAL.at(code - 1)
      const q = max(abs(local - C / 2) - (C / 2 - 5), 0)
      const cover = clamp(0.5 - (length(q) - 3) / px, 0, 1) * a
      col = vec4(vec4(bg * cover, cover) + col * (1 - cover))
    }
    // the glyph, 5 x 7 bitmap cells of 1.54 points, centred
    const B = 1.2 * C / 14
    const gx = floor((local.x - (C - 5 * B) / 2) / B), gy = floor((C / 2 + 3.5 * B - local.y) / B)
    if (code !== SHADOW && gx >= 0 && gx < 5 && gy >= 0 && gy < 7) {
      const rows = GLYPHS.at(g)
      const bits = gy < 4 ? rows[0] >> int((3 - gy) * 5 + 4 - gx) : rows[1] >> int((6 - gy) * 5 + 4 - gx)
      const on = unsigned(bits & 1) * a
      // a tile's glyph is its colour a tenth darker
      const fg = code <= 56 ? PAL.at(code - 1) * 0.9 : code === RISE ? vec3(0.804, 0.933, 0.98) : vec3(0.91, 0.984, 1)
      col = vec4(vec4(fg * on, on) + col * (1 - on))
    }
  }
  return col
})

export default shader({ fps: 30, passes: [cells, out] })

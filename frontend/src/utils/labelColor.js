// Derives a label chip's text/background/border colors from a single base
// hex color: only the hue survives from the base color -- lightness and
// chroma are fixed per role so chips read at a consistent weight next to
// each other, regardless of which hue each label happens to use. Light-mode
// only; dark theme is out of scope for label chips.

// Shared base-color palette for anywhere a label needs one: the manage-
// labels page's swatch picker, and the label picker's quick-create fallback.
// 16 hues spaced evenly around the wheel (22.5deg apart) at a fixed
// saturation/lightness, rather than hand-picked colors -- since the chip
// renderer below only keeps a base color's *hue* (see getLabelChipColors),
// evenly-spaced hues are what actually give the picker maximally distinct
// options, not variety in lightness/saturation. --primary is deliberately
// excluded: it's reserved for primary actions/selection, not spent on
// incidental label colors.
export const LABEL_COLOR_PALETTE = [
  '#ac3939',
  '#ac6439',
  '#ac8f39',
  '#9eac39',
  '#73ac39',
  '#48ac39',
  '#39ac56',
  '#39ac81',
  '#39acac',
  '#3981ac',
  '#3956ac',
  '#4839ac',
  '#7339ac',
  '#9e39ac',
  '#ac398f',
  '#ac3964',
]

const TEXT_LIGHTNESS = 0.45
const TEXT_CHROMA = 0.13
const BG_LIGHTNESS = 0.96
const BG_CHROMA = 0.04
const BORDER_LIGHTNESS = 0.84
const BORDER_CHROMA = 0.07

// Below this OKLab chroma, a color is treated as achromatic (gray) rather
// than assigning it an arbitrary hue.
const ACHROMATIC_CHROMA_THRESHOLD = 0.005

function hexToRgb (hex) {
  const value = hex.replace('#', '')
  return {
    r: parseInt(value.substring(0, 2), 16),
    g: parseInt(value.substring(2, 4), 16),
    b: parseInt(value.substring(4, 6), 16),
  }
}

function srgbChannelToLinear (channel) {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

// Extracts the OKLCH hue (degrees) and chroma of a hex color, using the
// standard OKLab conversion (Björn Ottosson).
function hexToOklchHueAndChroma (hex) {
  const { r, g, b } = hexToRgb(hex)
  const lr = srgbChannelToLinear(r)
  const lg = srgbChannelToLinear(g)
  const lb = srgbChannelToLinear(b)

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb

  const l_ = Math.cbrt(l)
  const m_ = Math.cbrt(m)
  const s_ = Math.cbrt(s)

  const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
  const bChan = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_

  const chroma = Math.sqrt(a * a + bChan * bChan)
  const hue = (Math.atan2(bChan, a) * 180) / Math.PI

  return { hue: hue < 0 ? hue + 360 : hue, chroma }
}

function oklch (lightness, chroma, hue) {
  return `oklch(${lightness} ${chroma} ${hue}deg)`
}

// Returns the {text, background, border} OKLCH color strings for a label
// chip derived from `hex`. An achromatic base color (gray) stays chroma-0
// rather than picking up an arbitrary hue.
export function getLabelChipColors (hex) {
  const { hue, chroma } = hexToOklchHueAndChroma(hex)
  const isAchromatic = chroma < ACHROMATIC_CHROMA_THRESHOLD

  return {
    text: oklch(TEXT_LIGHTNESS, isAchromatic ? 0 : TEXT_CHROMA, hue),
    background: oklch(BG_LIGHTNESS, isAchromatic ? 0 : BG_CHROMA, hue),
    border: oklch(BORDER_LIGHTNESS, isAchromatic ? 0 : BORDER_CHROMA, hue),
  }
}

function hueDistanceDegrees (a, b) {
  const diff = Math.abs(a - b) % 360
  return diff > 180 ? 360 - diff : diff
}

// Buckets `usedColors` (hex strings already assigned to existing labels) onto
// the nearest swatch in `palette` by hue -- since chips only render by hue
// (see getLabelChipColors above), a label saved with some other lightness of
// "green" still reads as the same color as the green swatch, so it must
// count toward that swatch's usage too, not just exact hex matches.
// Returns a Map from palette hex -> usage count.
export function countUsageByPaletteColor (usedColors, palette = LABEL_COLOR_PALETTE) {
  const paletteHues = palette.map((color) => hexToOklchHueAndChroma(color).hue)
  const counts = new Map(palette.map((color) => [color, 0]))

  for (const hex of usedColors) {
    if (!hex) continue
    const { hue } = hexToOklchHueAndChroma(hex)

    let nearestIndex = 0
    let nearestDistance = Infinity
    paletteHues.forEach((paletteHue, index) => {
      const distance = hueDistanceDegrees(hue, paletteHue)
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestIndex = index
      }
    })

    const nearestColor = palette[nearestIndex]
    counts.set(nearestColor, (counts.get(nearestColor) ?? 0) + 1)
  }

  return counts
}

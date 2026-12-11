// Flat-cloth response to the three elevations of the global light.
const energy = 3.38 * [0.32, 0.54, 0.79].reduce((sum, slope, i) =>
  sum + [0.30, 0.40, 0.30][i] * slope / Math.hypot(1, slope), 0)

// Invert the lighting response so a flat surface under unit global light
// reproduces the CSS backdrop. Keep pure white finite in the shader.
export function backdropAlbedo(backdrop) {
  return [16, 8, 0].map(shift => {
    const srgb = ((backdrop >> shift) & 255) / 255
    const linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
    return -Math.log1p(-Math.min(linear, 1 - 1e-6)) / energy
  })
}

export function flatCloth(albedo, power) {
  return albedo.map(a => {
    const v = 1 - Math.exp(-a * power * energy)
    return v < 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055
  })
}

export function transparentFrame(pixels, flat) {
  const bg = flat.map(v => Math.round(v * 255))
  for (let i = 0; i < pixels.length; i += 4) {
    let alpha = 0
    for (let c = 0; c < 3; c++) {
      const delta = pixels[i + c] - bg[c]
      alpha = Math.max(alpha, delta >= 0 ? delta / Math.max(1, 255 - bg[c]) : -delta / Math.max(1, bg[c]))
    }
    if (alpha > 0) for (let c = 0; c < 3; c++) pixels[i + c] = bg[c] + (pixels[i + c] - bg[c]) / alpha
    pixels[i + 3] = 255 * alpha
  }
}

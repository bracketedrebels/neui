export function paint(ctx, width, height, icons, presets, from, to, name, progress) {
  const p = Math.max(0, Math.min(1, progress))
  const preset = presets[name] ?? presets.default
  const pair = preset.pairs[from + ':' + to]
  const inverse = pair?.inverse
  const a = icons[inverse ? to : from]
  const b = icons[inverse ? from : to]
  if (!a || !b) return
  ctx.save()
  try {
    ctx.scale(width / 24, height / 24)
    const frame = { ctx, from: () => trace(ctx, a), to: () => trace(ctx, b), progress: inverse ? 1 - p : p }
    if (frame.progress === 0) frame.from()
    else if (frame.progress === 1) frame.to()
    else (pair?.draw ?? preset.fallback)(frame)
  } finally {
    ctx.restore()
  }
}

function trace(ctx, icon) {
  ctx.save()
  ctx.scale(24 / icon.size, 24 / icon.size)
  ctx.beginPath()
  for (const [command, ...args] of icon.ops) ctx[command](...args)
  if (icon.strokeWidth) {
    ctx.lineWidth = icon.strokeWidth
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.stroke()
  } else ctx.fill(icon.fillRule)
  ctx.restore()
}

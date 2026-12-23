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
  for (const part of icon.parts) {
    ctx.save()
    for (const matrix of part.transforms) ctx.transform(...matrix)
    ctx.beginPath()
    for (const [command, ...args] of part.ops) ctx[command](...args)
    if (part.fill) ctx.fill(part.fillRule)
    if (part.strokeWidth) {
      ctx.lineWidth = part.strokeWidth
      ctx.lineCap = part.cap
      ctx.lineJoin = part.join
      ctx.stroke()
    }
    ctx.restore()
  }
  ctx.restore()
}

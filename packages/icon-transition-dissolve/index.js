export function dissolve({ ctx, from, to, progress }) {
  const count = Math.round(progress * 144)
  for (const draw of [from, to]) {
    ctx.save()
    ctx.beginPath()
    for (let i = 0; i < 144; i++) {
      if ((i * 89 + 17) % 144 < count === (draw === to)) ctx.rect((i % 12) * 2, Math.floor(i / 12) * 2, 2, 2)
    }
    ctx.clip()
    draw()
    ctx.restore()
  }
}

export function shift({ ctx, from, to, progress }) {
  ctx.save()
  ctx.translate(24 * progress, 0)
  from()
  ctx.translate(-24, 0)
  to()
  ctx.restore()
}

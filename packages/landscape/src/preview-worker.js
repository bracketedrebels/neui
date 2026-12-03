import { createPreview } from './preview.js'

let render
self.onmessage = ({ data }) => {
  if (data.material) {
    render = createPreview(data.material)
    return
  }
  const frame = render(data)
  self.postMessage(frame, [frame.rgba.buffer])
}

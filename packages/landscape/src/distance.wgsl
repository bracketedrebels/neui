struct Segment {
  @builtin(position) position: vec4f,
  @location(0) @interpolate(flat) line: vec4f,
  @location(1) @interpolate(flat) arc: vec4f,
}
struct Hit {
  @location(0) curve: vec4f,
  @builtin(frag_depth) depth: f32,
}
@group(0) @binding(0) var<uniform> atlas: vec4f;

@vertex fn vertex(@builtin(vertex_index) id: u32,
                  @location(0) line: vec4f, @location(1) arc: vec4f,
                  @location(2) tile: vec4f) -> Segment {
  let corner = vec2f(f32(id & 1u), f32(id >> 1u));
  let p = line.xy + mix(min(line.zw,vec2f(0))-tile.z, max(line.zw,vec2f(0))+tile.z, corner);
  let clip = ((p / atlas.z + tile.xy) / atlas.xy * 2 - 1) * vec2f(1,-1);
  return Segment(vec4f(clip,0,1), vec4f(line.xy+tile.xy*atlas.z,line.zw), vec4f(arc.xy,tile.z,0));
}

@fragment fn fragment(in: Segment) -> Hit {
  let delta = in.position.xy * atlas.z - in.line.xy;
  let tangent = in.line.zw / in.arc.x;
  let t = clamp(dot(delta,tangent),0.,in.arc.x);
  let v = delta - t*tangent;
  let d = length(v);
  if (d >= in.arc.z) { discard; }
  let normal = vec2f(-tangent.y,tangent.x);
  let side = select(1.,-1.,dot(delta,normal)<0.);
  return Hit(vec4f(side*d, in.arc.y+t, select(normal,side*v/max(d,1e-5),d>1e-5)), d/in.arc.z);
}

// The solver supplies a three-cell halo. Keep the intermediate slopes at f32.
@group(0) @binding(0) var<storage, read> raw: array<f32>;
@group(0) @binding(1) var<storage, read_write> rows: array<vec4f>;
@group(0) @binding(2) var field: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn horizontal(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(field);
  if (id.x >= size.x || id.y >= size.y + 6u) { return; }
  let i = id.y * (size.x + 6u) + id.x;
  let a = raw[i];
  let b = raw[i+1u];
  let c = raw[i+2u];
  let d = raw[i+3u];
  let e = raw[i+4u];
  let f = raw[i+5u];
  let g = raw[i+6u];
  let smoothX = (b+f+4*(c+e)+6*d) / 16;
  let slope = (g-a+4*(f-b)+5*(e-c)) / 16;
  rows[id.y * size.x + id.x] = vec4f(d, smoothX, slope, 0);
}

@compute @workgroup_size(8, 8)
fn vertical(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(field);
  if (any(id.xy >= size)) { return; }
  let w = size.x;
  let i = id.y*w + id.x;
  let a = rows[i];
  let b = rows[i+w];
  let c = rows[i+2u*w];
  let d = rows[i+3u*w];
  let e = rows[i+4u*w];
  let f = rows[i+5u*w];
  let g = rows[i+6u*w];
  let dx = (b.z+f.z+4*(c.z+e.z)+6*d.z) / 16;
  let dy = (g.y-a.y+4*(f.y-b.y)+5*(e.y-c.y)) / 16;
  textureStore(field, id.xy, vec4f(d.x/32, dx/30, dy/30, 0) + 0.5);
}

// Specialize an isolated copy for the DPR=1 workload. Keep the linearly filterable
// depth used by shadow rays (R16F). Use the same Scharr kernel for every normal
// query in the key light, local emitters, adaptive sampler and compositor.
import { cp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
const [source, dest] = process.argv.slice(2)
await cp(source, dest, { recursive: true })
await writeFile(join(dest,'package.json'), '{"type":"module"}')
const read = f => readFile(join(dest, f),'utf8')
function replace(text, old, updated) {
  if (!text.includes(old)) throw Error('Unsupported renderer revision: '+old.slice(0,80))
  return text.replace(old,updated)
}
let shader = await read('shaders.js')
const normal = `
uniform highp sampler2D benchField;
float benchHeight(ivec2 p){
  ivec2 last=textureSize(benchField,0)-1;
  vec4 layers=texelFetch(benchField,clamp(p,ivec2(0),last),0);
  vec2 d=vec2(65280.,255.)/65535.;
  return dot(layers.rg,d)*heightScales.x-dot(layers.ba,d)*heightScales.y;
}
vec3 benchNormal(ivec2 p){
  ivec2 x=ivec2(1,0),y=ivec2(0,1);
  float tl=benchHeight(p-x+y),tr=benchHeight(p+x+y);
  float bl=benchHeight(p-x-y),br=benchHeight(p+x-y);
  vec2 d=vec2(3.*(tl+bl-tr-br)+10.*(benchHeight(p-x)-benchHeight(p+x)),
              3.*(tl+tr-bl-br)+10.*(benchHeight(p+y)-benchHeight(p-y)));
  return normalize(vec3(d/32.,1.));
}
`
const start=shader.indexOf('    // Scharr derivatives'), end=shader.indexOf('    z=zAt(i);',start)
if (start < 0 || end < 0) throw Error('Missing production Scharr kernel')
shader = shader.slice(0,start)+shader.slice(end)
shader = replace(shader,'receiver=vec4(n,depth);','receiver=vec4(depth,0.,0.,1.);')
shader = replace(shader,'void readReceiver(vec2 p,out float z,out vec3 n){',normal+'\nvoid readReceiver(vec2 p,out float z,out vec3 n){')
shader = replace(shader,'  unpackReceiver(texture(receivers,uvAt(p)),z,n);',
`  vec2 uv=uvAt(p);
   z=texture(receivers,uv).r*(heightScales.x+heightScales.y)-heightScales.y;
   n=benchNormal(ivec2(uv*vec2(textureSize(receivers,0))));`)
shader = replace(shader,'return texture(receivers,uv).a*','return texture(receivers,uv).r*')
shader = replace(shader,'float z;vec3 n;unpackReceiver(texelFetch(receivers,px,0),z,n);',
    'float z=texelFetch(receivers,px,0).r*(heightScales.x+heightScales.y)-heightScales.y;vec3 n=benchNormal(px);')
shader = replace(shader,'vec3 radianceWith(ivec2 px,vec3 base,vec4 core){',normal+'\nvec3 radianceWith(ivec2 px,vec3 base,vec4 core){')
shader = replace(shader,'bool flatFace=all(lessThan(abs(receiver.rg),vec2(.0001)));',
    'bool flatFace=all(lessThan(abs(benchNormal(px).xy),vec2(.0001)));')
shader = replace(shader,'float z=receiver.a*','float z=receiver.r*')
await writeFile(join(dest,'shaders.js'),shader)
let sampling=await read('sampling.js')
sampling=replace(sampling,'vec4 geometry(ivec2 p){',normal+'\nvec4 geometry(ivec2 p){')
sampling=replace(sampling,'return vec4(r.xyz,r.a*(heightScales.x+heightScales.y));',
  'return vec4(benchNormal(p),r.r*(heightScales.x+heightScales.y));')
await writeFile(join(dest,'sampling.js'),sampling)
let renderer=await read('renderer.js')
renderer=replace(renderer,'storage([receivers], width, height, halfFloat ? rgba16f : rgba8)',
  'storage([receivers], width, height, [gl.R16F,gl.RED,gl.HALF_FLOAT])')
await writeFile(join(dest,'renderer.js'),renderer)

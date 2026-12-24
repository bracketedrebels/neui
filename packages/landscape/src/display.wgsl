struct Scene {
  size: vec4f, // CSS and drawing-buffer dimensions
  sun: vec4f,  // direction, strength, grain
  color: vec4f,
  light: vec4f, // direct, bounce, specular, lift
  grid: vec4f, // columns, offset, cell size, support count
  filterSize: vec4f,
}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var field: texture_2d<f32>;
@group(0) @binding(3) var directMap: texture_2d<f32>;
@group(0) @binding(4) var bounceMap: texture_2d<f32>;
@group(0) @binding(5) var<storage, read> records: array<vec4f>;
@group(0) @binding(6) var curve: texture_2d<f32>;

fn surface(p: vec2f) -> vec3f {
  let uv = (p/3+0.5)/vec2f(textureDimensions(field));
  return (textureSampleLevel(field,linearSampler,uv,0).rgb-0.5)*vec3f(32,5,5);
}

@vertex fn screen(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(id & 1u), f32(id >> 1u))*4-1,0,1);
}

struct Light {
  @builtin(position) position: vec4f,
  @location(0) emitter: vec4f,
  @location(1) axis: vec4f,
  @location(2) flux: vec4f,
  @location(3) params: vec4f,
}
@vertex fn lampVertex(@builtin(vertex_index) id: u32,
                      @location(0) emitter: vec4f, @location(1) axis: vec4f,
                      @location(2) flux: vec4f, @location(3) params: vec4f) -> Light {
  let corner = vec2f(f32(id & 1u), f32(id >> 1u))*2-1;
  let clip = ((emitter.xy+corner*emitter.w)/scene.size.xy*2-1)*vec2f(1,-1);
  var energy = flux.a;
  if (scene.grid.w>1 && emitter.z>0) {
    let height = surface(emitter.xy - axis.xy*params.w).x;
    energy *= 1-smoothstep(0.025,0.35,height-emitter.z);
  }
  return Light(vec4f(clip,0,1),emitter,axis,vec4f(flux.rgb,energy),params);
}

@fragment fn lampFragment(input: Light) -> @location(0) vec4f {
  let pos = input.position;
  let emitter = input.emitter;
  let axis = input.axis;
  let params = input.params;
  let flux = input.flux;
  let extent = scene.size.xy;
  let texels = ceil(extent/2);
  let response = scene.light.zw;
  let p = pos.xy*extent/texels;
  let d = p-emitter.xy;
  let r = length(d);
  let t = r/emitter.w;
  if (t>=1.) { discard; }
  let dir = dot(d,axis.xy)/max(r,1.);
  let side = mix(axis.z,axis.w,select(step(0.,dir),smoothstep(-max(params.x,1e-6),max(params.x,1e-6),dir),params.x>0.));
  let power = flux.a*side*(1.-t)*(1.-t)/(1.+2.*t*t);
  let m = surface(p);
  let N = normalize(vec3f(-m.yz,1.));
  let L = normalize(vec3f(-d,emitter.z+response.y-m.x)+vec3f(0.,0.,.001));
  let ndl = max(0.,dot(N,L));
  let spec = pow(max(0.,dot(N,normalize(L+vec3f(0.,0.,1.001)))),18.);
  var vis: f32 = 1.;
  if (r>6.) {
    let ridge = surface(p-d*.5).x-.5*(m.x+emitter.z+response.y);
    vis=1.-.84*smoothstep(.15,2.4,ridge);
  }
  var trap: f32 = 1.;
  if (params.y>0.) {
    // Groove walls attenuate spill. All samples use the same local falloff.
    let across = abs(dot(d,axis.xy)+params.w);
    let local = exp(-r*r/(2.*pow(params.z+4.,2.)));
    let strip = 1.-smoothstep(params.z,params.z+max(2.,params.z*.5),across);
    trap=mix(1.,.09+.91*local*strip,params.y);
  }
  let light = .22+vis*(.24+2.1*ndl+response.x*spec);
  return vec4f(flux.rgb*power*light*trap,0.);
}

@fragment fn bounce(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let extent = scene.size.xy;
  let texels = ceil(extent/4);
  let p = pos.xy*extent/texels;
  let m = surface(p);
  var n: vec3f = normalize(vec3f(-m.yz,1.));
  var sum: vec3f = vec3f(0.);
  var ray: vec2f = vec2f(1.,0.);
  for (var i=0;i<48;i++) {
    let radius = 8.+f32(i)*1.325;
    var q: vec2f = p+ray*radius;
    ray=mat2x2f(-.737369,.67549,-.67549,-.737369)*ray;
    if (any(q<vec2f(0.))||any(q>extent)) { continue; }
    let uv = q/extent;
    let a = vec2f(3.,3.)/extent;
    let src = .25*(textureSampleLevel(directMap,linearSampler,uv+a,0).rgb+textureSampleLevel(directMap,linearSampler,uv-a,0).rgb+textureSampleLevel(directMap,linearSampler,uv+vec2f(a.x,-a.y),0).rgb+textureSampleLevel(directMap,linearSampler,uv+vec2f(-a.x,a.y),0).rgb);
    let b = surface(q);
    let toQ = normalize(vec3f(q-p,b.x-m.x));
    let receive = max(0.,.11+dot(n,toQ));
    let send = max(0.,.11+dot(normalize(vec3f(-b.yz,1.)),-toQ));
    let vis = 1.-smoothstep(.2,2.,surface((q+p)*.5).x-(b.x+m.x)*.5);
    sum+=src*(receive*send)*vis*(1.-radius/90.);
  }
  return vec4f(sum*.55,1.);
}

fn blur(pos: vec4f, axis: vec2f) -> vec4f {
  let texels = vec2f(textureDimensions(directMap));
  let uv = pos.xy/texels;
  var c: vec3f = textureSampleLevel(directMap,linearSampler,uv,0).rgb*.167292;
  let a = axis*1.435261;
  let b = axis*3.352598;
  c+=.271599*(textureSampleLevel(directMap,linearSampler,uv+a,0).rgb+textureSampleLevel(directMap,linearSampler,uv-a,0).rgb);
  c+=.118306*(textureSampleLevel(directMap,linearSampler,uv+b,0).rgb+textureSampleLevel(directMap,linearSampler,uv-b,0).rgb);
  c+=.026449*(textureSampleLevel(directMap,linearSampler,uv+axis*5.277908,0).rgb+textureSampleLevel(directMap,linearSampler,uv-axis*5.277908,0).rgb);
  return vec4f(c,1.);
}
@fragment fn blurX(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return blur(pos,vec2f(scene.filterSize.x,0));
}
@fragment fn blurY(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return blur(pos,vec2f(0,scene.filterSize.y));
}

fn info(j: i32,k: i32) -> vec4f {
  return records[j*8+k];
}
fn limits(i: i32) -> vec4f {
  return records[i32(scene.grid.w)*8+i];
}
fn tipDistance(s: f32, bounds: vec4f) -> f32 {
  return min(select(1e20,s-bounds.x-min(0.,bounds.z),bounds.z!=0.),
  select(1e20,bounds.y-s-min(0.,bounds.w),bounds.w!=0.));
}
fn taper(s: f32,bounds: vec4f,profile: vec2f) -> f32 {
  if (profile.x<=0.) { return 1.; }
  return transitionAt(clamp(tipDistance(s,bounds)/profile.x,0.,1.),profile);
}
fn transitionAt(u: f32,profile: vec2f) -> f32 {
  if (profile.y==0.||u<=0.||u>=1.) { return u; }
  let n = exp2(abs(profile.y));
  if (profile.y>0.) { return pow(max(0.,1.-pow(1.-u,n)),1./n); }
  return 1.-pow(max(0.,1.-pow(u,n)),1./n);
}

fn directLight(uv: vec2f) -> vec3f {
  let size = vec2f(textureDimensions(directMap));
  let cell = uv*size;
  let f = fract(cell);
  let center = floor(cell)+.5;
  let a = (center-(1.-f)*(1.-f))/size;
  let b = (center+f*f)/size;
  return .25*(textureSampleLevel(directMap,linearSampler,a,0).rgb+textureSampleLevel(directMap,linearSampler,b,0).rgb+
  textureSampleLevel(directMap,linearSampler,vec2f(a.x,b.y),0).rgb+textureSampleLevel(directMap,linearSampler,vec2f(b.x,a.y),0).rgb);
}
@fragment fn compose(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let extent = scene.size.xy;
  let texels = scene.size.zw;
  let sunDir = scene.sun.xy;
  let gain = vec3f(scene.light.xy, scene.sun.z);
  let noiseLevel = scene.sun.w;
  let sunColor = scene.color.rgb;
  let gridInfo = vec3i(scene.grid.xyz);
  let count = i32(scene.grid.w);
  let uv = pos.xy/texels;

  let p = uv*extent;
  let pixel = extent/texels;
  let aa = 1.12*pixel.x;
  let f = surface(p);
  var glow: vec3f = vec3f(0.);
  var filament: vec3f = vec3f(0.);
  var h: f32 = f.x;
  var sheen: f32 = 0.;
  // Union of the groove footprints and lower envelope of their floors.
  var cut: f32 = 1e20;
  var depth: f32 = 0.;
  var aperture: f32 = 0.;
  var lipDepth: f32 = 0.;
  var lipEdge: f32 = 0.;
  var lipBevel: f32 = 0.;
  var inward: vec2f = vec2f(0.);
  var slope: vec2f = vec2f(0.);
  var topSlope: vec2f = vec2f(0.);
  var rim: vec2f = vec2f(0.);
  var slopeWeight: f32 = 0.;
  var influence: f32 = 0.;
  var coverage: f32 = 0.;
  var topWeight: f32 = 0.;
  var topHeight: f32 = 0.;
  // One metadata row contains four cells. Negative first entry means overflow.
  var first: vec4i = vec4i(0);
  var second: vec4i = vec4i(0);
  var indexed: bool = gridInfo.x>0;
  if (indexed) {
    let cell = vec2i(uv*texels)/gridInfo.z;
    let index = cell.y*gridInfo.x+cell.x;
    let row = gridInfo.y+index/4;
    let col = 2*(index%4);
    first=vec4i(info(row,col));
    second=vec4i(info(row,col+1));
    indexed=first.x>=0;
  }
  for (var slot=0;slot<(select(count,8,indexed));slot++) {
    var j: i32 = slot;
    if (indexed) {
      if (slot<4) {j=first[slot]-1;} else {j=second[slot-4]-1;}
      if (j<0) { break; }
    }
    let region = info(j,0);
    let tile = info(j,1);
    let support = info(j,2);
    let box = tile.w<0.;
    var q: vec4f;
    var strokeData: vec4f = vec4f(0.);
    var rangeData: vec4f = vec4f(0.);
    var profile: vec2f = vec2f(0.);
    var base: i32 = 0;
    var lo: i32 = 0;
    if (box) {
      let v = p-region.xy;
      let side = abs(v)-region.zw;
      let reach = support.x*.5+max(8.,support.w);
      if (max(side.x,side.y)>reach) { continue; }
      let corner = side+tile.x;
      let outer = max(corner,vec2f(0.));
      let len = length(outer);
      let dist = len+min(max(corner.x,corner.y),0.)-tile.x;
      if (abs(dist)>reach) { continue; }
      let axis = select(select(vec2f(0,1),vec2f(1,0),corner.x>corner.y),outer/max(len,1e-8),len>0.);
      q=vec4f(dist,0.,axis*sign(v));
    } else {
      let local = floor(uv*texels)-region.xy;
      if (any(local<vec2f(0.))||any(local>=region.zw)) { continue; }
      q=textureLoad(curve,vec2i(local+tile.xy),0);
      // Unrasterized blocks have no normal. A real sample, even on the
      // centreline, has a unit normal. Never project an empty block onto a cap.
      if (dot(q.zw,q.zw)<.5) { continue; }
      let cfg = info(j,7);
      profile=cfg.xy;
      base=i32(cfg.z);
      var hi: i32 = i32(abs(cfg.w));
      while (hi-lo>1) {
        let mid = (lo+hi)/2;
        if (q.y<limits(2*(base+mid)).x+f32(mid)) { hi=mid; }
        else { lo=mid; }
      }
      strokeData=limits(2*(base+lo));
      rangeData=select(strokeData,vec4f(0.,tile.z,1.,1.),cfg.w<0.);
      q.y-=f32(lo);
    }
    var sd = q.x;
    let s = q.y;
    var w = support.x*.5;
    if (w<0.) {
      // The four turns precede the stroke records. Interpolate by arc length
      // or resolve the two wall normals at a square join as in borderSample.
      var axis=vec2f(0.,1.);
      var found=false;
      for (var i=0;i<4;i++) {
        let turn=limits(2*base-4+i);
        if (!found) {
          w=.5*turn.w;
          if (s<turn.x) {
            w=.5*turn.z;
            found=true;
          } else if (s<turn.y) {
            w=.5*mix(turn.z,turn.w,transitionAt((s-turn.x)/(turn.y-turn.x),profile));
            found=true;
          }
        }
        let at=select(turn.x,0.,i==3&&s<tile.z*.5);
        let delta=s-at;
        let next=vec2f(-axis.y,axis.x);
        if (turn.x==turn.y&&abs(delta)<=max(turn.z,turn.w)*.5+2.&&
            at>=strokeData.x&&at<=strokeData.y&&
            !(at==strokeData.x&&strokeData.z>0.)&&!(at==strokeData.y&&strokeData.w>0.)) {
          let a=dot(q.zw,axis)*sd+max(0.,delta);
          let b=dot(q.zw,next)*sd+max(0.,-delta);
          let prev=a*turn.w<b*turn.z;
          sd=select(b,a,prev);
          q=vec4f(q.xy,select(next,axis,prev));
          w=.5*select(turn.w,turn.z,prev);
          break;
        }
        axis=next;
      }
      if (w<=0.) { continue; }
    }
    let z = support.y;
    let sharp = support.z;
    let bevelWidth = support.w;
    let L = tile.z;
    let fade = taper(s,rangeData,profile);
    let d = abs(sd)-w;
    let normal = q.zw*(select(1.,-1.,sd<0.));
    // The distance normal points away from the stroke. Groove walls face inward.
    let faceNormal = normal*sign(z);
    let vis = select(1.,1.-smoothstep(.025,.35,f.x-z),count>1&&z>0.);
    let c = clamp(.5-d/aa,0.,1.)*vis*fade;
    let bevel = 1.-smoothstep(0.,max(.85*aa,bevelWidth),abs(d));
    // Combine slopes before flattening the union of support tops. A neighbouring
    // shoulder must never paint over a plateau already covered by another support.
    var along: vec2f = vec2f(0.);
    if (z<0.) {
      let localDepth = -z*fade;
      let floorDepth = localDepth*clamp(.5-d/aa,0.,1.);
      if (floorDepth>depth || (floorDepth==depth && 2.*w>aperture)) {
        depth=floorDepth;
        aperture=2.*w;
      }
      if (localDepth>0. && (d<cut || (d==cut && localDepth>lipDepth))) {
        cut=d;
        inward=faceNormal;
        lipDepth=localDepth;
        lipEdge=sharp;
        lipBevel=bevel;
      }
    } else {
      let gn = surface(p+normal*6.).yz;
      let k = (1.-smoothstep(0.,8.,d))*vis*fade;
      let projected = normal*dot(gn,normal);
      slope+=k*projected;
      slopeWeight+=k;
      influence=max(influence,k);
      if (profile.x>0.&&z>0.) {
        let axis = vec2f(q.w,-q.z);
        along=axis*dot(axis,mix(f.yz,projected,k))*(1.-smoothstep(profile.x,profile.x+8.,tipDistance(s,rangeData)));
      }
    }
    coverage=max(coverage,c);
    if (z>=0.) {
      topWeight+=c;
      topSlope+=c*along;
      topHeight+=c*z*fade;
      sheen+=bevel*sharp*vis*fade*max(0.,dot(faceNormal,sunDir))*min(1.,abs(z)*.5)*.24;
      rim-=faceNormal*min(abs(z)*.23,1.)*bevel*sharp*vis*fade;
    }
    if (box) { continue; }
    // On a cap sd is radial. Project back onto the terminal segment so
    // each filament has its own round end instead of tracing half the cap.
    var lampCoord: vec2f = vec2f(sd,0.);
    let startCap = strokeData.z>.5 && s<=strokeData.x+.0001;
    let endCap = strokeData.w>.5 && s>=strokeData.y-.0001;
    if (startCap||endCap) {
      let axes = limits(2*(base+lo)+1);
      let axis = select(axes.zw,axes.xy,startCap);
      let radial = sd*q.zw;
      lampCoord=vec2f(dot(radial,axis),abs(dot(radial,vec2f(axis.y,-axis.x))));
    }
    // Integrate a normalized parabolic filter across both edges of the
    // filament. Its 1.2 device-pixel radius softens diagonal steps without
    // changing the integrated brightness of even a subpixel strip.
    let radius = 1.2*pixel.x;
    for (var i=0;i<2;i++) {
      let lamp = info(j,3+i*2);
      var rgb: vec4f = info(j,4+i*2);
      if (lamp.w<=0.) { continue; }
      if (tile.w<.5&&(lamp.x*L>strokeData.y||(lamp.x+lamp.y)*L<strokeData.x)) { continue; }
      if (tile.w>1.5) {
        let begin = fract(lamp.x)*L;
        let finish = begin+lamp.y*L;
        if ((begin>strokeData.y||finish<strokeData.x)&&finish-L<strokeData.x) { continue; }
      }
      var u: f32 = s/L-lamp.x;
      var ds: f32 = max(max(0.,-u),u-lamp.y);
      if (tile.w>.5) {u=fract(u);
        ds=min(max(0.,u-lamp.y),1.-u);}
      ds=ds*L+lampCoord.y;
      let lw = min(lamp.z,2.*w);
      if (support.x<0.) { rgb.w+=select(1.,-1.,i==0)*(2.*w-lw+support.x+lamp.z)*.5; }
      let delta = lampCoord.x-rgb.w;
      let dist = length(vec2f(delta,ds));
      let coverageLight = smoothstep(-radius,radius,.5*lw-dist)
      -smoothstep(-radius,radius,-.5*lw-dist);
      var origin: f32 = clamp(s,lamp.x*L,min(L,(lamp.x+lamp.y)*L));
      if (tile.w>1.5) {
        let begin = fract(lamp.x)*L;
        let finish = begin+lamp.y*L;
        origin=select(clamp(s,begin,min(L,finish)),s,s<=finish-L);
      }
      // Tone-map the lit fraction before weighting it by pixel coverage.
      // Otherwise bright filaments saturate even barely touched pixels.
      if (coverageLight>0.) {
        let lit = vec3f(1)-exp(-2.75*rgb.rgb*lamp.w*vis*taper(origin,rangeData,profile));
        filament+=(vec3f(1)-filament)*lit*coverageLight;
      }
    }
  }
  var wall: f32 = 0.;
  var occlusion: f32 = 0.;
  if (cut<1e20) {
    // Shade the exposed lip once, including its bevel. A covered wall cannot reflect sunlight.
    let facing = dot(inward,sunDir);
    wall=facing*clamp(1.-abs(cut)/aa,0.,1.)*min(1.,lipDepth*.6);
    sheen+=lipBevel*lipEdge*max(0.,facing)*min(1.,lipDepth*.5)*.24;
    rim-=inward*min(lipDepth*.23,1.)*lipBevel*lipEdge;
    // Diffuse view factor between equal parallel strips (floor and opening).
    // Use one aperture for the floor, never sum the occlusion of overlapping cuts.
    if (depth>0.) {
      let sky = aperture/(length(vec2f(aperture,depth))+depth);
      let contact = 1.-smoothstep(0.,min(aperture*.5,depth),-cut);
      occlusion=1.-sky*(1.-contact*depth/(aperture+depth));
    }
  }
  var grad: vec2f = mix(f.yz,slope/max(slopeWeight,1e-8),influence);
  grad=mix(grad,topSlope/max(topWeight,1e-8),coverage)+rim;
  h=mix(h,topHeight/max(topWeight,1e-8),coverage);
  if (depth>0.) { h=-depth; }
  let l = (dot(grad,-sunDir)+.8)*inverseSqrt(1.+dot(grad,grad))-.8+wall;
  if (gain.x>0.) {
    glow+=gain.x*directLight(uv);
  }
  if (gain.y>0.) { glow+=textureSampleLevel(bounceMap,linearSampler,uv,0).rgb*gain.y*(1.-occlusion); }
  // Premultiplied transparent overlay. Neutral parts leave the DOM untouched.
  var shadow: f32 = clamp(-min(l,0.)*.65*gain.z,0.,.95);
  shadow+=(1.-shadow)*occlusion*gain.z/(1.+gain.z);
  let light = glow+sunColor*gain.z*(sheen+max(h,0.)*.004+max(l,0.)*.45);
  let peak = max(light.r,max(light.g,light.b));
  let opacity = 1.-exp(-peak*1.36);
  var alpha: f32 = opacity+shadow*(1.-opacity);
  // Anchor grain at the lower left, like gl_FragCoord in the WebGL renderer.
  let grainPosition = vec2f(pos.x, texels.y-pos.y);
  let noise = fract(52.9829189*fract(dot(grainPosition,vec2f(.06711056,.00583715))))-.5;
  var rgb: vec3f = light*(opacity/max(.000001,peak));
  rgb=vec3f(1)-(vec3f(1)-rgb)*(vec3f(1)-filament);
  alpha=1.-(1.-alpha)*(1.-max(filament.r,max(filament.g,filament.b)));
  return vec4f(clamp(rgb+alpha*noise*noiseLevel/255.,vec3f(0),vec3f(alpha)),alpha);
}

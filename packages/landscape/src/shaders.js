const head = '#version 300 es\nprecision highp float;\nprecision highp int;\n'
const fitCorners = `
float radiiFit(vec2 h,vec4 rx,vec4 ry){
  return min(1.,min(min(2.*h.x/max(.001,rx.x+rx.y),2.*h.x/max(.001,rx.w+rx.z)),
                    min(2.*h.y/max(.001,ry.x+ry.w),2.*h.y/max(.001,ry.y+ry.z))));
}
`
export const fieldVertex =
  head +
  `
layout(location=0) in vec4 box;
layout(location=1) in vec4 rx;
layout(location=2) in vec4 ry;
layout(location=3) in vec4 widths;
layout(location=4) in vec4 shape;
layout(location=5) in vec4 profile;
layout(location=6) in vec4 stamp;
uniform vec2 viewport;
uniform bool castersOnly;
out vec2 local;
flat out vec2 halfBox;
flat out vec4 cornerX,cornerY,border,flags,material,meta,faceX,faceY;
${fitCorners}
void main(){
  vec2 corner=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;
  local=corner*(box.zw+profile.y+2.);
  gl_Position=vec4((box.xy+local)/viewport*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  if(castersOnly && stamp.x>=512.)gl_Position=vec4(2.,2.,0.,1.);
  // Corner radii at the inner edge of the bevel, fitted once per instance vertex.
  faceX=max(rx-profile.x,0.);faceY=max(ry-profile.x,0.);
  float fit=radiiFit(box.zw-profile.x,faceX,faceY);
  faceX*=fit;faceY*=fit;
  halfBox=box.zw;cornerX=rx;cornerY=ry;border=widths;flags=shape;material=profile;meta=stamp;
}`
const packing = `
vec2 pack16(float value){float n=floor(clamp(value,0.,1.)*65535.+.5);return vec2(floor(n/256.),mod(n,256.))/255.;}
float unpack16(vec2 value){return dot(value,vec2(65280.,255.))/65535.;}
`
export const fieldFragment =
  head +
  `
in vec2 local;
flat in vec2 halfBox;
flat in vec4 cornerX,cornerY,border,flags,material,meta,faceX,faceY;
uniform float heightScale;
uniform highp sampler2DArray glyphs;
out vec4 field;
${packing}
${fitCorners}
float cornerDistance(vec2 v,vec2 r,float exponent){
  float n=exponent==2.?length(v):exponent==4.?sqrt(length(v*v)):pow(dot(pow(v,vec2(exponent)),vec2(1.)),1./exponent);
  if(n<.00001)return -min(r.x,r.y);
  vec2 unit=v/n;
  vec2 gradient=exponent==2.?unit:exponent==4.?unit*unit*unit:pow(unit,vec2(exponent-1.));
  return (n-1.)/max(.00001,length(gradient/r));
}
float rounded(vec2 p,vec2 h,vec4 rx,vec4 ry,float exponent,bool symmetric){
  vec2 q=abs(p)-h;
  float rect=length(max(q,0.))+min(max(q.x,q.y),0.);
  if(symmetric){
    vec2 r=vec2(rx.x,ry.x);
    if(min(r.x,r.y)<.01)return rect;
    vec2 v=(q+r)/r;
    if(min(v.x,v.y)<0.)return rect;
    return cornerDistance(v,r,exponent);
  }
  for(int i=0;i<4;i++){
    vec2 s=vec2(i==0||i==3?-1.:1.,i<2?-1.:1.);
    vec2 r=vec2(rx[i],ry[i]);
    if(min(r.x,r.y)<.01)continue;
    vec2 v=(s*p-h+r)/r;
    if(min(v.x,v.y)<0.)continue;
    return cornerDistance(v,r,exponent);
  }
  return rect;
}
// (1-x²)(1-y²) gives a smooth rectangular face. In a rounded corner replace
// the two independent edge factors (1-u)(1-v) with the superellipse 1-u-v.
// The ratio joins the straight sections at 1 with zero first derivative.
float cornerWeight(vec2 sideDistance,vec2 radius,float exponent){
  if(any(lessThanEqual(radius,sideDistance)))return 1.;
  vec2 q=1.-sideDistance/radius;
  vec2 u=q*q;
  if(exponent==4.)u*=u;
  else if(exponent!=2.)u=pow(q,vec2(exponent));
  return max(0.,1.-u.x-u.y)/max(1e-12,(1.-u.x)*(1.-u.y));
}
float boxFace(vec2 p,vec2 halfFace,float exponent,bool symmetric){
  if(any(greaterThanEqual(abs(p),halfFace)))return 0.;
  vec2 q=p/halfFace,axis=1.-q*q;
  float dome=axis.x*axis.y;
  if(symmetric)return dome*cornerWeight(halfFace-abs(p),vec2(faceX.x,faceY.x),exponent);
  for(int i=0;i<4;i++){
    vec2 side=vec2(i==0||i==3?-1.:1.,i<2?-1.:1.);
    dome*=cornerWeight(halfFace-side*p,vec2(faceX[i],faceY[i]),exponent);
  }
  return dome;
}
void main(){
  float d,outline,inner=-1e10;
  bool ring=flags.y>.5, glyph=meta.y>=0.;
  float thickness=dot(border,vec4(.25));
  float openingRadius=min(halfBox.x,halfBox.y);
  if(glyph){
    float scale=min(halfBox.x,halfBox.y);
    vec2 uv=local/scale, uv0=clamp(uv,-1.,1.);
    float n=float(textureSize(glyphs,0).x);
    vec2 sampleUv=((uv0*.5+.5)*(n-1.)+.5)/n;
    float beyond=length(uv-uv0);
    d=(texture(glyphs,vec3(sampleUv,meta.y)).r+beyond)*scale;
    outline=d;
    if(flags.z<.5 && meta.z!=meta.y)
      outline=(texture(glyphs,vec3(sampleUv,meta.z)).r+beyond)*scale;
    // The exact field fixes the contact and its lights. Only the free fabric
    // uses the broad, smoothly varying field baked from the entire outline.
    if(outline>0. && material.y>0.){
      vec2 wide=clamp(uv,-4.,4.);
      vec2 coord=wide/(1.+.75*abs(wide));
      vec2 drapeUv=((coord*.5+.5)*(n-1.)+.5)/n;
      float drape=texture(glyphs,vec3(drapeUv,meta.w)).r+length(uv-wide);
      outline=mix(outline, max(0.,drape)*scale, smoothstep(0.,.09,outline/scale));
    }
    inner=-d-thickness;
  }else{
    d=rounded(local,halfBox,cornerX,cornerY,flags.w,meta.z>.5);
    outline=d;
    vec2 h=halfBox-.5*vec2(border.y+border.w,border.x+border.z);
    if(ring&&min(h.x,h.y)>0.){
      openingRadius=min(h.x,h.y);
      vec2 center=.5*vec2(border.w-border.y,border.x-border.z);
      vec4 ix=max(vec4(0.),cornerX-border.wyyw),iy=max(vec4(0.),cornerY-border.xxzz);
      float fit=radiiFit(h,ix,iy);
      inner=-rounded(local-center,h,ix*fit,iy*fit,flags.w,meta.z>.5 && meta.w>.5);
    }
  }
  if(ring&&thickness<=.0001)discard;
  float edge=ring?max(d,inner):d;
  // Keep the membrane continuous across enclosed openings.
  bool bridged=flags.z<.5&&(glyph||(ring&&all(greaterThan(border,vec4(.0001)))));
  float freeEdge=bridged || (glyph && d>0.) ? outline : edge;
  float bevel=material.x,reach=material.y, e=flags.x, mag=abs(e);
  float aa=max(.25,.5*fwidth(edge));
  if(freeEdge>max(reach,aa) || mag==0.)discard;
  float lift=mag-bevel+clamp(-edge,0.,bevel);
  if(reach>0.){
    if(bridged && ring && e>0. && outline<=0. && edge>0.){
      // Start at the foot of the inner bevel and ease toward a level center.
      float inset=min(edge,openingRadius);
      float run=inset*(1.-.5*inset/openingRadius);
      lift*=reach/(reach+run);
    }else{
      float remaining=1.-clamp(freeEdge/reach,0.,1.);
      lift*=remaining*remaining;
    }
  }
  else lift*=1.-smoothstep(-aa,aa,edge);
  if(material.z!=0.){
    float face;
    if(!ring&&!glyph){
      face=boxFace(local,halfBox-bevel,flags.w,meta.z>.5);
    }else{
      float crossSize=ring?min(min(halfBox.x,halfBox.y),thickness*.5):min(halfBox.x,halfBox.y)*.17;
      float t=clamp((-edge-bevel)/max(.5,crossSize-bevel),0.,1.);
      face=t*(2.-t);
    }
    lift+=e*material.z*material.w*face;
  }
  float normalized=max(0.,lift)/heightScale;
  if(normalized<=0.)discard;
  gl_FragDepth=clamp(normalized,0.,1.);
  // Alpha retains the support class (> .75 for suspended) and the winning receiver flag.
  float support=flags.z>.5?.5:1.;
  float noReceive=mod(floor(meta.x/256.),2.);
  field=vec4(pack16(normalized),mod(meta.x,256.)/255.,support-.125*noReceive);
}`
export const fullVertex =
  head +
  `
void main(){
  vec2 uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`
const common = `
uniform highp sampler2D upField,downField;
uniform vec2 heightScales,viewport;
${packing}
float height(vec2 uv){return unpack16(texture(upField,uv).rg)*heightScales.x-unpack16(texture(downField,uv).rg)*heightScales.y;}
`
export const composeFragment =
  head +
  common +
  `
uniform bool soften;
uniform float radius;
out vec4 result;
vec2 values(vec4 a,vec4 b){return vec2(unpack16(a.rg),unpack16(b.rg))*heightScales;}
void main(){
  vec2 uv=gl_FragCoord.xy/vec2(textureSize(upField,0));
  vec4 a=texture(upField,uv),b=texture(downField,uv);
  vec2 v=values(a,b),sum=4.*v,change=vec2(0.),lo=v,hi=v;
  if(soften && (a.a>.75||b.a>.75)){
    for(int i=0;i<8;i++){
      float k=float(i)*.78539816;
      vec2 off=vec2(cos(k),sin(k))*radius/viewport;
      vec4 aa=texture(upField,uv+off),bb=texture(downField,uv+off);
      vec2 sampleHeight=values(aa,bb);
      sum+=sampleHeight;lo=min(lo,sampleHeight);hi=max(hi,sampleHeight);
      if(aa.a>.75 && a.a>.75 && aa.b!=a.b)change.x=1.;
      if(bb.a>.75 && b.a>.75 && bb.b!=b.b)change.y=1.;
    }
    // Same-side contacts share the stretched corner. Opposing slopes only
    // soften where both faces vary, preserving a cut in a flat raised shelf.
    if(a.a>.75 && b.a>.75 && min(hi.x-lo.x,hi.y-lo.y)>.4)change=vec2(1.);
    v+=change*max(vec2(0.),sum/12.-v);
  }
  result=vec4(pack16(v.x/heightScales.x),pack16(v.y/heightScales.y));
}`
// Interpolate decoded heights. Filtering the two bytes of a packed height on
// fixed-point hardware independently produces ripples at every byte carry.
const fieldSampling = `
vec2 layersFrom(highp sampler2D field,vec2 uv){
  ivec2 last=textureSize(field,0)-1;
  vec2 texel=clamp(uv*vec2(last+1)-.5,vec2(0.),vec2(last));
  ivec2 i=ivec2(floor(texel)),j=min(i+1,last);
  vec2 f=fract(texel);
  vec4 a=texelFetch(field,i,0),b=texelFetch(field,ivec2(j.x,i.y),0);
  vec4 c=texelFetch(field,ivec2(i.x,j.y),0),d=texelFetch(field,j,0);
  vec4 blend=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  return vec2(unpack16(blend.rg),unpack16(blend.ba))*heightScales;
}
vec2 layersAt(vec2 uv){return layersFrom(surface,uv);}
`
// Treat input colors as sRGB. Light accumulation happens before display encoding.
const photometry = `
vec3 exposure(vec3 radiance){return 1.-exp(-max(radiance,vec3(0.)));}
`

export const receiverFragment =
  head +
  packing +
  `
uniform highp sampler2D surface;
uniform vec2 viewport,heightScales;
uniform vec4 bounds;
out vec4 receiver;
float zAt(ivec2 i){
  vec4 f=texelFetch(surface,clamp(i,ivec2(0),textureSize(surface,0)-1),0);
  return unpack16(f.rg)*heightScales.x-unpack16(f.ba)*heightScales.y;
}
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy),size=textureSize(surface,0);
  vec2 uv=gl_FragCoord.xy/vec2(size),p=vec2(uv.x,1.-uv.y)*viewport;
  float z=0.;vec3 n=vec3(0.,0.,1.);
  if(all(greaterThanEqual(p,bounds.xy))&&all(lessThanEqual(p,bounds.zw))){
    // Scharr derivatives use exact height texels at the same physical scale in both themes and on high-DPI screens.
    ivec2 stride=max(ivec2(1),ivec2(round(vec2(size)/viewport)));
    ivec2 x=ivec2(stride.x,0),y=ivec2(0,stride.y);
    float tl=zAt(i-x+y),tr=zAt(i+x+y),bl=zAt(i-x-y),br=zAt(i+x-y);
    vec2 change=vec2(3.*(tl+bl-tr-br)+10.*(zAt(i-x)-zAt(i+x)),
                     3.*(tl+tr-bl-br)+10.*(zAt(i+y)-zAt(i-y)));
    n=normalize(vec3(change*vec2(size)/(32.*vec2(stride)*viewport),1.));
    z=zAt(i);
  }
  float depth=(z+heightScales.y)/(heightScales.x+heightScales.y);
  #ifdef FLOAT_RECEIVERS
    receiver=vec4(n,depth);
  #else
    vec2 oct=n.xy/(abs(n.x)+abs(n.y)+n.z);
    receiver=vec4((round(oct*127.)+128.)/255.,pack16(depth));
  #endif
}`

// A conservative terrain maximum per 8x8 texels allows long shadow rays to
// cross empty tiles without skipping fine ridges. Include the interpolation apron.
export const tileFragment =
  head +
  packing +
  `
uniform highp sampler2D surface;
uniform vec2 heightScales,viewport;
uniform vec4 bounds;
out vec4 peak;
void main(){
  ivec2 origin=ivec2(gl_FragCoord.xy)*8, last=textureSize(surface,0)-1;
  vec2 units=viewport/vec2(last+1),topLeft=vec2(float(origin.x),float(last.y-origin.y-8))*units;
  float highest=-1e30;
  peak=vec4(0.);
  if(any(lessThan(topLeft+11.*units,bounds.xy))||any(greaterThan(topLeft-2.*units,bounds.zw)))return;
  for(int y=-1;y<=8;y++)for(int x=-1;x<=8;x++){
    vec4 f=texelFetch(surface,clamp(origin+ivec2(x,y),ivec2(0),last),0);
    float z=unpack16(f.rg)*heightScales.x-unpack16(f.ba)*heightScales.y;
    if(z>highest){highest=z;peak=f;}
  }
}`

const lighting = `
uniform highp sampler2D surface,receivers,peaks,shadowField;
uniform bool separateCasters;
uniform vec2 heightScales,viewport;
uniform vec3 albedo;
${packing}
${photometry}
${fieldSampling}
float level(vec4 f){return unpack16(f.rg)*heightScales.x-unpack16(f.ba)*heightScales.y;}
vec2 uvAt(vec2 p){return vec2(p.x/viewport.x,1.-p.y/viewport.y);}
void unpackReceiver(vec4 r,out float z,out vec3 n){
  #ifdef FLOAT_RECEIVERS
    n=r.rgb;z=r.a*(heightScales.x+heightScales.y)-heightScales.y;
  #else
    vec2 a=(r.rg*255.-128.)/127.;
  n=normalize(vec3(a,max(0.,1.-abs(a.x)-abs(a.y))));
  z=unpack16(r.ba)*(heightScales.x+heightScales.y)-heightScales.y;
  #endif
}
void readReceiver(vec2 p,out float z,out vec3 n){
  unpackReceiver(texture(receivers,uvAt(p)),z,n);
}
float terrainAt(vec2 uv){
  if(separateCasters){
    vec2 caster=layersFrom(shadowField,uv);
    float blocker=caster.x-caster.y;
    // Removing a noncasting cut must not put a phantom roof across its open mouth.
    if(caster.y<heightScales.y){
      vec2 actual=layersAt(uv);
      if(blocker>actual.x-actual.y+.015)return -heightScales.y;
    }
    return blocker;
  }
  #ifdef FLOAT_RECEIVERS
    return texture(receivers,uv).a*(heightScales.x+heightScales.y)-heightScales.y;
  #else
    vec2 layers=layersAt(uv);return layers.x-layers.y;
  #endif
}

// Maximum elevation angle from the receiver along this ray. Delta and travel
// are in CSS px, and the tile traversal itself uses physical texels.
float horizon(vec2 p,float z,vec2 dir,float reach,float low,float high){
  if(reach<=.65 || (low>=0. && z>=heightScales.x-.015))return low;
  vec2 size=vec2(textureSize(surface,0)),start=uvAt(p)*size;
  vec2 velocity=dir*size/viewport*vec2(1.,-1.);
  vec2 inverse=1./max(abs(velocity),vec2(.000001));
  ivec2 stepCell=ivec2(sign(velocity)),last=textureSize(peaks,0)-1;
  ivec2 cell=ivec2(floor(start/8.));
  vec2 face=(vec2(cell)+step(vec2(0.),velocity))*8.;
  vec2 crossing=abs(face-start)*inverse;
  if(stepCell.x==0)crossing.x=1e20;
  if(stepCell.y==0)crossing.y=1e20;
  vec2 stride=8.*inverse;
  float sampleStep=.85*min(inverse.x,inverse.y);
  float begin=.65, slope=low, biasedZ=z+.32;
  int visits=int(min(reach*(abs(velocity.x)+abs(velocity.y))/8.+4.,float(last.x+last.y+4)));
  for(int i=0;i<visits;i++){
    if(begin>=reach||any(lessThan(cell,ivec2(0)))||any(greaterThan(cell,last)))break;
    float end=min(reach,min(crossing.x,crossing.y));
    if(end>begin){
      float ceiling=level(texelFetch(peaks,cell,0));
      if(ceiling>biasedZ+min(slope*begin,slope*end)){
        int steps=max(1,int(ceil((end-begin)/sampleStep)));
        for(int j=0;j<steps;j++){
          float t=mix(begin,end,(float(j)+.5)/float(steps));
          float terrain=terrainAt((start+t*velocity)/size);
          slope=max(slope,(terrain-biasedZ)/t);
          if(slope>=high)return high;
        }
      }
    }
    if(end>=reach)break;
    if(crossing.x<crossing.y){begin=max(begin,crossing.x);crossing.x+=stride.x;cell.x+=stepCell.x;}
    else{begin=max(begin,crossing.y);crossing.y+=stride.y;cell.y+=stepCell.y;}
  }
  return slope;
}
float visible(float slope,float obstruction,float spread){
  return smoothstep(-spread,spread,slope-obstruction);
}
vec3 reflected(vec3 n,vec3 lightDir){
  return albedo*max(dot(n,lightDir),0.);
}
`

export const materialFragment =
  head +
  lighting +
  `
uniform vec2 keyLight;
uniform highp sampler2D upOwners,downOwners;
uniform bool maskedReceivers;
uniform vec4 bounds;
uniform float keyPower;
out vec4 color;
void main(){
  float receives=1.;
  if(maskedReceivers){
    ivec2 px=ivec2(gl_FragCoord.xy);
    float owner=texelFetch(downOwners,px,0).a;
    if(owner==0.)owner=texelFetch(upOwners,px,0).a;
    if(min(abs(owner-.375),abs(owner-.875))<.03)receives=0.;
  }
  if(keyPower<=0.){color=vec4(0.,0.,0.,receives);return;}
  vec2 uv=gl_FragCoord.xy/vec2(textureSize(surface,0)),p=vec2(uv.x,1.-uv.y)*viewport;
  // Three elevations on one studio light. All see the same terrain horizon
  // along its azimuth. A fully obscured source contributes zero at every angle.
  const vec3 slopes=vec3(.32,.54,.79),spreads=vec3(.12,.12,.14);
  float low=slopes.x-spreads.x;
  vec3 n=vec3(0.,0.,1.);vec3 visibility=vec3(1.);
  float extent=heightScales.x/low+2.;
  if(receives>0. && all(greaterThanEqual(p,bounds.xy-extent))&&all(lessThanEqual(p,bounds.zw+extent))){
    float z;readReceiver(p,z,n);
    float headroom=max(0.,heightScales.x-z);
    float reach=min(length(viewport),headroom/low);
    float blocking=horizon(p,z,keyLight,reach,low,slopes.z+spreads.z);
    visibility=smoothstep(-spreads,spreads,slopes-blocking);
  }
  vec3 direct=.30*reflected(n,normalize(vec3(keyLight,slopes.x)))*visibility.x
             +.40*reflected(n,normalize(vec3(keyLight,slopes.y)))*visibility.y
             +.30*reflected(n,normalize(vec3(keyLight,slopes.z)))*visibility.z;
  color=vec4(exposure(keyPower*3.38*direct),receives);
}`

// Both optical passes use the same path and mount. A covered same-side emitter
// disappears, while an opposite-sign contact displaces its physical mount.
const emitter = `
uniform highp sampler2D owners;
uniform float elevation,ownerId,power,filamentRadius;
vec2 mount(vec2 q){
  vec2 uv=uvAt(q),layers=layersAt(uv);
  if(elevation==0.)return vec2(layers.x-layers.y,1.);
  // This lip is defined at the contact height. Sampling the rasterized wall as
  // its seat would lift a recessed LED above the cloth at subpixel groove widths.
  bool raised=elevation>0.;
  float seat=elevation+(raised?-layers.y:layers.x);
  float excess=(raised?layers.x:layers.y)-abs(elevation);
  vec4 owner=texture(owners,uv);
  bool own=owner.a>0. && abs(owner.b*255.-ownerId)<.5;
  return vec2(seat,own?1.:1.-smoothstep(.65,2.4,excess));
}
`

const lampInputs = `
layout(location=0) in vec4 segment;
uniform vec2 viewport;
uniform float reach;
flat out vec4 ends;
out vec2 position;
void footprint(vec2 bend){
  vec2 uv=vec2(gl_VertexID%2,gl_VertexID/2);
  vec2 lo=min(segment.xy,segment.zw)+min(bend,vec2(0.))-reach;
  vec2 hi=max(segment.xy,segment.zw)+max(bend,vec2(0.))+reach;
  position=mix(lo,hi,uv);
  gl_Position=vec4(position/viewport*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  ends=segment;
}`
const curvedSection = `
vec2 onArc(vec4 ab,vec2 bend,float t){
  return mix(ab.xy,ab.zw,t)+4.*t*(1.-t)*bend;
}
`
export const filamentVertex = head + lampInputs + `void main(){footprint(vec2(0.));}`
export const lampVertex =
  head +
  lampInputs +
  packing +
  curvedSection +
  `
layout(location=1) in vec2 bend;
layout(location=2) in float energy;
layout(location=3) in float halfIndex;flat out float basis;
uniform highp sampler2D surface;
uniform vec2 heightScales;
${fieldSampling}
vec2 uvAt(vec2 p){return vec2(p.x/viewport.x,1.-p.y/viewport.y);}
${emitter}
uniform bool regular;
uniform int pitch;
flat out vec4 mounting;flat out vec2 curve;flat out float weight;
void main(){
  ends=segment;curve=bend;weight=energy;basis=halfIndex;
  if(regular){
    footprint(bend);
    vec2 side=(vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.)*vec2(1.,-1.);
    gl_Position.xy+=side*4.*float(pitch)/vec2(textureSize(surface,0));
  }
  else gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.,0.,1.);
  vec2 first=mount(segment.xy),last=mount(segment.zw);
  float exposed=max(first.y,last.y);
  bool linearSeat=first.y>=.999 && last.y>=.999;
  vec2 edge=segment.zw-segment.xy;
  int steps=int(ceil(length(edge*vec2(textureSize(surface,0))/viewport)/.8));
  for(int j=1;j<steps;j++){
    float u=float(j)/float(steps);
    vec2 sampleSeat=mount(onArc(segment,bend,u));
    exposed=max(exposed,sampleSeat.y);
    linearSeat=linearSeat && sampleSeat.y>=.999 && abs(sampleSeat.x-mix(first.x,last.x,u))<.09;
    if(!linearSeat && exposed>.999)break;
  }
  mounting=vec4(first.x,last.x,linearSeat||steps==0?1.:0.,steps==0?first.y:1.);
  if(exposed<.0001)gl_Position=vec4(2.,2.,0.,1.);
}`

// Ten-bit targets accumulate optical depth through screen blending. A scale of
// 32 leaves headroom for the near field of a bright emitter before quantization.
const transferEncoding = `
float encodeEnergy(float e){
  #ifdef FLOAT_RECEIVERS
    return e;
  #else
    return 1.-exp(-e/32.);
  #endif
}
vec4 decodeEnergy(vec4 e){
  #ifdef FLOAT_RECEIVERS
    return e;
  #else
    return -32.*log(max(vec4(.00001),1.-e));
  #endif
}`
export const lampFragment =
  head + transferEncoding +
  lighting +
  emitter +
  curvedSection +
  `
flat in float basis;flat in vec4 ends,mounting;flat in vec2 curve;flat in float weight;
uniform highp usampler2D samplePixels;
uniform ivec2 tileOrigin;
uniform bool regular;
uniform int pitch;
vec2 position;
uniform float reach,arcLength,terrainMax;
uniform bool sharedLip;
out vec4 color;

vec2 localSeat(float t){
  return mounting.z>.5?vec2(mix(mounting.x,mounting.y,t),mounting.w):mount(onArc(ends,curve,t));
}
// The finite emitter radiates towards every surface it can see, including its
// own support. Surface orientation and the intervening relief determine reception.
float incident(float t,float z,vec3 n,float radius,float soft){
  vec2 delta=onArc(ends,curve,t)-position,seat=localSeat(t);
  float rise=seat.x+radius-z;
  vec3 ray=vec3(delta,rise);
  float d2=dot(ray,ray),cosine=dot(n,ray)*inversesqrt(max(d2,.00001));
  if(cosine<=0.||seat.y<=0.)return 0.;
  float horizontal=length(delta);
  // An extended rim favours the open side of its channel. Nearby faces see
  // the top of the hot core as well. A point has no oriented emitting plane.
  vec2 tangent=ends.zw-ends.xy+4.*(1.-2.*t)*curve;
  vec2 outward=vec2(tangent.y,-tangent.x)/max(.00001,length(tangent));
  float invLength=inversesqrt(max(d2,.00001));
  float above=max(rise,0.)*invLength,side=sign(elevation)*dot(delta,outward)*invLength;
  float aperture=smoothstep(-.30,.26,above-side);
  if(sharedLip)aperture=.5*(aperture+smoothstep(-.30,.26,above+side));
  float directed=smoothstep(0.,6.*radius,arcLength)*smoothstep(0.,3.,abs(elevation));
  float emission=mix(1.,aperture,directed);
  float light=cosine*seat.y*emission*(1.-smoothstep(.73*reach,reach,horizontal))/(d2+soft*soft);
  // Fade sub-quantization contributions before walking the shadow ray.
  float contribution=light*power*6900.*weight*max(albedo.r,max(albedo.g,albedo.b));
  if(contribution<.00008)return 0.;
  light*=smoothstep(.00008,.00024,contribution);
  if(horizontal>1.3 && light>0. && min(z,seat.x)<terrainMax-.015){
    float slope=rise/horizontal,spread=radius/horizontal;
    vec2 dir=delta/horizontal;
    float low=slope-spread,high=slope+spread,reach=horizontal-.55;
    // A ray leaving a narrow recess often hits its own lip first. An actual
    // terrain sample above the top of the finite core proves full occlusion.
    if(elevation<0. && horizontal>6.){
      float nearLip=horizontal-2.5;
      if(terrainAt(uvAt(position+dir*nearLip))>=z+.32+high*nearLip)return 0.;
    }
    float mid=.5*horizontal,top=z+.32+high*mid;
    if(horizontal>16. && top<terrainMax && terrainAt(uvAt(position+dir*mid))>=top)return 0.;
    if(low>0.)reach=min(reach,max(0.,(terrainMax-z-.32)/low));
    float obstruction=horizon(position,z,dir,reach,low,high);
    light*=visible(slope,obstruction,spread);
  }
  return light;
}
void main(){
  ivec2 size=textureSize(surface,0),px;
  if(regular)px=min(ivec2(gl_FragCoord.xy)*pitch,size-1);
  else{
    uvec2 pixel=texelFetch(samplePixels,ivec2(gl_FragCoord.xy)-tileOrigin,0).rg;
    if(pixel.x==0u)discard;
    px=ivec2(pixel)-1;
  }
  vec2 uv=(vec2(px)+.5)/vec2(size);
  position=vec2(uv.x,1.-uv.y)*viewport;
  vec2 edge=ends.zw-ends.xy;
  float span=length(edge),along=dot(position-ends.xy,edge)/max(span,.00001);
  float t=clamp(along/max(span,.00001),0.,1.);
  vec2 closest=onArc(ends,curve,t)-position;
  float planar=length(closest);
  if(planar>reach+length(curve))discard;
  float z;vec3 n;unpackReceiver(texelFetch(receivers,px,0),z,n);
  float radius=filamentRadius,soft=15.+2.*radius;
  if(mounting.z>.5){
    vec3 a=vec3(ends.xy-position,mounting.x+radius-z);
    vec3 b=vec3(ends.zw-position,mounting.y+radius-z);
    float upper=max(dot(n,a),dot(n,b))+max(0.,dot(n.xy,curve));
    if(upper<-.10)discard;
  }
  float rise=localSeat(t).x+radius-z;
  vec2 perp=position-ends.xy-edge*(along/max(span,.00001));
  float width=sqrt(dot(perp,perp)+rise*rise+16.);
  float value;
  if(span<.001 || (mounting.z>.5 && span<.46*sqrt(planar*planar+rise*rise))){
    value=incident(.5,z,n,radius,soft);
  }else{
    // Integrate over the full section. Angular quadrature concentrates samples
    // around the nearest visible part of the continuous source at grazing angles.
    float start=atan(-along,width),stop=atan(span-along,width);
    float mid=.5*(start+stop),halfAngle=.5*(stop-start);
    value=0.;
    const vec3 nodes=vec3(-.77459667,0.,.77459667),weights=vec3(5./9.,8./9.,5./9.);
    for(int j=0;j<3;j++){
      float slope=tan(mid+halfAngle*nodes[j]);
      float u=clamp((along+width*slope)/span,0.,1.);
      value+=weights[j]*(1.+slope*slope)*incident(u,z,n,radius,soft);
    }
    value*=width*halfAngle/span;
  }
  float energy=power*6900.*weight*value;
  float signal=encodeEnergy(energy);
  color=signal*(basis==0.?vec4(1.):vec4(float(basis==1.),float(basis==2.),0.,0.));
}`

export const filamentFragment =
  head +
  `
uniform highp sampler2D surface;
uniform vec2 viewport,heightScales;
${packing}
${fieldSampling}
vec2 uvAt(vec2 p){return vec2(p.x/viewport.x,1.-p.y/viewport.y);}
${emitter}
flat in vec4 ends;in vec2 position;
out vec4 mask;
void main(){
  vec2 v=ends.zw-ends.xy;
  vec2 q=mix(ends.xy,ends.zw,clamp(dot(position-ends.xy,v)/max(dot(v,v),.00001),0.,1.));
  float radius=filamentRadius,d=length(position-q);
  float aa=.65*max(viewport.x/float(textureSize(surface,0).x),viewport.y/float(textureSize(surface,0).y));
  if(d>=radius+aa)discard;
  vec2 seat=mount(q);
  vec2 layers=layersAt(uvAt(position));
  float z=layers.x-layers.y;
  float coverage=(smoothstep(-aa,aa,radius-d)-smoothstep(-aa,aa,-radius-d))*seat.y;
  coverage*=1.-smoothstep(radius,radius+.8,z-seat.x);
  mask=vec4(coverage);
}`

// Each instance gathers one stationary, shadowed piece of the contour.
export const gatherVertex =
  head +
  `
layout(location=0) in vec2 tile;layout(location=1) in vec3 coefficients;
flat out ivec2 origin;flat out vec3 scale;
void main(){
  origin=ivec2(tile);scale=coefficients;
  gl_Position=vec4(vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.,0.,1.);
}`
export const gatherFragment =
  head + transferEncoding +
  `
uniform highp sampler2D atlas;
flat in ivec2 origin;flat in vec3 scale;out vec4 value;
void main(){
  vec2 e=decodeEnergy(texelFetch(atlas,origin+ivec2(gl_FragCoord.xy),0)).rg;
  float limit=2.*min(e.r,e.g);
  float radiance=max(0.,dot(e,scale.xy)+clamp(e.g-e.r,-limit,limit)*scale.z);
  value=vec4(encodeEnergy(radiance));
}`

const displayColor = `
uniform vec3 flatBackground;
uniform bool overlayMode;
vec3 srgb(vec3 c){
  return mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
 }
vec4 displayPixel(vec3 rgb){
  if(!overlayMode)return vec4(rgb,1.);
  vec3 d=rgb-flatBackground;
  if(max(max(abs(d.r),abs(d.g)),abs(d.b)) < .004)return vec4(0.);
  vec3 f=max(d/max(1.-flatBackground,vec3(.001)),-d/max(flatBackground,vec3(.001)));
  float a=clamp(max(f.r,max(f.g,f.b)),0.,1.);
  return vec4(clamp(d+a*flatBackground,vec3(0.),vec3(a)),a);
}`
// Average the exact source-texel area of one displayed pixel in linear light.
const spatialResolve = `
vec3 resolvePixel(ivec2 px,ivec2 size){
  bool aligned=all(equal(fract(displayOrigin),vec2(0.)));
  if(aligned && all(equal(sampleScale,vec2(1.))))return radianceAt(px+ivec2(displayOrigin));
  if(aligned && all(equal(sampleScale,vec2(2.)))){
    ivec2 p=2*px+ivec2(displayOrigin);
    return .25*(radianceAt(p)+radianceAt(p+ivec2(1,0))+radianceAt(p+ivec2(0,1))+radianceAt(p+1));
  }
  vec2 edge=vec2(px)*sampleScale+displayOrigin;
  vec2 lo=max(edge,vec2(0.)),hi=min(edge+sampleScale,vec2(size));
  ivec2 begin=ivec2(lo),end=ivec2(ceil(hi));
  vec3 sum=vec3(0.);
  for(int y=begin.y;y<end.y;y++)for(int x=begin.x;x<end.x;x++){
    ivec2 p=ivec2(x,y);
    vec2 overlap=min(hi,vec2(p+1))-max(lo,vec2(p));
    sum+=radianceAt(p)*(overlap.x*overlap.y);
  }
  return sum/max(.000001,(hi.x-lo.x)*(hi.y-lo.y));
}
`
export const lightComposite =
  head + transferEncoding +
  displayColor +
  `
uniform highp sampler2D baseLight,transfer,filaments;
uniform highp usampler2D stencil;
uniform int packShift;
uniform bool maskedReceivers;
uniform vec2 sampleScale;
uniform vec2 displayOrigin;
#ifndef FLOAT_RECEIVERS
uniform highp sampler2D spare;
#endif
uniform vec3 tint0,tint1,tint2,tint3,hot0,hot1,hot2,hot3,albedo;
uniform highp sampler2D receivers;
uniform vec2 heightScales;
uniform vec4 ceiling,grooveBounds;
out vec4 color;
vec4 sampleEnergy(uint index){
  ivec2 cell=ivec2(index & uint(textureSize(transfer,0).x-1),index>>uint(packShift));
  vec4 e=texelFetch(transfer,cell,0);
  #ifndef FLOAT_RECEIVERS
    e.a=texelFetch(spare,cell,0).r;
  #endif
  return decodeEnergy(e);
}
vec3 radianceWith(ivec2 px,vec3 base,vec4 core){
  uvec4 map=texelFetch(stencil,px,0);
  vec4 w=vec4(map>>20u)/4095.;
  uvec4 idx=map & 0x000fffffu;
  vec4 e=sampleEnergy(idx.x)*w.x+sampleEnergy(idx.y)*w.y+
         sampleEnergy(idx.z)*w.z+sampleEnergy(idx.w)*w.w;
  // A flat receiver above the entire emitter sees no direct light. Preserve
  // that hard horizon even when an adjacent coarse sample lies on a bevel.
  vec4 receiver=texelFetch(receivers,px,0);
  #ifdef FLOAT_RECEIVERS
    bool flatFace=all(lessThan(abs(receiver.rg),vec2(.0001)));
    float z=receiver.a*(heightScales.x+heightScales.y)-heightScales.y;
  #else
    bool flatFace=all(lessThan(abs(receiver.rg*255.-128.),vec2(.5)));
    float z=dot(receiver.ba,vec2(65280.,255.))/65535.*(heightScales.x+heightScales.y)-heightScales.y;
  #endif
  if(flatFace)e*=step(vec4(z-.02),ceiling);
  if(maskedReceivers)e*=texelFetch(baseLight,px,0).a;
  vec3 transmitted=exp(-albedo*(tint0*e.x+tint1*e.y+tint2*e.z+tint3*e.w));
  transmitted*=(1.-core.x*hot0)*(1.-core.y*hot1)*(1.-core.z*hot2)*(1.-core.w*hot3);
  #ifdef LIGHTS_ONLY
    return 1.-transmitted;
  #else
    return 1.-(1.-base)*transmitted;
  #endif
}
vec3 radianceAt(ivec2 px){
  return radianceWith(px,texelFetch(baseLight,px,0).rgb,texelFetch(filaments,px,0));
}
${spatialResolve}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy);
  #ifdef LIGHTS_ONLY
    color=vec4(radianceAt(px),1.);
  #else
    vec2 center=(vec2(px)+.5)*sampleScale+displayOrigin;
    // Away from narrow cuts the diffuse transfer varies slowly. Filter the
    // static shading and filament coverage, then reconstruct irradiance once.
    if(any(greaterThan(sampleScale,vec2(1.))) &&
       (any(lessThan(center,grooveBounds.xy)) || any(greaterThan(center,grooveBounds.zw)))){
      vec2 uv=center/vec2(textureSize(stencil,0));
      vec3 base=texture(baseLight,uv).rgb;
      vec4 core=texture(filaments,uv);
      color=displayPixel(srgb(radianceWith(ivec2(center),base,core)));
    }else{
      color=displayPixel(srgb(resolvePixel(px,textureSize(stencil,0))));
    }
  #endif
}`

export const displayFragment =
  head +
  displayColor +
  `
uniform highp sampler2D lightMap;
uniform vec2 sampleScale;
uniform vec2 displayOrigin;
out vec4 color;
vec3 radianceAt(ivec2 p){return texelFetch(lightMap,p,0).rgb;}
${spatialResolve}
void main(){
  color=displayPixel(srgb(resolvePixel(ivec2(gl_FragCoord.xy),textureSize(lightMap,0))));
}`

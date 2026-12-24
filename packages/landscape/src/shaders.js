export const vs = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}`
/** Draw the straight edges and corner squares instead of shading the entire viewport. */
export const boxVS = `#version 300 es
precision highp float;
uniform highp sampler2D meta;
uniform vec2 extent,texels;
uniform bool bands;
uniform highp int count;
void main(){
 vec2 uv=vec2(gl_VertexID&1,gl_VertexID>>1);
 if(!bands){gl_Position=vec4(uv*4.-1.,0.,1.);return;}
 int extra=gl_InstanceID-8*count;
 if(extra>=0){
  vec4 halo=texelFetch(meta,ivec2(extra%8,count+extra/8),0);
  vec2 p=mix(halo.xy,halo.zw,uv);
  gl_Position=vec4((p/extent*2.-1.)*vec2(1.,-1.),0.,1.);
  return;
 }
 int index=gl_InstanceID/8,part=gl_InstanceID%8;
 vec4 rect=texelFetch(meta,ivec2(0,index),0);
 float radius=texelFetch(meta,ivec2(1,index),0).x;
 vec4 support=texelFetch(meta,ivec2(2,index),0);
 float pad=support.x*.5+max(1.12*extent.x/texels.x,support.w)+.5;
 vec2 center=rect.xy,halfSize=rect.zw;
 if(part<2){
  center.y+=(part==0?-1.:1.)*halfSize.y;
  halfSize=vec2(halfSize.x-radius,pad);
 }else if(part<4){
  center.x+=(part==2?-1.:1.)*halfSize.x;
  halfSize=vec2(pad,halfSize.y-radius);
 }else{
  vec2 signs=vec2(part&1,(part>>1)&1)*2.-1.;
  center+=signs*(halfSize-radius+(radius+pad)*.5);
  halfSize=vec2((radius+pad)*.5);
 }
 vec2 p=center+(uv*2.-1.)*halfSize;
 gl_Position=vec4((p/extent*2.-1.)*vec2(1.,-1.),0.,1.);
}`
export const distanceVS = `#version 300 es
uniform vec2 texels,translation;
uniform float pixel,pad;
uniform int first;
uniform vec3 clipRun;
flat out vec4 line;
flat out vec2 arc;
${segmentLookup()}
void main(){
 int i=2*(first+gl_InstanceID);
 line=coefficient(i);
 vec4 a=coefficient(i+1);
 arc=vec2(a.x,a.y+a.z);
 if(clipRun.z>=0.){
  float lo=max(0.,clipRun.x-a.y),hi=min(a.x,clipRun.y-a.y);
  if(hi<=lo){gl_Position=vec4(2.,2.,0.,1.);return;}
  line.xy+=line.zw*(lo/a.x);
  line.zw*=(hi-lo)/a.x;
  arc=vec2(hi-lo,a.y+lo+clipRun.z);
 }
 vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1);
 vec2 point=line.xy+mix(min(line.zw,vec2(0.))-pad,max(line.zw,vec2(0.))+pad,corner);
 gl_Position=vec4((point/pixel+translation)/texels*2.-1.,0.,1.);
}`
export const distanceFS = `#version 300 es
precision highp float;
uniform vec2 translation;
uniform float pixel,pad;
flat in vec4 line;
flat in vec2 arc;
out vec4 result;
void main(){
 vec2 delta=(gl_FragCoord.xy-translation)*pixel-line.xy;
 vec2 tangent=line.zw/arc.x;
 float t=clamp(dot(delta,tangent),0.,arc.x);
 vec2 v=delta-t*tangent;
 float d=length(v);
 if(d>=pad)discard;
 vec2 normal=vec2(-tangent.y,tangent.x);
 float side=dot(delta,normal)<0.?-1.:1.;
 // The nearest segment wins. Strict LESS preserves path order at ties.
 gl_FragDepth=d/pad;
 result=vec4(side*d,arc.y+t,d>1e-5?side*v/d:normal);
}`
export const horizontalFS = `#version 300 es
precision highp float;
uniform highp sampler2D raw;
out vec4 result;
float heightAt(int x){
 ivec2 p=ivec2(gl_FragCoord.xy)+ivec2(x,0);
 return texelFetch(raw,clamp(p,ivec2(0),textureSize(raw,0)-1),0).r;
}
void main(){
 float a=heightAt(-3),b=heightAt(-2),c=heightAt(-1),d=heightAt(0);
 float e=heightAt(1),f=heightAt(2),g=heightAt(3);
 float smoothX=(b+f+4.*(c+e)+6.*d)/16.;
 float slope=(g-a+4.*(f-b)+5.*(e-c))/16.;
 result=vec4(d,smoothX,slope,0.);
}`
export const verticalFS = `#version 300 es
precision highp float;
uniform highp sampler2D horizontal;
out vec4 result;
vec3 rowAt(int y){return texelFetch(horizontal,ivec2(gl_FragCoord.xy)+ivec2(3,3+y),0).rgb;}
void main(){
 vec3 a=rowAt(-3),b=rowAt(-2),c=rowAt(-1),d=rowAt(0);
 vec3 e=rowAt(1),f=rowAt(2),g=rowAt(3);
 float dx=(b.z+f.z+4.*(c.z+e.z)+6.*d.z)/16.;
 float dy=(g.y-a.y+4.*(f.y-b.y)+5.*(e.y-c.y))/16.;
 result=vec4(.5+vec3(d.x/32.,dx/30.,dy/30.),.5);
}`
export const lightVS = `#version 300 es
layout(location=0) in vec3 interval;
uniform highp sampler2D field,meta;
uniform int count,item,cell,visibleRun;
uniform ivec2 run;
uniform vec4 grid;
uniform vec2 extent,texels;
uniform vec4 lamp,lightColor;
uniform float softness;
out vec4 emitter,axis,flux,params;
${segmentLookup()}
${endProfile()}
void main(){
 vec4 tile=texelFetch(meta,ivec2(1,item),0);
 vec4 cfg=texelFetch(meta,ivec2(7,item),0);
 // Analytic boxes use tile.z for the far endpoint of the top cut.
 float L=tile.w< -1.5?cfg.z:tile.z;
 int segment=int(interval.x);
 float s=interval.y,weight=interval.z;
 if(run.y>0){
  float index=float(cell+gl_InstanceID);
  float a=max(grid.x,index*grid.z),b=min(grid.x+grid.y,(index+1.)*grid.z);
  s=grid.y>0.?.5*(a+b):grid.x;
  if(tile.w>.5&&visibleRun<0)s=mod(s,L);
  weight=grid.w*(grid.y>0.?max(0.,b-a)/grid.y:1.);
  segment=run.x;
  int end=run.y;
  while(end-segment>1){
   int mid=(segment+end)/2;
   if(s<coefficient(2*mid+1).y)end=mid;
   else segment=mid;
  }
 }
 int i=2*segment;
 vec4 line=coefficient(i),arc=coefficient(i+1);
 vec2 tangent=line.zw/arc.x,normal=vec2(-tangent.y,tangent.x);
 vec2 center=line.xy+tangent*(s-arc.y);
 vec4 support=texelFetch(meta,ivec2(2,item),0);
 int k=2*(int(cfg.z)+(visibleRun<0?int(arc.z):visibleRun));
 vec4 bounds=cfg.w<0.?vec4(0.,L,1.,1.):texelFetch(meta,ivec2(k%8,count+k/8),0);
 float fade=tile.w<0.?1.:taper(s,bounds,cfg.xy);
 float z=support.y*fade,energy=weight*fade*lightColor.a;
 if(count>1&&support.y>0.){
  float height=(textureLod(field,(center/3.+.5)/vec2(textureSize(field,0)),0.).r-.5)*32.;
  energy*=1.-smoothstep(.025,.35,height-z);
 }
 emitter=vec4(center+lamp.w*normal,z,lamp.x);
 axis=vec4(normal,lamp.yz);
 flux=vec4(lightColor.rgb,energy);
 params=vec4(softness,clamp(-z/max(1.,support.x*.5),0.,1.),support.x*.5,lamp.w);
 vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
 gl_Position=vec4((emitter.xy+corner*emitter.w)/(extent*.5)-1.,0.,1.);
}`
export const lightFS = `#version 300 es
precision highp float;
uniform highp sampler2D field;
uniform vec2 response;
in vec4 emitter,axis,flux,params;
out vec4 col;
vec3 surface(vec2 p){return (texture(field,(p/3.+.5)/vec2(textureSize(field,0))).rgb-.5)*vec3(32.,5.,5.);}
uniform vec2 extent,texels;
void main(){
 vec2 p=gl_FragCoord.xy*extent/texels,d=p-emitter.xy;
 float r=length(d),t=r/emitter.w;
 if(t>=1.)discard;
 float dir=dot(d,axis.xy)/max(r,1.);
 float side=mix(axis.z,axis.w,params.x>0.?smoothstep(-params.x,params.x,dir):step(0.,dir));
 float power=flux.a*side*(1.-t)*(1.-t)/(1.+2.*t*t);
 vec3 m=surface(p),N=normalize(vec3(-m.yz,1.));
 vec3 L=normalize(vec3(-d,emitter.z+response.y-m.x)+vec3(0.,0.,.001));
 float ndl=max(0.,dot(N,L));
 float spec=pow(max(0.,dot(N,normalize(L+vec3(0.,0.,1.001)))),18.);
 float vis=1.;
 if(r>6.){
 float ridge=surface(p-d*.5).x-.5*(m.x+emitter.z+response.y);
 vis=1.-.84*smoothstep(.15,2.4,ridge);
 }
 float trap=1.;
 if(params.y>0.){
   // Groove walls attenuate spill. All samples use the same local falloff.
   float across=abs(dot(d,axis.xy)+params.w);
   float local=exp(-r*r/(2.*pow(params.z+4.,2.)));
   float strip=1.-smoothstep(params.z,params.z+max(2.,params.z*.5),across);
   trap=mix(1.,.09+.91*local*strip,params.y);
 }
 float light=.22+vis*(.24+2.1*ndl+response.x*spec);
 col=vec4(flux.rgb*power*light*trap,0.);
}`
export const bounceFS = `#version 300 es
precision highp float;
uniform highp sampler2D field,directMap;
uniform bool flatField;
out vec4 col;
vec3 surface(vec2 p){return (texture(field,(p/3.+.5)/vec2(textureSize(field,0))).rgb-.5)*vec3(32.,5.,5.);}
uniform vec2 extent,texels;
void main(){
 vec2 p=gl_FragCoord.xy*extent/texels;vec3 m=surface(p),n=normalize(vec3(-m.yz,1.)),sum=vec3(0.);
 vec2 ray=vec2(1.,0.);
 for(int i=0;i<48;i++){
 float radius=8.+float(i)*1.325;
 vec2 q=p+ray*radius;
 ray=mat2(-.737369,.67549,-.67549,-.737369)*ray;
 if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,extent)))continue;
 vec2 uv=q/extent,a=vec2(3.,3.)/extent;vec3 src=.25*(texture(directMap,uv+a).rgb+texture(directMap,uv-a).rgb+texture(directMap,uv+vec2(a.x,-a.y)).rgb+texture(directMap,uv+vec2(-a.x,a.y)).rgb);
 // On a plane both cosines vanish and visibility is one.
 if(flatField){sum+=src*(.11*.11)*(1.-radius/90.);continue;}
 vec3 b=surface(q),toQ=normalize(vec3(q-p,b.x-m.x));
 float receive=max(0.,.11+dot(n,toQ)),send=max(0.,.11+dot(normalize(vec3(-b.yz,1.)),-toQ));
 float vis=1.-smoothstep(.2,2.,surface((q+p)*.5).x-(b.x+m.x)*.5);
 sum+=src*(receive*send)*vis*(1.-radius/90.);
 }
 col=vec4(sum*.55,1.);
}`
export const filterFS = `#version 300 es
precision highp float;
uniform highp sampler2D src;
uniform vec2 axis;
out vec4 col;
uniform vec2 extent,texels;
void main(){
 vec2 uv=gl_FragCoord.xy/texels;
 vec3 c=texture(src,uv).rgb*.167292;
 vec2 a=axis*1.435261,b=axis*3.352598;
 c+=.271599*(texture(src,uv+a).rgb+texture(src,uv-a).rgb);
 c+=.118306*(texture(src,uv+b).rgb+texture(src,uv-b).rgb);
 c+=.026449*(texture(src,uv+axis*5.277908).rgb+texture(src,uv-axis*5.277908).rgb);
 col=vec4(c,1.);
}`
// Final pass in CSS coordinates. The distance atlas is sampled on the display grid.
export const compose = (boxesOnly) => `#version 300 es
const bool boxesOnly=${boxesOnly};
precision highp float;
precision highp int;
uniform highp sampler2D field, curve, meta, directMap, bounceMap;
uniform vec2 extent,texels,sunDir;
uniform vec3 gain,sunColor;
uniform vec4 glowBox,glowRadii;
uniform float noiseLevel;
uniform ivec3 gridInfo;
uniform int count;
out vec4 color;
vec3 surface(vec2 p){return (texture(field,(p/3.+.5)/vec2(textureSize(field,0))).rgb-.5)*vec3(32.,5.,5.);}
vec4 limits(int i){return texelFetch(meta,ivec2(i%8,count+i/8),0);}
${endProfile()}
// Clockwise distance from the left tangent of the top edge. Map the corner
// angle onto the chord length used by the emitter grid, not a second perimeter.
float arcAt(vec2 v,vec2 side,vec2 corner,vec2 flatSize,float L){
 float x=flatSize.x,y=flatSize.y,quarter=L*.25-x-y;
 if(min(corner.x,corner.y)>0.){
  float t=atan(corner.x,corner.y)*.63661977237*quarter;
  if(v.y<0.)return v.x>0.?2.*x+t:L-t;
  return v.x>0.?L*.5-t:L*.5+2.*x+t;
 }
 if(side.x>side.y)return v.x>0.?2.*x+quarter+y+v.y:L-quarter-y-v.y;
 return v.y<0.?v.x+x:L*.5+x-v.x;
}
// With a square start the top and left distances begin at the seam.
// Count clockwise on the right, and back from L on the bottom and left.
float cornerArcAt(vec2 v,vec2 side,vec2 corner,vec2 size,float r,vec3 cfg){
 float br=cfg.x,quarter=cfg.y,L=cfg.z;
 float top=2.*size.x-r, left=2.*size.y-r;
 float end=L-left-quarter;
 if(min(corner.x,corner.y)>0.){
  float t=atan(corner.x,corner.y)*.63661977237;
  if(v.y<0.)return top+t*quarter;
  if(v.x<0.)return end+t*quarter;
  float start=top+quarter+left-br;
  return mix(end-top+br,start,t);
 }
 if(side.x>side.y)return v.x>0.?top+quarter+size.y+v.y-r:L-size.y-v.y;
 return v.y<0.?size.x+v.x:end-size.x-v.x+r;
}
vec4 info(int j,int k){return texelFetch(meta,ivec2(k,j),0);}
// Quadratic B-spline reconstruction of the half-resolution irradiance.
// Split the centre weight between two bilinear reads per axis. The three
// weights are (1-f)^2/2, 1/2+f-f^2 and f^2/2, with continuous first derivatives.
vec3 directLight(vec2 uv){
 vec2 size=vec2(textureSize(directMap,0));
 vec2 cell=uv*size,f=fract(cell),center=floor(cell)+.5;
 vec2 a=(center-(1.-f)*(1.-f))/size,b=(center+f*f)/size;
 return .25*(texture(directMap,a).rgb+texture(directMap,b).rgb+
             texture(directMap,vec2(a.x,b.y)).rgb+texture(directMap,vec2(b.x,a.y)).rgb);
}
void main(){
 vec2 uv=gl_FragCoord.xy/texels;
 uv.y=1.-uv.y;
 vec2 p=uv*extent;
 vec2 pixel=extent/texels;
 float aa=1.12*pixel.x;
 vec3 f=surface(p),glow=vec3(0.),filament=vec3(0.);
 float h=f.x,sheen=0.;
 // Union of the groove footprints and lower envelope of their floors.
 float cut=1e20,depth=0.,aperture=0.,lipDepth=0.,lipEdge=0.,lipBevel=0.;
 vec2 inward=vec2(0.);
 vec2 slope=vec2(0.),topSlope=vec2(0.),rim=vec2(0.);
 float slopeWeight=0.,influence=0.,coverage=0.,topWeight=0.,topHeight=0.;
 // One metadata row contains four cells. Negative first entry means overflow.
 ivec4 first=ivec4(0),second=ivec4(0);
 bool indexed=!boxesOnly&&gridInfo.x>0;
 if(indexed){
  ivec2 cell=ivec2(uv*texels)/gridInfo.z;
  int index=cell.y*gridInfo.x+cell.x;
  int row=gridInfo.y+index/4, col=2*(index%4);
  first=ivec4(info(row,col));
  second=ivec4(info(row,col+1));
  indexed=first.x>=0;
 }
 for(int slot=0;slot<(indexed?8:count);slot++){
  int j=slot;
  if(indexed){
   j=(slot<4?first[slot]:second[slot-4])-1;
   if(j<0)break;
  }
  vec4 region=info(j,0);
  vec4 tile=info(j,1),support=info(j,2);
  bool box=boxesOnly||tile.w<0.;
  vec4 q,strokeData=vec4(0.),rangeData=vec4(0.);
  vec2 profile=vec2(0.);
  int base=0,lo=0;
  if(box){
   vec2 v=p-region.xy;
   vec2 side=abs(v)-region.zw;
   float reach=support.x*.5+max(8.,support.w);
   if(max(side.x,side.y)>reach)continue;
   bool cutCorner=tile.w< -2.5;
   vec2 local=v+region.zw;
   float radius=tile.x;
   if(cutCorner){
    tile.w+=2.;
    if(v.x<0.&&v.y<0.)radius=0.;
    else if(v.x>=0.&&v.y>=0.)radius=info(j,7).x;
   }
   vec2 corner=side+radius;
   vec2 outer=max(corner,vec2(0.));
   float len=length(outer);
   float dist=len+min(max(corner.x,corner.y),0.)-radius;
   if(abs(dist)>reach)continue;
   vec2 axis=len>0.?outer/len:(corner.x>corner.y?vec2(1.,0.):vec2(0.,1.));
   q=vec4(dist,0.,axis*sign(v));
   // The top straight can have one removed interval. Its two round ends
   // use the same radial normal as the distance pass on a clipped segment.
   if(cutCorner?all(lessThan(local,tile.yz)):(p.x>tile.y&&p.x<tile.z&&v.y<0.)){
    vec2 delta;
    if(cutCorner){
     vec2 top=local-vec2(tile.y,0.),left=local-vec2(0.,tile.z);
     delta=dot(top,top)<dot(left,left)?top:left;
    }else{
     delta=vec2(p.x-(p.x<.5*(tile.y+tile.z)?tile.y:tile.z),local.y);
    }
    float d=length(delta);
    if(d>reach)continue;
    q=vec4(d,0.,delta/max(d,.00001));
   }else if(tile.w< -1.5){
    // Keep the wall normal unchanged even on the exact centreline.
    vec3 cfg=info(j,7).xyz;
    tile.z=cfg.z;
    tile.w=1.;
    q.y=cutCorner?cornerArcAt(v,side,corner,region.zw,tile.x,cfg):arcAt(v,side,corner,region.zw-tile.x,tile.z);
    box=false;
   }
  }else{
   vec2 local=floor(uv*texels)-region.xy;
   if(any(lessThan(local,vec2(0.)))||any(greaterThanEqual(local,region.zw)))continue;
   q=texelFetch(curve,ivec2(local+tile.xy),0);
   // Unrasterized blocks have no normal. A real sample, even on the
   // centreline, has a unit normal. Never project an empty block onto a cap.
   if(dot(q.zw,q.zw)<.5)continue;
   vec4 cfg=info(j,7);
   profile=cfg.xy;
   base=int(cfg.z);int hi=int(abs(cfg.w));
   while(hi-lo>1){
    int mid=(lo+hi)/2;
    if(q.y<limits(2*(base+mid)).x+float(mid))hi=mid;
    else lo=mid;
   }
   strokeData=limits(2*(base+lo));
   rangeData=cfg.w<0.?vec4(0.,tile.z,1.,1.):strokeData;
   q.y-=float(lo);
  }
  float sd=q.x,s=q.y,w=support.x*.5,z=support.y,sharp=support.z,bevelWidth=support.w,L=tile.z;

  float fade=taper(s,rangeData,profile);
  float d=abs(sd)-w;
  vec2 normal=q.zw*(sd<0.?-1.:1.);
  // The distance normal points away from the stroke. Groove walls face inward.
  vec2 faceNormal=normal*sign(z);
  float vis=count>1&&z>0.?1.-smoothstep(.025,.35,f.x-z):1.;
  float c=clamp(.5-d/aa,0.,1.)*vis*fade;
  float bevel=1.-smoothstep(0.,max(.85*aa,bevelWidth),abs(d));
  // Combine slopes before flattening the union of support tops. A neighbouring
  // shoulder must never paint over a plateau already covered by another support.
  vec2 along=vec2(0.);
  if(z<0.){
   float localDepth=-z*fade;
   float floorDepth=localDepth*clamp(.5-d/aa,0.,1.);
   if(floorDepth>depth || (floorDepth==depth && 2.*w>aperture)){
    depth=floorDepth;
    aperture=2.*w;
   }
   if(localDepth>0. && (d<cut || (d==cut && localDepth>lipDepth))){
    cut=d;
    inward=faceNormal;
    lipDepth=localDepth;
    lipEdge=sharp;
    lipBevel=bevel;
   }
  }else{
   vec2 gn=surface(p+normal*6.).yz;
   float k=(1.-smoothstep(0.,8.,d))*vis*fade;
   vec2 projected=normal*dot(gn,normal);
   slope+=k*projected;
   slopeWeight+=k;
   influence=max(influence,k);
   if(profile.x>0.&&z>0.){
    vec2 axis=vec2(q.w,-q.z);
    along=axis*dot(axis,mix(f.yz,projected,k))*(1.-smoothstep(profile.x,profile.x+8.,tipDistance(s,rangeData)));
   }
  }
  coverage=max(coverage,c);
  if(z>=0.){
   topWeight+=c;
   topSlope+=c*along;
   topHeight+=c*z*fade;
   sheen+=bevel*sharp*vis*fade*max(0.,dot(faceNormal,sunDir))*min(1.,abs(z)*.5)*.24;
   rim-=faceNormal*min(abs(z)*.23,1.)*bevel*sharp*vis*fade;
  }
  if(box)continue;
  // On a cap sd is radial. Project back onto the terminal segment so
  // each filament has its own round end instead of tracing half the cap.
  // The box SDF points outwards. Lamp offsets use the inward path normal.
  vec2 lampCoord=vec2(boxesOnly?-sd:sd,0.);
  bool startCap=strokeData.z>.5 && s<=strokeData.x+.0001;
  bool endCap=strokeData.w>.5 && s>=strokeData.y-.0001;
  if(startCap||endCap){
   vec4 axes=limits(2*(base+lo)+1);
   vec2 axis=startCap?axes.xy:axes.zw;
   vec2 radial=sd*q.zw;
   lampCoord=vec2(dot(radial,axis),abs(dot(radial,vec2(axis.y,-axis.x))));
  }
  // Integrate a normalized parabolic filter across both edges of the
  // filament. Its 1.2 device-pixel radius softens diagonal steps without
  // changing the integrated brightness of even a subpixel strip.
  float radius=1.2*pixel.x;
  for(int i=0;i<2;i++){
   vec4 lamp=info(j,3+i*2),rgb=info(j,4+i*2);
   if(lamp.w<=0.)continue;
   if(tile.w<.5&&(lamp.x*L>strokeData.y||(lamp.x+lamp.y)*L<strokeData.x))continue;
   if(tile.w>1.5){
    float begin=fract(lamp.x)*L, finish=begin+lamp.y*L;
    if((begin>strokeData.y||finish<strokeData.x)&&finish-L<strokeData.x)continue;
   }
   float u=s/L-lamp.x;
   float ds=max(max(0.,-u),u-lamp.y);
   if(tile.w>.5){u=fract(u);ds=min(max(0.,u-lamp.y),1.-u);}
   ds=ds*L+lampCoord.y;
   float delta=lampCoord.x-rgb.w,lw=lamp.z;
   float dist=length(vec2(delta,ds));
   float coverageLight=smoothstep(-radius,radius,.5*lw-dist)
                      -smoothstep(-radius,radius,-.5*lw-dist);
   float origin=clamp(s,lamp.x*L,min(L,(lamp.x+lamp.y)*L));
   if(tile.w>1.5){
    float begin=fract(lamp.x)*L, finish=begin+lamp.y*L;
    origin=s<=finish-L? s : clamp(s,begin,min(L,finish));
   }
   // Tone-map the lit fraction before weighting it by pixel coverage.
   // Otherwise bright filaments saturate even barely touched pixels.
   if(coverageLight>0.){
    vec3 lit=1.-exp(-2.75*rgb.rgb*lamp.w*vis*taper(origin,rangeData,profile));
    filament+=(1.-filament)*lit*coverageLight;
   }
  }
 }
 float wall=0.,occlusion=0.;
 if(cut<1e20){
  // Shade the exposed lip once, including its bevel. A covered wall cannot reflect sunlight.
  float facing=dot(inward,sunDir);
  wall=facing*clamp(1.-abs(cut)/aa,0.,1.)*min(1.,lipDepth*.6);
  sheen+=lipBevel*lipEdge*max(0.,facing)*min(1.,lipDepth*.5)*.24;
  rim-=inward*min(lipDepth*.23,1.)*lipBevel*lipEdge;
  // Diffuse view factor between equal parallel strips (floor and opening).
  // Use one aperture for the floor, never sum the occlusion of overlapping cuts.
  if(depth>0.){
   float sky=aperture/(length(vec2(aperture,depth))+depth);
   float contact=1.-smoothstep(0.,min(aperture*.5,depth),-cut);
   occlusion=1.-sky*(1.-contact*depth/(aperture+depth));
  }
 }
 vec2 grad=mix(f.yz,slope/max(slopeWeight,1e-8),influence);
 grad=mix(grad,topSlope/max(topWeight,1e-8),coverage)+rim;
 h=mix(h,topHeight/max(topWeight,1e-8),coverage);
 if(depth>0.)h=-depth;
 float l=(dot(grad,-sunDir)+.8)*inversesqrt(1.+dot(grad,grad))-.8+wall;
 if(gain.x>0.){
  glow+=gain.x*directLight(uv);
 }
 if(gain.y>0.)glow+=texture(bounceMap,uv).rgb*gain.y*(1.-occlusion);
 // Mask after the half-resolution light map is reconstructed. The
 // filament and sun-lit bevel keep their own subpixel coverage.
 if(glowBox.z>0.){
  vec2 v=p-glowBox.xy;
  float r=v.y<0.?(v.x<0.?glowRadii.x:glowRadii.y):(v.x<0.?glowRadii.w:glowRadii.z);
  vec2 q=max(abs(v)-glowBox.zw+r,vec2(0.));
  if(dot(q,q)>r*r)glow=vec3(0.);
 }
 // Premultiplied transparent overlay. Neutral parts leave the DOM untouched.
 float shadow=clamp(-min(l,0.)*.65*gain.z,0.,.95);
 shadow+=(1.-shadow)*occlusion*gain.z/(1.+gain.z);
 vec3 light=glow+sunColor*gain.z*(sheen+max(h,0.)*.004+max(l,0.)*.45);
 float peak=max(light.r,max(light.g,light.b));
 float opacity=1.-exp(-peak*1.36);
 float alpha=opacity+shadow*(1.-opacity);
 float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 vec3 rgb=light*(opacity/max(.000001,peak));
 rgb=1.-(1.-rgb)*(1.-filament);
 alpha=1.-(1.-alpha)*(1.-max(filament.r,max(filament.g,filament.b)));
 color=vec4(clamp(rgb+alpha*noise*noiseLevel/255.,0.,alpha),alpha);
}`

function segmentLookup() {
  return `uniform highp sampler2D segments;
vec4 coefficient(int i){
 int w=textureSize(segments,0).x;
 return texelFetch(segments,ivec2(i%w,i/w),0);
}`
}
function endProfile() {
  return `float tipDistance(float s,vec4 rangeData){
 return min(rangeData.z!=0.?s-rangeData.x-min(0.,rangeData.z):1e20,
            rangeData.w!=0.?rangeData.y-s-min(0.,rangeData.w):1e20);
}
float taper(float s,vec4 rangeData,vec2 profile){
 if(profile.x<=0.)return 1.;
 float u=clamp(tipDistance(s,rangeData)/profile.x,0.,1.);
 if(profile.y==0.||u<=0.||u>=1.)return u;
 float n=exp2(abs(profile.y));
 return profile.y>0.?pow(max(0.,1.-pow(1.-u,n)),1./n):1.-pow(max(0.,1.-pow(u,n)),1./n);
}
`
}

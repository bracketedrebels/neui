export const vs = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}`
export const lightVS = `#version 300 es
layout(location=0) in vec4 src;
layout(location=1) in vec4 orient;
layout(location=2) in vec4 rgb;
layout(location=3) in vec4 param;
out vec4 emitter,axis,flux,params;
uniform vec2 extent,texels;
void main(){
 vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
 gl_Position=vec4((src.xy+corner*src.w)/(extent*.5)-1.,0.,1.);
 emitter=src;axis=orient;flux=rgb;params=param;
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
 float side=mix(axis.z,axis.w,smoothstep(-params.x,params.x,dir));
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
 if(emitter.z<0.){
   float halfWidth=params.z;
   float depth=clamp(-emitter.z/max(1.,halfWidth),0.,1.);
   float lateral=dot(d,axis.xy);
   float across=abs(lateral+params.w);
   float local=exp(-r*r/(2.*pow(halfWidth+4.,2.)));
   float strip=1.-smoothstep(halfWidth,halfWidth+max(2.,halfWidth*.5),across);
   trap=mix(1.,.09+.91*local*strip,depth);
   // Redirect the confined portion up the actual slope from this sample.
   // Deeper walls narrow the spread. No terminal position or extra emitter.
   if(params.y!=0.){
     float uphill=dot(d,vec2(axis.y,-axis.x))*params.y;
     float spread=max(1.,halfWidth)+r*mix(.32,.10,depth);
     float transverse=lateral/spread;
     float projected=smoothstep(0.,max(1.,halfWidth),uphill)*exp(-transverse*transverse);
     // In the screen plane a Gaussian covers ~sqrt(pi)*spread/r radians.
     // Concentrate a share of the blocked flow into this narrower angle.
     float focus=1.772454*r/spread;
     trap+=(1.-trap)*abs(params.y)*projected*vis*focus;
   }
 }
 float light=.22+vis*(.24+2.1*ndl+response.x*spec);
 col=vec4(flux.rgb*power*light*trap,0.);
}`
export const bounceFS = `#version 300 es
precision highp float;
uniform highp sampler2D field,directMap;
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
export const compose = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D field, curve, meta, directMap, bounceMap;
uniform vec2 extent,texels,sunDir;
uniform vec3 gain,sunColor;
uniform float noiseLevel;
uniform int count;
out vec4 color;
vec3 surface(vec2 p){return (texture(field,(p/3.+.5)/vec2(textureSize(field,0))).rgb-.5)*vec3(32.,5.,5.);}
vec4 limits(int i){return texelFetch(meta,ivec2(i%8,count+i/8),0);}
float tipDistance(float s,vec4 rangeData){
 return min(rangeData.z>.5?s-rangeData.x:1e20,rangeData.w>.5?rangeData.y-s:1e20);
}
float taper(float s,vec4 rangeData,vec2 profile){
 if(profile.x<=0.)return 1.;
 float u=clamp(tipDistance(s,rangeData)/profile.x,0.,1.);
 if(profile.y==0.||u<=0.||u>=1.)return u;
 float n=exp2(abs(profile.y));
 return profile.y>0.?pow(max(0.,1.-pow(1.-u,n)),1./n):1.-pow(max(0.,1.-pow(u,n)),1./n);
}
vec4 info(int j,int k){return texelFetch(meta,ivec2(k,j),0);}
void main(){
 vec2 uv=gl_FragCoord.xy/texels;
 uv.y=1.-uv.y;
 vec2 p=uv*extent;
 float aa=1.12*extent.x/texels.x;
 vec3 f=surface(p),glow=vec3(0.),filament=vec3(0.);
 float h=f.x,wall=0.,sheen=0.,weight=0.;
 vec2 slope=vec2(0.),topSlope=vec2(0.),rim=vec2(0.),tangent=vec2(0.);
 float slopeWeight=0.,influence=0.,coverage=0.,topWeight=0.,topHeight=0.;
 for(int j=0;j<count;j++){
  vec4 region=info(j,0);
  vec2 local=floor(uv*texels)-region.xy;
  if(any(lessThan(local,vec2(0.)))||any(greaterThanEqual(local,region.zw)))continue;
  vec4 tile=info(j,1),support=info(j,2);
  vec4 q=texelFetch(curve,ivec2(local+tile.xy),0);
  float sd=q.x,s=q.y,w=support.x*.5,z=support.y,sharp=support.z,bevelWidth=support.w,L=tile.z;
  vec4 cfg=info(j,7);
  vec2 profile=cfg.xy;
  int base=int(cfg.z),lo=0,hi=int(abs(cfg.w));
  while(hi-lo>1){
   int mid=(lo+hi)/2;
   if(s<limits(2*(base+mid)).x+float(mid))hi=mid;
   else lo=mid;
  }
  vec4 strokeData=limits(2*(base+lo));
  vec4 rangeData=cfg.w<0.?vec4(0.,L,1.,1.):strokeData;
  s-=float(lo);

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
   wall+=dot(faceNormal,sunDir)*clamp(1.-abs(d)/aa,0.,1.)*min(1.,-z*.6)*fade;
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
  topWeight+=c;
  topSlope+=c*along;
  topHeight+=c*z*fade;
  sheen+=bevel*sharp*vis*fade*max(0.,dot(faceNormal,sunDir))*min(1.,abs(z)*.5)*.24;
  rim-=faceNormal*min(abs(z)*.23,1.)*bevel*sharp*vis*fade;
  // On a cap sd is radial. Project back onto the terminal segment so
  // each filament has its own round end instead of tracing half the cap.
  vec2 lampCoord=vec2(sd,0.);
  bool startCap=strokeData.z>.5 && s<=strokeData.x+.0001;
  bool endCap=strokeData.w>.5 && s>=strokeData.y-.0001;
  if(startCap||endCap){
   vec4 axes=limits(2*(base+lo)+1);
   vec2 axis=startCap?axes.xy:axes.zw;
   vec2 radial=sd*q.zw;
   lampCoord=vec2(dot(radial,axis),abs(dot(radial,vec2(axis.y,-axis.x))));
  }
  for(int i=0;i<2;i++){
   vec4 lamp=info(j,3+i*2),rgb=info(j,4+i*2);
   if(lamp.w<=0.)continue;
   if(tile.w<.5&&(lamp.x*L>strokeData.y||(lamp.x+lamp.y)*L<strokeData.x))continue;
   float u=s/L-lamp.x;
   float ds=max(max(0.,-u),u-lamp.y);
   if(tile.w>.5){u=fract(u);ds=min(max(0.,u-lamp.y),1.-u);}
   ds=ds*L+lampCoord.y;
   float delta=lampCoord.x-rgb.w,lw=lamp.z;
   float core=clamp((lw*.5-length(vec2(delta,ds)))/aa+.5,0.,1.);
   if(lamp.y*L>5.){
    float k=vis*(1.-smoothstep(1.,5.,abs(delta)-lw*.5))*(1.-smoothstep(0.,3.,ds));
    if(k>weight){weight=k;tangent=vec2(-q.w,q.z);}
   }
   float origin=clamp(s,lamp.x*L,min(L,(lamp.x+lamp.y)*L));
   filament+=rgb.rgb*lamp.w*vis*core*taper(origin,rangeData,profile);
  }
 }
 vec2 grad=mix(f.yz,slope/max(slopeWeight,1e-8),influence);
 grad=mix(grad,topSlope/max(topWeight,1e-8),coverage)+rim;
 h=mix(h,topHeight/max(topWeight,1e-8),coverage);
 float l=(dot(grad,-sunDir)+.8)*inversesqrt(1.+dot(grad,grad))-.8+wall;
 if(gain.x>0.){
  vec3 direct=texture(directMap,uv).rgb;
  vec2 offset=tangent*1.78/extent;
  vec3 pair=texture(directMap,uv+offset).rgb+texture(directMap,uv-offset).rgb;
  glow+=gain.x*(direct+weight*.315*(pair-2.*direct));
 }
 if(gain.y>0.)glow+=texture(bounceMap,uv).rgb*gain.y;
 // Premultiplied transparent overlay. Neutral parts leave the DOM untouched.
 float shadow=clamp(-min(l,0.)*.65*gain.z,0.,.95);
 vec3 light=glow+sunColor*gain.z*(sheen+max(h,0.)*.004+max(l,0.)*.45);
 float peak=max(light.r,max(light.g,light.b));
 float opacity=1.-exp(-peak*1.36);
 float alpha=opacity+shadow*(1.-opacity);
 float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 vec3 rgb=light*(opacity/max(.000001,peak));
 vec3 core=1.-exp(-2.75*filament);
 rgb=1.-(1.-rgb)*(1.-core);
 alpha=1.-(1.-alpha)*(1.-max(core.r,max(core.g,core.b)));
 color=vec4(clamp(rgb+alpha*noise*noiseLevel/255.,0.,alpha),alpha);
}`

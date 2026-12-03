// The diffuse sample lattice lives in framebuffer pixels. The two endpoints of
// the last tile coincide with the real extent, including on fractional DPRs.
export function lightGrid(width, height, cssWidth, cssHeight, maxTextureSize) {
  const ratio = Math.min(width / cssWidth, height / cssHeight)
  const pitch = Math.max(2, Math.ceil(2.5 * ratio), Math.ceil(Math.sqrt((width * height) / 20000)))
  const tilesX = Math.ceil((width - 1) / pitch) + 1
  const tilesY = Math.ceil((height - 1) / pitch) + 1
  const tiles = tilesX * tilesY
  const budget = Math.max(tiles, Math.min(width * height, 42000, Math.ceil(tiles * 1.65)))
  // Include a screen-shaped subrectangle for moving crowds; keep the packed
  // width a power of two so each final colour tap can use shifts and masks.
  const squareWidth = 2 ** Math.ceil(Math.log2(Math.sqrt(budget)))
  const fittingWidth = 2 ** Math.floor(Math.log2(budget / tilesY))
  const rowWidth = 2 ** Math.ceil(Math.log2(tilesX))
  const w = Math.min(maxTextureSize, Math.max(rowWidth, Math.min(squareWidth, fittingWidth)))
  return { pitch, tilesX, tilesY, w, h: Math.max(tilesY, Math.ceil(budget / w)) }
}

const header = '#version 300 es\nprecision highp float;\nprecision highp int;\n'
const geometry = `
vec4 geometry(ivec2 p){
  vec4 r=texelFetch(receivers,p,0);
  #ifdef FLOAT_RECEIVERS
    return vec4(r.xyz,r.a*(heightScales.x+heightScales.y));
  #else
    vec2 xy=(r.rg*255.-128.)/127.;
    vec3 n=normalize(vec3(xy,max(0.,1.-abs(xy.x)-abs(xy.y))));
    float h=dot(r.ba,vec2(65280.,255.))/65535.*(heightScales.x+heightScales.y);
    return vec4(n,h);
  #endif
}
`
export const classifyFragment = header + `
uniform highp sampler2D receivers;
uniform vec2 heightScales;
uniform int pitch;
layout(location=0) out uvec4 counts;
${geometry}
void main(){
  ivec2 last=textureSize(receivers,0)-1,origin=min(ivec2(gl_FragCoord.xy)*pitch,last);
  vec4 lo=geometry(origin),hi=lo;
  int stride=max(1,pitch/8);
  for(int y=0;y<pitch+stride;y+=stride)for(int x=0;x<pitch+stride;x+=stride){
    vec4 r=geometry(min(origin+min(ivec2(x,y),ivec2(pitch)),last));
    lo=min(lo,r);hi=max(hi,r);
  }
  vec4 range=hi-lo;
  float bend=length(range.xyz);
  uint tier=bend>.42 || range.w>4. ? 2u : (bend>.09 || range.w>.95 ? 1u : 0u);
  counts=uvec4(uint(tier==1u),uint(tier==2u),tier,0);
}`

// Inclusive scan of the number of intermediate and fine tiles. The result
// stays on the GPU, including while a DOM shape is moving.
export const scanFragment = header + `
uniform highp usampler2D counts;
uniform int stride;
layout(location=0) out uvec4 result;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  int width=textureSize(counts,0).x,j=p.y*width+p.x-stride;
  result=texelFetch(counts,p,0);
  for(int k=0;k<3 && j>=0;k++,j-=stride)result.rg+=texelFetch(counts,ivec2(j%width,j/width),0).rg;
}`

export const layoutFragment = header + `
uniform highp usampler2D counts;
uniform int budget;
layout(location=0) out uvec4 layoutData;
int startAt(ivec2 p,ivec2 size,ivec2 extra){
  uvec3 info=texelFetch(counts,p,0).rgb;
  ivec2 before=ivec2(info.rg)-ivec2(info.b==1u,info.b==2u);
  return p.x+p.y*size.x+before.x*extra.x+before.y*extra.y;
}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),size=textureSize(counts,0),last=size-1;
  ivec2 total=ivec2(texelFetch(counts,last,0).rg);
  int coarse=size.x*size.y,mid=4,fine=13;
  while(coarse+total.x*(mid-1)+total.y*(fine-1)>budget){
    if(fine>mid)fine--;
    else if(mid>1)mid--;
    else break;
  }
  ivec2 extra=ivec2(mid-1,fine-1);
  uint tier=texelFetch(counts,p,0).b;
  int rate=tier==2u?fine:(tier==1u?mid:1);
  // Four addresses let a coarse tile interpolate corners shared with its neighbours.
  layoutData=uvec4(uint(startAt(p,size,extra)) | (uint(rate)<<24u),
    startAt(min(p+ivec2(1,0),last),size,extra),
    startAt(min(p+ivec2(0,1),last),size,extra),startAt(min(p+1,last),size,extra));
}`

// Two four-bit coordinates fit in one byte. Map this local grid onto the
// physical remainder of the tile even at fractional DPR and clipped borders.
const probeLookup = `
uniform highp usampler2D probeMap;
ivec2 probePixel(ivec2 tile,uvec4 probes,int index){
  ivec2 origin=min(tile*pitch,screen-1);
  if(index==0)return origin;
  uint code=probes[(index-1)/4]>>uint(8*((index-1)%4));
  ivec2 codeXY=ivec2(code&15u,(code>>4u)&15u);
  ivec2 extent=min(ivec2(pitch),screen-1-origin);
  return origin+ivec2(round(vec2(codeXY)*vec2(extent)/vec2(max(min(extent,ivec2(8)),ivec2(1)))));
}`
export const probeFragment = header + `
uniform highp sampler2D receivers;
uniform highp usampler2D tileLayout;
uniform int pitch;
uniform vec2 heightScales;
layout(location=0) out uvec4 probes;
${geometry}
void main(){
  ivec2 tile=ivec2(gl_FragCoord.xy),last=textureSize(receivers,0)-1;
  ivec2 origin=min(tile*pitch,last),extent=min(ivec2(pitch),last-origin),axis=min(extent,ivec2(8));
  int count=int(texelFetch(tileLayout,tile,0).r>>24u);
  if(count<=1){probes=uvec4(0);return;}
  // Some WebGL compilers require constant indices on fragment outputs.
  // Pack variable lanes in a local vector, then write the complete attachment.
  uvec4 packedProbes=uvec4(0);
  vec4 guides[81];vec2 points[81];float ds[81];
  int cols=axis.x+1,rows=axis.y+1,n=cols*rows;
  for(int j=0;j<n;j++){
    ivec2 cell=ivec2(j%cols,j/cols);
    ivec2 offset=ivec2(round(vec2(cell*extent)/vec2(max(axis,ivec2(1)))));
    points[j]=vec2(offset)/float(pitch);
    vec4 g=geometry(origin+offset);
    guides[j]=g*vec4(2.5,2.5,2.5,.4);
    ds[j]=1e20;
  }
  // Seed farthest-point sampling with the four shared corners. Each extra
  // probe represents a position or a surface orientation the others miss.
  int selected=0;
  for(int it=-3;it<count-1;it++){
    if(it==-3)selected=cols-1;
    if(it==-2)selected=(rows-1)*cols;
    if(it==-1)selected=n-1;
    if(it==0)selected=0;
    float largest=-1.;int best=0;
    for(int j=0;j<n;j++){
      vec4 dg=guides[j]-guides[selected];
      vec2 dp=points[j]-points[selected];
      ds[j]=min(ds[j],dot(dg,dg)+dot(dp,dp));
      if(ds[j]>largest){largest=ds[j];best=j;}
    }
    selected=best;
    if(it>=0){
      uint code=uint(best%cols)|uint(best/cols)<<4u;
      packedProbes[it/4]|=code<<uint((it%4)*8);
    }
  }
  probes=packedProbes;
}`
export const samplePositionFragment = header + `
uniform highp usampler2D tileLayout;
uniform ivec2 screen;
uniform int pitch,packedWidth;
${probeLookup}
layout(location=0) out uvec2 pixel;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy),size=textureSize(tileLayout,0);
  int sampleId=p.x+p.y*packedWidth,lo=0,hi=size.x*size.y;
  while(lo+1<hi){
    int m=(lo+hi)/2;
    uint start=texelFetch(tileLayout,ivec2(m%size.x,m/size.x),0).r & 0x00ffffffu;
    if(int(start)<=sampleId)lo=m;
    else hi=m;
  }
  ivec2 tile=ivec2(lo%size.x,lo/size.x);
  uint info=texelFetch(tileLayout,tile,0).r;
  int rate=int(info>>24u),offset=sampleId-int(info & 0x00ffffffu);
  if(offset>=rate){pixel=uvec2(0);return;}
  pixel=uvec2(probePixel(tile,texelFetch(probeMap,tile,0),offset))+1u;
}`
export const stencilFragment = header + `
uniform highp sampler2D receivers;
uniform highp usampler2D tileLayout;
uniform int pitch,packedWidth;
uniform bool regular;
uniform ivec2 screen;
uniform vec2 heightScales;
layout(location=0) out uvec4 stencil;
${geometry}
${probeLookup}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy),tile=px/pitch,origin=tile*pitch;
  if(regular){
    // When many contacts are moving every frame the regular lattice can be
    // rebuilt in two draws. Use the actual face and height at all four corners.
    ivec2 size=textureSize(tileLayout,0),last=size-1;
    ivec2 extent=min(ivec2(pitch),screen-1-origin);
    vec2 f=vec2(px-origin)/vec2(max(extent,ivec2(1)));
    vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);
    uvec4 ids;vec4 score;vec4 ref=geometry(px);
    for(int j=0;j<4;j++){
      ivec2 t=min(tile+ivec2(j%2,j/2),last);
      ids[j]=uint(t.x+t.y*packedWidth);
      vec4 delta=geometry(min(t*pitch,screen-1))-ref;
      score[j]=1.6*abs(delta.w)+12.*dot(delta.xy,delta.xy);
    }
    w*=exp2(-min(vec4(24.),score-min(min(score.x,score.y),min(score.z,score.w))));
    w/=max(dot(w,vec4(1.)),1.e-10);
    stencil=ids|(uvec4(round(w*4095.))<<20u);return;
  }
  uvec4 info=texelFetch(tileLayout,tile,0);
  uint start=info.r & 0x00ffffffu;
  int count=int(info.r>>24u);
  if(count==1){
    ivec2 extent=min(ivec2(pitch),screen-1-origin);
    vec2 f=vec2(px-origin)/vec2(max(extent,ivec2(1)));
    vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);
    stencil=uvec4(start,info.gba)|(uvec4(round(w*4095.))<<20u);return;
  }
  vec4 ref=geometry(px)*vec4(2.5,2.5,2.5,.4);
  // Use the nearest four probes in position, normal and height. The fifth
  // distance cuts their weights off continuously as a neighbour enters the set.
  vec4 cost=vec4(1e8);uvec4 idx=uvec4(start);float limit=1e8;
  ivec2 last=textureSize(tileLayout,0)-1;
  for(int j=0;j<9;j++){
    ivec2 t=tile+ivec2(j%3-1,j/3-1);
    if(any(lessThan(t,ivec2(0)))||any(greaterThan(t,last)))continue;
    uint meta=texelFetch(tileLayout,t,0).r,base=meta&0x00ffffffu;
    int total=int(meta>>24u);
    uvec4 probes=texelFetch(probeMap,t,0);
    for(int k=0;k<total;k++){
      ivec2 p=probePixel(t,probes,k);vec2 d=vec2(px-p)/float(pitch);
      float spatial=dot(d,d);
      if(spatial>=limit)continue;
      vec4 a=ref-geometry(p)*vec4(2.5,2.5,2.5,.4);
      float c=spatial+dot(a,a);
      if(c>=limit)continue;
      uint id=base+uint(k);
      for(int l=0;l<4;l++){
        if(c<cost[l]){float prev=cost[l];uint old=idx[l];cost[l]=c;idx[l]=id;c=prev;id=old;}
      }
      limit=c;
    }
  }
  vec4 w=max(vec4(.000001),1./max(cost,vec4(.000001))-1./limit);
  w/=dot(w,vec4(1.));
  stencil=idx|(uvec4(round(w*4095.))<<20u);
}`

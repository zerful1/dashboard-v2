import { ACROSS, ALONG, type Ground } from "./ground";

/** GLSL takes 2 for a whole number and refuses it where it wants 2.0. */
const n = (v: number) => (Number.isInteger(v) ? `${v}.` : String(v));

/** The two halves of the drawing, for a land of this many days. */
export function shaders({ weeks, first, last, step }: Pick<Ground, "weeks" | "first" | "last" | "step">): [vertex: string, fragment: string] {
  // The land is worked out from its days in both, so a line is as smooth close up as far off.
  const land = `
precision highp float; precision highp sampler2D;
uniform sampler2D uDays;
vec4 near4(float t){ float s=1.-t; return vec4(s*s*s, 3.*t*t*t-6.*t*t+4., -3.*t*t*t+3.*t*t+3.*t+1., t*t*t)/6.; }
vec4 slope4(float t){ float s=1.-t; return vec4(-s*s, 3.*t*t-4.*t, -3.*t*t+2.*t+1., t*t)*.5; }
vec4 day(int i){ return texelFetch(uDays,ivec2(clamp(i,0,${weeks * 7 - 1}),0),0); }
mat4x3 four(int i){ return mat4x3(day(i).rgb,day(i+1).rgb,day(i+2).rgb,day(i+3).rgb); }
// Height, kilos and time off; and how the height slopes along the week and along the year. Written out: summed in a loop, Windows' compiler takes the kilos for whole numbers.
vec3 land(vec2 at, out vec2 slope){
  vec2 c=floor(at), f=at-c; vec4 a=near4(f.x), b=near4(f.y), da=slope4(f.x); int i=(int(c.y)-1)*7+int(c.x)-1;
  mat4x3 A=four(i), B=four(i+7), C=four(i+14), D=four(i+21);
  vec3 p=A*a, q=B*a, r=C*a, s=D*a;
  slope=vec2(dot(vec4((A*da).r,(B*da).r,(C*da).r,(D*da).r),b), dot(vec4(p.r,q.r,r.r,s.r),slope4(f.y)));
  return p*b.x+q*b.y+r*b.z+s*b.w;
}`;
  const vertex = `#version 300 es
${land}
layout(location=0) in vec2 aAt; layout(location=1) in float aSun;
uniform mat4 uView; uniform float uTall;
out vec2 vAt; out vec3 vPos; out float vSun;
void main(){
  vec2 slope; vAt=aAt; vSun=aSun;
  vPos=vec3((aAt.x-3.)*${n(ACROSS)},land(aAt,slope).r*uTall,-aAt.y*${n(ALONG)});
  gl_Position=uView*vec4(vPos,1.);
}`;
  const fragment = `#version 300 es
${land}
in vec2 vAt; in vec3 vPos; in float vSun; out vec4 oInk;
uniform vec3 uEye; uniform vec2 uDot; uniform float uDpr, uFar, uTall;
// How much of this pixel a line w CSS px wide covers.
float cover(float v, float d, float w){ return 1.-smoothstep(w*uDpr*.5-.5,w*uDpr*.5+.5,abs(fract(v-.5)-.5)/d); }
// A line at every \`every\`, gone where they would stand closer than \`least\` CSS px: so there are as many near as far. None on level land, where nobody has weighed in for a while: it would be all line, or specks.
float lines(float v, float every, float w, float least){ v/=every; float f=fwidth(v), d=max(f,1e-5); return cover(v,d,w)*smoothstep(least,least*2.1,1./(d*uDpr))*smoothstep(1e-5,4e-5,f*every); }
float trainedOn(int i){ return day(i).a; }
void main(){
  vec2 cell=floor(vAt+.5); float day=vAt.y*7.+vAt.x, left=${n(last)}+.5-day;
  // It ends with whole days while it is flat, as the map does, and along one line once there are hills.
  float past=mix(cell.y*7.+cell.x,day,uTall);
  if(past>${n(last)}+.5||past<${n(first)}-.5) discard;
  vec2 slope; vec3 here=land(vAt,slope); float kg=here.g;
  vec3 N=normalize(vec3(-slope.x*uTall/${n(ACROSS)},1.,slope.y*uTall/${n(ALONG)})), V=normalize(uEye-vPos);
  float dist=distance(vPos,uEye), fog=exp(-pow(dist/uFar,2.4));
  // As wide as the flat map to begin with. Then the weeks on either side come out of the dark.
  float side=1.-smoothstep(mix(${n(3.5 * ACROSS)},${n(4.35 * ACROSS)},uTall),mix(${n(3.55 * ACROSS)},${n(10.1 * ACROSS)},uTall),abs(vPos.x));

  // A heavy line in every ten, with finer ones between as they come near.
  float map=max(max(lines(kg,${n(step * 10)},1.5,3.),lines(kg,${n(step * 2)},1.,5.)*.5),max(lines(kg,${n(step)},1.,9.)*.3,lines(kg,${n(step / 2)},1.,13.)*.2));
  // While it is flat, the greys and the spacing of the drawings it rises from: \`drawYear\`, far and near.
  if(uTall<1.){
    float flat_=max(max(lines(kg,${n(step * 20)},1.2,3.)*.54,lines(kg,${n(step * 10)},1.2,22.)*.43),max(lines(kg,${n(step * 2)},1.,1.4)*.185,lines(kg,${n(step)},1.,4.)*.185));
    map=mix(flat_,map,uTall);
  }
  // A low sun from the left, and the outline of a hill where it turns away.
  float aside=max(0.,1.-abs(dot(N,V))), sun=vSun*uTall, rim=pow(aside,5.)*uTall;
  float ink=map*mix(1.,mix(.8,.32,sun),uTall)+pow(sun,1.7)*mix(.3,.62,smoothstep(.55,1.,aside))+rim*.14;
  // Days off are still water, and a day on its own is a pond: it never reaches a half.
  float water=lines(vPos.z+sin(vPos.x*1.3+vPos.z*2.)*.05,.22,1.,3.)*.3;
  ink=mix(ink,max(water,sun*.1),smoothstep(.24,.36,here.b)*uTall);
  ink=max(ink,(1.-smoothstep(.6,1.6,abs(here.b-.3)/max(fwidth(here.b),1e-5)/uDpr))*.8*uTall);

  // A dot for a day trained, as on the flat map, with a little dark round it.
  mat2 J=inverse(mat2(dFdx(vAt),dFdy(vAt)));
  float apart=length(J*(vAt-cell)+vec2(0.,uDot.y*uDpr))/uDpr, r=mix(uDot.x,clamp(24./dist,.8,3.6),uTall);
  float trained=trainedOn(int(cell.y)*7+int(cell.x))*mix(1.,smoothstep(3.,7.,min(length(J[0]),length(J[1]))/uDpr),uTall);
  ink*=1.-trained*(1.-smoothstep(r+1.2,r+3.,apart));
  ink=max(ink,trained*(1.-smoothstep(r-.6,r+.6,apart)));

  // The edge of the land is today. At the other end it comes out of the dark.
  float edge=(1.-smoothstep(.5,1.5,abs(left)/max(fwidth(left),1e-5)/uDpr))*uTall;
  side*=mix(1.,smoothstep(0.,9.,day-${n(first)}+.5),uTall);
  float solid=smoothstep(.03,.22,fog)*side;
  oInk=vec4(vec3(min(max(ink*fog,edge*.95)*side,solid)),solid);
}`;
  return [vertex, fragment];
}

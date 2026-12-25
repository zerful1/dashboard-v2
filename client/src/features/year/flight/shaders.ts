import { ACROSS, ALONG, type Ground } from "./ground";

/** GLSL takes 2 for a whole number and refuses it where it wants 2.0. */
const n = (v: number) => (Number.isInteger(v) ? `${v}.` : String(v));

/** The two halves of the drawing, for a land of this many days. */
export function shaders({ first, last, step }: Pick<Ground, "first" | "last" | "step">): [vertex: string, fragment: string] {
  const vertex = `#version 300 es
layout(location=0) in vec4 aAt; layout(location=1) in vec4 aUp; layout(location=2) in vec3 aCard;
uniform mat4 uView; uniform float uTall, uSide;
out vec2 vAt, vUphill; out vec3 vPos, vCard; out float vKilos, vUp, vSun;
void main(){
  vKilos=aAt.w; vUphill=aUp.xy; vUp=aUp.z; vSun=aUp.w*uTall; vCard=aCard;
  // The same land stands on either side, a week along. A cut face leans out by a hair, so nothing on it is quite upright.
  vAt=aAt.xy+uSide*vec2(7.,-1.)-max(aCard.z,0.)*.004*aUp.xy/max(length(aUp.xy),1e-6)*vec2(${n(1 / ACROSS)},${n(-1 / ALONG)});
  vPos=vec3((vAt.x-3.)*${n(ACROSS)},aAt.z*uTall,-vAt.y*${n(ALONG)});
  gl_Position=uView*vec4(vPos,1.);
}`;
  const fragment = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vAt, vUphill; in vec3 vPos, vCard; in float vKilos, vUp, vSun; out vec4 oInk;
uniform sampler2D uTrained; uniform vec3 uEye; uniform vec2 uDot; uniform float uDpr, uFar, uTall;
// A line at every \`every\`, w CSS px wide, gone where they would stand closer than \`least\` CSS px: so there are as many near as far. None on level land, where nobody has weighed in for a while: it would be all line, or specks.
float lines(float v, float every, float w, float least){
  v/=every; float f=fwidth(v), d=max(f,1e-5);
  return (1.-smoothstep(w*uDpr*.5-.5,w*uDpr*.5+.5,abs(fract(v-.5)-.5)/d))*smoothstep(least,least*2.1,1./(d*uDpr))*smoothstep(1e-5,4e-5,f*every);
}
// How white the card is here, under a low sun from the left. \`J\` is how the place on the land changes over the screen.
float card(float dist, mat2 J){
  float sheet=floor(vCard.y+.5), down=vCard.z, steep=max(length(vUphill),1e-6), odd=mod(sheet,2.);
  // How high a face is on the screen, and how far it is from one lip to the next, in CSS px. That one is worked out from the lie of the land: measured on the screen it would jump at every triangle, and leave the lips ragged.
  vec2 climb=vUphill*vec2(${n(ACROSS)},${n(-ALONG)})*J;
  float high=1./max(fwidth(down),1e-5)/uDpr, apart=1./max(abs(climb.x)+abs(climb.y),1e-6)/uDpr;
  // A face is bright, soft grey or black as it turns to the sun.
  float facing=dot(vUphill/steep,vec2(.93,-.37)), lit=smoothstep(-.35,-.15,facing)*.18+smoothstep(.38,.58,facing)*.74;
  // Time off is cut like any other land, but its faces stay dark: only the lips show, as still as water.
  float away=smoothstep(.24,.36,vCard.x);
  // The lip swells towards the light, and more so close by.
  float thick=mix(.9,2.2,lit)*clamp(9./dist,.85,1.35), shine=mix(.82,1.,lit);
  if(down>-.5){
    float ink=lit*mix(.55,1.,smoothstep(0.,.45,vSun))*(1.-.45*smoothstep(.55,1.,down))*mix(1.,.1,away);
    ink=max(ink,(1.-smoothstep(thick-.7,thick+.7,down*high))*shine*smoothstep(2.,4.,high));
    // Far off, where a face is finer than the eye, the sheets run together.
    return mix(lit*.15,ink,smoothstep(1.,4.5,high)*mix(1.,smoothstep(2.5,6.,high),odd))*mix(1.,.6,away);
  }
  float lip=(1.-smoothstep(thick-.75,thick+.75,(vUp-sheet)*apart))*shine*smoothstep(4.,13.,apart*mix(1.7,1.,odd));
  // The shadow where the next sheet up stands on this one, longer on the side away from the sun. Measured on the land: on the screen it would show every triangle.
  float under=smoothstep(0.,mix(.6,.25,lit),(sheet+1.-vUp)/steep);
  float top=(.085+.1*vSun)*mix(under,.7,smoothstep(14.,30.,dist));
  return max(mix(top,lines(vPos.z+sin(vPos.x*1.3+vPos.z*2.)*.05,.22,1.,3.)*.34,away),lip);
}
void main(){
  vec2 cell=floor(vAt+.5); float day=vAt.y*7.+vAt.x, whole=cell.y*7.+cell.x;
  // The year ends with whole days while it is flat, as the map does, and along one soft line once there are hills: today, \`left\` CSS px on from here. At its other end it comes out of the dark.
  float left=(${n(last)}+.5-day)/max(fwidth(day),1e-5)/uDpr, edge=1.-smoothstep(.5,1.5,abs(left));
  float here=mix(whole>${n(last)}+.5||whole<${n(first)}-.5?0.:1.,smoothstep(0.,9.,day-${n(first)}+.5)*(left<0.?edge:1.),uTall);
  float dist=distance(vPos,uEye), fog=exp(-pow(dist/uFar,2.4));
  // As wide as the flat map to begin with. Then the weeks on either side come out of the dark.
  float side=1.-smoothstep(mix(${n(3.5 * ACROSS)},${n(4.35 * ACROSS)},uTall),mix(${n(3.55 * ACROSS)},${n(10.1 * ACROSS)},uTall),abs(vPos.x));

  mat2 J=mat2(dFdx(vAt),dFdy(vAt));
  float ink=card(dist,J);
  // While it is flat, the greys and the spacing of the drawings it rises from: \`drawYear\`, far and near.
  if(uTall<1.) ink=mix(max(max(lines(vKilos,${n(step * 20)},1.2,3.)*.54,lines(vKilos,${n(step * 10)},1.2,22.)*.43),max(lines(vKilos,${n(step * 2)},1.,1.4)*.185,lines(vKilos,${n(step)},1.,4.)*.185)),ink,uTall);

  // A dot for a day trained, as on the flat map, with a little dark round it. None on a cut face, which stands on no day.
  if(vCard.z<-.5){
    J=inverse(J);
    float apart=length(J*(vAt-cell)+vec2(0.,uDot.y*uDpr))/uDpr, r=mix(uDot.x,clamp(24./dist,.8,3.6),uTall);
    float trained=texelFetch(uTrained,ivec2(whole,0),0).r*mix(1.,smoothstep(3.,7.,min(length(J[0]),length(J[1]))/uDpr),uTall);
    ink*=1.-trained*(1.-smoothstep(r+1.2,r+3.,apart));
    ink=max(ink,trained*(1.-smoothstep(r-.6,r+.6,apart)));
  }

  float solid=smoothstep(.03,.22,fog)*side*here;
  // Last of all: how fast anything changes over the screen can't be known beside a pixel that has already gone.
  if(solid<.004) discard;
  oInk=vec4(vec3(min(max(ink*fog,edge*uTall*.95)*side*here,solid)),solid);
}`;
  return [vertex, fragment];
}

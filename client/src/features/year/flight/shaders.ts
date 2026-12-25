import { ACROSS, ALONG, type Ground } from "./ground";

/** GLSL takes 2 for a whole number and refuses it where it wants 2.0. */
const n = (v: number) => (Number.isInteger(v) ? `${v}.` : String(v));

/** What the land and all that stands on it are told, and how they fade alike. */
const SHARED = `#version 300 es
precision highp float;
uniform mat4 uView; uniform vec3 uEye; uniform vec2 uSize, uDot; uniform float uDpr, uFar, uTall, uSide;
// How far a step over the land goes on the screen from a place there, in CSS px.
vec2 goes(vec3 by, vec4 at){ vec4 to=uView*vec4(by,0.); return (to.xy*at.w-at.xy*to.w)/(at.w*at.w)*uSize*.5; }
float fogAt(vec3 at){ return exp(-pow(distance(at,uEye)/uFar,2.4)); }
// As wide as the flat map to begin with. Then the weeks on either side come out of the dark.
float sideAt(vec3 at){ return 1.-smoothstep(mix(${n(3.5 * ACROSS)},${n(4.35 * ACROSS)},uTall),mix(${n(3.55 * ACROSS)},${n(10.1 * ACROSS)},uTall),abs(at.x)); }
float solidAt(float fog){ return smoothstep(.03,.22,fog); }
vec3 placeAt(vec2 at, float high){ return vec3((at.x-3.)*${n(ACROSS)},high*uTall,-at.y*${n(ALONG)}); }
// Something that stands there. A hill in front hides it, but not the card it is on nor the next step up, though both come nearer than its middle: so it stands a little nearer still.
vec4 standing(vec3 at, float by){ return uView*vec4(mix(at,uEye,by+.5/distance(at,uEye)),1.); }
`;

type Halves = [vertex: string, fragment: string];

/** The drawing of the land, of the dots on it and of the poles under its names, for a land of this many days and card this thick. */
export function shaders({ first, last, step }: Pick<Ground, "first" | "last" | "step">, thick: number): Record<"land" | "dots" | "poles", Halves> {
  const vertex = `${SHARED}
layout(location=0) in vec4 aAt; layout(location=1) in vec4 aUp; layout(location=2) in vec3 aCard;
out vec2 vAt, vUphill; out vec3 vPos, vCard; out float vKilos, vUp, vSun, vHigh;
void main(){
  vKilos=aAt.w; vUphill=aUp.xy; vUp=aUp.z; vSun=aUp.w*uTall; vCard=aCard;
  // The same land stands on either side, a week along. A cut face leans out by a hair, so nothing on it is quite upright.
  vAt=aAt.xy+uSide*vec2(7.,-1.)-max(aCard.z,0.)*.004*aUp.xy/max(length(aUp.xy),1e-6)*vec2(${n(1 / ACROSS)},${n(-1 / ALONG)});
  vPos=placeAt(vAt,aAt.z);
  gl_Position=uView*vec4(vPos,1.);
  // How high a face is on the screen, square to its lip. Known here and not measured there, where it would jump at every bend and leave the lip with teeth.
  vec2 lip=goes(vec3(-aUp.y,0.,aUp.x),gl_Position), face=goes(vec3(0.,${n(thick)}*uTall,0.),gl_Position);
  vHigh=abs(lip.x*face.y-lip.y*face.x)/max(length(lip),1e-6);
}`;
  const fragment = `${SHARED}
in vec2 vAt, vUphill; in vec3 vPos, vCard; in float vKilos, vUp, vSun, vHigh; out vec4 oInk;
// A line at every \`every\`, w CSS px wide, gone where they would stand closer than \`least\` CSS px: so there are as many near as far. None on level land, where nobody has weighed in for a while: it would be all line, or specks.
float lines(float v, float every, float w, float least){
  v/=every; float f=fwidth(v), d=max(f,1e-5);
  return (1.-smoothstep(w*uDpr*.5-.5,w*uDpr*.5+.5,abs(fract(v-.5)-.5)/d))*smoothstep(least,least*2.1,1./(d*uDpr))*smoothstep(1e-5,4e-5,f*every);
}
// Time off, from close by as still water. Where its lines would run together, or be cut short by one lip after another, it is as grey as they are on the whole: black would look like a hole.
float water(float apart){
  float v=(vPos.z+sin(vPos.x*1.3+vPos.z*2.)*.05)/.22, d=max(fwidth(v),1e-5);
  return mix(.055,(1.-smoothstep(.5*uDpr-.5,.5*uDpr+.5,abs(fract(v-.5)-.5)/d))*.34,smoothstep(3.,6.3,1./(d*uDpr))*smoothstep(28.,70.,apart));
}
// How white the card is here, under a low sun from the left. \`J\` is how the place on the land changes over the screen.
float card(float dist, mat2 J){
  float sheet=floor(vCard.y+.5), down=vCard.z, steep=max(length(vUphill),1e-6), odd=mod(sheet,2.);
  // How far it is from one lip to the next, in CSS px, by the lie of the land: this too would jump, at every triangle.
  vec2 climb=vUphill*vec2(${n(ACROSS)},${n(-ALONG)})*J;
  float apart=1./max(abs(climb.x)+abs(climb.y),1e-6)/uDpr;
  // Where a lip turns on nearly level land its direction isn't known, and the face would seem to have no height: never less than half of what it measures.
  float high=max(vHigh,.5/max(fwidth(down),1e-5)/uDpr);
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
    float clear=smoothstep(1.,4.5,high)*mix(1.,smoothstep(2.5,6.,high),odd);
    return mix(lit*.15,ink,mix(1.,clear,smoothstep(6.,14.,dist)))*mix(1.,.6,away);
  }
  float lip=(1.-smoothstep(thick-.75,thick+.75,(vUp-sheet)*apart))*shine*smoothstep(4.,13.,apart*mix(1.7,1.,odd));
  // The shadow where the next sheet up stands on this one, longer on the side away from the sun. Measured on the land: on the screen it would show every triangle.
  float under=smoothstep(0.,mix(.6,.25,lit),(sheet+1.-vUp)/steep);
  float top=(.085+.1*vSun)*mix(under,.7,smoothstep(14.,30.,dist));
  return max(mix(top,water(apart),away),lip);
}
void main(){
  vec2 cell=floor(vAt+.5); float day=vAt.y*7.+vAt.x, whole=cell.y*7.+cell.x;
  // The year ends with whole days while it is flat, as the map does, and along one soft line once there are hills: today, \`left\` CSS px on from here. At its other end it comes out of the dark.
  float left=(${n(last)}+.5-day)/max(fwidth(day),1e-5)/uDpr, edge=1.-smoothstep(.5,1.5,abs(left));
  float here=mix(whole>${n(last)}+.5||whole<${n(first)}-.5?0.:1.,smoothstep(0.,9.,day-${n(first)}+.5)*(left<0.?edge:1.),uTall);
  float dist=distance(vPos,uEye), fog=fogAt(vPos), side=sideAt(vPos);

  float ink=card(dist,mat2(dFdx(vAt),dFdy(vAt)));
  // While it is flat, the greys and the spacing of the drawings it rises from: \`drawYear\`, far and near.
  if(uTall<1.) ink=mix(max(max(lines(vKilos,${n(step * 20)},1.2,3.)*.54,lines(vKilos,${n(step * 10)},1.2,22.)*.43),max(lines(vKilos,${n(step * 2)},1.,1.4)*.185,lines(vKilos,${n(step)},1.,4.)*.185)),ink,uTall);

  float solid=solidAt(fog)*side*here;
  // Last of all: how fast anything changes over the screen can't be known beside a pixel that has already gone.
  if(solid<.004) discard;
  // Today's edge comes up as it comes near. From months away only bits of it would show.
  float rim=edge*uTall*.95*(1.-smoothstep(13.,30.,dist));
  oInk=vec4(vec3(min(max(ink*fog,rim)*side*here,solid)),solid);
}`;
  // A dot for each day trained, as on the flat map, with a little dark round it. Drawn over the land, so it stays whole where a lip runs through it.
  const day = `${SHARED}
layout(location=0) in vec3 aDay;
out float vRound; out vec2 vInk;
void main(){
  vec3 pos=placeAt(aDay.xy+uSide*vec2(7.,-1.),aDay.z);
  gl_Position=standing(pos,.04);
  gl_Position.y-=uDot.y/uSize.y*2.*gl_Position.w;
  vRound=mix(uDot.x,clamp(24./distance(pos,uEye),.8,3.6),uTall);
  gl_PointSize=(vRound+3.)*2.*uDpr;
  // Gone where they would run together, and where the land itself is.
  vec4 there=uView*vec4(pos,1.);
  float clear=smoothstep(3.,7.,min(length(goes(vec3(${n(ACROSS)},0.,0.),there)),length(goes(vec3(0.,0.,${n(ALONG)}),there)))), fog=fogAt(pos), solid=solidAt(fog);
  vInk=vec2(min(fog,solid),solid)*sideAt(pos)*mix(1.,clear*smoothstep(0.,9.,aDay.y*7.+aDay.x-${n(first)}+.5),uTall);
}`;
  const dot = `${SHARED}
in float vRound; in vec2 vInk; out vec4 oInk;
void main(){
  float apart=length(gl_PointCoord-.5)*(vRound+3.)*2.;
  vec2 ink=vInk*(1.-smoothstep(vRound+vec2(-.6,1.2),vRound+vec2(.6,3.),vec2(apart)));
  if(ink.y<.004) discard;
  oInk=vec4(vec3(ink.x),ink.y);
}`;
  // A pole goes up from its day to its name, as far away as the day is: so a hill in front hides its foot too, and it never seems to stand on that hill. How far aside and up are in CSS px.
  const pole = `${SHARED}
layout(location=0) in vec3 aDay; layout(location=1) in vec3 aPole;
out float vInk;
void main(){
  gl_Position=standing(placeAt(aDay.xy,aDay.z),.05);
  gl_Position.xy+=aPole.xy/uSize*2.*gl_Position.w;
  // One that goes down, to a name that hangs under its day, is in front of the land.
  if(aPole.y<0.) gl_Position.z=-gl_Position.w;
  vInk=aPole.z*.75;
}`;
  const line = `${SHARED}
in float vInk; out vec4 oInk;
void main(){ oInk=vec4(vInk); }`;
  return { land: [vertex, fragment], dots: [day, dot], poles: [pole, line] };
}

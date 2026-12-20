/*
 * SIGNAL • 30 fps reel motion measured against the four local 960×720 clips.
 * The shared number strip runs 0…9 downwards. Each column has its own clock.
 * Positions are in rows, unwrapped so that changing the symbols or seeking
 * doesn't reset the strip when 9 crosses 0. Beyond the legible frames the
 * curves extrapolate the acceleration into the long-exposure streaks.
 */
const pitch = 520;
const firstDigit = { EZ: 0, HD: 4, IN: 7, AT: 8 };
// [film frame, position in rows] starting with the units column.
const tracks = [
  [
    [160,.008],[166,.015],[169,.0256],[170,.020],[171,.0378],[176,.0878],
    [184,.2106],[192,.3884],[200,.6249],[208,.9232],[212,1.0891],
    [218,1.3765],[222,1.5893],[225,1.7828],[228,2.0214],[232,2.4377],
    [236,2.9465],[240,3.5319],[244,4.2072],[248,4.9759],[252,5.8192],
    [256,6.7359],[260,7.7351],[264,8.8104],[268,9.9504],[272,11.1605],
    [276,12.4537],[278,13.1281],[280,13.9598],[284,15.7344],[288,17.670],
    [292,19.775],[296,22.033],[300,24.532],[304,27.198],[308,30.087],[310,31.665],
    [312,33.247],[316,36.628],[320,40.261],[324,44.182],[328,48.437],
    [332,53.02],[342,66.6],[352,83.4],[366,114.9],[380,159.5]
  ], [
    [160,.994],[166,.999],[169,1.0076],[170,1.0014],[171,1.0163],
    [176,1.0536],[184,1.1374],[192,1.2342],[200,1.3472],[208,1.4723],
    [216,1.6128],[221,1.7066],[224,1.7956],[228,1.9675],[232,2.1792],
    [236,2.4438],[240,2.7612],[244,3.1264],[248,3.5559],[252,4.026],
    [256,4.571],[260,5.169],[264,5.8469],[268,6.5761],[272,7.3809],
    [276,8.2586],[278,8.7351],[280,9.3135],[284,10.6129],[288,12.0779],
    [292,13.7626],[296,15.6691],[300,17.8394],[304,20.2898],[308,23.1162],
    [312,26.3542],[316,30.06],[320,34.385],[324,39.402],[328,45.415],
    [332,52.94],[340,71.9],[350,103.1],[364,160.8],[380,245]
  ], [
    [262,.49],[268,.595],[272,.6613],[276,.736],[278,.801],[282,1.002],
    [286,1.277],[290,1.672],[294,2.16],[298,2.759],[302,3.494],[306,4.365],
    [310,5.398],[314,6.643],[318,8.086],[322,9.809],[326,11.80],[330,14.105],
    [334,16.83],[338,19.91],[342,23.666],[346,27.999],[350,33.12],
    [354,39.319],[358,46.898],[364,61.2],[372,86.1],[380,117.2]
  ], [
    [309,.46],[315,.65],[318,.74],[320,.85],[323,1.03],[326,1.32],
    [329,1.732],[332,2.229],[336,3.038],[340,4.054],[344,5.34],[348,6.912],
    [352,8.808],[354,9.86],[356,11.072],[360,13.78],[364,17.01],[367,19.84],[369,21.985],
    [372,25.539],[376,31.216],[380,37.84]
  ], [
    [343,.43],[350,.73],[354,.99],[358,1.49],[361,2.0],[364,2.69],
    [367,3.50],[369,4.12],[370,4.53],[373,5.71],[376,7.18],[380,9.46]
  ]
];
// [frame, unit centre, column spacing, glyph width relative to rest]
const layout = [
  [160,616,287,1],[196,616,285.5,1],[216,618,284,1],[228,621,283,1],
  [244,626,281,1],[260,636,280,1],[272,647,282,.995],[280,657,282,.992],
  [290,674,280,.985],[300,699,279,.98],[306,721,277,.975],[312,755,275,.965],
  [318,793,273,.95],[323,820,268,.935],[330,850,263,.916],[336,865,254,.89],
  [344,884,246,.865],[352,897,240,.84],[360,908,236,.82],[370,918,232,.808],
  [380,924,229,.8],[399,930,229,.789],[416,930,229,.789]
];
// [frame, total shutter travel in pixels] for each column. The renderer
// integrates the glyphs symmetrically over +/- half this distance.
const shutters = [
  [[160,0],[185,8],[210,18],[222,30],[240,70],[260,99],[277,126],[284,159],
    [302,212],[312,274],[325,378],[334,440],[350,600],[366,820],[380,1150]],
  [[160,0],[200,8],[222,15],[240,42],[260,70],[276,91],[284,123],[300,190],
    [312,281],[320,375],[328,540],[340,780],[355,1120],[380,1820]],
  [[262,6],[276,14],[286,40],[302,89],[318,130],[330,198],[338,277],
    [350,450],[358,616],[369,878],[380,1260]],
  [[309,8],[320,26],[330,71],[340,112],[350,145],[357,193],[368,354],[380,591]],
  [[343,8],[355,41],[365,88],[380,204]]
];
const entrances = [
  null, null,
  [[262,0],[265,.075],[268,.26],[270,.56],[272,.82],[276,1]],
  [[309,0],[312,.22],[316,.63],[321,1]],
  [[343,0],[347,.24],[353,.7],[358,1]]
];

// Cubic interpolation with centred derivatives keeps motion continuous at
// display refresh rates above the 30 fps source rate.
function curve(keys, frame, field = 1) {
  if (frame <= keys[0][0]) return keys[0][field];
  const last = keys.length - 1;
  if (frame >= keys[last][0]) return keys[last][field];
  let i = 0;
  while (keys[i + 1][0] < frame) i++;
  const a = keys[Math.max(0,i-1)], b = keys[i], c = keys[i+1], d = keys[Math.min(last,i+2)];
  const span = c[0] - b[0], t = (frame - b[0]) / span;
  const left = span * (c[field] - a[field]) / (c[0] - a[0]);
  const right = span * (d[field] - b[field]) / (d[0] - b[0]);
  return b[field] + (c[field]-b[field])*t*t*(3-2*t)
    + t*(1-t)*((1-t)*left-t*right);
}

// Past the last measured key, continue with its exact tangent. Each reel
// accelerates to a different cruise speed in rows per frame. Fractional
// speeds keep the row edges moving at 30 Hz, even during the final flash.
const fifthLead = [[0,0],[3,.30],[6,.72],[9,1.33],[12,1.65],[20,.8],[30,0]];
const cruise = [5.31, 6.23, 5.39, 4.27, 3.36];
function reelState(place, frame) {
  const keys = tracks[place];
  const [end, phase] = keys[keys.length-1];
  if (frame <= end) return {phase:curve(keys,frame), blur:curve(shutters[place],frame)};
  const [previous, start] = keys[keys.length-2];
  const speed = (phase-start)/(end-previous);
  const dt = frame-end, duration = 36;
  const u = Math.min(1, dt/duration);
  // Integral of smoothstep, then constant velocity. No state on seek.
  const ramp = duration*u*u*u*(1-u/2) + Math.max(0,dt-duration);
  const delta = cruise[place]-speed;
  const velocity = speed + delta*u*u*(3-2*u);
  // The fifth reel catches up sooner, while its glyphs are still visible.
  const lead=place===4 ? curve(fifthLead,dt) : 0;
  return {
    phase: phase + speed*dt + delta*ramp + lead,
    blur: curve(shutters[place],end)*velocity/speed
  };
}

function clock(frame,place,design){
  if(!design||!place||frame<=164)return frame;
  const elapsed=frame-164;
  const change=Math.max(-.8,Math.min(.8,(design.placeRatio-.25)*1.4));
  const ramp=Math.max(10,design.speedConverge*30);
  const delay=(design.placeStagger-.32)*30*place;
  return 164+Math.max(0,elapsed+(change*ramp-delay+6.7*30-ramp)*
    (1-Math.exp(-elapsed/ramp))*Math.min(1,place*.7));
}
function smooth(t){
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}
// Slower, newly arrived reels stretch before dissolving into streaks.
// Scale the strip about its centre, including row spacing and shutter travel.
function stripGeometry(frame,delta,blur,trail){
  const travel=blur*trail*(1+.85*smooth((frame-344)/50));
  const stretch=1+.18*smooth((frame-339)/14)*(1-smooth((frame-373)/16))*
    (1-smooth((travel-230)/440))*smooth(travel/90);
  return {y:360+delta*pitch*stretch,pitch:pitch*stretch,stretch,travel,blur};
}
function sample(preset, frame, rollSpeed = 1, design, trail=(design?.motionBlur??1.75)/1.75) {
  const layoutFrame=design && frame>262 ? 262+(frame-262)*3.7/Math.max(.1,design.pushDuration) : frame;
  const x0 = curve(layout, layoutFrame), step = curve(layout, layoutFrame, 2);
  const widthScale = curve(layout, layoutFrame, 3);
  const columns = [];
  const count=design?Math.max(5,Math.min(10,Math.round(design.finalColumns))):tracks.length;
  for (let i=0; i<count; i++) {
    const track=Math.min(i,tracks.length-1);
    const delay=design?(design.revealStagger-.28)*30*Math.max(0,i-2)+Math.max(0,i-4)*10:0;
    const alpha = entrances[track] ? Math.min(1,curve(entrances[track],layoutFrame-delay)) : 1;
    if (alpha <= 0) break;
    const state = reelState(track,clock(frame,i,design)-Math.max(0,i-4)*4);
    // Scale distance from the resting symbol, keeping the entrance,
    // horizontal push and flash cues on the original soundtrack clock.
    const origin = i === 1 ? 1 : 0;
    const phase = rollSpeed === 1 ? state.phase : origin + (state.phase-origin)*rollSpeed;
    const blur = state.blur*rollSpeed;
    const nearest = Math.round(phase);
    const offset = nearest - (i === 1 ? 1 : 0);
    const digit = (nearest + (i === 0 ? firstDigit[preset] ?? 0 : 0)) % 10;
    columns.push({
      x:x0-step*i, widthScale, offset, digit, alpha,
      ...stripGeometry(frame,nearest-phase,blur,trail)
    });
  }
  return columns;
}
// Three- and four-character titles have all their places from frame one.
// Higher places follow progressively slower clocks, independently of the
// fade-in of the extra columns used in the two-digit reference.
function titleColumns(count,frame,rollSpeed=1,design,trail=(design?.motionBlur??1.75)/1.75) {
  const extra=sample('EZ',frame,rollSpeed,design,trail);
  const columns=extra.slice(0,Math.min(2,count));
  for(let i=2;i<count;i++){
    const rate=.82**(i-1);
    const {phase,blur}=reelState(1,164+(clock(frame,i,design)-164)*rate);
    const rows=(phase-1)*rollSpeed, offset=Math.round(rows);
    columns.push({offset,alpha:1,widthScale:columns[0].widthScale,
      ...stripGeometry(frame,offset-rows,blur*rollSpeed*rate,trail)});
  }
  if(design && frame>262){
    if(count===1)extra[1].alpha=Math.min(1,(frame-262)/30);
    columns.push(...extra.slice(count));
  }
  return columns;
}

export { sample, titleColumns };

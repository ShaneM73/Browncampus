// 3D world for "December 13 at Brown". Units are metres; x = east, z = south.
// Origin is Barus & Holley. Terrain, footprints, heights, streets, paths and trees come from open map data
// (campus.json, ground.png); facades, roofs, interiors and props are generated here.
import * as THREE from 'three';

const { PI, sin, cos, abs, min, max, floor, round } = Math;
const rad = d => d * PI / 180, mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const col = h => new THREE.Color(h);

/* ---------- shared uniforms ---------- */
const U = { uNight: { value: 0 }, uSnow: { value: 0 }, uTime: { value: 0 }, uSky: { value: col('#8fb0d0') }, uLit: { value: .5 }, uMask: { value: null } };

/* ---------- terrain: USGS lidar elevations on a 6 m grid ---------- */
let TR = null;
export function H(x, z) { // same triangles as the mesh, so things sit exactly on it
  const { x0, z0, s, nx, nz, h } = TR; let u = min(nx - .001, max(0, (x - x0) / s)), v = min(nz - .001, max(0, (z - z0) / s));
  const i = floor(u), j = floor(v), k = nx + 1; u -= i; v -= j;
  const a = h[j * k + i], b = h[j * k + i + 1], c = h[(j + 1) * k + i], d = h[(j + 1) * k + i + 1];
  return (u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) / 10;
}
// Barus & Holley stands 5.6 degrees off grid: u runs along the slab, v toward Manning Walk
const A = rad(5.6), cA = cos(A), sA = sin(A);
export const bh = (u, v) => [u * cA + v * sA, -u * sA + v * cA];

/* ---------- one material for everything built ----------
   aP = (bay width, floor height, style, seed); uv is in metres on the wall.
   styles: 0 clapboard, 1 brick + sash windows, 2 ribbon glass, 3 curtain wall, 4 slot windows,
           5 plain, 6 asphalt, 7 blank brick, 8 ground, 9 paving, 10 stone */
const GLSL = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return ns(p)*.5+ns(p*2.1)*.3+ns(p*4.7)*.2;}
float bx(float x,float h,float w){return smoothstep(h+w,h-w,abs(x-.5));}
float ln(float x,float t,float w){x=abs(fract(x)-.5);return smoothstep(.5-t-w,.5-t+w,x)*clamp(1.-w*2.5,0.,1.);}`;
function built(opt = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0, ...opt });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aP; attribute vec2 aUV; flat varying vec4 vP; varying vec2 vM; varying vec3 vWP,vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vP=aP; vM=aUV; vWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normalize(mat3(modelMatrix)*normal);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uNight,uSnow,uLit; uniform sampler2D uMask; uniform vec3 uSky; flat varying vec4 vP; varying vec2 vM; varying vec3 vWP,vWN; ${GLSL}
      vec3 gE; float gR;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      gE=vec3(0.); gR=.9; float pave=0.; float st=floor(vP.z+.5); vec3 C=diffuseColor.rgb;
      vec2 cell=vM/max(vP.xy,vec2(.01)), id=floor(cell), f=fract(cell); vec2 w=max(fwidth(cell)*.7,vec2(.004)); w=min(w,vec2(.5));
      C*=.93+.14*fb(vWP.xz*.35+vWP.y*.5);
      if(st<.5){ C*=1.-.16*ln(vM.y/.16,.1,fwidth(vM.y/.16)); }
      if(abs(st-1.)<.5||abs(st-7.)<.5){ float r=floor(vM.y/.075); vec2 b=vec2(vM.x/.22+mod(r,2.)*.5,vM.y/.075); vec2 bw=fwidth(b);
        float near=clamp(1.-max(bw.x,bw.y)*1.2,0.,1.); C*=mix(1.,.82+.36*h21(floor(b)),near);
        C=mix(C,vec3(.62,.58,.53),.55*max(ln(b.x,.04,bw.x),ln(b.y,.08,bw.y))*near); C=mix(C,vec3(.50,.43,.37),.2*(1.-near)); }
      if(abs(st-10.)<.5){ vec2 b=vec2(vM.x/.9+mod(floor(vM.y/.42),2.)*.5,vM.y/.42); vec2 bw=fwidth(b); float near=clamp(1.-max(bw.x,bw.y),0.,1.);
        C*=mix(1.,.86+.28*h21(floor(b)),near); C*=1.-.3*max(ln(b.x,.015,bw.x),ln(b.y,.03,bw.y))*near; }
      float hw=0.,hh=0.,cy=.5;
      if(st<.5){hw=.17;hh=.25;} else if(st<1.5){hw=.19;hh=.29;} else if(st<2.5){hw=.46;hh=.31;cy=.56;} else if(st<3.5){hw=.47;hh=.43;} else if(st<4.5){hw=.13;hh=.46;}
      else if(abs(st-10.)<.5){hw=.16;hh=.33;}
      if(hw>0.&&vP.x>.02&&abs(vWN.y)<.4){
        float yy=f.y-cy+.5, m=bx(f.x,hw,w.x)*bx(yy,hh,w.y);
        if(st<1.5||st>9.5){ float t=bx(f.x,hw+.05,w.x)*bx(yy,hh+.045,w.y); C=mix(C,vec3(.80,.78,.74),t*(1.-m)*.85); }
        float mul=st<1.5||st>9.5?max(1.-bx(fract(f.x),.012,w.x)*0.,0.):1.;
        float bar=(st<1.5||st>9.5)?max(bx(f.x,.012,w.x),bx(yy,.016,w.y))*clamp(1.-w.x*6.,0.,1.):0.;
        vec3 V=normalize(vWP-cameraPosition); float fr=pow(1.-abs(dot(V,vWN)),3.);
        vec3 g=mix(vec3(.035,.045,.055),uSky*.75,.25+.6*fr);
        float r=h21(id+vP.w*17.3), on=step(r,uLit*(st>1.5&&st<4.5?1.15:.85));
        float blind=step(.55,h21(id*1.7+vP.w))*step(1.-h21(id+3.1)*.7,f.y);
        C=mix(C,g,m*(1.-bar)); C=mix(C,vec3(.7),m*bar*.8);
        vec3 warm=mix(vec3(1.,.62,.30),vec3(1.,.86,.64),h21(id*2.3+vP.w)); if(st>1.5&&st<4.5) warm=mix(vec3(1.,.84,.6),vec3(.86,.95,1.),h21(id*2.3+vP.w)*.7);
        gE=warm*m*(1.-bar*.8)*on*uNight*(.35+.75*h21(id+9.))*(1.-.45*blind)*(.75+.35*f.y)*1.25;
        gR=mix(.9,.18,m);
      }
      if(abs(st-6.)<.5){ C*=.85+.3*fb(vWP.xz*1.7); float a=abs(vM.x); float d=fwidth(vM.x);
        float yl=smoothstep(.07+d,.07,abs(a-.16))*clamp(1.-d*3.,0.,1.); C=mix(C,vec3(.62,.46,.12),yl*.8*step(8.5,vP.x)); gR=.75; }
      if(abs(st-8.)<.5){ float n=fb(vWP.xz*.11), q=fb(vWP.xz*1.9); C=mix(vec3(.165,.155,.085),vec3(.235,.195,.12),n)*(.7+.6*q); gR=1.;
        vec2 mu=(vWP.xz-vec2(-660.,-420.))/820.; if(mu.x>0.&&mu.y>0.&&mu.x<1.&&mu.y<1.){ vec3 k=texture2D(uMask,mu).rgb; C=mix(C,mix(vec3(.12,.145,.06),vec3(.19,.18,.09),n)*(.7+.6*q),k.b); C=mix(C,vec3(.075,.077,.08)*(.85+.3*q),k.g); C=mix(C,vec3(.36,.335,.305)*(.85+.25*q),k.r); pave=max(k.r,k.g); } }
      if(abs(st-9.)<.5){ vec2 b=vWP.xz/1.5; vec2 bw=fwidth(b); C*=1.-.25*max(ln(b.x,.01,bw.x),ln(b.y,.01,bw.y)); }
      float up=smoothstep(.35,.8,vWN.y); float cov=uSnow*up;
      if(abs(st-6.)<.5){ float tr=smoothstep(.25,.9,abs(fract(abs(vM.x)/1.9)-.5)*2.); cov*=mix(.25,.85,tr*fb(vWP.xz*.6)*1.3); }
      else if(abs(st-9.)<.5) cov*=.35+.6*fb(vWP.xz*.5); else cov*=(.72+.5*fb(vWP.xz*.25))*(1.-pave*(.75-.5*fb(vWP.xz*.5)));
      C=mix(C,vec3(.80,.84,.90)*(.94+.1*fb(vWP.xz*.8)),clamp(cov,0.,1.)); gR=mix(gR,.95,cov);
      diffuseColor.rgb=C;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gE;');
  };
  return m;
}
// simpler variant for instanced props: only collects snow on top
function prop(opt) {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, ...opt });
  m.onBeforeCompile = s => {
    s.uniforms.uSnow = U.uSnow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 wn=normal;
      #ifdef USE_INSTANCING
      wn=mat3(instanceMatrix)*wn;
      #endif
      vUp=normalize(mat3(modelMatrix)*wn).y;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; varying float vUp;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),uSnow*smoothstep(.3,.8,vUp)*.9);');
  };
  return m;
}

/* ---------- geometry collector ---------- */
class Mesh3 {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.a = []; this.at(); }
  at(x = 0, z = 0, r = 0) { this.o = [x, z, cos(r), sin(r)]; this.id = !x && !z && !r; return this; } // local frame for what follows
  w(q) { if (this.id) return q; const [x, z, c, s] = this.o; return [x + q[0] * c + q[2] * s, q[1], z - q[0] * s + q[2] * c]; }
  tri(A, B, C, c, P, ua, ub, uc) {
    A = this.w(A); B = this.w(B); C = this.w(C);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.p.push(...A, ...B, ...C); for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.a.push(...P); }
    this.u.push(...ua, ...ub, ...uc);
  }
  quad(A, B, C, D, c, P, w, h) { this.tri(A, B, C, c, P, [0, 0], [w, 0], [w, h]); this.tri(A, C, D, c, P, [0, 0], [w, h], [0, h]); }
  // box standing on y, centred on x,z, turned by r
  box(x, y, z, w, h, d, c, P = [0, 0, 5, 0], o = {}) {
    c = c.isColor ? c : col(c); const r = o.r || 0, cr = cos(r), sr = sin(r);
    const q = (a, b, e) => [x + a * cr + e * sr, y + b, z - a * sr + e * cr], W = w / 2, D = d / 2;
    const fit = L => P[0] ? [L / max(1, round(L / P[0])), h / max(1, round(h / P[1])), P[2], P[3]] : P;
    this.quad(q(-W, 0, D), q(W, 0, D), q(W, h, D), q(-W, h, D), c, fit(w), w, h);
    this.quad(q(W, 0, -D), q(-W, 0, -D), q(-W, h, -D), q(W, h, -D), c, fit(w), w, h);
    this.quad(q(W, 0, D), q(W, 0, -D), q(W, h, -D), q(W, h, D), c, fit(d), d, h);
    this.quad(q(-W, 0, -D), q(-W, 0, D), q(-W, h, D), q(-W, h, -D), c, fit(d), d, h);
    if (!o.open) { const t = o.top ? col(o.top) : c; this.quad(q(-W, h, D), q(W, h, D), q(W, h, -D), q(-W, h, -D), t, [0, 0, 5, 0], w, d); }
    if (o.under) this.quad(q(-W, 0, -D), q(W, 0, -D), q(W, 0, D), q(-W, 0, D), c, [0, 0, 5, 0], w, d);
  }
  // pitched roof; hip > 0 pulls the ridge in
  roof(x, y, z, w, h, d, c, wall, hip = 0, along = 'x') {
    c = col(c); const o = .5, s = along === 'x', L = (s ? w : d) / 2 + o, K = (s ? d : w) / 2 + o, R = L - hip;
    const q = (a, b, e) => s ? [x + a, y + b, z + e] : [x + e, y + b, z - a], P = [0, 0, 5, 0];
    this.quad(q(-L, 0, K), q(L, 0, K), q(R, h, 0), q(-R, h, 0), c, P, 2 * L, K); this.quad(q(L, 0, -K), q(-L, 0, -K), q(-R, h, 0), q(R, h, 0), c, P, 2 * L, K);
    const e = hip ? c : col(wall); this.tri(q(L, 0, K), q(L, 0, -K), q(R, h, 0), e, P, [0, 0], [1, 0], [0, 1]); this.tri(q(-L, 0, -K), q(-L, 0, K), q(-R, h, 0), e, P, [0, 0], [1, 0], [0, 1]);
  }
  cyl(x, y, z, r0, r1, h, c, n = 12, P = [0, 0, 5, 0]) {
    c = c.isColor ? c : col(c); for (let i = 0; i < n; i++) {
      const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI;
      this.quad([x + r0 * sin(a), y, z + r0 * cos(a)], [x + r0 * sin(b), y, z + r0 * cos(b)], [x + r1 * sin(b), y + h, z + r1 * cos(b)], [x + r1 * sin(a), y + h, z + r1 * cos(a)], c, P, 1, h);
      if (r1 > .01) this.tri([x, y + h, z], [x + r1 * sin(a), y + h, z + r1 * cos(a)], [x + r1 * sin(b), y + h, z + r1 * cos(b)], c, P, [0, 0], [0, 0], [0, 0]);
    }
  }
  // footprint extruded between two heights; p is a flat [x,z,...] ring
  walls(p, y0, y1, c, P) {
    c = c.isColor ? c : col(c); const n = p.length / 2, h = y1 - y0; for (let i = 0; i < n; i++) {
      const a = [p[2 * i], p[2 * i + 1]], j = (i + 1) % n, b = [p[2 * j], p[2 * j + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const Q = P[0] && L > P[0] * .7 ? [L / max(1, round(L / P[0])), h / max(1, round(h / P[1])), P[2], P[3] + i] : [0, 0, P[2] === 1 ? 7 : P[2], P[3]];
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], c, Q, L, h);
    }
  }
  cap(p, y, c) { c = col(c); const v = []; for (let i = 0; i < p.length; i += 2) v.push(new THREE.Vector2(p[i], p[i + 1])); const q = k => [v[k].x, y, v[k].y], P = [0, 0, 5, 0], o = [0, 0];
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v, [])) { const up = (v[j].y - v[i].y) * (v[k].x - v[i].x) - (v[j].x - v[i].x) * (v[k].y - v[i].y) > 0; up ? this.tri(q(i), q(j), q(k), c, P, o, o, o) : this.tri(q(i), q(k), q(j), c, P, o, o, o); } }
  // street or path along a polyline, draped on the terrain
  ribbon(pts, w, off, c, style) {
    c = col(c); const q = []; for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = max(1, Math.ceil(L / 5)); for (let j = i ? 1 : 0; j <= n; j++) q.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n)]); }
    const k = w > 6 ? 4 : 2, P = [w, 1, style, 0], N = q.map((_, i) => { const a = q[max(0, i - 1)], b = q[min(q.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; }); let t = 0;
    const at = (i, s) => { const x = q[i][0] + N[i][0] * s, z = q[i][1] + N[i][1] * s; return [x, H(x, z) + off, z]; };
    for (let i = 0; i < q.length - 1; i++) { const d = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]); for (let j = 0; j < k; j++) { const a = (j / k - .5) * w, b = ((j + 1) / k - .5) * w; this.tri(at(i, a), at(i, b), at(i + 1, b), c, P, [a, t], [b, t], [b, t + d]); this.tri(at(i, a), at(i + 1, b), at(i + 1, a), c, P, [a, t], [b, t + d], [a, t + d]); } t += d; }
  }
  make(mat, cast = true) {
    const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
    f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('aUV', this.u, 2); f('aP', this.a, 4);
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m;
  }
}

const CONC = '#a8a195', CONC2 = '#8d877c', BRICK = '#80584a', BRICK2 = '#8c6857', ROOF = '#4a4a4c', SLATE = '#3d4148', STONE = '#b3a893';

/* ---------- the engineering block ----------
   Plan dimensions are measured from the mapped footprints, in the building's own (u,v) frame.
   Height follows lidar (30 m). Brick ends and precast panels follow Brown's building record. */
function engineering(M) {
  M.at(0, 0, A); const g = 31.9, R = (u0, u1, v0, v1, y, h, c, P, o) => M.box((u0 + u1) / 2, y, (v0 + v1) / 2, u1 - u0, h, v1 - v0, c, P, o);
  // seven-storey slab, 58 x 23 m
  const fh = 3.9, top = g + fh * 7, B7 = [0, 0, 7, 3];
  R(-24.2, 30.5, 1.7, 24.1, g - 3, fh * 7 + 3, '#6f695f', [2.4, fh, 2, 5], { top: ROOF });
  for (let i = 1; i <= 7; i++) for (const v of [1.5, 24.3]) M.box(3.15, g + fh * i - .75, v, 54.7, i === 7 ? 1.55 : 1.25, .75, CONC, undefined, { under: 1 });
  for (let i = 0; i <= 23; i++) for (const v of [1.3, 24.5]) M.box(-23.6 + i * 2.326, g, v, .5, fh * 7, .95, CONC, undefined, { open: 1 }); // the waffle grid
  for (const [u0, u1, vs] of [[-26.1, -23.9, [[1.3, 9.9], [10.9, 18], [18.9, 24.5]]], [30.2, 32.4, [[1.3, 4.5], [5.4, 11], [11.9, 19.5], [20.5, 24.5]]]]) for (const [a, b] of vs) R(u0, u1, a, b, g - 4, fh * 7 + 4.9, BRICK, B7, { top: '#6b675f' });
  for (const [a, b] of [[-24.7, -24.1], [30.4, 31]]) R(a, b, 1.7, 24.1, g - 3, fh * 7 + 3, CONC2); // blank wall behind the brick piers
  R(-14, 20, 7, 19.5, top, 3.5, '#7f7a70', [0, 0, 5, 0], { top: ROOF }); for (let i = 0; i < 6; i++) M.cyl(-11 + i * 5.4, top + 3.5, i % 2 ? 10 : 16, .5, .5, 2, '#9ea2a5', 10);
  // low wings north and south of it
  const wing = (u0, u1, v0, v1, h, s) => { R(u0, u1, v0, v1, g - 4, h + 4, BRICK, [0, 0, 7, s], { top: ROOF }); R(u0 - .25, u1 + .25, v0 - .25, v1 + .25, g + h - .7, 1.2, CONC, undefined, { top: '#57554f', under: 1 }); };
  wing(-12.7, 24.7, -40.2, 1.4, 8.4, 1); wing(-34.6, -12.7, -25.2, 1.5, 8.4, 2); wing(-22.7, 29, 24.4, 31.7, 8, 3); wing(-7.6, 25, 31.7, 38.8, 4.4, 4);
  const win = (u, v, y, side, s) => side ? M.box(u, y, v, .18, 2.3, 1.7, '#22272b', [1.7, 2.3, 3, s]) : M.box(u, y, v, 1.7, 2.3, .18, '#22272b', [1.7, 2.3, 3, s]);
  for (let i = 0; i < 7; i++) { const v = -37.4 + i * 3.9; for (const y of [1.3, 5]) win(24.75, v, g + y, 1, 11 + i + y * 7); M.box(24.8, g - 2, v + 1.95, .35, 9.4, .5, CONC); }
  for (let i = 0; i < 9; i++) for (const y of [1.3, 5]) win(-10.5 + i * 4.1, -40.25, g + y, 0, 31 + i + y * 5); for (let i = 0; i < 12; i++) win(-20.4 + i * 4.25, 31.75, g + 4.9, 0, 61 + i); for (let i = 0; i < 7; i++) win(-5 + i * 4.5, 38.85, g + 1.1, 0, 81 + i);
  // entrance toward Hope Street: glazing, canopy, steps (schematic)
  const ev = -4.2; M.box(25, g, ev, .8, 3.9, 6.6, '#2c3033', [1.3, 3.9, 3, 77]); M.box(27.2, g + 3.9, ev, 5, .45, 8.2, CONC, undefined, { under: 1 }); for (const s of [-1, 1]) M.box(29.3, g - 2, ev + s * 3.5, .45, 5.9, .45, CONC); M.box(27.6, g - 1, ev, 4.8, 1.05, 8.2, '#8f8a80');
  // Prince Engineering Laboratory: two storeys, brick and concrete
  const pg = 30.6; R(-95.2, -12.7, -53, -25.1, pg - 5, 14, BRICK2, [4.3, 4.4, 1, 9], { top: ROOF }); for (const y of [4.3, 8.8]) R(-95.5, -12.5, -53.3, -24.9, pg + y - .2, .55, CONC, undefined, { under: 1 }); for (let i = 0; i < 7; i++) R(-90 + i * 11, -85 + i * 11, -48, -31, pg + 9, 1.6, '#8b9296', [1, 1.6, 3, 50 + i]);
  // Engineering Research Center: three storeys, glass behind pale vertical fins
  const eg = 29.6, W = '#e6e3dc', blocks = [[-57.7, -35, -21.4, 29.7], [-49.2, -34.7, -25, -21.4], [-84.4, -43.6, 12.4, 31.9], [-35, -26.2, 1.7, 24.7]];
  blocks.forEach(([a, b, c, d], i) => { R(a + .4, b - .4, c + .4, d - .4, eg - 4, 19.2, '#3a4246', [1.5, 4.9, 3, 90 + i], { top: '#6a6c6b' }); for (const y of [4.9, 9.8, 14.7]) R(a + .15, b - .15, c + .15, d - .15, eg + y - .1, .45, '#d9d6cf', undefined, { under: 1 }); });
  const fins = (u0, v0, u1, v1, k) => { const L = Math.hypot(u1 - u0, v1 - v0), n = round(L / 1.35), ax = abs(u1 - u0) > abs(v1 - v0); for (let i = 0; i <= n; i++) M.box(mix(u0, u1, i / n), eg + 4.9, mix(v0, v1, i / n), ax ? .11 : k, 9.9, ax ? k : .11, W, undefined, { open: 1 }); };
  fins(-57.7, -21.4, -57.7, 12.4, .8); fins(-84.4, 12.4, -57.7, 12.4, .5); fins(-84.4, 12.4, -84.4, 31.9, .8); fins(-84.4, 31.9, -43.6, 31.9, .75); fins(-43.6, 29.7, -36.9, 29.7, .75); fins(-57.7, -21.4, -49.2, -21.4, .4);
  R(-53, -38, -16, 22, eg + 15.1, 4.6, '#8f9496', [0, 0, 5, 0], { top: '#5c5e5e' }); M.at();
  return { g, sign: [29.72, g + 4.13, ev] };
}

/* ---------- every other mapped building ---------- */
const WOOD = ['#d9d3c4', '#c3c8c4', '#a9b3b4', '#8f9a8c', '#c9b48e', '#7f8a96', '#b98b74', '#e4e0d6', '#9d8f7c', '#6f7f7a', '#c7bda6'], RED = ['#80584a', '#8c6857', '#7a5146', '#936f5d'], TOP = ['#45454a', '#54504b', '#3b4046', '#5b5350'];
const byName = {};
function buildings(M, list) {
  list.forEach((b, i) => {
    const p = b.p.map(v => v / 10), [cx, cz, w, d, ang, fill] = b.o, n = p.length / 2; if (b.n) byName[b.n] = b; let lo = 1e9, hi = -1e9, mid = 0; for (let k = 0; k < n; k++) { const y = H(p[2 * k], p[2 * k + 1]); lo = min(lo, y); hi = max(hi, y); mid += y / n; } b.y = mid;
    const t = b.t, area = w * d * fill, far = cx < -930, q = (i * 7919) % 97;
    if (t === 4) return tower(M, b, p, mid);
    const c = t === 0 ? WOOD[q % 11] : t === 1 ? RED[q % 4] : t === 5 ? ['#a08a76', '#b3a893', '#8d7a6c'][q % 3] : t === 3 ? '#4b555a' : ['#9a948a', '#a9a399', '#8b8b88'][q % 3];
    const P = t === 0 ? [2.9, 3.1, 0, i] : t === 1 ? [3.2, 3.5, 1, i] : t === 5 ? [3.4, 3.9, 10, i] : t === 3 ? [1.6, 4, 3, i] : [3.1, 3.7, 2, i];
    const small = area < 48, pitched = !small && (t === 0 || ((t === 1 || t === 5) && d < 24 && b.h < 21)), rh = pitched ? min(t ? 5 : 3.6, d * .3) : 0, y1 = mid + b.h - (pitched ? rh * (t ? .9 : .5) : 0);
    M.walls(p, lo - 1.5, y1, c, small ? [0, 0, t === 1 ? 7 : 5, 0] : P);
    const rc = TOP[q % 4];
    if (pitched && fill > .76) { if (t) M.cap(p, y1, '#8d867a'); M.at(cx, cz, ang); M.roof(0, y1, 0, w - (t ? 0 : .6), rh, d - (t ? 0 : .6), t ? SLATE : rc, c, t || q % 3 === 0 ? d * .42 : 0); M.at(); }
    else if (pitched) { const k = .5, top = p.map((v, j) => (j % 2 ? cz : cx) + (v - (j % 2 ? cz : cx)) * k), e = p.map((v, j) => (j % 2 ? cz : cx) + (v - (j % 2 ? cz : cx)) * 1.03), C = col(t ? SLATE : rc), O = [0, 0]; // broken-plan house: sloped skirt up to a small flat
      for (let a = 0; a < n; a++) { const j = (a + 1) % n; M.quad([e[2 * a], y1, e[2 * a + 1]], [e[2 * j], y1, e[2 * j + 1]], [top[2 * j], y1 + rh, top[2 * j + 1]], [top[2 * a], y1 + rh, top[2 * a + 1]], C, [0, 0, 5, 0], 1, 1); } M.cap(top, y1 + rh, t ? SLATE : rc); }
    else { M.cap(p, y1, ROOF); if (!far && !small) { const e = p.map((v, j) => (j % 2 ? cz : cx) + (v - (j % 2 ? cz : cx)) * 1.006); M.walls(e, y1 - .5, y1 + .55, t === 1 ? '#bfb7a8' : CONC, [0, 0, 5, 0]); if (area > 500) { M.at(cx, cz, ang); M.box(w * .08, y1, 0, w * .28, 2.6, d * .32, '#7b776f', undefined, { top: ROOF }); M.at(); } } }
    if (t === 0 && !small) { M.at(cx, cz, ang); M.box(w * ((q % 7) / 14 - .2), y1, d * .12, .9, rh + 1.4, .9, BRICK); M.at(); }
  });
}
function tower(M, b, p, y) { // Sciences Library: concrete shafts and slot windows
  const [cx, cz, w, d, ang] = b.o; M.walls(p, y - 3, y + b.h, '#98938a', [0, 0, 5, 0]); M.cap(p, y + b.h, ROOF); M.at(cx, cz, ang);
  M.box(0, y + 7, 0, w * .8, b.h - 9, d + .9, '#98938a', [3, 3.6, 4, 15], { under: 1, top: ROOF }); M.box(0, y + 7, 0, w + .9, b.h - 9, d * .72, '#98938a', [3, 3.6, 4, 16], { under: 1, top: ROOF }); M.box(0, y + b.h, 0, w * .5, 3.4, d * .5, '#7f7a72', undefined, { top: ROOF }); M.at();
}
function landmarks(M) {
  let b = byName['University Hall'], y; if (b) { const [x, z] = b.o; y = b.y + b.h; M.box(x, y - 1, z, 4.4, 3.4, 4.4, '#e4dfd3'); M.cyl(x, y + 2.4, z, 1.7, 1.7, 3.4, '#e8e3d8', 8); M.cyl(x, y + 5.8, z, 2, .05, 2.8, '#5f7f74', 8); M.cyl(x, y + 8.4, z, .06, .03, 2, '#c8a44a', 5); }
  b = byName['Manning Hall']; if (b) { const [x, z, w, d, a] = b.o; M.at(x, z, a); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) M.cyl(s * (w / 2 + 1.3), b.y - .6, (i - 1.5) * d * .27, .7, .58, b.h - 2, STONE, 14); M.at(); }
  b = byName['Sayles Hall']; if (b) { const [x, z, w, , a] = b.o; M.at(x, z, a); M.box(w / 2 - 3.5, b.y - 2, 0, 8.6, 34, 8.6, '#9a8674', [4.3, 7.5, 10, 8]); M.roof(w / 2 - 3.5, b.y + 32, 0, 8.6, 5.5, 8.6, '#5b3c33', '#9a8674', 4.2); M.at(); }
  const cx = -550.5, cz = -42.7; y = H(cx, cz); M.at(cx, cz, .09); M.box(0, y - 2, 0, 5.4, 23, 5.4, BRICK, [0, 0, 7, 1]); for (const e of [0, 20.6]) M.box(0, y + e, 0, 6.2, 1.2, 6.2, STONE); M.box(0, y + 21.8, 0, 4.8, 4.2, 4.8, BRICK, [4.8, 4.2, 1, 4]); M.roof(0, y + 26, 0, 5.2, 3, 5.2, '#5f7f74', BRICK, 2.6); M.at(); // Carrie Tower, 29 m
}

/* ---------- streets ---------- */
let ST = [];
const segs = () => ST.flatMap(s => s.q.slice(1).map((b, i) => [s.q[i], b, s]));
function nearest(x, z, test) { let best = null, bd = 1e9; for (const [a, b, s] of SG) { if (test && !test(s)) continue; const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1, t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(x - px, z - pz); if (d < bd) { bd = d; const l = Math.sqrt(L); best = { x: px, z: pz, dx: dx / l, dz: dz / l, d, s }; } } return best; }
let SG = [];

/* ---------- small things ---------- */
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const glowTex = () => canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
function merge(list) { // [geometry, colour] -> one non-indexed geometry with vertex colours
  const p = [], n = [], c = []; for (const [g0, k] of list) { const g = g0.index ? g0.toNonIndexed() : g0, q = col(k); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) c.push(q.r, q.g, q.b); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return o;
}
function instances(geo, mat, list, cast = true) { // list of [x,y,z,rotY,scale,colour?]
  const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
  list.forEach((a, i) => { o.position.set(a[0], a[1], a[2]); o.rotation.set(a[6] || 0, a[3] || 0, a[7] || 0); const s = a[4] ?? 1; Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (a[5]) m.setColorAt(i, col(a[5])); });
  m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; return m;
}
function treeGeo(s, deep = 3) { // bare December hardwood
  seed = s; const parts = [], up = new THREE.Vector3(0, 1, 0);
  const limb = (a, dir, len, r, lvl) => {
    const g = new THREE.CylinderGeometry(r * .62, r, len, lvl < 2 ? 6 : 3, 1, true); g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir)); g.translate(a.x, a.y, a.z); parts.push([g, lvl < 2 ? '#4b4037' : '#54483e']);
    if (lvl > deep) return; const end = a.clone().addScaledVector(dir, len), n = lvl === 0 ? 5 : 3;
    for (let i = 0; i < n; i++) { const t = lvl === 0 ? .72 + .28 * i / n : .5 + .5 * i / (n - 1), from = a.clone().lerp(end, t), az = i / n * 2 * PI + rnd() * 1.4, sp = .5 + rnd() * .35; const nd = dir.clone().addScaledVector(new THREE.Vector3(cos(az), .18, sin(az)), sp * 1.25).normalize(); limb(from, nd, len * (lvl ? .68 : .6) * (.8 + rnd() * .4), r * .56, lvl + 1); }
  };
  limb(new THREE.Vector3(), up.clone(), 5.6, .34, 0); return merge(parts);
}
function carGeo() {
  const s = new THREE.Shape(); s.moveTo(-2.2, .35); s.lineTo(-2.25, .85); s.quadraticCurveTo(-2.2, 1, -1.9, 1.02); s.lineTo(2, .98); s.quadraticCurveTo(2.25, .9, 2.25, .6); s.lineTo(2.2, .35); s.lineTo(-2.2, .35);
  const a = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelSize: .1, bevelThickness: .1, bevelSegments: 2 }); a.translate(0, 0, -.8);
  const t = new THREE.Shape(); t.moveTo(-1.75, 1); t.lineTo(-1.2, 1.5); t.lineTo(.35, 1.5); t.lineTo(1.1, 1); const b = new THREE.ExtrudeGeometry(t, { depth: 1.35, bevelSize: .04, bevelThickness: .06, bevelSegments: 1 }); b.translate(0, 0, -.675);
  const r = new THREE.BoxGeometry(1.45, .05, 1.4); r.translate(-.42, 1.55, 0); const list = [[a, '#ffffff'], [r, '#ffffff']], dark = [[b, '#14181b']];
  for (const x of [-1.4, 1.4]) for (const z of [-.82, .82]) { const w = new THREE.CylinderGeometry(.34, .34, .22, 14); w.rotateX(PI / 2); w.translate(x, .34, z); dark.push([w, '#0d0d0e']); }
  return [merge(list), merge(dark)];
}
const bouquetGeo = () => { // white carnations wrapped in paper, lying on the ground
  const L = [], c = new THREE.ConeGeometry(.12, .5, 10, 1, true); c.rotateZ(PI / 2); c.translate(-.05, .09, 0); L.push([c, '#d9d4c8']);
  for (let i = 0; i < 6; i++) { const f = new THREE.IcosahedronGeometry(.062, 1), p = f.attributes.position; for (let j = 0; j < p.count; j++) { const k = .8 + .4 * abs(sin(p.getX(j) * 90 + p.getY(j) * 70 + p.getZ(j) * 50)); p.setXYZ(j, p.getX(j) * k, p.getY(j) * k, p.getZ(j) * k); } f.computeVertexNormals(); const a = i / 6 * 2 * PI; f.translate(.22 + (i % 2) * .05, .11 + .06 * sin(a), .1 * cos(a)); L.push([f, i % 5 ? '#fbfaf6' : '#f0d9d6']); }
  for (let i = 0; i < 4; i++) { const g = new THREE.CylinderGeometry(.008, .008, .3, 4); g.rotateZ(PI / 2); g.translate(-.3, .07 + i * .012, (i - 1.5) * .025); L.push([g, '#3f6b3a']); } return merge(L);
};

/* ---------- Van Wickle Gates ---------- */
const GATE = { x: -553.6, z: 28.4, r: .09 }; // east side of Prospect Street, at the head of College Street
const gateAt = (a, b) => [GATE.x + a * cos(GATE.r) + b * sin(GATE.r), GATE.z - a * sin(GATE.r) + b * cos(GATE.r)];
function gates() {
  const G = new THREE.Group(), M = new Mesh3(), y = 0, x = 0, z = 0, B = [0, 0, 7, 0], S = [0, 0, 10, 0];
  const pier = (dz, w, h) => { M.box(x, y - 1, z + dz, w + .35, 1.7, w + .35, STONE, S); M.box(x, y + .7, z + dz, w, h - .7, w, BRICK, B); for (const [a, b] of [[.3, .18], [.55, .2], [.85, .32]]) M.box(x, y + h + a - .3, z + dz, w + b * 1.4, .28, w + b * 1.4, '#cfc6b4', undefined, { under: 1 }); M.cyl(x, y + h + .83, z + dz, w * .2, w * .34, .3, '#cfc6b4', 16); };
  pier(-3.3, 1.35, 5.6); pier(3.3, 1.35, 5.6); pier(-6.6, 1, 4); pier(6.6, 1, 4);
  for (const s of [-1, 1]) { M.box(x, y - 1, z + s * 16, .55, 2.1, 17.6, BRICK, B); M.box(x, y + 1.1, z + s * 16, .75, .2, 17.6, '#cfc6b4'); pier(s * 25, 1, 3.4); }
  G.add(M.make(built()));
  const iron = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: .5, metalness: .6 }), bars = [], rails = [];
  for (const s of [-1, 1]) for (let i = 0; i < 64; i++) bars.push([x, y + 1.3, z + s * (7.3 + i * .27), 0, [1, 1.5, 1]]);
  for (let i = 0; i < 21; i++) { const u = (i - 10) / 10; bars.push([x, y + .15, z + u * 2.55, 0, [1, 3.7 + .7 * (1 - u * u), 1]]); } for (const s of [-1, 1]) for (let i = 0; i < 8; i++) bars.push([x, y + .15, z + s * (4.15 + i * .26), 0, [1, 2.9, 1]]);
  const bar = new THREE.CylinderGeometry(.02, .02, 1, 6); bar.translate(0, .5, 0); G.add(instances(bar, iron, bars));
  const tip = new THREE.ConeGeometry(.045, .2, 6); G.add(instances(tip, iron, bars.map(b => [b[0], b[1] + b[4][1] + .08, b[2]])));
  const rail = (L, yy, zz) => rails.push([x, yy, zz, 0, [1, 1, L]]); for (const h of [.35, 1.5, 3.3]) rail(5.2, y + h, z); for (const s of [-1, 1]) { rail(17.6, y + 1.4, z + s * 16); rail(17.6, y + 2.6, z + s * 16); rail(2, y + .4, z + s * 5); rail(2, y + 2.9, z + s * 5); }
  G.add(instances(new THREE.BoxGeometry(.06, .06, 1), iron, rails));
  const tube = (pts, r = .035) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(x, y + p[1], z + p[0]))), 60, r, 6), iron); m.castShadow = true; G.add(m); };
  tube([[-2.65, 4.9], [-1.6, 5.7], [0, 6.35], [1.6, 5.7], [2.65, 4.9]], .05); tube([[-2.65, 4.5], [-1.5, 5.15], [0, 5.65], [1.5, 5.15], [2.65, 4.5]], .04);
  for (const s of [-1, 1]) for (const c of [[.75, 5.72, .26], [1.55, 5.38, .24], [2.25, 4.9, .18]]) { const p = []; for (let i = 0; i < 26; i++) { const a = i * .42, r = c[2] * (1 - i / 30); p.push([s * (c[0] + r * cos(a)), c[1] + r * sin(a)]); } tube(p, .018); }
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .07, 28), new THREE.MeshStandardMaterial({ color: '#8b6b3a', metalness: .6, roughness: .45 })); sh.rotation.z = PI / 2; sh.position.set(x, y + 6.1, z); G.add(sh);
  G.position.set(GATE.x, H(GATE.x, GATE.z), GATE.z); G.rotation.y = GATE.r;
  return G;
}

/* ---------- flowers and candles ---------- */
function tribute(place) {
  const G = new THREE.Group(), fl = [], cd = [], R = place === 'gate' ? 190 : 210;
  seed = place === 'gate' ? 91 : 33;
  for (let i = 0; i < R; i++) { let x, z; if (place === 'gate') { const s = rnd() < .5 ? -1 : 1; [x, z] = gateAt(-1.05 - rnd() ** 1.6 * 1.7, rnd() < .72 ? s * (2.3 + rnd() * 5.2) : (rnd() - .5) * 4); } else [x, z] = bh(25.3 + rnd() ** 1.5 * 1.9, -9.5 - rnd() * 15); const y = H(x, z) + .05 + rnd() * .05; i % 4 ? fl.push([x, y, z, rnd() * 6.3, 1.25 + rnd() * .5]) : cd.push([x, y, z, 0, .8 + rnd() * .6]); }
  G.add(instances(bouquetGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: 2 }), fl));
  const c = new THREE.CylinderGeometry(.045, .045, .2, 12); c.translate(0, .1, 0); G.add(instances(c, new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: .6, emissive: '#ffb765', emissiveIntensity: .35 }), cd));
  const f = new THREE.SphereGeometry(.022, 8, 8); f.scale(1, 2.1, 1); f.translate(0, .25, 0); G.add(instances(f, new THREE.MeshBasicMaterial({ color: '#ffdf9e' }), cd, false));
  const p = new THREE.BufferGeometry(); p.setAttribute('position', new THREE.Float32BufferAttribute(cd.flatMap(a => [a[0], a[1] + .25, a[2]]), 3));
  G.add(new THREE.Points(p, new THREE.PointsMaterial({ map: glowTex(), color: '#ffb35c', size: .95, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }))); return G;
}

/* ---------- outdoor scene ---------- */
function outdoors(step, data) {
  const S = new THREE.Scene(); S.fog = new THREE.Fog('#aab', 300, 2100);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 20), new THREE.ShaderMaterial({
    side: 1, depthWrite: false, fog: false, uniforms: { top: { value: col('#57a') }, hor: { value: col('#cde') }, glow: { value: col('#fa6') }, sun: { value: new THREE.Vector3() }, cloud: { value: .6 }, ...{ uNight: U.uNight } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 top,hor,glow,sun;uniform float cloud,uNight;${GLSL}
      void main(){vec3 v=normalize(d);float h=max(v.y,0.);vec3 c=mix(hor,top,pow(h,.45));float s=max(dot(v,sun),0.);
      c+=glow*(pow(s,6.)*.35*(1.-h)+pow(s,350.)*1.6);vec2 q=v.xz/(h+.16)*1.1;float n=smoothstep(.38,.8,fb(q*1.3)+.15*fb(q*5.));
      vec3 cc=mix(hor*1.08,hor*.72+top*.2,n)+glow*pow(s,3.)*.3;c=mix(c,cc,n*cloud*smoothstep(0.,.12,h));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); sky.frustumCulled = false; sky.renderOrder = -1; S.add(sky);
  const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .35; S.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#bcd', '#665', 1); S.add(hemi);

  step('Shaping College Hill');
  const T = new Mesh3(), mat = built(), land = (nx, nz, px, pz, hy) => {
    const g = new THREE.BufferGeometry(), N = (nx + 1) * (nz + 1), pos = new Float32Array(N * 3), idx = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i; pos.set([px(i), hy(px(i), pz(j)), pz(j)], k * 3); if (i < nx && j < nz) idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3).fill(1), 3)); g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(N * 2), 2)); const ap = new Float32Array(N * 4); for (let i = 0; i < N; i++) ap.set([1, 1, 8, 0], i * 4); g.setAttribute('aP', new THREE.BufferAttribute(ap, 4)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; S.add(m); };
  land(TR.nx, TR.nz, i => TR.x0 + i * TR.s, j => TR.z0 + j * TR.s, (x, z) => H(x, z));
  land(48, 44, i => -3600 + i * 150, j => -3300 + j * 150, (x, z) => H(x, z) - 3 - (x > TR.x0 + 90 && x < TR.x0 + TR.nx * TR.s - 90 && z > TR.z0 + 90 && z < TR.z0 + TR.nz * TR.s - 90 ? 60 : 0)); // plain ground to the horizon
  const water = new THREE.Mesh(new THREE.PlaneGeometry(700, 1500), new THREE.MeshStandardMaterial({ color: '#26333c', roughness: .15 })); water.rotation.x = -PI / 2; water.position.set(-1180, .55, 0); S.add(water);

  step('Laying out the streets');
  ST = data.filter(o => o.k === 's').map(s => { const q = []; for (let i = 0; i < s.p.length; i += 2) q.push([s.p[i] / 10, s.p[i + 1] / 10]); return { ...s, q }; }); SG = segs(); const main = s => s.c !== 'service' && s.c !== 'pedestrian';
  for (const s of ST) if (main(s)) T.ribbon(s.q, s.w + 4.6, .1, '#8d8a83', 9); for (const s of ST) T.ribbon(s.q, s.w, main(s) ? .19 : .15, s.c === 'pedestrian' ? '#8f857a' : '#3b3c3e', s.c === 'pedestrian' ? 9 : 6);
  S.add(T.make(mat, false));

  step('Raising Barus & Holley'); const M = new Mesh3(), hero = engineering(M);
  step('Placing 2,000 mapped buildings'); buildings(M, data.filter(o => o.k === 'b')); landmarks(M); S.add(M.make(mat)); S.add(gates());

  step('Planting the trees'); const spots = [], tp = data.find(o => o.k === 'trees').p; seed = 4242; for (let i = 0; i < tp.length; i += 2) { const x = tp[i] / 10, z = tp[i + 1] / 10; spots.push([x, H(x, z) - .1, z, rnd() * 6.3, .85 + rnd() * .65]); }
  const bark = prop({ vertexColors: true }), lod = a => Math.hypot(a[0], a[2]) < 130 || (a[0] > -575 && a[0] < -390 && abs(a[2] - 30) < 110) ? 3 : Math.hypot(a[0] + 230, a[2]) < 520 ? 2 : 1;
  [11, 57, 303].forEach((s, i) => { for (const d of [3, 2, 1]) { const l = spots.filter((a, j) => j % 3 === i && lod(a) === d); if (l.length) S.add(instances(treeGeo(s, d), bark, l)); } });

  step('Parking cars and lighting lamps'); const cars = [], lamps = [], pal = ['#8f9499', '#2a2d31', '#d7d9da', '#5e1f1f', '#26374f', '#5b5f58', '#b9b4a8']; seed = 1234;
  for (const s of ST) { if (!main(s) || s.w > 10.5) continue; let t = 0; for (let i = 0; i < s.q.length - 1; i++) { const [a, b] = [s.q[i], s.q[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; for (let u = 3; u < L; u += 7, t++) {
    const x = a[0] + dx * u, z = a[1] + dz * u; if (Math.hypot(x + 230, z) > 560) continue; const lamp = t % 6 === 3, car = rnd() < .4, e = rnd() < .5 ? -1 : 1; if (!lamp && !car) continue; const o = nearest(x, z, k => k.c !== 'pedestrian' && k.n !== s.n); if (o && o.d < 11) continue;
    if (lamp) { const k = s.w / 2 + .9, X = x - dz * k, Z = z + dx * k; lamps.push([X, H(X, Z), Z]); }
    if (car && !(s.n === 'Hope Street' && abs(z) < 75)) { const k = e * (s.w / 2 - 1.05), X = x - dz * k, Z = z + dx * k; cars.push([X, H(X, Z) + .19, Z, Math.atan2(-dz, dx) + (e > 0 ? 0 : PI), 1, pal[floor(rnd() * 7)]]); }
  } } }
  for (const [u, v] of [[36, -34], [36, -14], [36, 30], [-60, 38], [-30, 38], [5, 42]]) { const [x, z] = bh(u, v); lamps.push([x, H(x, z), z]); } for (const x of [-470, -440, -410]) for (let z = -25; z < 100; z += 25) lamps.push([x, H(x, z), z]); for (const k of [-5, 5]) { const [x, z] = gateAt(5, k * 2.6); lamps.push([x, H(x, z), z]); }
  // the rental car, a generic gray sedan, shown only in the route chapter
  const RC = [197.9, 106], rental = new THREE.Group(), rc = [[RC[0], H(...RC) + .19, RC[1], PI / 2, 1, '#8b9095']]; for (let i = cars.length - 1; i >= 0; i--) if (Math.hypot(cars[i][0] - RC[0], cars[i][2] - RC[1]) < 9) cars.splice(i, 1);
  const pin = new THREE.Mesh(new THREE.RingGeometry(4.5, 7.5, 4).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false })); pin.position.set(RC[0], H(...RC) + 2.5, RC[1]); pin.renderOrder = 6;
  const [cg, cd] = carGeo(); rental.add(instances(cg, prop({ vertexColors: true, roughness: .35, metalness: .3 }), rc), instances(cd, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25 }), rc), pin); rental.visible = false; S.add(rental);
  S.add(instances(cg, prop({ vertexColors: true, roughness: .35, metalness: .3 }), cars), instances(cd, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25 }), cars));
  const pole = new THREE.CylinderGeometry(.05, .09, 4.3, 7); pole.translate(0, 2.15, 0); const cap = new THREE.ConeGeometry(.3, .25, 8); cap.translate(0, 5, 0); S.add(instances(merge([[pole, '#191c1b'], [cap, '#191c1b']]), new THREE.MeshStandardMaterial({ vertexColors: true }), lamps));
  const gl = new THREE.CylinderGeometry(.22, .14, .55, 8); gl.translate(0, 4.58, 0); const lampM = new THREE.MeshStandardMaterial({ color: '#d8d2c2', emissive: '#ffc98a', emissiveIntensity: 0 }); S.add(instances(gl, lampM, lamps, false));
  const gt = glowTex(), lp = new THREE.BufferGeometry(); lp.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(a => [a[0], a[1] + 4.6, a[2]]), 3));
  const halo = new THREE.PointsMaterial({ map: gt, color: '#ffbe78', size: 9, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); S.add(new THREE.Points(lp, halo));
  const pg = new THREE.PlaneGeometry(17, 17); pg.rotateX(-PI / 2); const pool = new THREE.MeshBasicMaterial({ map: gt, color: '#ff9f4e', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 }); S.add(instances(pg, pool, lamps.map(a => [a[0], a[1] + .5, a[2]]), false));

  step('Finishing the scene');
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.6, .4), new THREE.MeshStandardMaterial({ transparent: true, map: canvasTex(1024, 64, (g, w, h) => { g.fillStyle = '#1d1a17'; g.font = '600 50px "Public Sans",Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '8px'; g.fillText('BARUS & HOLLEY', w / 2, h / 2 + 3); }) })); { const [x, z] = bh(hero.sign[0], hero.sign[2]); sign.rotation.y = PI / 2 + A; sign.position.set(x, hero.sign[1], z); } S.add(sign);
  // emergency vehicles: shown only in the evening and night chapters
  const em = new THREE.Group(), E = new Mesh3(), W = '#e9ebec', lights = [], pc = [];
  const stop = (name, x, z, off, tilt) => { const o = nearest(x, z, s => s.n === name), r = Math.atan2(-o.dz, o.dx) + tilt; return [o.x - o.dz * off, o.z + o.dx * off, r]; };
  for (const a of [['Hope Street', 40, -44, 2, .2], ['Hope Street', 42, -16, -2, 3], ['Hope Street', 43, 26, 1.5, .15], ['Hope Street', 46, 58, -1.5, 2.9], ['Waterman Street', 10, -114, 2, .1], ['Waterman Street', -34, -109, -2, 3.1], ['Waterman Street', -75, -105, 2, 0], ['Brook Street', -112, -38, 1.5, .1], ['Brook Street', -109, 20, -1.5, 3], ['Manning Street', 72, -18, 1, .1], ['George Street', 10, 86, 1, 0]]) { const [x, z, r] = stop(...a), y = H(x, z) + .19; pc.push([x, y, z, r, 1, '#e8eaec']); E.box(x - .42 * cos(r), y + 1.58, z + .42 * sin(r), .32, .14, 1.15, '#20242a', undefined, { r }); lights.push([x - .42 * cos(r), y + 1.8, z + .42 * sin(r)]); }
  for (const a of [['Hope Street', 41, -29, 2, 0], ['Hope Street', 42, 6, 2, 0], ['Brook Street', -111, -14, 2, 0]]) { const [x, z, r] = stop(...a), y = H(x, z) + .2, q = (a, b) => [x + a * cos(r) + b * sin(r), z - a * sin(r) + b * cos(r)], [bx, bz] = q(-.9, 0), [cx, cz] = q(2.3, 0); E.box(bx, y + .5, bz, 4.4, 2.5, 2.3, W, undefined, { r, under: 1 }); E.box(bx, y + 1.25, bz, 4.43, .4, 2.34, '#b5281f', undefined, { r, open: 1 }); E.box(cx, y + .45, cz, 2, 1.1, 2.1, W, undefined, { r }); const [dx, dz] = q(1.9, 0); E.box(dx, y + 1.5, dz, 1.2, .9, 2, '#14181b', undefined, { r }); for (const a of [-2.2, 2.2]) for (const s of [-1, 1]) { const [hx, hz] = q(a, s * 1.02); E.box(hx, y, hz, .8, .75, .25, '#0d0d0e', undefined, { r }); } lights.push([bx, y + 3.15, bz]); }
  em.add(E.make(mat), instances(cg, prop({ vertexColors: true, roughness: .35 }), pc), instances(cd, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3 }), pc));
  const halves = [0, 1].map(k => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(lights.filter((_, i) => i % 2 === k).flat(), 3)); const m = new THREE.PointsMaterial({ map: gt, color: k ? '#ff3a2c' : '#3f74ff', size: 10, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }); em.add(new THREE.Points(b, m)); return m; });
  const pl = [['#3f74ff', 40, -42], ['#c9d8ff', 38, -12], ['#3f74ff', -20, -106]].map(([c, x, z]) => { const l = new THREE.PointLight(c, 0, 60, 1.6); l.position.set(x, H(x, z) + 4, z); S.add(l); return l; }); S.add(em);
  const candle = new THREE.PointLight('#ffab57', 0, 14, 1.7); { const [x, z] = gateAt(-2.4, 0); candle.position.set(x, H(x, z) + 1.3, z); } S.add(candle);
  const fg = tribute('gate'), fb = tribute('bh'); S.add(fg, fb);
  // falling snow, wrapped around the camera
  const sn = new Float32Array(2600 * 3); for (let i = 0; i < sn.length; i++) sn[i] = Math.random(); const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sn, 3));
  const fall = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, cam: { value: new THREE.Vector3() }, a: { value: 0 }, px: { value: 1 } },
    vertexShader: 'uniform float uTime,px;uniform vec3 cam;varying float o;void main(){vec3 B=vec3(70.,40.,70.);vec3 p=position*B;p.y-=uTime*(1.1+position.x*.7);p.x+=sin(uTime*.5+position.z*30.)*.8+uTime*.5;p=mod(p-cam,B)-B*.5+cam;vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;float d=-v.z;o=smoothstep(1.,5.,d)*smoothstep(38.,18.,d);gl_PointSize=px*clamp(46./d,1.2,7.);}',
    fragmentShader: 'uniform float a;varying float o;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.85,.89,.95),smoothstep(.5,.15,d)*o*a);}' })); fall.frustumCulled = false; S.add(fall);

  // ---- hour of day: real solar position for Providence in mid-December
  const LAT = rad(41.83), DEC = rad(-23.15), c = k => col(k);
  const K = { top: ['#0b1222', '#3a5480', '#5d8abb'], hor: ['#2a2c3d', '#d3a78e', '#c9d6e1'] }, tmp = col('#000');
  const tri = (k, e, out) => { out.copy(c(K[k][0])).lerp(c(K[k][1]), ss(-9, -.5, e)); return out.lerp(c(K[k][2]), ss(0, 13, e)); };
  function hour(t, st, target, r, time, still) {
    const ha = rad(((t % 24) - 11.67) * 15), se = sin(LAT) * sin(DEC) + cos(LAT) * cos(DEC) * cos(ha), e = Math.asin(se), ed = e * 180 / PI;
    const az = Math.atan2(sin(ha), cos(ha) * sin(LAT) - Math.tan(DEC) * cos(LAT)); // from south, west positive
    const d = new THREE.Vector3(-sin(az) * cos(e), sin(max(e, rad(-3))), cos(az) * cos(e)).normalize(), day = ss(-2, 5, ed), su = sky.material.uniforms;
    tri('top', ed, su.top.value); tri('hor', ed, su.hor.value); su.sun.value.copy(d); su.glow.value.set('#ff9a55').multiplyScalar(ss(-7, 0, ed) * mix(1, .45, ss(4, 22, ed))); su.cloud.value = mix(.5, .95, st.snow);
    if (st.snow > .5) su.hor.value.lerp(tmp.set('#8f98a6').multiplyScalar(mix(.25, 1.1, ss(-5, 6, ed))), .35);
    S.fog.color.copy(su.hor.value); S.fog.near = mix(260, 120, st.fall); S.fog.far = mix(1750, 900, st.fall); U.uSky.value.copy(su.hor.value).lerp(su.top.value, .4);
    const nt = 1 - ss(-4, 9, ed); U.uNight.value = nt; U.uSnow.value = st.snow; U.uLit.value = st.lit;
    const lightDir = day > .02 ? d.clone() : new THREE.Vector3(.4, .8, .45); if (day > .02) lightDir.y = max(lightDir.y, .075);
    sun.color.set('#ffa766').lerp(tmp.set('#fff0dc'), ss(1, 18, ed)); if (day <= .02) sun.color.set('#7f95c4'); sun.intensity = day > .02 ? 3.6 * day * mix(1, .6, st.fall) : .22;
    sun.target.position.copy(target); sun.position.copy(target).addScaledVector(lightDir.normalize(), 500); const s = min(330, max(26, r * 1.15)), sc = sun.shadow.camera; if (abs(sc.right - s) > 1) { sc.left = sc.bottom = -s; sc.right = sc.top = s; sc.near = 50; sc.far = 1200; sc.updateProjectionMatrix(); sun.shadow.normalBias = s / 900; }
    hemi.color.copy(su.hor.value).lerp(su.top.value, .5); hemi.color.lerp(tmp.set('#4a5a80'), .7 * (1 - day) * (1 - st.snow * .75)); hemi.groundColor.set('#4d443a').lerp(tmp.set('#9aa3b0'), st.snow * .7).multiplyScalar(mix(.3, 1, day)); hemi.intensity = mix(7.5, 3.1, day) + st.snow * mix(-1.5, 0, day);
    lampM.emissiveIntensity = 3 * nt; halo.opacity = .85 * nt; pool.opacity = .5 * nt;
    em.visible = st.em > .02; const f = k => still ? .6 : .5 + .5 * sin(time * 5.2 + k * PI); halves.forEach((m, k) => { m.opacity = st.em * f(k) * .9; }); pl.forEach((l, k) => l.intensity = st.em * f(k) * 130 * nt);
    fg.visible = st.gate > .01; fb.visible = st.flowers > .01; candle.intensity = st.gate * 14 * nt * (still ? 1 : .94 + .06 * sin(time * 7)); fall.material.uniforms.a.value = st.fall; fall.visible = st.fall > .02;
  }
  return { S, hour, sky, fall, hero, rental, pin };
}

/* ---------- lecture hall: a generic tiered room with Room 166's reported 186 seats ---------- */
function lectureHall() {
  const S = new THREE.Scene(); S.background = col('#15110e'); const std = o => new THREE.MeshStandardMaterial(o), add = (g, m, x, y, z, c = true) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); q.castShadow = c; q.receiveShadow = true; S.add(q); return q; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const W = 17, rows = 12, rd = 1.05, rise = .24, D0 = 4.6, D = D0 + rows * rd + 1.6, HT = 6.1;
  const oak = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#8a5d38'; g.fillRect(0, 0, w, h); seed = 5; for (let i = 0; i < 900; i++) { const x = rnd() * w; g.strokeStyle = `rgba(${rnd() < .5 ? '52,28,12' : '190,140,90'},${rnd() * .16})`; g.lineWidth = rnd() * 2; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rnd() * 10 - 5, h * .3, x + rnd() * 10 - 5, h * .6, x, h); g.stroke(); } }); oak.wrapS = oak.wrapT = 1000;
  const carpet = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#4a4643'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '20,18,16' : '150,140,130'},.22)`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); } }); carpet.wrapS = carpet.wrapT = 1000; carpet.repeat.set(5, 5);
  const wall = std({ color: '#cfc8bb', roughness: .95 }), woodM = std({ map: oak, roughness: .6 }), car = std({ map: carpet, roughness: 1 });
  add(box(W, .2, D0 + .3), car, 0, -.1, D0 / 2, false);
  for (let i = 0; i < rows; i++) { add(box(W, rise * (i + 1), rd + (i === rows - 1 ? 1.7 : 0)), car, 0, rise * (i + 1) / 2, D0 + rd * (i + .5) + (i === rows - 1 ? .85 : 0)); for (const x of [-4.2, 4.2]) add(box(1.1, .02, .05), std({ color: '#c9b98d', roughness: .5 }), x, rise * (i + 1) + .012, D0 + rd * i + .05, false); }
  add(box(W, HT, .2), wall, 0, HT / 2, -.1); add(box(W, HT, .2), wall, 0, HT / 2, D + .1); for (const s of [-1, 1]) { add(box(.2, HT, D), wall, s * (W / 2 + .1), HT / 2, D / 2); const sl = []; for (let z = .3; z < D; z += .19) sl.push([s * (W / 2 - .05), 0, z]); const g = box(.09, 4.3, .1); g.translate(0, 2.15, 0); S.add(instances(g, woodM, sl)); }
  const ceil = add(box(W, .2, D), std({ color: '#d8d4cb', roughness: 1 }), 0, HT + .1, D / 2, false); ceil.receiveShadow = false;
  const tile = []; for (let x = -7.2; x <= 7.3; x += 2.4) for (let z = 1.4; z < D; z += 2.4) tile.push([x, HT - .25 - (z < 5 ? 0 : 0), z]); S.add(instances(box(2.28, .06, 2.28), std({ color: '#e4e0d7', roughness: 1 }), tile, false));
  const lt = []; for (const x of [-4.8, 0, 4.8]) for (let z = 2.6; z < D; z += 2.4) lt.push([x, HT - .31, z]); S.add(instances(box(1.5, .05, .32), new THREE.MeshBasicMaterial({ color: '#fff3dc' }), lt, false));
  // seats: 11 rows of 16 and a back row of 10 = 186
  const seats = []; for (let i = 0; i < rows; i++) { const n = i < 11 ? [[-6.35, 4], [0, 8], [6.35, 4]] : [[0, 10]]; for (const [cx, k] of n) for (let j = 0; j < k; j++) { const x = cx + (j - (k - 1) / 2) * (i < 11 ? .82 : .78); seats.push([x, rise * (i + 1), D0 + rd * i + .62, 0]); } }
  const back = box(.56, .58, .07); back.rotateX(.16); back.translate(0, .78, .3); const pan = box(.54, .09, .46); pan.translate(0, .45, .02); const leg = box(.07, .45, .3); leg.translate(0, .22, .1); const arm = box(.05, .05, .42); arm.translate(.32, .66, .05); const tab = box(.34, .025, .3); tab.translate(.17, .7, -.24);
  S.add(instances(merge([[back, '#5c2f27'], [pan, '#5c2f27']]), std({ vertexColors: true, roughness: .8 }), seats), instances(merge([[leg, '#222426'], [arm, '#2c2e30']]), std({ vertexColors: true, roughness: .5, metalness: .3 }), seats), instances(tab, std({ color: '#a97c50', roughness: .5 }), seats));
  seed = 77; const nb = seats.filter(() => rnd() < .24); S.add(instances(box(.2, .012, .15), std({ color: '#f2efe6', roughness: .9 }), nb.map(s => [s[0] + .17, s[1] + .72, s[2] - .24, (rnd() - .5) * .5])), instances(new THREE.CylinderGeometry(.006, .006, .14, 6), std({ color: '#26374f' }), nb.map(s => [s[0] + .22, s[1] + .732, s[2] - .2, rnd() * 3, 1, null, 0, PI / 2])));
  // front of the room
  const chalk = canvasTex(2048, 640, (g, w, h) => {
    g.fillStyle = '#23342d'; g.fillRect(0, 0, w, h); seed = 12; for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(225,235,228,${rnd() * .035})`; g.lineWidth = 30 + rnd() * 60; g.beginPath(); const y = rnd() * h; g.moveTo(rnd() * w, y); g.lineTo(rnd() * w, y + rnd() * 120 - 60); g.stroke(); }
    g.fillStyle = g.strokeStyle = 'rgba(238,240,232,.88)'; g.font = '92px "Gochi Hand","Comic Sans MS",cursive'; g.fillText('ECON 0110', 110, 170); g.font = '68px "Gochi Hand","Comic Sans MS",cursive'; g.fillText('Principles of Economics', 110, 285); g.fillText('Final exam review', 110, 385);
    g.lineWidth = 6; g.beginPath(); g.moveTo(1290, 90); g.lineTo(1290, 540); g.lineTo(1860, 540); g.stroke(); g.beginPath(); g.moveTo(1340, 150); g.quadraticCurveTo(1520, 420, 1810, 490); g.stroke(); g.beginPath(); g.moveTo(1340, 490); g.quadraticCurveTo(1590, 410, 1800, 140); g.stroke(); g.font = '60px "Gochi Hand",cursive'; g.fillText('P', 1235, 130); g.fillText('Q', 1880, 560); g.fillText('S', 1825, 150); g.fillText('D', 1830, 505); });
  add(box(9.4, 2.95, .06), std({ map: chalk, roughness: .95 }), 0, 2.3, .06); for (const y of [.78, 3.82]) add(box(9.6, .09, .14), woodM, 0, y, .1); for (const x of [-4.75, 4.75]) add(box(.09, 3.1, .12), woodM, x, 2.3, .1); add(box(9.4, .2, .3), std({ color: '#e9e6de' }), 0, 5.2, .25);
  add(box(W, .14, .03), woodM, 0, .07, .02); add(box(3.2, .9, .8), woodM, -1.2, .45, 2); add(box(3.4, .06, .95), std({ color: '#2b2522', roughness: .4 }), -1.2, .93, 2); add(box(.75, 1.15, .6), woodM, 3.3, .57, 1.9); const lec = add(box(.85, .05, .7), std({ color: '#2b2522' }), 3.3, 1.18, 1.9); lec.rotation.x = .22;
  for (const x of [-7.1, 7.1]) { add(box(1.15, 2.25, .08), woodM, x, 1.12, .06); add(box(.2, .8, .09), new THREE.MeshBasicMaterial({ color: '#b9ad97' }), x - .28, 1.5, .065); }
  const clock = add(new THREE.CylinderGeometry(.24, .24, .05, 32), std({ color: '#f5f3ec' }), 6, 4.6, .08); clock.rotation.x = PI / 2; const hand = (L, a, w) => { const g = box(w, L, .01); g.translate(0, L / 2, 0); add(g, std({ color: '#111' }), 6, 4.6, .12).rotation.z = -a; }; hand(.12, (3 + 55 / 60) / 12 * 2 * PI, .025); hand(.19, 55 / 60 * 2 * PI, .016);
  S.add(new THREE.HemisphereLight('#fff1dc', '#c9b196', 2.1)); const l = new THREE.DirectionalLight('#ffe7c4', 1.5); l.position.set(3, 16, 4); l.target.position.set(0, 0, 9); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); const c = l.shadow.camera; c.left = c.bottom = -12; c.right = c.top = 12; c.near = 1; c.far = 30; l.shadow.bias = -.0008; l.shadow.normalBias = .03; l.shadow.radius = 5; S.add(l, l.target); const p = new THREE.PointLight('#ffe2b5', 14, 12, 1.6); p.position.set(0, 4.8, 2.6); S.add(p);
  return { S, W, D, HT, floor: z => z < D0 ? 0 : min(rows, floor((z - D0) / rd) + 1) * rise, count: seats.length };
}

/* ---------- traced route: flat lines over the streets, drawn on top of everything ---------- */
function traced(legs) { // legs: { c: colour, p: [[x,z],...], dash } in the order they happened
  const G = new THREE.Group(), items = legs.map(l => {
    const g = new THREE.Group(), M = new Mesh3(), m = new THREE.MeshBasicMaterial({ color: l.c, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: 2 });
    const at = d => { let k = d; for (let i = 0; i < l.p.length - 1; i++) { const [a, b] = [l.p[i], l.p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (k <= L || i === l.p.length - 2) { const t = L ? min(1, k / L) : 0; return [mix(a[0], b[0], t), mix(a[1], b[1], t), (b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)]; } k -= L; } return [...l.p[0], 1, 0]; };
    const len = l.p.slice(1).reduce((n, b, i) => n + Math.hypot(b[0] - l.p[i][0], b[1] - l.p[i][1]), 0), C = '#ffffff';
    if (l.dash) for (let d = 0; d < len; d += 15) { const a = at(d), b = at(min(len, d + 8)); if (len - d > 1) M.ribbon([[a[0], a[1]], [b[0], b[1]]], 5, 2, C, 5); } else if (len) for (let i = 0; i < l.p.length - 1; i++) M.ribbon([l.p[i], l.p[i + 1]], 5, 2, C, 5);
    if (len) { const [x, z, dx, dz] = at(len), y = H(x, z) + 2.2, q = (a, b) => [x + dx * a - dz * b, y, z + dz * a + dx * b]; M.tri(q(9, 0), q(-7, 9), q(-7, -9), col(C), [0, 0, 5, 0], [0, 0], [0, 0], [0, 0]); const mesh = M.make(m, false); mesh.receiveShadow = false; mesh.renderOrder = 5; mesh.frustumCulled = false; g.add(mesh); }
    G.add(g); return { g, m, at, len };
  });
  const disc = (rad, c, o) => { const q = new THREE.Mesh(new THREE.CircleGeometry(rad, 32).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); q.renderOrder = o; G.add(q); return q; }, d1 = disc(9, '#1d120d', 7), d2 = disc(6, '#ffffff', 8); let on = -1, t0 = 0; G.visible = false;
  return { G, pick(i, now) { on = i; t0 = now; }, update(now, show, still) { G.visible = show; if (!show) return; items.forEach((e, i) => e.m.opacity = on < 0 ? .95 : i === on ? 1 : i < on ? .5 : .16); d1.visible = d2.visible = on >= 0; if (on >= 0) { const e = items[on], [x, z] = e.at(e.len * (still || !e.len ? 1 : ss(0, 1, min(1, (now - t0) / max(1.2, e.len / 90))))); d1.position.set(x, H(x, z) + 2.5, z); d2.position.set(x, H(x, z) + 2.6, z); } }, end: i => { const e = items[i], [x, z] = e.at(e.len); return [x, z]; } };
}

/* ---------- engine ---------- */
const tick = () => new Promise(r => setTimeout(r, 0));
async function load(url, type, note) { // shows received bytes while the map data arrives
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (!r.body) return type === 'json' ? r.json() : r.blob(); const rd = r.body.getReader(), parts = []; let n = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; note?.(`Loading the campus map, ${Math.round(n / 1024)} KB`); } const b = new Blob(parts, { type: type === 'json' ? 'application/json' : 'image/png' }); return type === 'json' ? JSON.parse(await b.text()) : b;
}
export async function start(canvas, { onProgress, onFrame, reduced, legs = [] }) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.autoUpdate = false;
  let dpr = min(devicePixelRatio || 1, 2); R.setPixelRatio(dpr);
  const [data, blob] = await Promise.all([load('./campus.json', 'json', onProgress), load('./ground.png', 'png')]); TR = data.find(o => o.k === 'terrain');
  const mask = new THREE.Texture(await createImageBitmap(blob)); mask.flipY = false; mask.anisotropy = 8; mask.needsUpdate = true; U.uMask.value = mask;
  onProgress('Shaping College Hill'); await tick(); const out = outdoors(m => onProgress(m), data); await tick(); onProgress('Setting out the lecture hall'); await tick(); const room = lectureHall();
  const cam = new THREE.PerspectiveCamera(42, 1, .25, 3200), still = reduced;
  const keys = ['x', 'y', 'z', 'r', 'th', 'ph', 't', 'snow', 'fall', 'em', 'lit', 'gate', 'flowers'], base = { snow: 0, fall: 0, em: 0, lit: .5, gate: 0, flowers: 0, room: 0, trace: 0 };
  const path = traced(legs); out.S.add(path.G);
  let cur = null, from = null, to = null, k = 1, dur = 3.4, free = false, dx = 0, dy = 0, zoom = 1, idle = 0, W = 1, Hh = 1, dirty = 3, lastShadow = 0;
  const v = new THREE.Vector3();
  const size = () => { const b = canvas.parentElement.getBoundingClientRect(); W = max(1, b.width); Hh = max(1, b.height); R.setSize(W, Hh, false); cam.aspect = W / Hh; cam.updateProjectionMatrix(); dirty = 3; }; const ro = new ResizeObserver(size); ro.observe(canvas.parentElement); size();
  const pts = new Map(); let pinch = 0;
  canvas.addEventListener('pointerdown', e => { try { canvas.setPointerCapture(e.pointerId); } catch { } pts.set(e.pointerId, [e.clientX, e.clientY]); idle = 0; });
  canvas.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const mx = e.clientX - p[0], my = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) { dx -= mx * .0045; dy += my * .0035; } else { const a = [...pts.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (pinch) zoom *= pinch / d; pinch = d; } idle = 0; });
  const end = e => { pts.delete(e.pointerId); pinch = 0; }; canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom *= 1 + e.deltaY * .001; idle = 0; }, { passive: false });
  const api = {
    seats: room.count, fade: null, pick(i) { path.pick(i, performance.now() / 1000); }, legEnd: i => path.end(i),
    go(s, jump) { s = { ...base, ...s }; if (s.y === undefined || s.ground) s.y = (s.room ? 0 : H(s.x, s.z)) + (s.up ?? 8); dx = dy = 0; zoom = 1; const first = !cur; if (first || jump || still || (s.room !== cur.room)) { const set = () => { cur = { ...s }; to = { ...s }; from = { ...s }; k = 1; dirty = 3; }; if (first || !api.fade) set(); else api.fade(set); } else { from = { ...cur, th: cur.th }; to = s; let d = (to.th - from.th) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; to.th = from.th + d; k = 0; } },
    setTime(t, snow) { if (!cur) return; cur.t = to.t = t; if (snow !== undefined) cur.snow = to.snow = snow; dirty = 3; }, setFree(f) { free = f; }, nudge(a, b, c = 1) { dx += a; dy += b; zoom *= c; idle = 0; }, get time() { return cur?.t; }, get info() { return { calls: R.info.render.calls, tris: R.info.render.triangles }; }, project(p) { v.set(p[0], p[1], p[2]).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * Hh, v.z]; }, H
  };
  let last = performance.now(), slow = 0, T = 0;
  function frame(now) {
    requestAnimationFrame(frame); const dt = min(.05, (now - last) / 1000), raw = now - last; last = now; if (document.hidden || !cur) return; if (!still) T += dt; U.uTime.value = T; idle += dt;
    if (k < 1) { k = min(1, k + dt / dur); const e = k * k * k * (k * (k * 6 - 15) + 10); for (const q of keys) cur[q] = mix(from[q], to[q], e); const far = Math.hypot(to.x - from.x, to.z - from.z); if (far > 120) cur.r += sin(e * PI) * min(far * .55, 260), cur.ph += sin(e * PI) * .12; dirty = 3; }
    const lim = (x, a, b) => max(a, min(b, x)); if (!free) { dx = lim(dx, -1.1, 1.1); dy = lim(dy, -.22, .5); zoom = lim(zoom, .6, 1.5); } else zoom = lim(zoom, .2, 3.5);
    const sway = still || free ? 0 : sin(T * .09) * (cur.room ? .1 : .055), th = cur.th + dx + sway, nar = cur.room ? 1 : max(1, 1.25 / max(.55, cam.aspect)) ** .55, r = cur.r * zoom * nar; let ph = lim(cur.ph + dy, cur.room ? -.35 : -.25, 1.45);
    cam.fov = cur.room ? (cam.aspect < 1.1 ? 72 : 58) : 42; cam.updateProjectionMatrix(); const tg = v.clone().set(cur.x, cur.y, cur.z); cam.position.set(tg.x + r * sin(th) * cos(ph), tg.y + r * sin(ph), tg.z + r * cos(th) * cos(ph));
    if (cur.room) { const p = cam.position; p.x = lim(p.x, -room.W / 2 + .6, room.W / 2 - .6); p.z = lim(p.z, .7, room.D - .5); p.y = lim(p.y, room.floor(p.z) + 1.15, room.HT - .7); } else cam.position.y = max(cam.position.y, H(cam.position.x, cam.position.z) + 1.7);
    cam.lookAt(tg); cam.updateMatrixWorld();
    path.update(now / 1000, !cur.room && !!to.trace && cur.r > 150 && (k > .55 || from?.trace), still); if (out.rental.visible !== !!to.trace) { out.rental.visible = !!to.trace; dirty = 3; } out.pin.visible = cur.r > 150;
    if (!cur.room) { out.hour(cur.t, cur, tg, cur.r, T, still); out.sky.position.copy(cam.position); out.fall.material.uniforms.cam.value.copy(cam.position); out.fall.material.uniforms.px.value = dpr; } R.toneMappingExposure = cur.room ? .95 : 1.12;
    if (dirty > 0 && (now - lastShadow > 90 || k >= 1)) { R.shadowMap.needsUpdate = true; lastShadow = now; if (k >= 1) dirty--; }
    R.render(cur.room ? room.S : out.S, cam); onFrame?.(cur, api);
    slow = raw > 34 ? slow + 1 : max(0, slow - .5); if (slow > 50 && dpr > 1) { dpr = max(1, dpr - .35); R.setPixelRatio(dpr); size(); slow = 0; } // ease off on slower phones
  } requestAnimationFrame(frame); return api;
}

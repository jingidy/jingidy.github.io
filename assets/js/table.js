/* Jing's table, painted in watercolor. The still life is a simple 3D scene
   (three.js): a plain tabletop with prints of her work, a phone, pots, a paint
   box, a sketchbook and two cups of tea, all simplified, painted forms. Each
   frame is then painted by a post-process, leaning toward urban sketching:
   loose, light washes on near-white paper, laid a little off a confident ink
   line that runs on past them, edges that wobble and dry darker, pigment that
   pools, and a painting that ends in a soft wash edge on the page.

   The light is pigment, not a simulation. Abstract dappled sun plays over the
   table on the first screen, in round 7, iteration 1's character, as soft
   areas only, from layers of leaves swaying against each other in a breeze.
   The table's own colour is its colour in soft shade, a clean, light, cool
   whitewash. The sun is added on top: brighter, warmer patches with round 7,
   iteration 3's gold warmth, laid on by lightening and warming, never by
   glazing a darker pigment. Objects' shadows are a blue-violet.
   As you scroll the sun fades out and the table stays in its own shade.

   Screenshots of Jing's work are laid on after the painting, so they are never
   painted over.

   Wide screens: one fixed painting on the left; scrolling walks the camera
   across the table to whatever the text is about. Reading a project, the
   camera comes in over its print, the painting ending round it in a soft,
   broken watercolor edge with pigment pooling, as in round 6, version 3, and
   keeps coming in as you read on until the screenshot fills the painting's
   width, still whole and still inside that painted edge.
   Narrow screens (phones and tablets): the same painting stays fixed behind
   the page as its backdrop; the words scroll over it on frosted glass, and as
   each section comes up, the camera walks to its object or print, framed in
   that section's clear window. */
import * as THREE from '../vendor/three/three.module.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wideMQ = matchMedia('(min-width: 900px)');
const Paint = window.Paint;

/* The colours of the light, fixed. The table has its own colour, between the
   shade and the sun. The leaf shade darkens it and the sun lightens and warms
   it, both laid on top, and both fade out as you scroll (and in the
   close-ups), leaving the table in its own colour. They are targets for the
   tabletop itself; everything else on the table takes the same change in
   proportion to its own colour.
   The sun is r7-03's gold (#efdea6, sampled from a pool of sun on its first
   screen, assets/img/table-hero.jpg at that tag), kept at its hue (about 46
   degrees) and lifted at a patch's heart, always lighter than the table. */
const LIGHT = {
  table: [238, 228, 226],    // #eee4e2: the whitewashed table's own colour, between the shade and the sun; what's left when the light has gone
  shade: [212, 228, 222],    // #d4e4de: the leaf shade laid over it, clean, light and a little cool
  sun: [253, 242, 192],      // #fdf2c0: the heart of a patch of sun, r7-03's gold lifted to be the lightest thing on the table
  glow: [248, 232, 186]      // #f8e8ba: r7-03's gold (#efdea6) softened, just inside a patch's edge, still lighter than the table
};
// the same blue-violet for the shadows the objects cast (how much of the sun's
// light is left in a shadow, per channel, before the painter)
const SHADOW_TINT = [0.44, 0.53, 0.7];
// what the tabletop's material paints as before the light (measured from the
// painter's output on the first screen); the light's changes are worked out from it
const TABLE_PAINTED = [234, 229, 220];

/* How hard the painting may work. Phones, small screens, machines with few
   cores or little memory, and integrated or mobile graphics chips get the light
   settings; ?q=low or ?q=high forces one. The light settings paint the same
   picture at fewer pixels, with a smaller shadow map and light map. Either way
   the gentle, ambient motion (the dappled light, the phone's video) is drawn
   at a film-like frame rate, while scrolling and the camera move at full rate. */
function quality(gl) {
  const force = (/[?&]q=(low|high)\b/.exec(location.search) || [])[1];
  const small = Math.min(screen.width, screen.height) < 600 || matchMedia('(max-width: 899px)').matches;
  const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  let gpu = '';
  try { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) {}
  const slowGpu = /Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Software|Microsoft Basic/i.test(gpu);
  const low = force ? force === 'low' : (small || weak || slowGpu);
  return low
    ? { low: true, gpu, dpr: 1, dprRead: 1.5, slotDpr: 1.5, msaa: 2, shadow: 1024, lightMap: 512, ambientFps: 24 }
    : { low: false, gpu, dpr: 1.25, dprRead: 2, slotDpr: 2, msaa: 4, shadow: 2048, lightMap: 768, ambientFps: 30 };
}

function main() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  } catch (e) { return; }
  if (!renderer.getContext()) return;
  document.documentElement.classList.add('gl');
  const Q = quality(renderer.getContext());

  let cur = null, vel = null, needs = true, last = performance.now(), heroWeight = 1, endWeight = 0, hovered = null, pressed = null, hoverByFocus = false, activeView = 'hero';
  let needsAll = false, freezeT = null;
  // (the loop rests when there's nothing to draw; wake() starts it again: see the end of main)
  let running = false, lastLoop = 0, kickT = 0, busy = true, ambientOn = false;
  function wake() { needs = true; start(); }
  function dirty() { needsAll = true; wake(); }

  // ?perf in the URL: measure the GPU time of each pass with timer queries
  const perf = (() => {
    const off = { begin() {}, end() {}, frames: 0 };
    if (!/[?&]perf\b/.test(location.search)) return off;
    const gl = renderer.getContext(), ext = gl.getExtension && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return off;
    const live = [], sums = {}, counts = {};
    console.info('[table] quality:', Q.low ? 'light' : 'full', JSON.stringify(Q));
    let open = null;
    const P = {
      frames: 0,
      begin(name) { if (open) return; const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); open = { q, name }; },
      end() { if (!open) return; gl.endQuery(ext.TIME_ELAPSED_EXT); live.push(open); open = null; },
      poll() {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { live.length = 0; return; }
        while (live.length && gl.getQueryParameter(live[0].q, gl.QUERY_RESULT_AVAILABLE)) {
          const it = live.shift(), ns = gl.getQueryParameter(it.q, gl.QUERY_RESULT);
          sums[it.name] = (sums[it.name] || 0) + ns / 1e6; counts[it.name] = (counts[it.name] || 0) + 1;
          gl.deleteQuery(it.q);
        }
      },
      reset() { for (const k in sums) { sums[k] = 0; counts[k] = 0; } P.frames = 0; },
      report() { P.poll(); const o = {}; for (const k in sums) { o[k] = +(sums[k] / Math.max(1, counts[k])).toFixed(2); o[k + 'N'] = counts[k]; } o.n = P.frames; return o; },
      // (for checking: hold the light's clock at t seconds, or null; turn the kept painting off or on)
      freeze(t, quiet) { freezeT = t; if (!quiet) dirty(); }, keep(on) { keepOff = !on; }
    };
    window.__tablePerf = P;
    P.dirty = () => dirty();
    return P;
  })();
  // around the table is bare page: nothing is drawn there
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // nothing on the table moves except a print being nudged, so the sun's
  // shadow map is drawn once
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  /* ---------------- materials ---------------- */
  const ramp = (v) => {
    const d = new Uint8Array(v.length * 4);
    v.forEach((x, i) => { d.set([x, x, x, 255], i * 4); });
    const t = new THREE.DataTexture(d, v.length, 1, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  };
  const grad = ramp([70, 84, 150, 222, 255]);
  // a gentler ramp for the brush jar's glaze, so its shade stays a blue wash
  const softGrad = ramp([118, 128, 168, 226, 248]);

  /* ---------------- dappled light ----------------
     Abstract dappling, not a model of leaf shade, in round 7, iteration 1's
     character, built only from soft areas: open patches in the canopy, gaps
     with leaf-shaped edges, and smaller gaps among the near leaves. Three
     layers of leaves sway at their own scales, speeds and directions, against
     each other, like branches in a breeze. Calm, but alive. A point's light depends only
     on where it falls along the sun's direction, so the pattern lands on the
     cups, the jar and the prints as well as the tabletop.

     The pattern is worked out once per frame into a small light map, and
     every surface looks it up. LM: the light map's area on the table's plane. */
  const LM = { x: -0.95, z: -1.25, span: 2.8 };
  const lightRT = new THREE.WebGLRenderTarget(Q.lightMap, Q.lightMap, {
    depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping, generateMipmaps: false
  });
  const dap = {
    uTime: { value: 0 }, uDap: { value: 1 }, uSunDir: { value: new THREE.Vector3(-1.5, 2.1, -1.0).normalize() },
    uLightMap: { value: lightRT.texture }, uLM: { value: new THREE.Vector4(LM.x, LM.z, 1 / LM.span, 1 / LM.span) }
  };
  // looked up by every surface
  const DAPPLE = /* glsl */`
    uniform float uDap; uniform vec3 uSunDir; uniform sampler2D uLightMap; uniform vec4 uLM;
    varying vec3 vDapW;
    vec2 dProj(vec3 w){ return w.xz - w.y * uSunDir.xz / max(uSunDir.y, 0.2); }
    float dLook(vec2 p){ return texture2D(uLightMap, (p - uLM.xy) * uLM.zw).r; }
    float dapS(vec3 w){ return uDap < 0.002 ? 1.0 : dLook(dProj(w)); }`;
  // the light itself, drawn into the light map
  const DAPPLE_SRC = /* glsl */`
    uniform float uTime;
    float dH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float dN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(dH(i), dH(i+vec2(1,0)), f.x), mix(dH(i+vec2(0,1)), dH(i+vec2(1,1)), f.x), f.y); }
    float dF(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a*dN(p); p = p*2.07 + vec2(3.1, 1.7); a *= 0.5; } return v; }
    // a branch swaying on its own: back and forth along its own direction, at
    // its own pace, with a little wobble across it
    vec2 dSway(float t, float f, float ph, vec2 dir, float amp){
      float a = sin(t*f + ph) + 0.45*sin(t*f*2.3 + ph*1.7) + 0.2*sin(t*f*4.1 + ph*0.6);
      float b = sin(t*f*1.6 + ph*2.1) * 0.35;
      return (dir * a + vec2(-dir.y, dir.x) * b) * amp;
    }
    // 1 where the light gets through, 0 in shade. Only soft areas, in round
    // 7, iteration 1's character: where the high canopy is thin enough to let
    // light through, the gaps between the middle leaves with leaf-shaped
    // edges, and smaller gaps among the near leaves. No round flecks. Each
    // comes from its own layer of leaves, at its own scale, and the layers
    // sway against each other like branches in a breeze: the high canopy
    // slowly one way, the middle leaves another way, a little quicker, and the
    // near leaves quickest.
    // The pattern is drawn finer toward the front of the table, in step with
    // the perspective, so on screen it reads the same from back to front
    // instead of swelling into blobs near the viewer.
    vec2 dPersp(vec2 p){
      float k = 0.36, f = exp(k * p.y);
      return vec2((p.x - 0.55) * f + 0.55, (f - 1.0) / k);
    }
    float dSunP(vec2 p0){
      float t = uTime;
      vec2 p = dPersp(p0);
      // the high canopy: big, slow
      vec2 q1 = p + dSway(t, 0.42, 1.7, normalize(vec2(1.0, 0.35)), 0.034);
      float open = smoothstep(0.3, 0.62, dF(q1*2.4 + 11.0));
      // the middle leaves: bigger gaps with leaf-shaped edges, swaying across the canopy
      vec2 q2 = p + dSway(t, 0.71, 0.4, normalize(vec2(-0.45, 1.0)), 0.026);
      float gap = smoothstep(0.47, 0.66, dF(q2*6.0 + 3.0));
      // the near leaves: smaller, broken gaps on a branch of their own
      vec2 q3 = p + dSway(t, 1.05, 2.9, normalize(vec2(0.8, -0.6)), 0.018);
      float near = smoothstep(0.53, 0.68, dF(q3*vec2(11.0, 9.0) + 17.0));
      return clamp(max(gap, near * 0.85) * open, 0.0, 1.0);
    }`;
  const lightMat = new THREE.ShaderMaterial({
    uniforms: { uTime: dap.uTime, uLMs: { value: new THREE.Vector3(LM.x, LM.z, LM.span) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `${DAPPLE_SRC}
      uniform vec3 uLMs; varying vec2 vUv;
      void main(){ gl_FragColor = vec4(vec3(dSunP(uLMs.xy + vUv * uLMs.z)), 1.0); }`,
    depthTest: false, depthWrite: false
  });
  let lightTime = -1;
  function drawLight() {
    if (dap.uDap.value < 0.002 || lightTime === dap.uTime.value) return;
    lightTime = dap.uTime.value;
    const ls = Math.round(Q.lightMap * gov.scale);
    if (lightRT.width !== ls) lightRT.setSize(ls, ls);
    perf.begin('light');
    postMesh.material = lightMat;
    renderer.setRenderTarget(lightRT); renderer.render(postScene, postCam);
    postMesh.material = post;
    perf.end();
  }
  /* Every painted surface hands its light to the painter instead of being lit
     by it: the alpha channel carries it (0.8 in shade up to 1.0 in full sun).
     The painter then lays the shade on as a glaze of fixed colour and leaves
     the sun as paper, the way a watercolourist would, after the washes are
     painted. A shadow an object casts keeps some of the sun's light in the
     shade's blue-violet instead of going grey, and no dappled sun falls in it. */
  const shadowTint = { uShadowTint: { value: new THREE.Vector3(...SHADOW_TINT) } };
  const SHADOW_HUE = /* glsl */`
    #if NUM_DIR_LIGHTS > 0
    { vec3 ref = directionalLights[0].color * getGradientIrradiance(normal, directionalLights[0].direction) * BRDF_Lambert(material.diffuseColor);
      float rs = dot(ref, vec3(1.0));
      if (rs > 1e-4) {
        dLitS = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / rs, 0.0, 1.0);
        reflectedLight.directDiffuse = ref * mix(uShadowTint, vec3(1.0), dLitS);
      } }
    #endif`;
  function withDapple(m) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, dap, shadowTint);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vDapW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvDapW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + DAPPLE + '\nuniform vec3 uShadowTint; float dLitS = 1.0;')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + SHADOW_HUE)
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.8 + 0.2 * dapS(vDapW) * smoothstep(0.35, 0.9, dLitS);');
    };
    m.customProgramCacheKey = () => 'dapple';
    return m;
  }
  const toon = (color, extra) => withDapple(new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: grad }, extra || {})));

  // What the light does to the colour under it. uBaseG takes the table to its
  // own colour, always; uShadeG darkens that to the shade where the leaves are. The sun then lightens (by SUN_LIFT, more on
  // lighter colours, as light does) and warms: uSunW and uGlowW are the
  // warmth that takes the lightened table exactly to LIGHT.sun at a patch's
  // heart and to LIGHT.glow at its edge (where it is lightened GLOW_LIFT as much).
  const SUN_LIFT = 0.8, GLOW_LIFT = 0.35;
  const glaze = (c, b) => new THREE.Vector3(c[0] / b[0], c[1] / b[1], c[2] / b[2]);
  const lifted = (k) => LIGHT.table.map(v => { const c = v / 255; return 255 * (c + (1 - c) * SUN_LIFT * k * c); });
  const glazes = {
    uBaseG: { value: glaze(LIGHT.table, TABLE_PAINTED) },
    uShadeG: { value: glaze(LIGHT.shade, LIGHT.table) },
    uSunG: { value: glaze(LIGHT.sun, LIGHT.shade) },
    uSunW: { value: glaze(LIGHT.sun, lifted(1)) }, uGlowW: { value: glaze(LIGHT.glow, lifted(GLOW_LIFT)) },
    uLift: { value: new THREE.Vector2(SUN_LIFT, GLOW_LIFT) }
  };

  // prints: unlit, and marked (alpha 0.6) so the painter leaves them alone.
  // The light falls on them too, more gently, so the work stays readable.
  // (paper: how strongly the sheet's bends show in the light, and its sheen)
  const photoMat = (map, paper) => new THREE.ShaderMaterial({
    uniforms: Object.assign({ map: { value: map }, lift: { value: 0 }, ready: { value: 0 },
      uPaper: { value: new THREE.Vector2(paper ? paper.shade : 0, paper ? paper.sheen : 0) } }, dap, glazes),
    vertexShader: `varying vec2 vUv; varying vec3 vDapW; varying vec3 vN;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vDapW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D map; uniform float lift; uniform float ready; uniform vec2 uPaper; varying vec2 vUv; varying vec3 vN;
      uniform vec3 uSunG; uniform vec3 uShadeG;
      ${DAPPLE}
      void main(){ vec3 c = mix(vec3(0.93, 0.925, 0.9), texture2D(map, vUv).rgb, ready);
        float l = dapS(vDapW);
        vec3 tint = mix(vec3(1.0), uSunG, smoothstep(0.3, 0.8, l) * uDap * 0.6);
        // the sheet's own bends: a side turned to the sun is a little lighter, a side turned away a little darker
        vec3 n = normalize(vN);
        c *= 1.0 + (dot(n, uSunDir) - uSunDir.y) * uPaper.x;
        // glossy card: a soft band of sheen across it, stronger in the sun
        float band = exp(-pow((vUv.x * 0.78 + (1.0 - vUv.y) * 0.62 - 0.62) / 0.16, 2.0));
        c = mix(c, vec3(1.0), band * uPaper.y * (0.07 + 0.11 * uDap));
        gl_FragColor = vec4(c * (0.97 + 0.03*lift) * tint, 0.6); }`,
    blending: THREE.NoBlending
  });

  // The live painting is only revealed once a frame has been drawn with every
  // screenshot in it, so a phone never swaps its poster for a table of blank prints.
  let pending = 0;
  const ready = () => {
    if (--pending > 0) return;
    dirty();
    try { if (mode) frame(performance.now()); } catch (e) {}
    document.documentElement.classList.add('gl-ready');
  };
  setTimeout(() => { pending = 0; ready(); }, 4000);
  const loader = new THREE.TextureLoader();
  const tex = (src) => {
    pending++;
    const t = loader.load(src, ready, undefined, ready);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
    return t;
  };

  const scene = new THREE.Scene();
  const add = (obj, parent) => {
    obj.traverse(o => { if (o.isMesh && !o.userData.photo) { o.castShadow = true; o.receiveShadow = true; } });
    (parent || scene).add(obj); return obj;
  };
  // thrown pots: the profile is drawn through its points as a smooth curve
  const lathe = (pts, color, seg) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal');
    const prof = curve.getPoints(pts.length * 6).map(p => new THREE.Vector2(Math.max(0, p.x), p.y));
    return new THREE.Mesh(new THREE.LatheGeometry(prof, seg || 96), toon(color, { side: THREE.DoubleSide }));
  };

  /* ---------------- light ---------------- */
  // plain, even daylight: the sun and shade of the dappling are painted on
  // afterwards as glazes, so this only gives the forms their shading
  scene.add(new THREE.HemisphereLight(0xd8def2, 0xeedcc2, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.35);
  sun.position.set(-1.5, 2.1, -1.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 6 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.006; sun.shadow.radius = 3;
  scene.add(sun);

  /* ---------------- the table ----------------
     Just a tabletop, with no legs, floor or room around it: whitewashed
     boards, painted as a pale, cool-white wash with a faint grain running
     along them and the seams between the boards barely there. The painting
     fades out into the page around it. */
  const topMat = toon(0xf6f5f2), sideMat = toon(0xe4e3df);
  /* Each print (and the phone) has its own painted shadow on the tabletop: a
     flat, cool wash just under it. Nudged, the print lifts a touch and the
     wash slides out from under it, like a sheet of paper, not a 3D object.
     uPS: centre x, z, cos, sin of its turn; uPH: half width, half depth,
     softness, strength. */
  const NPS = 6;
  const pshade = {
    uPS: { value: Array.from({ length: NPS }, () => new THREE.Vector4(99, 99, 1, 0)) },
    uPH: { value: Array.from({ length: NPS }, () => new THREE.Vector4(0, 0, 0.001, 0)) }
  };
  {
    const base = topMat.onBeforeCompile;
    topMat.onBeforeCompile = (sh) => {
      base(sh);
      Object.assign(sh.uniforms, pshade);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec4 uPS[${NPS}]; uniform vec4 uPH[${NPS}];
          float wH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(wH(i), wH(i+vec2(1,0)), f.x), mix(wH(i+vec2(0,1)), wH(i+vec2(1,1)), f.x), f.y); }
          // whitewashed boards: a faint grain along each board, a little
          // unevenness in the wash, and a hairline where two boards meet
          float boards(vec2 p){
            float bw = 0.34, b = floor(p.y / bw), v = fract(p.y / bw);
            vec2 g = vec2(p.x * 1.6 + b * 7.3, p.y * 46.0 + wN(vec2(p.x * 2.2, b)) * 3.0);
            float grain = wN(g) * 0.6 + wN(g * vec2(2.3, 1.9) + 4.0) * 0.4;
            float wash = wN(vec2(p.x * 1.1 + b * 3.1, p.y * 3.0));
            float seam = 1.0 - smoothstep(0.0, 0.012, min(v, 1.0 - v));
            return 1.0 + (grain - 0.5) * 0.05 + (wash - 0.5) * 0.04 - seam * 0.07;
          }
          float printShade(vec2 p){ float s = 0.0;
            for (int i = 0; i < ${NPS}; i++) {
              vec2 d = p - uPS[i].xy;
              vec2 q = vec2(uPS[i].z * d.x - uPS[i].w * d.y, uPS[i].w * d.x + uPS[i].z * d.y);
              vec2 e = abs(q) - uPH[i].xy;
              float sd = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0), b = uPH[i].z;
              s = max(s, uPH[i].w * (1.0 - smoothstep(-b, b, sd)));
            } return s; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= boards(vDapW.xz);`)
        .replace('#include <aomap_fragment>', `{ float pS = printShade(vDapW.xz);
          reflectedLight.directDiffuse *= 1.0 - pS;
          reflectedLight.indirectDiffuse *= 1.0 - 0.7 * pS; }
#include <aomap_fragment>`);
    };
    topMat.customProgramCacheKey = () => 'dapple-top';
  }
  const table = new THREE.Mesh(new THREE.BoxGeometry(9, 0.05, 9), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
  table.position.set(0.4, -0.025, 0.1); table.receiveShadow = true; scene.add(table);

  /* ---------------- prints of the work ---------------- */
  const prints = {};
  /* Each print is its own sheet of paper, lying a little differently: one
     was folded in half and opened again, one curls up at an end, one has a
     corner lifting, one is thicker card with a sheen. lift(u, v) gives the
     sheet's height (u across, v from near -1 to far +1). */
  function sheet(w, h, lift) {
    const g = new THREE.PlaneGeometry(w, h, 24, 16);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, lift(p.getX(i) / (w / 2), p.getY(i) / (h / 2)));
    g.computeVertexNormals();
    g.rotateX(-Math.PI / 2);
    return g;
  }
  const smooth01 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const PAPERS = {
    // folded in half across its width and opened again: a soft ridge down the middle
    fold: { lift: (u) => 0.009 * (1 - Math.sqrt(u * u + 0.004)), shade: 3, sheen: 0 },
    // thin paper whose right end has curled up
    curl: { lift: (u) => 0.016 * Math.pow(smooth01((u - 0.3) / 0.7), 1.8) + 0.0012 * u * u, shade: 1.8, sheen: 0 },
    // its near right corner lifting off the table, as a dog-ear does
    corner: { lift: (u, v) => 0.018 * Math.pow(smooth01(((u - v) / 2 - 0.42) / 0.58), 1.6), shade: 2, sheen: 0 },
    // thicker photo card, lying flat, with a glossy sheen
    card: { lift: (u, v) => 0.0016 * v * v, shade: 1.2, sheen: 1, thick: 0.0032 }
  };
  // a print's painted shadow, from how high it is off the table
  const LIFT = 0.012;
  function shadePrint(p) {
    if (p.i >= NPS) return;
    const sd = dap.uSunDir.value, k = 2.2;
    const hgt = p.rest + Math.max(0, p.lift) * LIFT;
    const ox = -sd.x / sd.y * hgt * k, oz = -sd.z / sd.y * hgt * k;
    const l = Math.max(0, Math.min(1, p.lift));
    pshade.uPS.value[p.i].set(p.base.x + ox, p.base.z + oz, Math.cos(p.rot + p.turn), Math.sin(p.rot + p.turn));
    pshade.uPH.value[p.i].set((p.sw || p.w) / 2, (p.sh || p.h) / 2, 0.0022 + hgt * 0.12, p.device ? 0.5 : 0.42 - l * 0.06);
  }
  function makePrint(key, map, x, z, rot, opts) {
    opts = opts || {};
    // full bleed: the screenshot runs to the paper's edges, with no margin
    const pw = 0.27, ph = 0.18, paper = PAPERS[opts.paper] || PAPERS.fold, thick = paper.thick || 0;
    const g = new THREE.Group();
    const photo = new THREE.Mesh(sheet(pw, ph, paper.lift), photoMat(map, paper));
    photo.position.y = 0.0016 + thick; photo.userData.photo = true;
    g.add(photo);
    // card stock shows its thickness: a thin white edge under the picture
    if (thick) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(pw, thick, ph), toon(0xfbfbf9));
      edge.position.y = thick / 2 + 0.0004; g.add(edge);
    }
    g.position.set(x, opts.y || 0.001, z); g.rotation.y = rot;
    add(g);
    const i = Object.keys(prints).length;
    prints[key] = { group: g, photo, base: g.position.clone(), rot, lift: 0, turn: 0, nudge: i % 2 ? 1 : -1, w: pw, h: ph, cw: pw, ch: ph, i, rest: 0.001 + thick };
    shadePrint(prints[key]);
    return g;
  }

  // Scribe: a plain print with its name and the words its print has on the page
  // (work.toml's print text, e.g. "Details on request"), as the work isn't shown
  const soon = document.createElement('canvas'); soon.width = 900; soon.height = 600;
  const soonTex = new THREE.CanvasTexture(soon); soonTex.colorSpace = THREE.SRGBColorSpace; soonTex.anisotropy = maxAniso;
  const soonEl = document.querySelector('#work-scribe .print--soon span');
  const soonText = (soonEl ? soonEl.textContent.trim() : '').toUpperCase();
  function drawSoon() {
    const c = soon.getContext('2d');
    c.fillStyle = '#95c3cc'; c.fillRect(0, 0, 900, 600);   // Scribe's sky blue (its site's illus-blue-02)
    c.fillStyle = '#181a22'; c.textAlign = 'center';   // --ink: the painting's wash lightens it, so it needs the darkest ink to read on the blue
    c.font = '400 92px "Instrument Serif", Georgia, serif'; c.fillText('Scribe', 450, 290);
    c.font = '500 24px "Geist Mono", ui-monospace, monospace'; c.fillText(soonText, 450, 350);
    soonTex.needsUpdate = true; dirty();
  }
  drawSoon();
  if (document.fonts) Promise.all([document.fonts.load('400 92px "Instrument Serif"'), document.fonts.load('500 24px "Geist Mono"')]).then(drawSoon, () => {});

  // laid out in two loose columns, with room under each for its caption
  makePrint('scribe', soonTex, -0.03, -0.25, 0.06, { paper: 'fold' });
  makePrint('scale', tex('assets/img/work/scale.jpg'), -0.02, 0.06, 0.04, { paper: 'curl' });
  makePrint('literator', tex('assets/img/work/literator.jpg'), 0.31, 0.21, 0.08, { paper: 'corner' });
  makePrint('earlier', tex('assets/img/work/safari.jpg'), 0.0, 0.37, -0.05, { paper: 'card' });

  /* Two devices lie among the prints: Outschool on an iPad and MindPals on a
     phone, simple painted slabs with the screen inset, in the same watercolor
     and line as everything else. w, h: the body; sw, sh: the screen. */
  function makeDevice(key, map, x, z, rot, o) {
    const { w, h, r, sw, sh } = o;
    // (cw, ch: what a close-up brings in to fill the painting: a phone's screen, a tablet whole)
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const bodyG = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.0018, bevelSize: 0.0018, bevelSegments: 2, curveSegments: 6 });
    bodyG.rotateX(-Math.PI / 2); bodyG.translate(0, 0.0018, 0);
    const body = new THREE.Mesh(bodyG, toon(o.color));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh).rotateX(-Math.PI / 2), photoMat(map));
    screen.position.y = 0.0102; screen.userData.photo = true;
    const g = new THREE.Group(); g.add(body, screen);
    // an iPad's cues: the round home button in the bezel to the right of the
    // screen, and the small camera dot opposite it
    if (o.home) {
      const bx = w / 2 - (w - sw) / 4;
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.0054, 32).rotateX(-Math.PI / 2), toon(0xc4c8d2));
      const btn = new THREE.Mesh(new THREE.CircleGeometry(0.0043, 32).rotateX(-Math.PI / 2), toon(0x5f6576));
      const camDot = new THREE.Mesh(new THREE.CircleGeometry(0.0017, 20).rotateX(-Math.PI / 2), toon(0x262a35));
      ring.position.set(bx, 0.0098, 0); btn.position.set(bx, 0.0099, 0); camDot.position.set(-bx, 0.0099, 0);
      g.add(ring, btn, camDot);
    }
    g.position.set(x, 0, z); g.rotation.y = rot;
    add(g);
    g.traverse(m => { if (m.isMesh) m.castShadow = false; });
    const i = Object.keys(prints).length;
    prints[key] = { group: g, photo: screen, base: g.position.clone(), rot, lift: 0, turn: 0, nudge: i % 2 ? 1 : -1, w: w + 0.006, h: h + 0.004, cw: o.phone ? sw : w + 0.004, ch: o.phone ? sh : h + 0.004, device: true, phone: !!o.phone, i, rest: 0.007, sw: w + 0.0038, sh: h + 0.0036 };
    shadePrint(prints[key]);
    return prints[key];
  }
  // Outschool on an iPad, lying in landscape
  // (the prints lie in the order the page reads them, each next to the one
  // before: Scribe, Scale, then MindPals' phone, the iPad, Literator and
  // Safari, so walking on to the next project never passes another one)
  makeDevice('outschool', tex('assets/img/work/outschool.jpg'), 0.58, -0.02, -0.14, { w: 0.276, h: 0.196, r: 0.016, sw: 0.252, sh: 0.168, color: 0x9aa1b6, home: true });

  // MindPals: a phone lying on the table, playing a recording of the app
  {
    const p = makeDevice('mindpals', tex('assets/video/mindpals-prototype.jpg'), 0.29, -0.1, -0.12, { w: 0.074, h: 0.156, r: 0.011, sw: 0.0675, sh: 0.1466, color: 0x5e6784, phone: true });
    // the recording, swapped in once it plays
    const video = document.createElement('video');
    Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'none' });
    video.setAttribute('muted', ''); video.setAttribute('playsinline', '');
    video.src = 'assets/video/mindpals-prototype.mp4';
    const vt = new THREE.VideoTexture(video); vt.colorSpace = THREE.SRGBColorSpace;
    video.addEventListener('playing', () => { p.photo.material.uniforms.map.value = vt; dirty(); });
    p.video = video;
  }

  /* ---------------- the jar of brushes ---------------- */
  const jarPos = new THREE.Vector3(0.52, 0, -0.44);
  {
    // a mid, painted cobalt with a lifted shadow: on any screen it reads as a
    // wash of blue, never a dark glassy shape
    const jar = lathe([[0, 0.012], [0.052, 0.006], [0.06, 0.016], [0.078, 0.05], [0.089, 0.095], [0.086, 0.145], [0.071, 0.186], [0.053, 0.205], [0.048, 0.224], [0.055, 0.236], [0.05, 0.242], [0.042, 0.232], [0.04, 0.2], [0.0, 0.19]], 0x8a9cd8);
    jar.material.gradientMap = softGrad;
    const foot = lathe([[0, 0], [0.054, 0], [0.06, 0.016], [0.0, 0.016]], 0xe2a891);
    const g = new THREE.Group(); g.add(jar, foot);
    // drips of glaze
    const r = Paint ? Paint.rng(5) : Math.random;
    const handles = [0xc0637a, 0x34405e, 0xe5a476, 0x6f86c9, 0x7ea47c, 0xe8c860];
    // the brushes stand in the jar and come up out of the middle of its
    // mouth, fanning out a little from there (each turns about a point at the
    // mouth, so none passes through the jar's sides)
    const MOUTH = 0.226, DEEP = 0.17;
    handles.forEach((hc, i) => {
      const b = new THREE.Group();
      const len = 0.22 + r() * 0.08;
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0028, len, 10), toon(hc));
      handle.position.y = len / 2 - DEEP;
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.004, 0.026, 10), toon(0xcac7c2));
      ferrule.position.y = len - DEEP + 0.012;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0048, 0.034 + r() * 0.012, 10), toon(i % 2 ? 0x3a2e30 : 0x5c4240));
      tip.position.y = len - DEEP + 0.042;
      b.add(handle, ferrule, tip);
      const a = i / handles.length * Math.PI * 2 + r(), tilt = 0.1 + r() * 0.14;
      b.position.set(Math.cos(a) * 0.011, MOUTH, Math.sin(a) * 0.011);
      b.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
      g.add(b);
    });
    g.position.copy(jarPos);
    add(g);
  }

  /* ---------------- the water jar ---------------- */
  {
    const water = lathe([[0, 0.003], [0.05, 0.003], [0.052, 0.01], [0.052, 0.085], [0.0, 0.085]], 0xb6d9c9);
    const glass = lathe([[0.052, 0.085], [0.052, 0.13], [0.056, 0.134], [0.055, 0.138], [0.05, 0.135], [0.05, 0.09]], 0xe9f3ee);
    const g = new THREE.Group(); g.add(water, glass);
    g.position.set(0.78, 0, -0.28);
    add(g);
  }

  /* ---------------- a stoneware bowl ---------------- */
  const bowlPos = new THREE.Vector3(0.22, 0, -0.52);
  {
    const bowl = lathe([[0, 0.002], [0.04, 0.0], [0.046, 0.008], [0.07, 0.035], [0.088, 0.064], [0.091, 0.07], [0.087, 0.071], [0.082, 0.064], [0.064, 0.038], [0.0, 0.012]], 0xe8b6a5);
    const glaze = lathe([[0.0, 0.0125], [0.064, 0.0385], [0.082, 0.0645], [0.086, 0.0705], [0.06, 0.045]], 0x9fd3b8);
    const g = new THREE.Group(); g.add(bowl, glaze);
    g.position.copy(bowlPos);
    add(g);
  }

  /* ---------------- the paint box ---------------- */
  const palPos = new THREE.Vector3(0.66, 0, 0.56);
  const pans = {};
  {
    // white enamel, like a porcelain palette: cool and clean, its shading a
    // pale blue-grey, never the table's colour
    const ENAMEL = 0xfdfdfd, PAN = 0xf6f8fa;
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.016, 0.115), toon(ENAMEL));
    base.position.y = 0.008; g.add(base);
    const cols = { indigo: 0x3d4f86, ultramarine: 0x6478c6, cerulean: 0x5fae9e, sap: 0x7fae68, ochre: 0xe8c25a, sienna: 0xdc9474, vermilion: 0xe07a78, rose: 0xd47591, violet: 0x8f97d2, payne: 0x4a5566, umber: 0x8c6c5c, lemon: 0xf1dd72 };
    Object.keys(cols).forEach((k, i) => {
      const row = Math.floor(i / 6), col = i % 6;
      const pan = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.042), toon(PAN));
      const paint = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.002, 0.036), toon(cols[k]));
      const x = -0.105 + col * 0.042, z = -0.026 + row * 0.052;
      pan.position.set(x, 0.019, z); paint.position.set(x, 0.0215, z);
      g.add(pan, paint); pans[k] = new THREE.Vector3(x, 0.02, z);
    });
    // the lid, standing open, with mixing puddles
    const lid = new THREE.Group();
    const lidBox = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.006, 0.115), toon(ENAMEL));
    lid.add(lidBox);
    const mix = document.createElement('canvas'); mix.width = 540; mix.height = 230;
    const mctx = mix.getContext('2d'); mctx.fillStyle = '#fbfbfb'; mctx.fillRect(0, 0, 540, 230);
    if (Paint) {
      const r = Paint.rng(3);
      [['ultramarine', 40, 30, 150, 90], ['rose', 200, 40, 120, 80], ['sap', 330, 110, 150, 90], ['ochre', 60, 130, 130, 70], ['indigo', 380, 20, 110, 70], ['sienna', 210, 140, 90, 60]].forEach((m, i) => {
        const cv = document.createElement('canvas'); const d = Paint.DPR;
        cv.width = m[3] * d; cv.height = m[4] * d;
        Paint.paint(cv, Paint.makeWash(m[3], m[4], { color: Paint.PIG[m[0]], shape: 'dab', seed: 40 + i, margin: 4 }));
        mctx.globalAlpha = 0.75 + r() * 0.2; mctx.drawImage(cv, m[1], m[2], m[3], m[4]);
      });
    }
    const mixTex = new THREE.CanvasTexture(mix); mixTex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.262, 0.108), toon(0xffffff, { map: mixTex }));
    face.rotation.x = Math.PI / 2; face.position.y = -0.0032; lid.add(face);
    lid.position.set(0, 0.018, -0.058);
    lid.rotation.x = -(Math.PI / 2 + 0.38); // hinged up and back, inside facing you
    lid.children.forEach(c => { c.position.z += 0.0575; });
    g.add(lid);
    g.position.copy(palPos); g.rotation.y = -0.28;
    add(g);
  }

  /* ---------------- two cups of tea ---------------- */
  const cups = [];
  /* The tea: a translucent amber, deepest in the middle where the cup is
     deepest, clearer and lighter toward the side where it's shallow, with a
     bright rim where it meets the cup and a soft reflection of the sky. */
  const teaTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(140, 138, 4, 128, 128, 128);
    [[0, '#94561c'], [0.35, '#ab6c28'], [0.62, '#c78d3e'], [0.8, '#dcae60'], [0.9, '#ebc887'], [0.945, '#f6e3b2'], [0.975, '#fff8e8'], [1, '#efd49b']]
      .forEach(s => g.addColorStop(s[0], s[1]));
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    // the sky in the tea: a soft, pale reflection to one side
    x.save(); x.translate(92, 84); x.rotate(-0.6); x.scale(1, 0.42);
    const h = x.createRadialGradient(0, 0, 0, 0, 0, 52);
    h.addColorStop(0, 'rgba(255,246,226,.5)'); h.addColorStop(1, 'rgba(255,246,226,0)');
    x.fillStyle = h; x.beginPath(); x.arc(0, 0, 52, 0, Math.PI * 2); x.fill(); x.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  function cup(x, z, color, rot) {
    const g = new THREE.Group();
    // a white saucer
    const saucer = lathe([[0, 0.001], [0.045, 0.002], [0.066, 0.011], [0.069, 0.014], [0.064, 0.013], [0.045, 0.006], [0.0, 0.005]], 0xfdfdfd);
    const c = lathe([[0, 0.006], [0.027, 0.006], [0.03, 0.01], [0.04, 0.03], [0.045, 0.058], [0.047, 0.062], [0.043, 0.061], [0.04, 0.034], [0.03, 0.016], [0.0, 0.014]], color);
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.0405, 48).rotateX(-Math.PI / 2), toon(0xffffff, { map: teaTex }));
    tea.position.y = 0.05; tea.rotation.y = -rot;    // the reflection always on the same side, toward the light
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0042, 8, 18, Math.PI * 1.2), toon(color));
    handle.position.set(0.047, 0.038, 0); handle.rotation.z = -Math.PI * 0.6;
    g.add(saucer, c, tea, handle);
    g.position.set(x, 0, z); g.rotation.y = rot;
    add(g); cups.push(g);
  }
  cup(0.08, 0.64, 0xf4cbbd, 0.6);
  cup(0.3, 0.74, 0xe9afbd, 2.4);

  /* ---------------- a sketchbook and a pencil ---------------- */
  // (it lies turned to face you: the painted page upright on the right, its
  // sky at the top and grass below; bookAz is the way it faces)
  const bookPos = new THREE.Vector3(0.86, 0, 0.30), bookAz = -0.32, bookRot = bookAz + Math.PI;
  {
    const g = new THREE.Group();
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.006, 0.25), toon(0x5b6aa8));
    cover.position.y = 0.003; g.add(cover);
    const pageW = 0.176, pageH = 0.236;
    const left = document.createElement('canvas'), right = document.createElement('canvas');
    left.width = right.width = 528; left.height = right.height = 708;
    [left, right].forEach(c => { const x = c.getContext('2d'); x.fillStyle = '#fbf6ef'; x.fillRect(0, 0, c.width, c.height); });
    if (Paint) {
      const d = Paint.DPR, lx = left.getContext('2d');
      const washAt = (ctx, color, shape, x, y, w, h, seed) => {
        const cv = document.createElement('canvas'); cv.width = w * d; cv.height = h * d;
        Paint.paint(cv, Paint.makeWash(w, h, { color: Paint.PIG[color], shape, seed, margin: 6 }));
        ctx.drawImage(cv, x, y, w, h);
      };
      // a little travel sketch: sky, far hills, near hills, a roof
      washAt(lx, 'cerulean', 'graded', 40, 60, 450, 260, 21);
      washAt(lx, 'violet', 'stroke', 30, 250, 470, 90, 22);
      washAt(lx, 'sap', 'patch', 36, 300, 460, 150, 23);
      washAt(lx, 'sienna', 'patch', 300, 280, 80, 60, 24);
      washAt(lx, 'vermilion', 'patch', 290, 255, 100, 40, 25);
      const r = Paint.rng(9);
      for (let i = 0; i < 9; i++) Paint.pencilLine(lx, 50, 520 + i * 18, 480 - r() * 120, 520 + i * 18, r, 1.6);
      // (the facing page of notes is written the other way up on its sheet, so it reads upright too)
      const rx = right.getContext('2d');
      rx.translate(528, 708); rx.rotate(Math.PI);
      for (let i = 0; i < 18; i++) Paint.pencilLine(rx, 48, 80 + i * 32, 480 - r() * 160, 80 + i * 32, r, 1.6);
    }
    // the shadow down in the fold, on both pages (each canvas's left edge is its spine side)
    [left, right].forEach(c => {
      const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0);
      const g = x.createLinearGradient(0, 0, 90, 0);
      g.addColorStop(0, 'rgba(86, 94, 132, .34)'); g.addColorStop(0.35, 'rgba(86, 94, 132, .12)'); g.addColorStop(1, 'rgba(86, 94, 132, 0)');
      x.fillStyle = g; x.fillRect(0, 0, 90, c.height);
    });
    const mk = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t; };
    // An open book's fold: the spine is the low valley in the middle, and
    // each page curves up out of it and on toward its outer edge, where the
    // block of pages under it is thickest.
    // (u: 0 at the spine .. 1 at the outer edge; the height above the cover)
    const fold = (u) => 0.0012 + 0.019 * (1 - Math.pow(1 - u, 2.3));
    const blockMat = toon(0xf4efe7, { side: THREE.DoubleSide });
    const page = (canvas, side) => {
      const geo = new THREE.PlaneGeometry(pageW, pageH, 24, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + pageW / 2;        // 0 at spine .. pageW at edge
        p.setZ(i, fold(x / pageW));
      }
      geo.computeVertexNormals(); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, toon(0xffffff, { map: mk(canvas), side: THREE.DoubleSide }));
      if (side < 0) { m.rotation.y = Math.PI; }
      m.position.set(side * pageW / 2, 0.006, 0);
      // the block of pages under it, its top following the page's curve
      const prof = new THREE.Shape();
      prof.moveTo(0, 0); prof.lineTo(pageW, 0);
      for (let i = 24; i >= 0; i--) prof.lineTo(pageW * i / 24, fold(i / 24) - 0.0006);
      const blk = new THREE.ExtrudeGeometry(prof, { depth: pageH * 0.994, bevelEnabled: false, curveSegments: 1 });
      blk.translate(0, 0, -pageH * 0.497);
      const b = new THREE.Mesh(blk, blockMat);
      b.position.y = 0.006; b.scale.x = side;
      g.add(b);
      return m;
    };
    const L = page(left, -1), R = page(right, 1);
    g.add(L, R);
    const pencil = new THREE.Group();
    const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.16, 6), toon(0xeccb63));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.0038, 0.02, 6), toon(0xf0d6ad));
    cone.position.y = 0.09;
    const lead = new THREE.Mesh(new THREE.ConeGeometry(0.0012, 0.0065, 6), toon(0x3a3a40));
    lead.position.y = 0.0995;
    pencil.add(wood, cone, lead);
    pencil.rotation.set(0, 0.5, Math.PI / 2); pencil.position.set(0.03, 0.0098, 0.15);
    g.add(pencil);
    g.position.copy(bookPos); g.rotation.y = bookRot;
    add(g);
  }

  /* ---------------- the painter (post-process) ---------------- */
  const paperCanvas = Paint && Paint.paper ? Paint.paper.height : (() => { const c = document.createElement('canvas'); c.width = c.height = 4; return c; })();
  const paperTex = new THREE.CanvasTexture(paperCanvas);
  paperTex.wrapS = paperTex.wrapT = THREE.RepeatWrapping; paperTex.colorSpace = THREE.NoColorSpace;
  // the page is a clean, smooth sheet: the painting fades out to exactly its colour
  const bgCol = (() => {
    const m = /#([0-9a-f]{6})/i.exec(getComputedStyle(document.documentElement).getPropertyValue('--bg')) || [0, 'f6f4ef'];
    const n = parseInt(m[1], 16); return new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
  })();

  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: Q.msaa });
  // The painter's hand (its tremor and bristle jitter), the unevenness of each
  // wash, where it leaves slivers of paper, its ragged edges, the ink line's
  // wander and the wash edge of the whole painting are fixed in place on the
  // sheet. They're worked out once per canvas size into four small "field"
  // textures instead of every frame for every pixel.
  const NOISE = /* glsl */`
      float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v; }`;
  const fieldMat = new THREE.ShaderMaterial({
    uniforms: { uDpr: { value: 1 }, uSeed: { value: 0.37 }, uWhich: { value: 0 } },
    vertexShader: `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      precision highp float;
      uniform float uDpr; uniform float uSeed; uniform float uWhich;
      ${NOISE}
      void main(){
        vec2 fc = gl_FragCoord.xy / uDpr;
        vec4 o;
        // A: the hand's slow tremor (xy) and bristle jitter (zw)
        if (uWhich < 0.5) o = vec4(fbm(fc/95.0+uSeed), fbm(fc/95.0+31.7+uSeed), noise(fc/7.0), noise(fc/7.0+7.1));
        // B: turbulence, big slow blotches, slivers of paper, the ragged edge's threshold
        // (the granules come from three layers of fine noise turned to different
        // angles, so they never line up into square blocks)
        else if (uWhich < 1.5) {
          float gr = noise(mat2(0.8, -0.6, 0.6, 0.8) * fc / 3.1) * 0.42
                   + noise(mat2(0.28, 0.96, -0.96, 0.28) * fc / 1.6 + 5.3) * 0.33
                   + noise(mat2(-0.5, 0.866, -0.866, -0.5) * fc / 6.3 + 2.1) * 0.25;
          o = vec4(fbm(fc/150.0+3.1), fbm(fc/260.0+9.0), noise(fc/22.0+4.0),
                   0.5 + (gr-0.5)*0.46 + (fbm(fc/38.0)-0.5)*0.35);
        }
        // C: the ink line's wander (xy), its broken line (z), where wash edges wander (w)
        else if (uWhich < 2.5) o = vec4(fbm(fc/60.0+11.0), fbm(fc/60.0+23.0), noise(fc/2.5), noise(fc/140.0));
        // D: the painting's own wash edge: its big wander (x), a finer one (y), where the page's edge wanders (z), a smooth wander for the wash's edge (w)
        else o = vec4(fbm(fc/70.0+5.0), fbm(fc/16.0+2.0), fbm(fc/45.0+8.0), noise(fc/130.0+1.3)*0.65 + noise(fc/55.0+4.1)*0.35);
        gl_FragColor = o;
      }`,
    depthTest: false, depthWrite: false
  });
  const fieldOpts = { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
  // a few sizes are kept (a resize or a turn of a phone brings a new one)
  const fieldCache = new Map();
  function fieldsFor(w, h, dpr) {
    const key = w + 'x' + h + '@' + dpr;
    let f = fieldCache.get(key);
    if (f) { fieldCache.delete(key); fieldCache.set(key, f); return f; }
    f = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(w, h, fieldOpts));
    postMesh.material = fieldMat; fieldMat.uniforms.uDpr.value = dpr;
    f.forEach((t, i) => { fieldMat.uniforms.uWhich.value = i; renderer.setRenderTarget(t); renderer.render(postScene, postCam); });
    postMesh.material = post;
    fieldCache.set(key, f);
    while (fieldCache.size > 3) { const k = fieldCache.keys().next().value; fieldCache.get(k).forEach(t => t.dispose()); fieldCache.delete(k); }
    return f;
  }
  const postU = Object.assign({
      tScene: { value: rt.texture }, tPaper: { value: paperTex }, uBg: { value: bgCol },
      tFA: { value: null }, tFB: { value: null }, tFC: { value: null }, tFD: { value: null },
      uClip: { value: new THREE.Vector2(0, 1) }, uKeep: { value: 0 },
      uVig: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) }, uRound: { value: 0 }, uZoom: { value: 0 }, uBreak: { value: 1 }, uOrg: { value: new THREE.Vector2(0, 1) }, uShp: { value: new THREE.Vector2(0, 2) },
      uCutB: { value: new THREE.Vector4(9, 9, 9, 9) },
      uTxt: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector4(9, 9, 9, 9)) }, uGap: { value: 36 }, uHB: { value: new THREE.Vector4(0, 0, 1, 1) },
      uFB: { value: new THREE.Vector4(0, 0, 1, 1) }, uEnd: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uSat: { value: 1.12 },
      uPaperOff: { value: new THREE.Vector2(0, 0) }, uH: { value: 1 }, uSeed: { value: 0.37 }, uK: { value: 1 },
      tCache: { value: null }, tCacheK: { value: null }, uMote: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }
    }, dap, glazes);
  // The painter, in parts. On a still view only the light, the motes and what
  // reads the light (the prints, the ink round them) change from frame to
  // frame. So the rest of the painting is kept (postPaint, postKeep) and each
  // frame of the gentle motion only lays those over it (postLive).
  const POST_HEAD = /* glsl */`
      precision highp float;
      uniform sampler2D tScene; uniform sampler2D tPaper; uniform vec3 uBg; uniform vec2 uClip; uniform float uKeep; uniform vec4 uCutB; uniform vec4 uTxt[5]; uniform float uGap; uniform vec4 uHB; uniform vec4 uFB; uniform float uEnd;
      uniform sampler2D tFA; uniform sampler2D tFB; uniform sampler2D tFC; uniform sampler2D tFD;
      uniform float uSat; uniform vec2 uRes; uniform float uDpr; uniform vec2 uPaperOff; uniform float uH; uniform float uSeed;
      uniform float uK; uniform vec4 uVig; uniform float uRound; uniform float uZoom; uniform float uBreak; uniform float uTime; uniform vec2 uOrg; uniform vec2 uShp;
      uniform vec3 uBaseG; uniform vec3 uShadeG; uniform vec3 uSunW; uniform vec3 uGlowW; uniform vec2 uLift;
      uniform vec4 uMote[10];
      varying vec2 vUv;
      ${DAPPLE}
      vec3 toS(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }
      float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      float cover(float a){ return smoothstep(0.4, 0.55, a); }
      // a soft shoulder, so pale colours stay colour instead of burning out to white
      vec3 sh(vec3 c){ float m = max(c.r, max(c.g, c.b)); float k = 0.72;
        return m > k ? c * (k + (1.0 - k) * (1.0 - exp(-(m - k) / (1.0 - k)))) / m : c; }
      // A painter doesn't blend a smooth gradient: she lays a few flat washes,
      // light to dark, each with a wobbly edge.
      vec3 wash(vec3 c, float o){
        float L = luma(c);
        float x = L * 4.0 + o, i = floor(x), f = fract(x);
        float Lq = (i + 0.2 + 0.8 * smoothstep(0.3, 0.7, f) - o) / 4.0;
        return mix(c, clamp(c * (Lq + 0.03) / (L + 0.03), 0.0, 1.0), 0.62 * (1.0 - smoothstep(0.66, 0.84, L)));
      }
      // prints are painted as plain white paper; the photograph itself is laid on top later
      vec3 pig(vec4 t, float o){ float ph = step(0.45, t.a) * step(t.a, 0.78); return mix(wash(toS(sh(t.rgb)), o), vec3(0.96, 0.95, 0.93), ph); }
      // The painting's outline around the table is a wash poured on the paper,
      // never a box and never a cluster of circles: one continuous area whose
      // edge wanders gently (a few slow waves round its outline, too small to
      // pinch it into lobes).
      // q: in the painting area's own units (about 1 at its edge), y up.
      // c: centre, r: radii, pe: how square it is (2 = an oval), w: the waves'
      // strengths (the 1st, 2nd, 3rd and a fine 5th), ph: their angles
      float blob(vec2 q, vec2 c, vec2 r, float pe, vec4 w, vec4 ph){
        vec2 d = (q - c) / r;
        float a = atan(d.y, d.x);
        float n = pow(pow(abs(d.x), pe) + pow(abs(d.y), pe), 1.0 / pe);
        float k = 1.0 + w.x * cos(a - ph.x) + w.y * cos(2.0 * a - ph.y) + w.z * cos(3.0 * a - ph.z) + w.w * cos(5.0 * a - ph.w);
        return (n - k) * min(r.x, r.y);
      }
      float organic(vec2 q, vec2 org, vec2 shp, float sc, vec2 P){
        // a section's wash: one soft, uneven area inside its painting area,
        // its outline shifting from object to object (shp.x), squarer round
        // the open sketchbook (shp.y)
        float t = shp.x;
        float s = blob(q, vec2(-0.02, 0.0), vec2(0.95, 0.9), shp.y,
                       vec4(0.05, 0.075, 0.04, 0.015), vec4(t * 1.7, t * 2.3 + 1.0, t * 0.9 + 2.0, t * 3.1)) * sc;
        // the first screen's wash. On a phone or tablet: one continuous area
        // filling its window, running off the page's right edge (squarer on
        // a tablet, so it fills the window's corners and comes up beside the title). On a wide
        // screen (uHB, in CSS px, worked out from the page in table.js): a
        // much bigger area that runs off the top and the right of the page,
        // so the navigation floats on it, and reaches in toward the words
        // (they're kept clear of it below, with uTxt).
        float hN = blob(q, vec2(0.05, -0.04), vec2(1.06, 1.04), shp.y,
                        vec4(0.1, 0.08, 0.05, 0.018), vec4(-0.5, -1.0, 2.4, 2.2)) * sc;
        float hW = blob(P, uHB.xy, uHB.zw, 2.0, vec4(0.1, 0.07, 0.06, 0.018), vec4(-0.75, -1.6, 2.7, 2.2));
        // the end of the page, on a wide screen (uFB, CSS px): the whole
        // scene again, in a wash as big as the first screen's, running off
        // the left and the bottom of the page, curving round under the
        // header, and reaching in round the footer's words
        float hF = blob(P, uFB.xy, uFB.zw, 2.0, vec4(0.09, 0.07, 0.05, 0.018), vec4(2.5, 0.7, 1.2, 0.4));
        return mix(mix(s, mix(hN, hW, org.y), org.x), hF, uEnd);
      }
      // a smooth minimum: where two edges meet, they flow into each other in
      // a rounded curve instead of meeting in a corner
      float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
      float sdBox(vec2 p, vec4 r){ vec2 c = (r.xy + r.zw) * 0.5, h = abs(r.zw - r.xy) * 0.5; vec2 d = abs(p - c) - h;
        return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }`;
  const POST_PRE = /* glsl */`
        vec2 px = uDpr / uRes;                       // one CSS pixel in uv
        vec2 fc = gl_FragCoord.xy / uDpr;           // CSS pixels
        vec2 pp = vec2(fc.x, uH - fc.y) + uPaperOff;
        vec2 css = uRes / uDpr, P = vUv * css;
        vec4 fD = texture2D(tFD, vUv);

        // The painting stays clear of the words. Where the page's text blocks
        // come near it, the wash simply stops short in a soft, wandering edge.
        float wander = (fD.z - 0.5) * 30.0;
        float dCut = sdBox(P, uCutB * vec4(css, css));
        // the first screen's words (title, buttons), the name at the
        // top left, and the footer's words: the wash comes in close and flows
        // round them in its own watercolor edge (eTxt, below). The blocks
        // merge into one smooth shape, so the edge never steps from one to
        // the next in a corner.
        float dTxt = smin(smin(sdBox(P, uTxt[0] * vec4(css, css)), sdBox(P, uTxt[1] * vec4(css, css)), 90.0), sdBox(P, uTxt[2] * vec4(css, css)), 90.0);
        dTxt = smin(dTxt, sdBox(P, uTxt[3] * vec4(css, css)), 120.0);
        dTxt = min(dTxt, sdBox(P, uTxt[4] * vec4(css, css)));
        float cutM = smoothstep(0.0, 44.0, dCut + wander) * smoothstep(0.0, 10.0, dTxt);
        float clipM = smoothstep(0.0, 24.0, (vUv.x - uClip.x) * css.x + wander) * smoothstep(0.0, 24.0, (uClip.y - vUv.x) * css.x + wander);

        // The painting's own edge. Around the table it's a wash poured on the
        // page (organic, above), whose edge feathers out and breaks up into
        // granules on the paper. While a print is read (uRound) the painting ends the way
        // round 6, version 3's did: a soft, round watercolor fade around the
        // print, wandering widely, with pigment pooling where the wash
        // stopped, and the table showing all round the print.
        vec2 hc = uVig.zw * css, pc = (vUv - uVig.xy) * css;
        float sdE = organic(pc / hc, uOrg, uShp, sqrt(hc.x * hc.y), P);               // CSS px, < 0 inside
        float eN = (fD.w - 0.5) * 34.0 * uK + (fD.x - 0.5) * 24.0 * uK + (fD.y - 0.5) * 7.0;
        float dE = sdE + eN;
        float eBlock = -dE / (84.0 * uK);           // 0 at the edge, 1 a feather's width inside
        float eTxt = (dTxt - uGap - eN) / (84.0 * uK);
        // the round fade: 0 at the centre, 1 at the rim of the ellipse uVig.
        // As the camera comes in (uZoom) the shape squares out a little, so
        // a screenshot filling the width still sits whole inside the broken,
        // pooling wash edge, which stays in view all round it.
        vec2 qv = abs(pc / hc);
        float pe = mix(2.0, 4.0, uZoom);
        float vN = pow(pow(qv.x, pe) + pow(qv.y, pe), 1.0 / pe);
        float vSoft = vN + (fD.x - 0.5) * mix(0.5, 0.38, uZoom);
        float vR = vSoft + (fD.y - 0.5) * 0.1;
        float eRound = (1.0 - vR) / mix(0.26, 0.2, uZoom);   // it fades over the outer quarter, a narrower band close up
        float eShape = mix(eBlock, eRound, uRound);
        // (where the wash's edge meets the words' edge, a rounded curve, not a corner)
        float eRaw = smin(eShape, eTxt, 0.9);
        float e = clamp(eRaw, 0.0, 1.0);
        float vm = e * e * (3.0 - 2.0 * e);
        // the pen runs on a little past the wash, as an urban sketcher's does
        // (but never toward the words)
        float eInk = smin(eShape + mix(0.5, 0.55, uRound), eTxt, 0.9);
        float M = clipM * cutM * step(0.001, eInk);`;
  const POST_PAINT = /* glsl */`
          vec4 fA = texture2D(tFA, vUv), fB = texture2D(tFB, vUv), fC = texture2D(tFC, vUv);
          // the hand: slow tremor plus a little bristle jitter
          vec2 off = (fA.xy - 0.5) * 6.5 * uK + (fA.zw - 0.5) * 0.8;
          vec2 uv = vUv + off * px;
          vec4 s = texture2D(tScene, uv);
          vec4 s0 = texture2D(tScene, vUv);
          float paint = cover(s.a);
          float wo = (fC.a - 0.5) * 0.24;
          vec3 cs = pig(s, wo);

          // neighbourhood, for drying edges and bleeding
          vec3 cb = vec3(0.0); float ab = 0.0;
          for (int i = 0; i < 12; i++) {
            float fi = float(i);
            float ang = fi * 0.5236 + (fi > 5.5 ? 0.26 : 0.0) + uSeed;
            float rad = (fi > 5.5 ? 6.0 : 3.0) * uK;
            vec2 dq = vec2(cos(ang), sin(ang)) * rad;
            vec4 t = texture2D(tScene, uv + dq * px);
            float a = cover(t.a);
            cb += pig(t, wo) * a; ab += a;
          }
          vec3 cAvg = ab > 0.001 ? cb / ab : vec3(1.0);
          float aAvg = ab / 12.0;
          float lumC = luma(cs);

          float edge = clamp(length(cs - cAvg) * 1.5, 0.0, 1.0) * paint;
          // a darker wash dries with a hard, dark rim where it meets a lighter one
          float dryRim = clamp((luma(cAvg) - lumC) * 6.0 - 0.08, 0.0, 1.0) * paint;
          float rim  = clamp((paint - aAvg) * 1.7, 0.0, 1.0);
          float tooth = texture2D(tPaper, pp / 512.0).r;
          float turb = fB.r - 0.5;
          float blot = fB.g - 0.5;     // big, slow unevenness of a wash
          float gapN = smoothstep(0.58, 0.7, fB.b);
          float dk = 1.0 - lumC;
          float d = 1.0 + edge * 0.45 * (1.0 - gapN) + dryRim * 0.7 + rim * 0.6 + turb * 0.4 + blot * 0.42
                  + (0.32 - tooth) * (0.12 + 0.7 * dk * dk);

          vec3 base = mix(cAvg, cs, paint);
          vec3 cp = base - (base - base*base) * (1.0 - base * 0.35) * (d - 1.0);
          cp = mix(cp, vec3(1.0), clamp(edge * 1.6 - 0.25, 0.0, 1.0) * gapN * 0.85);
          float lum = luma(base);
          cp = mix(vec3(luma(cp)), cp, uSat);
          cp = mix(cp, vec3(1.0), smoothstep(0.9, 0.98, lum) * 0.7);    // highlights left as paper
          cp *= 1.0 + vec3(0.04, 0.01, -0.03) * blot * 2.0 * paint;      // a wash drifts warmer and cooler as it dries
          // pigment pools just inside the painting's edge, where the wash
          // dried, as in round 6, version 3: on the first screen as well as
          // round the print being read (uBreak)
          float brk = max(uRound, uBreak);
          cp = mix(cp, cp * cp, smoothstep(0.08, 0.3, e) * (1.0 - smoothstep(0.3, 0.75, e)) * 0.12 * (1.0 - brk));
          cp = mix(cp, cp * cp, smoothstep(0.0, 0.38, e) * (1.0 - smoothstep(0.38, 1.46, eRaw)) * 0.35 * brk);
          cp = clamp(cp, 0.0, 1.0);

          // ragged, bleeding edge of each shape
          float cov = max(paint, aAvg * 0.95);
          float thr = fB.a;
          // the wash ends in a broken, granular edge, as a wash does when it
          // dries on the paper's tooth: round the print being read, and on
          // the first screen too
          float vmR = mix(vm, smoothstep(thr - 0.2, thr + 0.2, vm), brk);
          float A = smoothstep(thr - 0.12, thr + 0.12, cov) * vmR * M;

          col = mix(vec3(1.0), cp, A);
          col *= 1.0 + (tooth - 0.32) * 0.09 * A;`;
  const POST_INK = /* glsl */`
          // the ink line, as an urban sketcher draws it: a confident pen line,
          // a little off from the wash, which is laid on loosely after it
          vec2 uv2 = vUv + (fC.xy - 0.5) * 6.0 * px;
          vec4 n1 = texture2D(tScene, uv2 + vec2(px.x, 0.0)), n2 = texture2D(tScene, uv2 - vec2(px.x, 0.0));
          vec4 n3 = texture2D(tScene, uv2 + vec2(0.0, px.y)), n4 = texture2D(tScene, uv2 - vec2(0.0, px.y));
          float g = abs(cover(n1.a) - cover(n2.a)) + abs(cover(n3.a) - cover(n4.a));
          g += (length(toS(n1.rgb) - toS(n2.rgb)) + length(toS(n3.rgb) - toS(n4.rgb))) * 0.75;
          float ink = smoothstep(0.3, 0.85, g) * (0.72 + 0.28 * fC.b) * smoothstep(0.0, 0.45, eInk) * M;
          col *= 1.0 - ink * vec3(0.72, 0.7, 0.6);
          col *= uBg;`;
  const POST_LIGHT = /* glsl */`
          // The light (see LIGHT). Everything painted is first taken to the
          // table's own colour, which stays when the light has gone. The
          // leaf shade is laid on top of it, darker and a little cool, and
          // the sun as brighter, warmer patches: its heart the lightest,
          // warmest thing on the table, with r7-03's gold warmth glowing just
          // inside its edge. Both fade with the light. (The light is read
          // without the hand's tremor, so its edges stay soft.)
          float onT = step(0.79, s0.a) * A;
          if (onT > 0.0) {
            // white things (the enamel paint box, the saucers, paper) stay
            // white in the sun, as white enamel does: they take its light but
            // much less of its gold
            float whiteK = 1.0 - 0.65 * smoothstep(0.9, 0.97, luma(col));
            col = mix(col, col * uBaseG, onT);
            float lit = onT * uDap;
            float sunL = clamp((s0.a - 0.8) * 5.0, 0.0, 1.0);
            float Lk = smoothstep(0.25, 0.85, sunL);      // toward the heart of a patch
            float W = smoothstep(0.15, 0.55, sunL);       // the warmth, coming in with the light from just inside its edge
            col = mix(col, col * uShadeG, (1.0 - W) * lit);   // the shade, where the light doesn't reach
            float amt = mix(uLift.y * W, 1.0, Lk) * lit;
            vec3 c2 = col + (1.0 - col) * uLift.x * amt * col;
            c2 *= mix(vec3(1.0), mix(uGlowW, uSunW, Lk), W * lit * whiteK);
            col = clamp(c2, 0.0, 1.0);
          }

          // prints of the work: real photographs, never painted over
          float photo = step(0.45, s0.a) * step(s0.a, 0.78);
          // (the print being read stays whole and sharp; the camera keeps it well inside the fade)
          float showP = photo * mix(smoothstep(0.35, 0.9, vm), smoothstep(0.05, 0.4, vm), uRound) * M;
          col = mix(col, toS(s0.rgb), showP);

          // A few motes shining in the light, like dust in a sunbeam: sparse,
          // and brighter than anything else on the table, each a white-hot
          // point in a soft halo of the sun's gold. They float slowly across
          // the painting on their own paths and twinkle as they turn, now and
          // then flashing a tiny star. They come and go with the light (and
          // hold still with reduced motion, when the light's clock stands still).
          if (uDap > 0.002) {
            float mo = 0.0, ha = 0.0, st = 0.0;
            for (int i = 0; i < 10; i++) {
@MOTE@
              float dd = dot(dv, dv);
              // (a mote's light reaches about 25 of its radii; past that it adds
              // less than a thousandth of a shade, so it isn't worked out)
              if (dd < 600.0 * r * r) {
@MOTE_PH@
              float tw = 0.35 + 0.65 * ph * ph * ph;
              mo += exp(-dd / (r * r)) * tw;
              ha += exp(-dd / (r * r * 26.0)) * (0.45 + 0.55 * tw);
              // at its brightest, a tiny four-pointed glint
              float ry = exp(-abs(dv.x) / (r * 3.2)) * exp(-dv.y * dv.y / 0.7) + exp(-abs(dv.y) / (r * 3.2)) * exp(-dv.x * dv.x / 0.7);
              st += ry * smoothstep(0.55, 1.0, ph) * exp(-dd / (r * r * 60.0));
              }
            }
            float inP = uDap * smoothstep(0.15, 0.6, vm) * M;
            col = mix(col, vec3(1.0, 0.88, 0.56), clamp(ha, 0.0, 1.0) * 0.55 * inP);
            col = mix(col, vec3(1.0, 1.0, 0.96), clamp(mo * 1.4 + st * 0.8, 0.0, 1.0) * inP);
          }`;
  // Where each mote is: per pixel, as it always was (MOTE_PX), or once a
  // frame in placeMotes() and handed over in uMote (MOTE_UNI): the same paths
  // from the same seeds.
  const MOTE_PX = [`              float fi = float(i);
              vec3 hh = fract(sin(vec3(fi * 12.9898 + 1.3, fi * 78.233 + 4.1, fi * 37.719 + 2.7)) * 43758.5453);
              float t = uTime;
              vec2 bp = (hh.xy * 2.0 - 1.0) * vec2(0.72, 0.66);
              // a slow, looping float, with a little flutter on top
              vec2 dr = vec2(sin(t * (0.1 + 0.06 * hh.z) + fi * 1.9) * 0.2 + sin(t * (0.43 + 0.2 * hh.x) + fi * 3.1) * 0.025,
                             cos(t * (0.08 + 0.05 * hh.x) + fi * 2.3) * 0.16 + sin(t * (0.37 + 0.2 * hh.y) + fi) * 0.025);
              vec2 mp = (uVig.xy + (bp + dr) * uVig.zw) * css;
              float r = mix(1.9, 3.4, hh.z) * max(0.75, uK);
              vec2 dv = P - mp;`, `              // twinkle: mostly a soft glow, rising now and then to a bright flash
              float ph = 0.5 + 0.5 * sin(t * (0.55 + 0.5 * hh.x) + fi * 2.3);`];
  const MOTE_UNI = [`              vec4 mt = uMote[i];
              float r = mt.z;
              vec2 dv = P - mt.xy;`, `              // twinkle: mostly a soft glow, rising now and then to a bright flash
              float ph = mt.w;`];
  // the motes' seeds, worked out on the graphics chip exactly as the shader
  // does, once (null if it can't hand floats back: then per pixel)
  const moteSeeds = (() => {
    if (/[?&]motes=px\b/.test(location.search) || !renderer.extensions.has('EXT_color_buffer_float')) return null;
    try {
      const t = new THREE.WebGLRenderTarget(16, 1, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      const m = new THREE.ShaderMaterial({ vertexShader: `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `precision highp float; void main(){ float fi = floor(gl_FragCoord.x);
          gl_FragColor = vec4(fract(sin(vec3(fi * 12.9898 + 1.3, fi * 78.233 + 4.1, fi * 37.719 + 2.7)) * 43758.5453), 1.0); }`, depthTest: false, depthWrite: false });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      const sc = new THREE.Scene(), me = new THREE.Mesh(g, m); me.frustumCulled = false; sc.add(me);
      renderer.setRenderTarget(t); renderer.render(sc, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
      const px = new Float32Array(64); renderer.readRenderTargetPixels(t, 0, 0, 16, 1, px);
      renderer.setRenderTarget(null); t.dispose(); m.dispose(); g.dispose();
      return px.every(Number.isFinite) ? px : null;
    } catch (e) { return null; }
  })();
  const MOTE = moteSeeds ? MOTE_UNI : MOTE_PX;
  const postMat = (extra, body) => new THREE.ShaderMaterial({
    uniforms: postU,
    vertexShader: `varying vec2 vUv; varying vec3 vDapW; void main(){ vUv = uv; vDapW = vec3(0.0); gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: (POST_HEAD + extra + `
      void main(){
` + body + `
      }`).replace('@MOTE_PH@', MOTE[1]).replace('@MOTE@', MOTE[0]),
    depthTest: false, depthWrite: false
  });
  // the whole painting in one pass (while anything but the light moves)
  const post = postMat('', POST_PRE + `

        // off the painting it's just the page: nothing more to work out
        vec3 col = uBg;
        if (M > 0.0) {
` + POST_PAINT + `

` + POST_INK + `

` + POST_LIGHT + `
        }
        gl_FragColor = vec4(col, 1.0);`);
  // kept: the painting before its ink line and the light, and its coverage
  const postPaint = postMat('', POST_PRE + `
        vec3 col = uBg; float cA = 0.0;
        if (M > 0.0) {
` + POST_PAINT + `
          cA = A;
        }
        gl_FragColor = vec4(col, cA);`);
  // kept: where the ink, the prints and the motes may show, and the painting's mask
  const postKeep = postMat('', POST_PRE + `
        gl_FragColor = vec4(smoothstep(0.0, 0.45, eInk) * M, mix(smoothstep(0.35, 0.9, vm), smoothstep(0.05, 0.4, vm), uRound) * M, smoothstep(0.15, 0.6, vm) * M, M);`);
  // each frame of the gentle motion: the ink line, the light, the prints and the motes, over what was kept
  const liveSwap = [['smoothstep(0.0, 0.45, eInk) * M;', 'kk.x;'],
    ['mix(smoothstep(0.35, 0.9, vm), smoothstep(0.05, 0.4, vm), uRound) * M;', 'kk.y;'],
    ['uDap * smoothstep(0.15, 0.6, vm) * M;', 'uDap * kk.z;']];
  const liveBody = liveSwap.reduce((b, [a, c]) => { if (b.indexOf(a) < 0) throw new Error('postLive: ' + a); return b.replace(a, c); }, POST_INK + '\n' + POST_LIGHT);
  const postLive = postMat(`
      uniform sampler2D tCache; uniform sampler2D tCacheK;`, `
        vec2 px = uDpr / uRes;
        vec2 css = uRes / uDpr, P = vUv * css;
        vec3 col = uBg;
        vec4 kk = texture2D(tCacheK, vUv);
        if (kk.w > 0.0) {
          vec4 cc = texture2D(tCache, vUv);
          col = cc.rgb; float A = cc.a;
          vec4 fC = texture2D(tFC, vUv), s0 = texture2D(tScene, vUv);
` + liveBody + `
        }
        gl_FragColor = vec4(col, 1.0);`);
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const postMesh = new THREE.Mesh(tri, post); postMesh.frustumCulled = false;
  const postScene = new THREE.Scene(); postScene.add(postMesh);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /* ---------------- the views ---------------- */
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 30);
  const VIEWS = {
    hero:      { t: [0.34, 0.0, 0.08], az: 0.18, el: 0.74, fov: 30, fit: [1.08, 0.86] },
    // (a tablet's first screen: closer, so the objects are larger, spreading down into the bottom right)
    heroTab:   { t: [0.4, 0.0, 0.08], az: 0.26, el: 0.78, fov: 30, fit: [0.98, 0.84], pe: 3.2 },
    spread:    { t: [0.2, 0.0, 0.08], az: 0.06, el: 1.02, fov: 30, fit: [0.95, 0.85] },
    wide:      { t: [0.42, 0.0, 0.08], az: -0.3, el: 0.78, fov: 32, fit: [1.25, 1.1] },
    palette:   { t: [palPos.x + 0.01, 0.03, palPos.z - 0.01], az: 0.32, el: 0.72, fov: 30, fit: [0.5, 0.36] },
    strategy:  { t: [palPos.x - 0.02, 0.02, palPos.z + 0.02], az: 0.12, el: 0.95, fov: 28, fit: [0.4, 0.27] },
    sprint:    { t: [palPos.x + 0.05, 0.03, palPos.z - 0.03], az: 0.55, el: 0.62, fov: 28, fit: [0.42, 0.3] },
    brushes:   { t: [jarPos.x - 0.06, 0.13, jarPos.z + 0.02], az: -0.1, el: 0.42, fov: 30, fit: [0.5, 0.48] },
    tea:       { t: [0.19, 0.02, 0.69], az: 0.42, el: 0.72, fov: 30, fit: [0.42, 0.3] },
    pottery:   { t: [(bowlPos.x + jarPos.x) / 2, 0.08, -0.48], az: -0.05, el: 0.44, fov: 30, fit: [0.6, 0.4] },
    // (the open sketchbook sits well inside a squarer area of its own, so the painting covers all of it)
    sketchbook:{ t: [bookPos.x, 0.0, bookPos.z], az: bookAz, el: 1.0, fov: 30, fit: [0.56, 0.42], pe: 3.2 }
  };
  // each object's wash has an outline of its own, which shifts as the camera walks to the next
  const SHAPES = { palette: 1.3, strategy: 1.9, sprint: 2.5, tea: 3.2, pottery: 4.1, brushes: 4.8, sketchbook: 5.6, wide: 6.4, spread: 7.1 };
  // Reading a project: the camera comes down over its print, squared up to
  // it, close enough that the print fills the painting and the screenshot
  // can be read. A slight tilt keeps it a print lying on a table.
  const READ = ['scribe', 'scale', 'mindpals', 'outschool', 'literator', 'earlier'];
  READ.forEach(k => {
    const p = prints[k];
    VIEWS[k] = p.phone
      ? { t: [p.base.x, 0.01, p.base.z], az: p.rot, el: 1.36, fov: 24, fit: [p.w * 1.04, p.h * 1.02], read: 1, pw: p.w, ph: p.h, cw: p.cw, ch: p.ch }
      : { t: [p.base.x, p.device ? 0.01 : 0.002, p.base.z], az: p.rot, el: 1.3, fov: 24, fit: [p.w * 1.02, p.h * 1.02], read: 1, pw: p.w, ph: p.h, cw: p.cw, ch: p.ch };
  });
  /* Reading on through a project, the camera keeps coming in until the
     screenshot fills the painting area's width while staying whole (contain,
     not cover: nothing of the work is cropped), squaring up over it as it
     comes. A phone's screen comes in as large as it fits, whole. The
     painting's broken watercolor edge stays all round it, inside the area,
     as in r8-03: the screenshot fills the width inside that painted edge.
     z: 0 as the project starts, 1 once the screenshot fills the area. */
  const COVER_EL = 1.5;
  function zoomIn(v, L, d, s) {
    const z = Math.min(1, Math.max(0, L.z || 0));
    if (!v.read || z <= 0) return d;
    const e = z * z * (3 - 2 * z);
    const tanH = Math.tan(v.fov * Math.PI / 360);
    // (a margin, so the screenshot sits whole inside the painted edge)
    const dCover = Math.max(v.cw / (2 * tanH * L.aspect * L.cw), v.ch / (2 * tanH * L.ch)) / (v.pw < 0.1 ? 0.74 : 0.78);
    s[5] = v.el + (COVER_EL - v.el) * e;
    s[17] = e;
    const R = 0.49;
    s[9] = L.vig[0] + (L.cx - L.vig[0]) * e; s[10] = L.vig[1] + (0.5 - L.vig[1]) * e;
    s[11] = L.vig[2] + (L.cw * R - L.vig[2]) * e; s[12] = L.vig[3] + (L.ch * R - L.vig[3]) * e;
    return Math.exp(Math.log(d) + (Math.log(Math.min(d, dCover)) - Math.log(d)) * e);
  }

  // a view, resolved for a region of the screen
  // layout: { aspect, cssW, cssH, fx, fy (where the target sits), fw, fh (share of screen it may use), vig, clip }
  // state: camera (0-8), painting's edge (9-12), clip window (13-14), reading (15), the round fade (16), how far it's zoomed in (17), the first screen's shape (18),
  // the outline of a section's wash (19), how square it is (20), and the end of the page's shape (21)
  function resolve(name, L) {
    const v = VIEWS[L.view || name] || VIEWS.hero;
    const tanH = Math.tan(v.fov * Math.PI / 360);
    const fitH = v.fit[1] / Math.max(0.5, Math.sin(v.el));   // a tilted print looks shorter
    const d = Math.max(v.fit[0] / (2 * tanH * L.aspect * L.fw), (v.read ? v.fit[1] : fitH) / (2 * tanH * L.fh));
    const clip = L.clip || [0, 1];
    const vig = L.vig;
    const s = [v.t[0], v.t[1], v.t[2], d, v.az, v.el, v.fov, L.fx, L.fy, vig[0], vig[1], vig[2], vig[3], clip[0], clip[1], v.read ? 1 : 0, v.read ? 1 : 0, 0, name === 'hero' ? 1 : 0, SHAPES[name] || 0, v.pe || 2, name === 'wide' && L.end ? 1 : 0];
    s[3] = zoomIn(v, L, d, s);
    return s;
  }
  function applyState(s, aspect) {
    const [tx, ty, tz, d, az, el, fov, fx, fy] = s;
    cam.position.set(tx + Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, tz + Math.cos(az) * Math.cos(el) * d);
    cam.up.set(0, 1, 0);
    cam.lookAt(tx, ty, tz);
    cam.fov = fov; cam.aspect = aspect;
    const top = cam.near * Math.tan(fov * Math.PI / 360), H = 2 * top, W = H * aspect;
    cam.projectionMatrix.makePerspective(-fx * W, (1 - fx) * W, fy * H, -(1 - fy) * H, cam.near, cam.far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
    post.uniforms.uVig.value.set(s[9], s[10], s[11], s[12]);
    post.uniforms.uClip.value.set(s[13], s[14]);
    post.uniforms.uKeep.value = s[15];
    post.uniforms.uRound.value = Math.min(1, Math.max(0, s[16]));
    post.uniforms.uZoom.value = Math.min(1, Math.max(0, s[17] || 0)) * post.uniforms.uRound.value;
    post.uniforms.uOrg.value.x = Math.min(1, Math.max(0, s[18] || 0));
    post.uniforms.uShp.value.set(s[19] || 0, s[20] || 2);
  }

  /* A print behaves like a sheet of paper on the table. Point at it (or focus
     its caption) and it lifts a touch and turns a little, as if nudged with a
     finger, its painted shadow sliding out from under it. Press it and it is
     pressed flat; let go and the camera glides to it. While it's being read it
     stays a little raised. With reduced motion it goes straight to each pose. */
  function settlePrints(dt, reading) {
    let moving = false;
    for (const k in prints) {
      const p = prints[k];
      const down = p === pressed;
      const goal = down ? 0 : p === hovered ? 1 : (k === reading ? 0.4 : 0);
      const nv = reduce ? goal : p.lift + (goal - p.lift) * Math.min(1, dt * (down ? 26 : 10));
      if (Math.abs(nv - p.lift) > 0.001) moving = true;
      p.lift = Math.abs(nv - goal) < 0.001 ? goal : nv;
      p.turn = (p === hovered && !down ? p.lift : 0) * 0.035 * p.nudge;
      p.group.position.y = p.base.y + p.lift * LIFT;
      p.group.rotation.set(0, p.rot + p.turn, 0);
      p.photo.material.uniforms.lift.value = p.lift;
      shadePrint(p);
    }
    return moving;
  }

  // vis: the part of the canvas the painting can show [x0, y0, x1, y1] (0-1,
  // y up); the 3D scene is only drawn there, plus a margin for the brush
  // The motes' places, sizes and twinkle for this frame: the paths the
  // painter worked out per pixel (MOTE_PX), once here instead.
  function placeMotes() {
    if (!moteSeeds || dap.uDap.value <= 0.002) return;
    const u = postU, t = dap.uTime.value, V = u.uVig.value, cx = u.uRes.value.x / u.uDpr.value, cy = u.uRes.value.y / u.uDpr.value, k = Math.max(0.75, u.uK.value);
    for (let i = 0; i < 10; i++) {
      const hx = moteSeeds[i * 4], hy = moteSeeds[i * 4 + 1], hz = moteSeeds[i * 4 + 2];
      const bx = (hx * 2 - 1) * 0.72, by = (hy * 2 - 1) * 0.66;
      const dx = Math.sin(t * (0.1 + 0.06 * hz) + i * 1.9) * 0.2 + Math.sin(t * (0.43 + 0.2 * hx) + i * 3.1) * 0.025;
      const dy = Math.cos(t * (0.08 + 0.05 * hx) + i * 2.3) * 0.16 + Math.sin(t * (0.37 + 0.2 * hy) + i) * 0.025;
      u.uMote.value[i].set((V.x + (bx + dx) * V.z) * cx, (V.y + (by + dy) * V.w) * cy, (1.9 * (1 - hz) + 3.4 * hz) * k, 0.5 + 0.5 * Math.sin(t * (0.55 + 0.5 * hx) + i * 2.3));
    }
  }
  // What's kept of the painting for postLive, in half floats so it reads back
  // as it was drawn. It holds for one still view (postSig) and is redrawn
  // whenever anything but the light and the motes changes.
  const canKeep = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const keepOpts = { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
  const keepRT = canKeep ? [new THREE.WebGLRenderTarget(4, 4, keepOpts), new THREE.WebGLRenderTarget(4, 4, keepOpts)] : null;
  let keepSig = '', keepOff = /[?&]keep=0\b/.test(location.search);
  const SIG_SKIP = new Set(['uTime', 'uDap', 'uMote', 'tCache', 'tCacheK', 'uLightMap']);
  function postSig() {
    const a = [];
    for (const k in postU) {
      if (SIG_SKIP.has(k)) continue;
      const v = postU[k].value;
      if (v && v.isTexture) a.push(v.id); else if (v && v.toArray) a.push(v.toArray()); else if (Array.isArray(v)) a.push(v.map(x => x.toArray ? x.toArray() : x)); else a.push(v);
    }
    return a.join();
  }
  // (what was kept is let go once the painting rests)
  function releaseKeep() { if (keepRT && keepRT[0].width > 1) { keepRT.forEach(t => t.setSize(1, 1)); keepSig = ''; } }
  const paperAt = new THREE.Vector3();
  function draw(state, wCss, hCss, dpr, vis, keep) {
    const w = Math.max(2, Math.round(wCss * dpr)), h = Math.max(2, Math.round(hCss * dpr));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
    applyState(state, wCss / hCss);
    for (const k in prints) { const u = prints[k].photo.material.uniforms; u.ready.value = u.map.value.image ? 1 : 0; }
    const f = fieldsFor(w, h, dpr);
    post.uniforms.tFA.value = f[0].texture; post.uniforms.tFB.value = f[1].texture; post.uniforms.tFC.value = f[2].texture; post.uniforms.tFD.value = f[3].texture;
    post.uniforms.uRes.value.set(w, h);
    post.uniforms.uDpr.value = dpr;
    post.uniforms.uH.value = hCss;
    // the paper's tooth lies on the table: it moves with the table on screen, not with the page's scroll
    paperAt.set(0, 0, 0).project(cam);
    post.uniforms.uPaperOff.value.set(-(paperAt.x + 1) / 2 * wCss, -(1 - paperAt.y) / 2 * hCss);
    placeMotes();
    drawLight();
    if (vis) {
      const m = 32 * dpr;
      const x0 = Math.max(0, Math.floor(vis[0] * w - m)), x1 = Math.min(w, Math.ceil(vis[2] * w + m));
      const y0 = Math.max(0, Math.floor(vis[1] * h - m)), y1 = Math.min(h, Math.ceil(vis[3] * h + m));
      rt.scissor.set(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)); rt.scissorTest = true;
    } else rt.scissorTest = false;
    perf.begin('scene');
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.shadowMap.needsUpdate = false;
    perf.end();
    // (kept at the canvas's own size, so each pixel reads back its own; not on
    // very large canvases, where it would take too much memory)
    const cw = renderer.domElement.width, ch = renderer.domElement.height;
    if (keep && keepRT && !keepOff && cw * ch <= 6.5e6) {
      const sig = postSig() + ',' + cw + ',' + ch;
      if (sig !== keepSig) {
        if (keepRT[0].width !== cw || keepRT[0].height !== ch) keepRT.forEach(t => t.setSize(cw, ch));
        perf.begin('keep');
        postMesh.material = postPaint; renderer.setRenderTarget(keepRT[0]); renderer.render(postScene, postCam);
        postMesh.material = postKeep; renderer.setRenderTarget(keepRT[1]); renderer.render(postScene, postCam);
        perf.end();
        keepSig = sig;
      }
      postU.tCache.value = keepRT[0].texture; postU.tCacheK.value = keepRT[1].texture;
      perf.begin('live');
      postMesh.material = postLive; renderer.setRenderTarget(null); renderer.render(postScene, postCam);
      postMesh.material = post;
      perf.end();
    } else {
      keepSig = '';
      perf.begin('post');
      renderer.setRenderTarget(null); renderer.render(postScene, postCam);
      perf.end();
    }
    perf.frames++;
  }

  // the dappled light: full on the first screen, gone once you're into the content
  // ?dap=0..1 holds the light at that strength (for checking the colours)
  const dapForce = (/[?&]dap=([\d.]+)/.exec(location.search) || [])[1];
  // The light stays full while the first screen's words are read, fades only as
  // the camera leaves the whole table for the first project (hero: 1 until that
  // walk begins), and comes back with the whole scene at the end of the page
  // (end: how far the camera has walked to it, 0..1).
  function dappleFor(hero, end) {
    if (dapForce != null) return +dapForce;
    return Math.max(hero, end || 0);
  }
  function setDap(v) { dap.uDap.value = v; }
  const t0 = performance.now();
  function tick(now) { dap.uTime.value = reduce ? 3.0 : freezeT != null ? freezeT : (now - t0) / 1000 + 3.0; }
  // (narrow: the light's own clock, which stops while the page is scrolled and
  // goes on from there, so it never jumps when it starts again)
  const LIGHT_REST = 200;
  let scrollT = -1e9, lightT = 3.0, lightNow = 0;
  function tickN(now, hold) {
    const d = lightNow ? Math.min(0.1, Math.max(0, (now - lightNow) / 1000)) : 0; lightNow = now;
    if (!hold) lightT += d;
    dap.uTime.value = reduce ? 3.0 : freezeT != null ? freezeT : lightT;
  }

  /* ---------------- wide screens: one painting, a walking camera ---------------- */
  const paintingEl = document.querySelector('.painting');
  const blocks = Array.from(document.querySelectorAll('[data-view]'));
  const notes = Array.from(document.querySelectorAll('.on-table a[data-note]'));
  const story = document.querySelector('.story');
  const foot = Array.from(document.querySelectorAll('.foot > *'));
  const nameEl = document.querySelector('.top__name');
  const lastBlock = document.querySelector('.intake');
  const heroBits = Array.from(document.querySelectorAll('.hero__title > span, .hero__recs li, .hero__acts > *'));
  // the first screen's words, as three blocks the wash keeps clear of: the title, the quotes and the buttons
  const heroGroups = [
    Array.from(document.querySelectorAll('.hero__title > span')),
    Array.from(document.querySelectorAll('.hero__recs li')),
    Array.from(document.querySelectorAll('.hero__acts > *'))
  ];
  // the inked parts of the words: their lines of text (a button counts whole, with its ink line and bloom)
  function inkRect(el) {
    if (el.classList.contains('btn')) { const b = el.getBoundingClientRect(); return [b.left - 14, b.top - 10, b.right + 14, b.bottom + 10]; }
    const r = document.createRange(); r.selectNodeContents(el);
    const rects = Array.from(r.getClientRects()).filter(q => q.width > 0);
    if (!rects.length) { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }
    return [Math.min(...rects.map(q => q.left)), Math.min(...rects.map(q => q.top)), Math.max(...rects.map(q => q.right)), Math.max(...rects.map(q => q.bottom))];
  }

  // where the text column ends on the first screen, and where it starts after that
  let geo = null;
  function measure() {
    const vw = innerWidth, vh = innerHeight;
    let right = 0;
    heroBits.forEach(el => {
      const r = document.createRange(); r.selectNodeContents(el);
      const rects = Array.from(r.getClientRects());
      const x = rects.length ? Math.max(...rects.map(q => q.right)) : el.getBoundingClientRect().right;
      right = Math.max(right, x);
    });
    const pad = story ? parseFloat(getComputedStyle(story).paddingLeft) : vw * 0.54;
    const gut = Math.min(64, Math.max(36, vw * 0.035));
    // the words, in page coordinates (they scroll; the painting doesn't)
    const txt = heroGroups.map(g => {
      const rs = g.map(inkRect);
      return rs.length ? [Math.min(...rs.map(q => q[0])) - 6, Math.min(...rs.map(q => q[1])) - 6 + scrollY, Math.max(...rs.map(q => q[2])) + 6, Math.max(...rs.map(q => q[3])) + 6 + scrollY] : null;
    }).filter(Boolean);
    const tl = Math.min(...txt.map(q => q[0])), tr = Math.max(...txt.map(q => q[2])), tb = Math.max(...txt.map(q => q[3]));
    // The first screen's wash on a wide screen: an oval much bigger than
    // the screen's right side, so it runs off the top and the right edge
    // (the navigation floats on it), widest just under the buttons, where
    // it reaches about two-thirds of the way across the text column's empty
    // space, and covering every object on the table. The words and the
    // name are kept clear of it (txt), and where its edge meets theirs the
    // two flow into one rounded curve (smin, in the shader), so it never
    // meets the header in a corner. The objects don't move: only the
    // painted area grows. (CSS px, y up for the shader.)
    const L = tl + 0.62 * (tr - tl), R = vw * 1.2;
    const cy = Math.min(vh * 0.85, tb + 40), ry = cy + vh * 0.35;
    const hb = [(L + R) / 2, vh - cy, (R - L) / 2, ry];
    // The end of the page: the footer's words, and the whole scene again
    // to their left, in a wash as big as the first screen's that runs off
    // the left and the bottom of the page, its top curving round under the
    // header.
    const fr = foot.map(el => el.getBoundingClientRect());
    const footL = fr.length ? Math.min(...fr.map(q => q.left)) : vw * 0.6;
    const fW = footL - 12;
    const fb = [fW * 0.45, vh * 0.45, fW * 0.64, vh * 0.51];
    geo = { heroClip: Math.min(0.6, (right + gut) / vw), split: Math.max(0.4, (pad - gut) / vw), gut, txt, hb, footL: footL / vw, fb };
  }
  function layoutFor(name, z) {
    if (!geo) measure();
    const aspect = innerWidth / innerHeight, S = geo.split, cssW = innerWidth, cssH = innerHeight;
    if (name === 'hero') {
      const c = geo.heroClip, fx = (c + 1) / 2 + 0.02;
      return { aspect, cssW, cssH, fx, fy: 0.55, fw: (1 - c) * 0.9, fh: 0.8, vig: [c + (1 - c) * 0.5, 0.47, (1 - c) * 0.44, 0.42], clip: [-0.05, 1.05] };
    }
    // the end of the page: the whole table again, left of the footer's words
    if (name === 'wide') {
      const a = geo.footL;
      return { aspect, cssW, cssH, fx: a * 0.46, fy: 0.5, fw: a * 0.84, fh: 0.84, vig: [a * 0.46, 0.5, a * 0.46, 0.46], clip: [-0.05, 1.05], end: 1 };
    }
    const v = VIEWS[name] || {};
    // a print being read sits in the middle of the painting, big enough to
    // read, with the table all round it fading out in a soft, round wash
    // (cw, ch, cx: the painting area it zooms in to fill)
    if (v.read) return { aspect, cssW, cssH, fx: S * 0.5, fy: 0.5, fw: S * 0.72, fh: v.pw < 0.1 ? 0.6 : 0.72, vig: [S * 0.5, 0.5, S * 0.485, 0.47], clip: [0, S], z, cw: S, ch: 1, cx: S * 0.5 };
    return { aspect, cssW, cssH, fx: S / 2, fy: 0.5, fw: S * 0.86, fh: 0.86, vig: [S / 2, 0.5, S * 0.42, 0.41], clip: [0, S] };
  }
  function targetState() {
    const narrow = mode === 'narrow';
    if (narrow && !ngeo) nMeasure();
    // (narrow: the camera arrives as a section's window is centred on the screen)
    const vh = narrow ? ngeo.vh : innerHeight, focal = narrow ? vh * Math.max(0.05, 0.5 - ngeo.win / 2) : vh * 0.32, enter = vh * (narrow ? 0.92 : 0.8);
    let i = 0;
    const tops = blocks.map(b => b.getBoundingClientRect().top);
    for (let k = 0; k < blocks.length; k++) if (tops[k] <= focal) i = k;
    const a = blocks[i].dataset.view;
    // (narrow: a section's window, kept by the first of its blocks)
    const winOf = (k) => { while (k > 0 && blocks[k - 1].dataset.view === blocks[k].dataset.view) k--; const el = blocks[k]; return el.classList.contains('slot') ? el : el.querySelector('.slot'); };
    const wA = narrow ? winOf(i) : null, rA = wA ? wA.getBoundingClientRect() : null;
    let t = 0, b = a, rB = null;
    if (i + 1 < blocks.length) {
      b = blocks[i + 1].dataset.view;
      const wB = narrow && b !== a ? winOf(i + 1) : null;
      rB = wB ? wB.getBoundingClientRect() : null;
      if (rA && rB) {
        // (narrow: the camera goes over to the next view as its window takes
        // over the screen from this one's; with neither on the screen, it walks
        // there between them, behind the words)
        const vis = (r) => Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        const va = vis(rA), vb = vis(rB);
        if (va + vb > 0) t = Math.min(1, Math.max(0, (vb / (va + vb) - 0.3) / 0.4));
        else { const gone = Math.max(0, -rA.bottom), due = Math.max(0, rB.top - vh); t = gone + due > 0 ? gone / (gone + due) : 1; }
      } else t = Math.min(1, Math.max(0, (enter - tops[i + 1]) / (enter - focal)));
      t = reduce ? Math.round(t) : t * t * (3 - 2 * t);
    }
    // how far into the project being read: the zoom reaches full size about
    // two-thirds of the way, before the walk to the next one begins
    let z = 0;
    if ((VIEWS[a] || {}).read && !narrow) {
      const span = Math.max(240, blocks[i].getBoundingClientRect().height - vh * 0.48) * 0.66;
      z = Math.min(1, Math.max(0, (focal - tops[i]) / span));
      if (reduce) z = Math.round(z);
    }
    const lay = narrow ? narrowLayout : layoutFor;
    const A = resolve(a, lay(a, z)), B = resolve(b, lay(b, 0));
    if (narrow) {
      // (narrow: each view rides with its window, slower than the page: up as
      // its window leaves, and up from below as the next one comes in)
      let offA = 0;
      if (a === 'hero') offA = -riseAt(Math.min(scrollY, ngeo.top + ngeo.h));
      else if (rA) offA = RISE * Math.max(-(focal + rA.height), Math.min(0, rA.top - focal));
      shiftY(A, offA / vh);
      if (rB) shiftY(B, RISE * Math.max(0, Math.min(vh - focal, rB.top - focal)) / vh);
    }
    heroWeight = a === 'hero' ? 1 - t : 0;
    endWeight = a === 'wide' ? 1 : b === 'wide' ? t : 0;
    activeView = t > 0.5 ? b : a;
    const out = A.map((x, k) => x + (B[k] - x) * t);
    // from one print to the next the camera rises a little as it travels and
    // settles down over the next print
    if (a !== b && A[15] > 0.5 && B[15] > 0.5) out[3] *= 1 + 0.5 * Math.sin(Math.PI * t);
    // (narrow: while two windows share the screen the wash opens out over
    // the table from the top of the one to the foot of the other, so neither
    // shows bare paper while the camera walks)
    if (narrow && rA && rB) {
      const va = Math.max(0, Math.min(rA.bottom, vh) - Math.max(rA.top, 0)), vb = Math.max(0, Math.min(rB.bottom, vh) - Math.max(rB.top, 0));
      const o0 = Math.min(1, Math.min(va, vb) / (WALK_OPEN * vh)), o = o0 * o0 * (3 - 2 * o0);
      if (o > 0) {
        const top = Math.max(out[10] + out[12], 1 - Math.max(0, rA.top) / vh + 0.06), bot = Math.min(out[10] - out[12], 1 - Math.min(vh, rB.bottom) / vh - 0.06);
        out[10] += ((top + bot) / 2 - out[10]) * o; out[12] += ((top - bot) / 2 - out[12]) * o;
      }
    }
    return out;
  }

  // The painting never runs under text. The first screen's wash flows round
  // its words in its own watercolor edge, close but clear; the story's column
  // comes up from below and covers the painting's right side. Both are read
  // straight from the page each frame.
  const storyFirst = document.getElementById('work');
  function cuts() {
    if (!geo) measure();
    const m = 40;
    const st = storyFirst.getBoundingClientRect().top + parseFloat(getComputedStyle(storyFirst).paddingTop) - m;
    // (the story's column ends with the form; below it, the footer's words keep the painting clear by themselves)
    const sb = lastBlock ? lastBlock.getBoundingClientRect().bottom + m : innerHeight * 9;
    // the words' blocks where they are now (screen px, y down)
    const txt = geo.txt.map(q => [q[0], q[1] - scrollY, q[2], q[3] - scrollY]);
    // the name, at the top left (it stays with you)
    let nm = null;
    if (nameEl && getComputedStyle(nameEl).opacity > 0.05) {
      const rs = Array.from(nameEl.querySelectorAll('b, span')).map(e => e.getBoundingClientRect()).filter(q => q.width > 0);
      const nb = nameEl.getBoundingClientRect();
      if (rs.length) nm = [nb.left - 6, nb.top - 6, Math.max(nb.left + 30, ...rs.map(q => q.right)) + 8, Math.max(...rs.map(q => q.bottom)) + 8];
    }
    // the footer's words
    const fr = foot.map(el => el.getBoundingClientRect()).filter(q => q.width > 0);
    const ft = fr.length ? [Math.min(...fr.map(q => q.left)) - 14, Math.min(...fr.map(q => q.top)) - 14, innerWidth + 40, Math.max(...fr.map(q => q.bottom)) + 14] : null;
    return { txt, bx: geo.split + 0.01, bt: st, bb: sb, nm, ft };
  }
  function setCuts() {
    const c = cuts(), vw = innerWidth, vh = innerHeight;
    // (each block runs on to the page's left edge, so the wash never creeps in beside the words)
    post.uniforms.uTxt.value.forEach((v, k) => {
      const q = c.txt[k];
      if (k < 3) { if (q) v.set(-1, 1 - q[3] / vh, q[2] / vw, 1 - q[1] / vh); else v.set(9, 9, 9, 9); }
    });
    // (the name runs on to the page's left and top edges, the footer's words to its right edge)
    const U = post.uniforms.uTxt.value;
    if (c.nm) U[3].set(-1, 1 - c.nm[3] / vh, c.nm[2] / vw, 2); else U[3].set(9, 9, 9, 9);
    if (c.ft) U[4].set(c.ft[0] / vw, 1 - c.ft[3] / vh, 2, 1 - c.ft[1] / vh); else U[4].set(9, 9, 9, 9);
    post.uniforms.uCutB.value.set(c.bx, 1 - c.bb / vh, 2, 1 - c.bt / vh);
    clipPainting(c);
  }
  // The same, cut from the painting's own element as well, straight from the
  // scroll. The painted edge keeps clear of them anyway; this only matters if
  // a frame is late (a busy machine, a throttled tab), so that even then the
  // painting never shows under the words. The words' side is a staircase
  // down their right edges.
  // (written only when it changes)
  function setClip(v) { if (paintingEl._clip !== v) { paintingEl._clip = v; paintingEl.style.clipPath = v; } }
  function clipPainting(c) {
    if (mode !== 'wide') { setClip(''); return; }
    c = c || cuts();
    const vw = innerWidth, vh = innerHeight, i = 16, o = 20, e = 2;
    const bx = Math.round(c.bx * vw + i), bt = Math.round(c.bt + i);
    const cl = y => Math.round(Math.min(vh + o, Math.max(-o, y)));
    const rs = c.txt.map(q => [cl(q[1] - e), cl(q[3] + e), Math.round(q[2] + e)]).filter(q => q[1] > q[0]);
    const ys = Array.from(new Set([-o, vh + o].concat(...rs.map(q => [q[0], q[1]])))).sort((a, b) => a - b);
    const bb = Math.round(Math.min(vh + o, Math.max(bt, c.bb - i)));
    const pts = [[-o, -o], [vw + o, -o], [vw + o, bt], [bx, bt], [bx, bb], [vw + o, bb], [vw + o, vh + o]];
    for (let j = ys.length - 2; j >= 0; j--) {
      const y0 = ys[j], y1 = ys[j + 1];
      const x = Math.max(-o, ...rs.filter(q => q[0] <= y0 && q[1] >= y1).map(q => q[2]));
      pts.push([x, y1], [x, y0]);
    }
    setClip(`polygon(${pts.map(p => p[0] + 'px ' + p[1] + 'px').join(', ')})`);
  }

  // The labels on the prints show on the first screen and again at the end
  // of the page, where the whole scene comes back: each jumps to its project.
  const NOTE_UP = new THREE.Vector3(0, 1, 0);
  const NOTE_AT = { mindpals: 'above', earlier: 'right' };
  function placeNotes() {
    const vw = innerWidth, vh = innerHeight;
    const wt = Math.max(heroWeight, endWeight);
    const show = wt > 0.35;
    const c = show ? cuts() : null;
    // (every label's size is read before anything is written, so the page is
    // laid out once; and a style is only written when it changes)
    const sz = notes.map(a => [a.offsetWidth || 160, a.offsetHeight || 32]);
    notes.forEach((a, k) => {
      const p = prints[a.dataset.note]; if (!p) return;
      // a caption just under the print's near edge, like a label under a photo:
      // where the print rests, so lifting it when pointed at never moves the
      // caption out from under the pointer (which would drop it, and so on)
      // (a few sit elsewhere so they don't cover a neighbour: the phone's
      // above it, as it's narrow and the iPad lies close; Apple's under its
      // right corner, clear of Literator)
      const at = NOTE_AT[a.dataset.note];
      const v = new THREE.Vector3(at === 'right' ? p.w / 2 : -p.w / 2, 0.002, at === 'above' ? -p.h / 2 : p.h / 2).applyAxisAngle(NOTE_UP, p.rot).add(p.base).project(cam);
      const lw = sz[k][0], lh = sz[k][1];
      const ax = (v.x * 0.5 + 0.5) * vw, ay = (-v.y * 0.5 + 0.5) * vh;
      const x = at === 'right' ? ax - lw : ax, y = at === 'above' ? ay - lh - 6 : ay + 6;   // the label's top left
      const tf = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      if (a._t !== tf) { a._t = tf; a.style.transform = tf; }
      // a caption never sits over words: those coming up from below, the
      // footer's, or the name's; nor off the screen
      const over = (q) => q && x < q[2] + 12 && x + lw > q[0] - 12 && y < q[3] + 12 && y + lh > q[1] - 12;
      const on = show && !(y > c.bt - 30 && y < c.bb + 6 && x + lw > c.bx * vw) && !over(c.ft) && !over(c.nm) && y > 6 && y + lh < vh - 8 && x > 8;
      const op = String(on ? Math.min(1, (wt - 0.35) * 3) : 0), pe = on ? 'auto' : 'none';
      if (a._o !== op) { a._o = op; a.style.opacity = op; }
      if (a._p !== pe) { a._p = pe; a.style.pointerEvents = pe; a.tabIndex = on ? 0 : -1; }
      if (a.classList.contains('is-hot') !== (p === hovered)) a.classList.toggle('is-hot', p === hovered);
    });
  }

  // Reading a project whose screenshot opens its images: where the
  // screenshot is on the screen, so site.js can put the cue that says so on it
  const cueV = new THREE.Vector3();
  let cueHot = false;   // (the pointer is on the screenshot; set below)
  function placeCue() {
    const V = window.Viewer; if (!V || !V.cue) return;
    const key = activeView, v = VIEWS[key] || {};
    if (mode !== 'wide' || !v.read || !V.has(key) || V.isOpen() || Math.max(heroWeight, endWeight) >= 0.5 || cur[15] < 0.6) { V.cue(null); return; }
    const p = prints[key], vw = innerWidth, vh = innerHeight;
    const W = p.phone ? p.cw : p.w, H = p.phone ? p.ch : p.h;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
      cueV.set(sx * W / 2, p.rest || 0.002, sz * H / 2).applyMatrix4(p.group.matrixWorld).project(cam);
      const x = (cueV.x * 0.5 + 0.5) * vw, y = (-cueV.y * 0.5 + 0.5) * vh;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    });
    const c = cuts();
    V.cue({ key, x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(x1, c.bx * vw - 12, vw), y1: Math.min(y1, vh), bt: c.bt, hot: cueHot });
  }
  addEventListener('viewer:close', wake);

  function frame(now) {
    // a slow or throttled frame catches up in real time rather than lagging
    // behind (the spring is stepped finely, so a long step is still smooth)
    const dt = Math.max(0, Math.min(2, (now - last) / 1000)); last = Math.max(last, now);
    const goal = targetState();
    if (!cur) { cur = goal.slice(); vel = goal.map(() => 0); }
    let moving = false;
    if (reduce) { for (let i = 0; i < cur.length; i++) { if (Math.abs(goal[i] - cur[i]) > 1e-4) moving = true; cur[i] = goal[i]; } }
    else {
      // a critically damped spring: the camera eases out of rest and into place
      const W = 5.2;
      for (let left = dt; left > 1e-5; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        for (let i = 0; i < cur.length; i++) {
          vel[i] += ((goal[i] - cur[i]) * W * W - 2 * W * vel[i]) * h;
          cur[i] += vel[i] * h;
        }
      }
      for (let i = 0; i < cur.length; i++) if (Math.abs(goal[i] - cur[i]) > 1e-4 || Math.abs(vel[i]) > 1e-4) moving = true;
    }
    if (hovered && Math.max(heroWeight, endWeight) < 0.5 && !hoverByFocus) hovered = null;
    if (settlePrints(dt, VIEWS[activeView] && VIEWS[activeView].read ? activeView : '')) moving = true;
    // the light keeps moving while it's on the table
    const dv = dappleFor(heroWeight, endWeight);
    if (Math.abs(dv - dap.uDap.value) > 1e-3) moving = true;
    setDap(dv);
    const alive = !reduce && dv > 0.002;
    // (narrow: the light and its shadows hold still while the page is scrolled,
    // so a scroll frame only redraws the camera's view; they move on again a
    // moment after the scroll stops, from where they stopped)
    if (alive) { if (mode === 'narrow') tickN(now, now - scrollT < LIGHT_REST); else tick(now); }
    // the phone plays while you're looking at it
    const mp = prints.mindpals;
    const wantPlay = !reduce && activeView === 'mindpals';
    if (wantPlay && mp.video.paused) mp.video.play().catch(() => {});
    if (!wantPlay && !mp.video.paused) mp.video.pause();
    // Only draw when something changed. The gentle, ambient motion (the light,
    // the phone's video) is drawn at a film-like rate.
    const ambient = alive || !mp.video.paused;
    ambientOn = ambient;
    const due = moving || needs || (ambient && now - gov.lastDraw >= 1000 / Q.ambientFps - 4);
    if (due) {
      // reading a print gets a sharper render (capped)
      // (never below one pixel per CSS pixel, so the watercolor edge never shows pixels)
      // (a phone's painting fills its screen behind the words, so it's drawn a little finer)
      const base = cur[15] > 0.5 ? Q.dprRead : mode === 'narrow' ? Q.slotDpr : Q.dpr;
      const dpr = +Math.min(window.devicePixelRatio || 1, Math.max(1, base * gov.scale)).toFixed(3);
      // (narrow: the painting is as tall as the screen with the browser's bars
      // hidden, so the bars coming and going never resize it)
      const w = innerWidth, h = mode === 'narrow' ? ngeo.vh : innerHeight;
      // (three.js sizes the canvas to floor(w * dpr): compared with that, it's
      // only resized when its size changes, not every frame at some widths)
      if (renderer.domElement.width !== Math.floor(w * dpr) || renderer.domElement.height !== Math.floor(h * dpr)) {
        renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      }
      if (mode === 'wide') {
        setCuts();
        post.uniforms.uK.value = 1;
        post.uniforms.uOrg.value.y = 1;
        post.uniforms.uGap.value = 36;
        post.uniforms.uHB.value.fromArray(geo.hb);
        post.uniforms.uFB.value.fromArray(geo.fb);
        // (never on the first screen)
        post.uniforms.uEnd.value = Math.min(1 - Math.min(1, Math.max(0, cur[18] || 0)), Math.max(0, cur[21] || 0));
      } else {
        // narrow: the words sit on frosted glass over the painting, so it needs no cut-outs;
        // a phone gets a finer brush, and the first screen's wash runs off its right edge only
        post.uniforms.uCutB.value.set(9, 9, 9, 9); post.uniforms.uTxt.value.forEach(v => v.set(9, 9, 9, 9));
        // (a tablet's first screen: the wash keeps clear of the title's lines, wherever they've
        // scrolled to; as the title scrolls away the cut-outs draw back off the left edge, so
        // the wash closes in again where they were)
        if (ngeo && ngeo.tab && ngeo.tl.length) {
          const tEnd = Math.max(1, ngeo.tl[ngeo.tl.length - 1][3]), u = Math.min(1, Math.max(0, scrollY / tEnd)), k = 1 - u * u * (3 - 2 * u);
          ngeo.tl.forEach((q, j) => post.uniforms.uTxt.value[j].set(-1, 1 - (q[3] - scrollY) / h, -1 + (q[2] / w + 1) * k, 1 - (q[1] - scrollY) / h));
        }
        // (the first screen's quotes and buttons scroll up over the table faster
        // than it rises, so once you scroll the wash keeps clear of them too,
        // drawn in from off the left edge, so the first screen at rest is as it was)
        if (ngeo && ngeo.hq) {
          const q = ngeo.hq, u = Math.min(1, Math.max(0, scrollY / 60)), k = u * u * (3 - 2 * u);
          post.uniforms.uTxt.value[3].set(-1, 1 - (q[3] - scrollY) / h, -1 + (q[2] / w + 1) * k, 1 - (q[1] - scrollY) / h);
        }
        // (and comes in close under them, so the scene starts right under the title)
        post.uniforms.uGap.value = ngeo && ngeo.tab ? -10 : 36;
        post.uniforms.uK.value = Math.min(1, Math.max(0.55, w / 720));
        post.uniforms.uOrg.value.y = 0;
        post.uniforms.uEnd.value = 0;
      }
      // (a frame of the gentle motion alone redraws only what moves: postLive)
      draw(cur, w, h, dpr, visible(cur), !moving && !needs);
      if (mode === 'wide') placeNotes();
      placeCue();
      needs = false;
      govern(now, ambient || moving);
    }
    return moving;
  }

  // The part of the screen the painting can show, from its clip window and its
  // own edge: the 3D scene is only drawn there.
  function visible(s) {
    // (the first screen's wash on a wide screen runs off the page: all of it)
    if (mode === 'wide' && ((s[18] || 0) > 0.001 || (s[21] || 0) > 0.001)) return [Math.max(0, s[13]), 0, 1, 1];
    const k = 1.3 + 0.12 * s[16] + 0.6 * (s[18] || 0), ex = s[11] * k, ey = s[12] * k;
    return [Math.max(s[13], s[9] - ex), Math.max(0, s[10] - ey), Math.min(s[14], s[9] + ex), Math.min(1, s[10] + ey)];
  }

  /* If this machine can't keep up, draw the painting at fewer pixels: if most
     of the last 40 animated frames came in under 20 fps, step the resolution
     down 15% (to no less than 60%). Hidden or throttled frames are ignored. */
  const gov = { scale: 1, n: 0, slow: 0, lastDraw: -1e9 };
  function govern(now, continuous) {
    const gap = now - gov.lastDraw; gov.lastDraw = now;
    if (!continuous || document.hidden || gap > 250) return;
    gov.n++; if (gap > 50) gov.slow++;
    if (gov.n < 40) return;
    if (gov.slow > 28 && gov.scale > 0.6) { gov.scale = Math.max(0.6, gov.scale * 0.85); needs = true; needsAll = true; }
    gov.n = gov.slow = 0;
  }

  /* ---------------- narrow screens: the painting as a fixed backdrop ----------------
     On phones and tablets the same painting stays fixed in place behind the
     page, and the content scrolls over it on frosted glass. Each section
     opens on a clear window (its .slot) where the painting shows through, and
     as the section comes up, the camera walks to its object or print, framed
     in that window. The first screen's window is where the painting sits
     when the page opens, so its still (the window's poster) lines up. */
  const heroSlot = document.querySelector('.slot--hero');
  const titleLines = Array.from(document.querySelectorAll('.hero__title > span'));
  const winSlot = document.querySelector('.piece .slot');
  let ngeo = null;
  function nMeasure() {
    const vh = paintingEl.clientHeight || innerHeight;
    const hr = heroSlot ? heroSlot.getBoundingClientRect() : null;
    const top = hr ? hr.top + scrollY : vh * 0.3, h = hr && hr.height > 10 ? hr.height : innerWidth * 0.8;
    const wh = winSlot ? winSlot.getBoundingClientRect().height : 0;
    // (a tablet: the title's lines, in page px, which the first screen's wash comes up beside)
    const tab = innerWidth >= 600;
    const tl = tab ? titleLines.map(el => { const r = inkRect(el); return [r[0] - 6, r[1] - 6 + scrollY, r[2] + 6, r[3] + 6 + scrollY]; }) : [];
    const win = Math.min(0.9, Math.max(0.3, (wh || vh * 0.62) / vh));
    // (the quotes and buttons under the first screen's window, in page px)
    const qb = heroGroups[1].concat(heroGroups[2]).map(inkRect);
    const hq = qb.length ? [Math.min(...qb.map(q => q[0])) - 6, Math.min(...qb.map(q => q[1])) - 6 + scrollY, Math.max(...qb.map(q => q[2])) + 6, Math.max(...qb.map(q => q[3])) + 6 + scrollY] : null;
    ngeo = { top, h, win, tab, tl, hq, vh, vw: innerWidth };
  }
  // As the first screen scrolls up, the table rises with its window, but
  // slower than the page (RISE of the scroll, easing in from rest), so a frame
  // the painting runs behind the page reads as depth, not a stutter. In px.
  const RISE = 0.7, RISE_IN = 60, WALK_OPEN = 0.12;
  const riseAt = (s) => s <= 0 ? 0 : RISE * (s - RISE_IN * (1 - Math.exp(-s / RISE_IN)));
  // (a view moved down the screen by d, a share of its height: the camera's lens and the wash's edge together)
  function shiftY(s, d) { s[8] += d; s[10] -= d; }
  function narrowLayout(name) {
    if (!ngeo) nMeasure();
    const vw = innerWidth, vh = ngeo.vh, aspect = vw / vh, W = ngeo.win;
    if (name === 'hero' && ngeo.tab && ngeo.tl.length > 1) {
      // A tablet is wide enough that the table in its window left its
      // objects small. Here the camera comes closer, so they're larger and
      // spread down into the bottom right, and the wash rises up beside the
      // title from its top line, flowing round the words (uTxt, in frame()).
      // The scene sits right of centre, more so the wider the screen, so the
      // vase stands clear of the title's first line instead of under it.
      const T = ngeo.tl[0][1] / vh, B = (ngeo.top + ngeo.h) / vh, H = B - T;
      return { aspect, cssW: vw, cssH: vh, fx: Math.min(0.63, 0.5 + 0.14 * aspect), fy: T + H * 0.62, fw: 0.78, fh: H, vig: [0.54, 1 - (T + H * 0.5), 0.52, H * 0.56], view: 'heroTab' };
    }
    if (name === 'hero') {
      const T = ngeo.top / vh, H = ngeo.h / vh;
      // (the wash fills its window, top to bottom and edge to edge)
      return { aspect, cssW: vw, cssH: vh, fx: 0.5, fy: T + H * 0.52, fw: 0.94, fh: H * 0.94, vig: [0.5, 1 - (T + H * 0.5), 0.5, H * 0.47] };
    }
    const v = VIEWS[name] || {};
    // a print being read fills the window's width, whole (cw, ch: the area it fills)
    if (v.read) return { aspect, cssW: vw, cssH: vh, fx: 0.5, fy: 0.5, fw: 0.86, fh: W * (v.pw < 0.1 ? 0.8 : 0.66), vig: [0.5, 0.5, 0.62, W * 0.5], z: 1, cw: 1, ch: W, cx: 0.5 };
    return { aspect, cssW: vw, cssH: vh, fx: 0.5, fy: 0.5, fw: 0.94, fh: W * 0.8, vig: [0.5, 0.5, 0.5, W * 0.56] };
  }

  /* ---------------- mode switching and the loop ---------------- */
  let mode = '';
  function setMode() {
    const m = wideMQ.matches ? 'wide' : 'narrow';
    if (m === mode) return;
    mode = m;
    // both sizes paint into the one fixed painting; only how it's laid out differs
    if (!renderer.domElement.parentNode) { paintingEl.appendChild(renderer.domElement); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; }
    cur = null; geo = null; ngeo = null;
    if (m === 'narrow') { setClip(''); notes.forEach(a => { a._t = a._o = a._p = null; a.style.transform = ''; a.style.opacity = ''; a.style.pointerEvents = ''; a.tabIndex = 0; }); }
    wake();
  }
  setMode();
  wideMQ.addEventListener('change', setMode);
  // (narrow: a phone's browser bars coming and going change only the window's
  // height, not the painting's (it's as tall as the screen with them hidden) nor
  // the page's layout, so that's not a resize here; nor, where the painting's
  // height follows the window's, is a change of less than BAR_H)
  const lvh = window.CSS && CSS.supports && CSS.supports('height', '1lvh'), BAR_H = 160;
  addEventListener('resize', () => {
    if (mode === 'narrow' && ngeo && innerWidth === ngeo.vw) {
      const dh = Math.abs((paintingEl.clientHeight || innerHeight) - ngeo.vh);
      if (dh < 1 || (!lvh && dh < BAR_H)) return;
    }
    geo = null; ngeo = null; needsAll = true; wake();
  });
  addEventListener('scroll', () => {
    if (mode === 'narrow') scrollT = performance.now();
    wake();
    if (mode === 'wide') clipPainting(); kick();
  }, { passive: true });
  if (document.fonts) document.fonts.ready.then(() => { geo = null; ngeo = null; wake(); });

  // The loop stops completely while the tab is hidden (no frames, no video)
  // and picks up again when it's shown. It also rests while there's nothing
  // to draw (a still view with no light, or a project's images covering the
  // page); a scroll, a resize, the pointer on a print or anything else that
  // changes the painting wakes it (wake()). Between the frames of the gentle
  // motion, with nothing else going on, it works nothing out.
  function loop(now) {
    if (document.hidden) { running = false; if (!prints.mindpals.video.paused) prints.mindpals.video.pause(); return; }
    lastLoop = performance.now();
    // (nothing to draw while a project's images cover the page; closing them wakes it)
    if (document.documentElement.classList.contains('is-viewing')) { running = false; if (!prints.mindpals.video.paused) prints.mindpals.video.pause(); return; }
    if (perf.poll) perf.poll();
    const rest = !needs && !busy && ambientOn && now - gov.lastDraw < 1000 / Q.ambientFps - 4;
    try { if (!rest) busy = frame(now); }
    finally { if (busy || needs || ambientOn) requestAnimationFrame(loop); else { running = false; releaseKeep(); } }
  }
  function start() { if (running || document.hidden) return; running = true; needs = true; requestAnimationFrame(loop); }
  // If animation frames stop coming while the page is still shown (some
  // embedded or occluded views pause them), a scroll still walks the camera
  // to its place, on a timer, until it settles.
  function kick() {
    clearTimeout(kickT);
    kickT = setTimeout(function again() {
      if (document.hidden || !mode || performance.now() - lastLoop < 150) return;
      if (frame(performance.now()) || needs) kickT = setTimeout(again, 40);
    }, 160);
  }
  document.addEventListener('visibilitychange', start);
  start();
  // paint the first frame straight away rather than waiting for the next animation frame
  frame(performance.now());
  // the painter's other passes are made ready while the page is quiet (in the
  // background where the browser can), so the first frame of the gentle
  // motion doesn't wait for them
  (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => {
    try { [postPaint, postKeep, postLive].forEach(m => { postMesh.material = m; renderer.compileAsync(postScene, postCam).catch(() => {}); }); } catch (e) {}
    postMesh.material = post;
  });

  /* ---------------- pointing at prints ---------------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  // Each print is pointed at through a pad the size of its whole sheet, lying
  // where it rests. The pad doesn't lift with the print, so pointing near an
  // edge never makes a print rise out from under the pointer and drop back.
  // A print that is up also counts where it is now.
  const pads = Object.keys(prints).map(k => {
    const p = prints[k];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w * 1.04, p.h * 1.04).rotateX(-Math.PI / 2));
    m.position.set(p.base.x, 0.002, p.base.z); m.rotation.y = p.rot; m.updateMatrixWorld(true);
    m.userData.key = k;
    return m;
  });
  function hit(e) {
    if (mode !== 'wide' || Math.max(heroWeight, endWeight) < 0.5) return null;
    // (at the end of the page, only over the painting, never over the footer's words)
    if (heroWeight < 0.5 && e.clientX > geo.footL * innerWidth - 12) return null;
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const h = ray.intersectObjects(pads, false)[0];
    if (h) return prints[h.object.userData.key];
    if (hovered && ray.intersectObject(hovered.group, true).length) return hovered;
    return null;
  }
  const interactive = 'a,button,input,select,textarea,label,summary';
  const noteOf = (t) => t && t.closest ? t.closest('.on-table a[data-note]') : null;
  // what the pointer is on: a print in the painting, or a print's caption
  function under(e) {
    const n = noteOf(e.target);
    if (n) return mode === 'wide' ? prints[n.dataset.note] || null : null;
    return e.target.closest && e.target.closest(interactive) ? null : hit(e);
  }
  // Reading a project (the camera come in on it, not the whole scene), its
  // screenshot in the painting opens the project's images full screen (site.js)
  let zoomCur = false;
  function readHit(e) {
    if (mode !== 'wide' || !window.Viewer || window.Viewer.isOpen() || Math.max(heroWeight, endWeight) >= 0.5) return null;
    const key = activeView;
    if (!(VIEWS[key] || {}).read || !window.Viewer.has(key)) return null;
    if (!geo) measure();
    if (e.clientX > geo.split * innerWidth) return null;
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const pad = pads.find(m => m.userData.key === key);
    return (pad && ray.intersectObject(pad, false).length) || ray.intersectObject(prints[key].group, true).length ? key : null;
  }
  function setHover(p) {
    if (p === hovered) return;
    hovered = p; zoomCur = false; wake();
    document.body.style.cursor = p && !hoverByFocus ? 'pointer' : '';
  }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || hoverByFocus) return;
    setHover(under(e));
    if (!hovered) {
      const z = !(e.target.closest && e.target.closest(interactive)) && !!readHit(e);
      if (z !== zoomCur) { zoomCur = z; document.body.style.cursor = z ? 'zoom-in' : ''; cueHot = z; if (window.Viewer.cueHot) window.Viewer.cueHot(z); }
    }
  }, { passive: true });
  addEventListener('pointerdown', e => {
    if (e.button) return;
    const p = under(e);
    if (p) { pressed = p; wake(); }
  }, { passive: true });
  const release = () => { if (pressed) { pressed = null; wake(); } };
  addEventListener('pointerup', release, { passive: true });
  addEventListener('pointercancel', release, { passive: true });
  // let go over a print: the camera glides to it (the page scrolls to its
  // project and the camera follows the scroll)
  addEventListener('click', e => {
    if (e.target.closest && e.target.closest(interactive + ',.viewer')) return;
    const rk = readHit(e);
    if (rk) { zoomCur = false; document.body.style.cursor = ''; window.Viewer.open(rk); return; }
    const p = hit(e); if (!p) return;
    const key = Object.keys(prints).find(k => prints[k] === p);
    const el = document.getElementById('work-' + key);
    setHover(null);
    if (el) { el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); history.replaceState(null, '', '#work-' + key); }
  });
  // a caption lifts its print when pointed at or focused, and presses it on Enter
  notes.forEach(a => {
    const p = () => prints[a.dataset.note] || null;
    a.addEventListener('focus', () => { if (mode !== 'wide' || !a.matches(':focus-visible')) return; hoverByFocus = true; setHover(p()); });
    a.addEventListener('blur', () => { if (!hoverByFocus) return; hoverByFocus = false; setHover(null); });
    a.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || mode !== 'wide') return;
      pressed = p(); wake();
      setTimeout(release, 140);
    });
    a.addEventListener('click', () => { hoverByFocus = false; setHover(null); });
  });
}

main();

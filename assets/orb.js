/* Live orb: an evenly lit sphere with two eyes that follow the pointer.
   Plain WebGL, no libraries. Ported from the LiveOrb React component.
   Colours come from the theme tokens, so it's a light orb with dark eyes on the
   dark theme and the reverse on the light theme, and it switches with the toggle.
   Motion: the eyes follow the pointer. When the pointer rests they glance and
   blink for a few seconds, then settle and the loop stops (no animation runs
   longer than 5 s on its own). Reduced motion shows one still frame. */
(() => {
  const host = document.querySelector('[data-orb]');
  if (!host) return;
  const canvas = host.querySelector('canvas');
  if (!canvas) return;

  const VERT = 'attribute vec2 a_position;void main(){gl_Position=vec4(a_position,0.0,1.0);}';
  // Edges are anti-aliased over one device pixel, so the orb stays sharp at any size.
  // AAW(d) is how much d changes across a pixel: fwidth when the GPU has derivatives.
  const FRAG_BODY = `
precision highp float;
uniform vec2 u_resolution;
uniform float u_px;
uniform vec2 u_look;
uniform float u_blink;
uniform vec3 u_body;
uniform vec3 u_eye;

vec3 orient(vec3 p, vec2 look) {
  float yaw = look.x * 0.92;
  float pitch = -look.y * 0.78;
  float cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  vec3 q = vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);
  return vec3(q.x * cy + q.z * sy, q.y, -q.x * sy + q.z * cy);
}

float eyeMask(vec3 n, vec3 e, vec3 right, vec3 up, float halfH, float rad) {
  float facing = dot(n, e);
  float x = dot(n, right) - dot(e, right);
  float y = dot(n, up) - dot(e, up);
  y -= clamp(y, -halfH, halfH);
  float d = length(vec2(x, y)) - rad;
  float w = max(AAW(d), 1e-5);
  float fill = clamp(0.5 - d / w, 0.0, 1.0);
  return fill * smoothstep(0.12, 0.32, facing);
}

void main() {
  vec2 uv = (gl_FragCoord.xy / u_resolution.xy) * 2.0 - 1.0;
  uv.x *= u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = uv / 0.94;
  float r2 = dot(p, p);
  float edge = clamp((1.0 - sqrt(max(r2, 0.0))) / u_px + 0.5, 0.0, 1.0);
  if (edge <= 0.001) { gl_FragColor = vec4(0.0); return; }
  vec3 n = normalize(vec3(p, sqrt(max(1.0 - r2, 0.0))));

  vec2 look = u_look;
  float lm = length(look);
  if (lm > 1.0) look /= lm;
  vec3 right = orient(vec3(1.0, 0.0, 0.0), look);
  vec3 up = orient(vec3(0.0, 1.0, 0.0), look);
  vec3 eL = orient(normalize(vec3(-0.32, 0.08, 1.0)), look);
  vec3 eR = orient(normalize(vec3(0.32, 0.08, 1.0)), look);
  float halfH = mix(0.128, 0.012, u_blink);
  float rad = mix(0.054, 0.062, u_blink);
  float eyes = max(eyeMask(n, eL, right, up, halfH, rad), eyeMask(n, eR, right, up, halfH, rad));

  gl_FragColor = vec4(clamp(mix(u_body, u_eye, clamp(eyes, 0.0, 1.0)), 0.0, 1.0), edge);
}`;

  const gl = canvas.getContext('webgl', {
    alpha: true, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: false, powerPreference: 'low-power',
  });
  if (!gl) return; // the CSS face stays
  const FRAG = gl.getExtension('OES_standard_derivatives')
    ? '#extension GL_OES_standard_derivatives : enable\n#define AAW(d) fwidth(d)\n' + FRAG_BODY
    : '#define AAW(d) (u_px / max(n.z, 0.2))\n' + FRAG_BODY;

  let program, vs, fs, buf, u = {};
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const initGl = () => {
    vs = compile(gl.VERTEX_SHADER, VERT);
    fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['u_resolution', 'u_px', 'u_look', 'u_blink', 'u_body', 'u_eye']) u[n] = gl.getUniformLocation(program, n);
    gl.disable(gl.BLEND); // one opaque pass: write colour and coverage straight
    gl.viewport(0, 0, canvas.width, canvas.height);
    return true;
  };
  if (!initGl()) return;
  host.classList.add('has-gl');

  /* Theme colours: body is --ink, eyes are --bg. */
  const hex = (v, fb) => {
    const h = (v || '').trim().replace('#', '');
    const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
    const n = parseInt(f, 16);
    return Number.isNaN(n) || f.length !== 6 ? fb : [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  };
  let body, eye;
  const readTheme = () => {
    const cs = getComputedStyle(document.documentElement);
    body = hex(cs.getPropertyValue('--ink'), [0.95, 0.95, 0.92]);
    eye = hex(cs.getPropertyValue('--bg'), [0.05, 0.05, 0.05]);
  };
  readTheme();

  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const REST = { x: 0, y: 0.08 };
  const look = { ...REST }, target = { ...REST }, glance = { ...REST };
  const IDLE_MS = 2500;   // the pointer counts as resting after this
  const SOLO_MS = 4500;   // then the orb moves on its own for this long, at most
  let raf = 0, last = 0, onScreen = true, lost = false;
  let pointerAt = -Infinity;
  let soloUntil = performance.now() + SOLO_MS; // a short hello on load
  let nextGlance = 0, nextBlink = 900 + Math.random() * 1200, blinkAt = -1e4, clock = 0;

  // exact device pixels when the browser reports them, so the canvas is never rescaled
  let devW = 0, devH = 0;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return false;
    const rw = Math.round(w * dpr), rh = Math.round(h * dpr);
    // trust the reported size only while it still matches this ratio (it goes stale on zoom)
    const exact = devW && Math.abs(devW - rw) <= 2 && Math.abs(devH - rh) <= 2;
    const W = Math.max(1, exact ? devW : rw), H = Math.max(1, exact ? devH : rh);
    if (W === canvas.width && H === canvas.height) return false;
    canvas.width = W;
    canvas.height = H;
    gl.viewport(0, 0, W, H);
    return true;
  };

  const canRun = () => onScreen && !lost && !reduceMq.matches && document.visibilityState !== 'hidden';

  function draw(b) {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.u_resolution, canvas.width, canvas.height);
    gl.uniform1f(u.u_px, 2 / (0.94 * canvas.height));
    gl.uniform2f(u.u_look, look.x, look.y);
    gl.uniform1f(u.u_blink, b);
    gl.uniform3f(u.u_body, body[0], body[1], body[2]);
    gl.uniform3f(u.u_eye, eye[0], eye[1], eye[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function tick(now) {
    raf = 0;
    if (lost) return;
    const live = canRun();
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    if (live) clock += dt;

    const steering = now - pointerAt < IDLE_MS;
    if (steering) soloUntil = now + IDLE_MS + SOLO_MS;
    const solo = !steering && now < soloUntil;

    if (solo && live && clock >= nextGlance) {
      const back = Math.random() < 0.3;
      glance.x = back ? 0 : (Math.random() * 2 - 1) * 0.8;
      glance.y = back ? 0.08 : (Math.random() * 2 - 1) * 0.5;
      nextGlance = clock + 900 + Math.random() * 1600;
    }
    const goal = steering ? target : solo ? glance : REST;
    const ease = live ? (steering ? 0.16 : 0.1) : 1;
    look.x += (goal.x - look.x) * ease;
    look.y += (goal.y - look.y) * ease;

    if (live && (steering || solo) && clock >= nextBlink) {
      blinkAt = clock;
      nextBlink = clock + 2200 + Math.random() * 3000;
    }
    const bt = (clock - blinkAt) / 1000;
    let b = 0;
    if (live) {
      if (bt < 0.055) b = bt / 0.055;
      else if (bt < 0.1) b = 1;
      else if (bt < 0.18) b = 1 - (bt - 0.1) / 0.08;
    }
    draw(b);

    // Keep going while steered, while on its own, or until the gaze has settled.
    const settled = Math.abs(look.x - REST.x) < 0.002 && Math.abs(look.y - REST.y) < 0.002 && b === 0;
    if (live && (steering || solo || !settled)) raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (raf || lost) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function redraw() {
    if (lost) return;
    cancelAnimationFrame(raf);
    raf = 0;
    last = performance.now();
    tick(last);
  }

  addEventListener('pointermove', (e) => {
    const r = host.getBoundingClientRect();
    if (!r.width) return;
    target.x = Math.min(1, Math.max(-1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
    target.y = Math.min(1, Math.max(-1, (r.top + r.height / 2 - e.clientY) / (r.height / 2)));
    pointerAt = performance.now();
    if (onScreen) wake();
  }, { passive: true });

  const ro = new ResizeObserver((entries) => {
    const box = entries[0].devicePixelContentBoxSize;
    if (box && box[0]) { devW = box[0].inlineSize; devH = box[0].blockSize; }
    if (resize()) redraw();
  });
  // a zoom or a move to another screen changes the ratio without a resize
  const watchDpr = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { if (resize()) redraw(); watchDpr(); }, { once: true });
  watchDpr();
  try { ro.observe(canvas, { box: 'device-pixel-content-box' }); } catch { ro.observe(canvas); }
  new IntersectionObserver(([e]) => { onScreen = e ? e.isIntersecting : true; wake(); }).observe(host);
  document.addEventListener('visibilitychange', wake);
  reduceMq.addEventListener('change', redraw);

  const onTheme = () => { readTheme(); redraw(); };
  document.addEventListener('themechange', onTheme);
  new MutationObserver(onTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    host.classList.remove('has-gl');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (!initGl()) return;
    lost = false;
    host.classList.add('has-gl');
    redraw();
  });

  resize();
  redraw();
})();

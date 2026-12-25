/* Transition from the cloth intro to the homepage: slide the map and the page comes apart into threads that are woven into the homepage.
 *
 *   SplatTransition.prepare(url)      load the homepage in a hidden frame and sample its first screen
 *   SplatTransition.listen({area, next, onCover, onUncover, onFallback})   area(x, y) says where a drag counts
 *   SplatTransition.backdrop          canvas with the plain cloth; the shader turns it into the homepage paper
 *
 * Both first screens are drawn to a canvas and cut by a quadtree into Gaussians (small on text, large on flat areas).
 * Thirty-two neighbours make one thread: it comes loose where the hand is, drifts through two slow eddies, straightens into
 * warp or weft over its new place and settles there. Sliding back rewinds. Covariance goes through the perspective Jacobian,
 * blended far to near. No library needed.
 */
(function () {
  'use strict';
  var PAPER = [253, 246, 238]; // the homepage background, already painted by the backdrop shader
  var frame = null, frameUrl = '', loaded = false, nextCells = null, warm = false;

  /* ---------- draw a page's first screen to a canvas ---------- */
  function draw(win, soft) {
    var doc = win.document, W = win.innerWidth, H = win.innerHeight;
    var cv = doc.createElement('canvas'); // made in that document, so its web fonts apply
    cv.width = W; cv.height = H;
    var c = cv.getContext('2d', {willReadFrequently: true});
    var visible = function (col) { return col && col !== 'transparent' && !/, 0\)$/.test(col); };
    function text(node, cs) {
      var s = node.nodeValue, r = doc.createRange(), run = '', x = 0, top = 0, h = 0;
      if (!s.trim()) return;
      c.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      c.fillStyle = cs.color; c.textBaseline = 'alphabetic';
      if ('letterSpacing' in c) c.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      var flush = function () {
        if (!run.trim()) { run = ''; return; }
        var m = c.measureText(run), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent;
        c.fillText(cs.textTransform === 'uppercase' ? run.toUpperCase() : run, x, top + (h - a - d) / 2 + a);
        run = '';
      };
      for (var i = 0; i < s.length; i++) {
        r.setStart(node, i); r.setEnd(node, i + 1);
        var b = r.getClientRects()[0];
        if (!b || (!b.width && !run)) continue;
        if (run && Math.abs(b.top - top) > 2) flush();
        if (!run) { x = b.left; top = b.top; h = b.height; if (top > H) return; }
        run += s[i];
      }
      flush();
    }
    (function walk(el, alpha) {
      var cs = win.getComputedStyle(el);
      if (cs.display === 'none' || el.hasAttribute('data-backdrop') || cs.visibility === 'hidden' || /^circle\(0/.test(cs.clipPath)) return;
      alpha *= +cs.opacity;
      if (alpha < .05) return;
      var b = el.getBoundingClientRect(), w = el.offsetWidth || b.width, h = el.offsetHeight || b.height;
      if (b.top < H && b.bottom > 0 && w && h && el !== doc.body) {
        var x = b.left + (b.width - w) / 2, y = b.top + (b.height - h) / 2, bw = parseFloat(cs.borderTopWidth) || 0;
        var rad = /%/.test(cs.borderTopLeftRadius) ? Math.min(w, h) / 2 : Math.min(parseFloat(cs.borderTopLeftRadius) || 0, w / 2, h / 2);
        c.globalAlpha = alpha;
        c.beginPath(); c.roundRect(x, y, w, h, rad);
        if (visible(cs.backgroundColor)) { c.fillStyle = cs.backgroundColor; c.fill(); }
        if (el.tagName === 'IMG' && el.complete && el.naturalWidth) { c.save(); c.clip(); c.drawImage(el, x, y, w, h); c.restore(); }
        if (el.tagName === 'CANVAS') c.drawImage(el, x, y, w, h);
        if (bw && cs.borderTopStyle !== 'none' && visible(cs.borderTopColor)) {
          c.strokeStyle = cs.borderTopColor; c.lineWidth = bw;
          c.setLineDash(cs.borderTopStyle === 'dashed' ? [bw * 3, bw * 3] : []);
          c.beginPath(); c.roundRect(x + bw / 2, y + bw / 2, w - bw, h - bw, Math.max(0, rad - bw / 2)); c.stroke();
          c.setLineDash([]);
        }
        bw = parseFloat(cs.borderBottomWidth) || 0;
        if (bw && !parseFloat(cs.borderTopWidth) && visible(cs.borderBottomColor)) { c.fillStyle = cs.borderBottomColor; c.fillRect(x, y + h - bw, w, bw); }
      }
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) { c.globalAlpha = alpha; text(n, cs); }
        else if (n.nodeType === 1 && !/^(SCRIPT|STYLE|IFRAME|SVG|svg|INPUT)$/.test(n.tagName)) walk(n, alpha);
      }
    })(doc.body, 1);
    if (soft) { var k = doc.createElement('canvas'), g = k.getContext('2d', {willReadFrequently: true}); k.width = W; k.height = H; g.filter = 'blur(.8px)'; g.drawImage(cv, 0, 0); return g.getImageData(0, 0, W, H); }
    return c.getImageData(0, 0, W, H);
  }

  /* ---------- quadtree: one Gaussian per cell of near-constant colour ---------- */
  function cells(img, min, paper, tol) {
    var W = img.width, H = img.height, d = img.data, out = [], MAX = 32;
    function visit(x, y, s) {
      var x1 = Math.min(W, x + s), y1 = Math.min(H, y + s), n = 0, r = 0, g = 0, b = 0, a = 0, lo = [255, 255, 255, 255], hi = [0, 0, 0, 0];
      for (var j = y; j < y1; j++) for (var i = x; i < x1; i++) {
        var k = (j * W + i) * 4, A = d[k + 3];
        n++; a += A; r += d[k] * A; g += d[k + 1] * A; b += d[k + 2] * A;
        if (s > min) for (var q = 0; q < 4; q++) { var v = q < 3 && !A ? 0 : d[k + q]; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; }
      }
      if (!a) return;
      if (s > min && Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], hi[3] - lo[3]) > tol) {
        s /= 2;
        visit(x, y, s); if (x + s < W) visit(x + s, y, s);
        if (y + s < H) { visit(x, y + s, s); if (x + s < W) visit(x + s, y + s, s); }
        return;
      }
      r /= a; g /= a; b /= a; a /= n * 255;
      if (a < .06 || paper && Math.abs(r - paper[0]) + Math.abs(g - paper[1]) + Math.abs(b - paper[2]) < 14) return; // the backdrop already has it
      out.push([x + s / 2, y + s / 2, s, r, g, b, a * 255]);
    }
    for (var y = 0; y < H; y += MAX) for (var x = 0; x < W; x += MAX) visit(x, y, MAX);
    return out;
  }
  function budget(img, paper, limit, tol) { // coarser cells when a page has too much detail
    for (var m = 2; ; m *= 2) { var c = cells(img, m, paper, tol || 22); if (c.length <= limit || m >= 8) return c.length > limit * 1.6 ? c.slice(0, limit * 1.6) : c; }
  }
  // neighbours on one page stay near each other on the next, so pieces travel as drifts rather than dust
  function hilbert(x, y) {
    var d = 0;
    for (var s = 512; s; s >>= 1) {
      var rx = x & s ? 1 : 0, ry = y & s ? 1 : 0, t;
      d += s * s * (3 * rx ^ ry);
      if (!ry) { if (rx) { x = 1023 - x; y = 1023 - y; } t = x; x = y; y = t; }
    }
    return d;
  }
  function along(list, W, H) {
    return list.map(function (c) { return [hilbert(c[0] / W * 1023 | 0, c[1] / H * 1023 | 0), c]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (c) { return c[1]; });
  }

  /* ---------- shaders ---------- */
  var SKY = 'vec3 ok(vec3 c){return c*c;}\n' + // mix in roughly linear light
    'vec3 ramp(float t,vec3 a,vec3 b,vec3 c,vec3 d){t*=3.;return sqrt(t<1.?mix(ok(a),ok(b),t):t<2.?mix(ok(b),ok(c),t-1.):mix(ok(c),ok(d),t-2.));}\n';
  var VS = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location=0) in vec2 q; layout(location=1) in uint id;
uniform sampler2D pA, cA, pB, cB, sd;
uniform vec2 R, O, V; uniform float p, T; uniform int N;
out vec2 u; out vec4 col; out float th;
${SKY}
float ease(float x){ x = clamp(x, 0., 1.); return x*x*x*(x*(x*6. - 15.) + 10.); }
vec2 eddy(vec2 x, vec2 c, float r, float turn){ vec2 d = x - c; float a = turn*exp(-dot(d, d)/(r*r)), k = cos(a), s = sin(a); return c + vec2(k*d.x - s*d.y, s*d.x + k*d.y); }
vec2 air(vec2 x, float t){ return vec2(sin(x.y*2.1 + t) + .5*sin(x.y*4.3 - x.x*2.2 - t*1.4), cos(x.x*1.8 - t*.8) + .5*sin(x.x*3.7 + x.y*2.6 + t*1.2)); }
// the shape of one loose thread; t runs along it, w straightens it into warp or weft
vec2 strand(float t, vec4 S, float w){
  float loose = 6.2832*S.y + .6*sin(T*.5 + S.z*6.28), set = 1.5708*step(.5, S.z), a = mix(loose, set, w), k = cos(a), s = sin(a);
  float bend = (1. - w)*(.34*sin(t*(1.6 + 2.6*S.x) + S.z*6.28 + T*.9) + .12*sin(t*6. + S.y*9. - T));
  return R.y*(.045 + .06*S.x)*(1. - .55*w)*(t*vec2(k, s) + bend*vec2(-s, k));
}
void main(){
  int i = int(id), b = i/32*32, m = min(b + 16, N - 1);
  ivec2 at = ivec2(i & 1023, i >> 10), am = ivec2(m & 1023, m >> 10);
  vec4 A = texelFetch(pA, at, 0), B = texelFetch(pB, at, 0), a4 = texelFetch(cA, at, 0), b4 = texelFetch(cB, at, 0), S4 = texelFetch(sd, at, 0); // S4 is shared by a thread
  vec2 Am = texelFetch(pA, am, 0).xy, Bm = texelFetch(pB, am, 0).xy, c0 = R*.5;
  float D = R.y*1.25, L = length(R), t = (float(i - b) - 15.5)/15.5, own = fract(sin(float(i)*12.9898)*43758.5453);

  // each thread leaves when the wave from the hand reaches it
  float start = .26*length(Am - O)/L + .13*S4.x, x = clamp((p - start)/(.61 - .08*S4.y), 0., 1.);
  float e = ease(x), free = sin(3.14159*x); free *= free;
  float w = smoothstep(.02, .3, x)*(1. - smoothstep(.74, .97, x)), set = smoothstep(.54, .78, x);   // pulled out, then laid straight
  vec2 C = mix(Am, Bm, e), q2 = C/R.y;
  C += free*R.y*(.06*air(q2*1.6, T*.5 + p*2.) + V*(.05 + .1*S4.x));
  float r = min(R.x*.36, R.y*.75), turn = free*(1.3 + .5*S4.z);
  C = eddy(eddy(C, R*vec2(.72, .5), r, -turn), R*vec2(.28, .5), r, turn);
  vec2 P2 = mix(mix(A.xy, B.xy, e), C + strand(t, S4, set), w), dir = strand(t + .03, S4, set) - strand(t - .03, S4, set);
  vec3 P = vec3(P2 - c0, free*D*.42*(S4.w - .45));                                              // draw order follows S4.w: far to near

  // flat cell -> a short piece of thread -> flat cell
  float sA = A.z*mix(.5, .62, smoothstep(4., 16., A.z)), sB = B.z*mix(.5, .62, smoothstep(4., 16., B.z)), cell = mix(sA, sB, smoothstep(.4, .6, x));
  vec2 S = mix(vec2(cell), vec2(length(dir)*.62, max(.55, R.y*.00085)*(.8 + .5*S4.z)), smoothstep(0., .6, w));
  float a = atan(dir.y, dir.x), k = cos(a), s = sin(a), z = D - P.z, f = D/z;
  mat3 M = mat3(k, s, 0, -s, k, 0, 0, 0, 1)*mat3(S.x,0,0, 0,S.y,0, 0,0,.2);
  vec3 vx = vec3(f, 0, P.x*f/z)*M, vy = vec3(0, f, P.y*f/z)*M;                                    // rows of J R S
  float xx = dot(vx, vx) + .08, yy = dot(vy, vy) + .08, xy = dot(vx, vy), h = .5*(xx + yy), g = sqrt(.25*(xx - yy)*(xx - yy) + xy*xy);
  float l1 = h + g, l2 = max(h - g, .05);
  vec2 v = abs(xy) < 1e-4 ? (xx >= yy ? vec2(1, 0) : vec2(0, 1)) : normalize(vec2(xy, l1 - xx));
  vec2 at2 = c0 + P.xy*f + (q.x*sqrt(l1)*v + q.y*sqrt(l2)*vec2(-v.y, v.x))*2.7;
  gl_Position = vec4((at2/R*2. - 1.)*vec2(1, -1), 0, 1); u = q*2.7; th = smoothstep(.3, .9, w);

  // colour: bright pieces keep their own, blue cloth is spun into denim, cream, coral and yellow; then the homepage's colours
  vec3 yarn = S4.y < .5 ? mix(vec3(.30,.41,.66), vec3(.60,.69,.86), S4.x) : S4.y < .74 ? vec3(.94,.90,.82) : S4.y < .9 ? vec3(.925,.518,.408) : vec3(.953,.773,.42);
  float ink = smoothstep(.42, .7, max(a4.r, a4.g));
  yarn = mix(yarn, a4.rgb, ink*.8)*(.9 + .16*own);
  vec3 cc = sqrt(mix(mix(ok(a4.rgb), ok(yarn), smoothstep(.02, .3, x)), ok(b4.rgb), smoothstep(.7, .98, x)));
  float keep = step(fract(S4.x*7.31 + S4.z*3.17), .62);                                           // not every piece becomes a thread, or the page turns to fur
  col = vec4(cc, mix(mix(a4.a, .95*keep, smoothstep(.02, .3, x)), b4.a, smoothstep(.68, 1., x)));
}`;
  var FS = `#version 300 es
precision highp float; in vec2 u; in vec4 col; in float th; out vec4 o;
void main(){
  float y = abs(u.y), line = smoothstep(2.1, 1.2, y)*smoothstep(2.7, 1.9, abs(u.x)), a = col.a*mix(exp(-.5*dot(u, u)), line, th);
  if (a < .004) discard;
  o = vec4(col.rgb*mix(1., 1.1 - .2*y - .05*u.y, th)*a, a);                                       // a round, lit thread
}`;
  var BV = `#version 300 es
layout(location=0) in vec2 q; void main(){ gl_Position = vec4(q, 0, 1); }`;
  var BF = `#version 300 es
precision highp float; uniform vec2 R, O; uniform float p, Z; uniform sampler2D cloth; out vec4 o;
${SKY}
void main(){
  vec2 x = vec2(gl_FragCoord.x, R.y*Z - gl_FragCoord.y)/Z, n = x/R.y;
  float wob = .5*sin(n.x*7. + sin(n.y*9.)) + .5*sin(n.y*6. - n.x*3.);
  float k = smoothstep(.04, 1., p*1.42 - .34*length(x - O)/length(R) - .04*(1. + wob)*(1. - p));    // the dye washes out from the hand
  vec3 day = vec3(.9922,.9647,.9333), c = ramp(k, texture(cloth, x/R).rgb, vec3(.47,.57,.79), vec3(.90,.83,.82), day);
  vec2 g = x/3.; float up = mod(floor(g.x) + floor(g.y), 2.), across = up > .5 ? fract(g.x) : fract(g.y);
  c *= 1. + (sin(across*3.14159) - .64)*.11*sin(3.14159*k)*(up > .5 ? 1. : .8);                     // it stays woven while it changes
  o = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453) - .5)/255., 1);
}`;

  function program(gl, v, f) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (s) {
      var sh = gl.createShader(s[0]);
      gl.shaderSource(sh, s[1]); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      gl.attachShader(p, sh);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  /* ---------- the hidden homepage ---------- */
  var limitFor = function () { return Math.min(innerWidth, innerHeight) < 520 ? 30000 : 80000; };
  function sampleNext() {
    if (!nextCells || nextCells.W !== innerWidth || nextCells.H !== innerHeight) {
      nextCells = along(budget(draw(frame.contentWindow), PAPER, limitFor()), innerWidth, innerHeight);
      nextCells.W = innerWidth; nextCells.H = innerHeight;
    }
    return nextCells;
  }
  function prepare(url) {
    if (url === frameUrl) return;
    frameUrl = url; loaded = false; nextCells = null;
    if (!frame) {
      frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
      frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none;z-index:-1';
      frame.onload = function () {
        var d = frame.contentDocument, asked = frameUrl;
        if (!d || d.URL === 'about:blank') return;
        d.documentElement.classList.add('from-intro'); // everything on the first screen is there at once, nothing waits for a fade-in
        Promise.race([d.fonts ? d.fonts.ready : 0, new Promise(function (r) { setTimeout(r, 1500); })]).then(function () {
          if (asked !== frameUrl) return;
          loaded = true;
          (window.requestIdleCallback || setTimeout)(function () { if (loaded) try { var l = sampleNext(); if (!warm) { warm = true; var s = stage(); s.setNext(l); s.paint(.5, 0, {x: 0, y: 0, vx: 0, vy: 0}); s.end(); } } catch (e) {} }); // a dry run compiles the shaders, so sliding starts without a hitch
        });
      };
      document.body.appendChild(frame);
    }
    frame.src = url;
  }

  /* ---------- the stage: everything on the GPU, drawn for any progress p in 0..1 ---------- */
  function stage() {
    var W = innerWidth, H = innerHeight, limit = limitFor(), cv = document.createElement('canvas');
    var Z = Math.min(W, H) < 520 ? Math.min(devicePixelRatio || 1, 2) : Math.min(devicePixelRatio || 1, 1.5);
    cv.width = Math.round(W * Z); cv.height = Math.round(H * Z);
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:950;opacity:0;transition:opacity .16s linear;touch-action:none';
    var gl = cv.getContext('webgl2', {alpha: false, antialias: false, powerPreference: 'high-performance'});
    if (!gl) throw new Error('no WebGL2');
    var sky = program(gl, BV, BF), splat = program(gl, VS, FS), A = along(budget(draw(window, true), null, limit, 40), W, H);
    var N = Math.max(A.length, limit * .75) | 0, ROWS = Math.ceil(N / 1024), i;
    var seed = 7, rnd = function () { seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    function fill(list) { // Gaussian i takes the cell at about the same place along the curve; spare ones hide behind their twin
      var pos = new Float32Array(ROWS * 4096), col = new Uint8Array(ROWS * 4096), prev = -1;
      for (var i = 0; i < N; i++) {
        var k = i * list.length / N | 0, c = list[k];
        pos.set([c[0], c[1], c[2], i / N], i * 4);
        col.set([c[3], c[4], c[5], k === prev ? 0 : c[6]], i * 4);
        prev = k;
      }
      return [pos, col];
    }
    var tex = {};
    function upload(name, unit, data) {
      var f = data instanceof Float32Array;
      if (!tex[name]) tex[name] = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex[name]);
      gl.texImage2D(gl.TEXTURE_2D, 0, f ? gl.RGBA32F : gl.RGBA8, 1024, ROWS, 0, gl.RGBA, f ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.useProgram(splat); gl.uniform1i(gl.getUniformLocation(splat, name), unit);
    }
    var fa = fill(A), sd = new Float32Array(ROWS * 4096);
    for (i = 0; i < N; i++) for (var j = 0; j < 4; j++) sd[i * 4 + j] = i % 32 ? sd[(i - 1) * 4 + j] : rnd(); // one set of random numbers per thread
    upload('pA', 0, fa[0]); upload('cA', 1, fa[1]); upload('pB', 2, fa[0]); upload('cB', 3, fa[1]); upload('sd', 4, sd);
    var back = gl.createTexture();
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, back);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, window.SplatTransition.backdrop);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.useProgram(sky); gl.uniform1i(gl.getUniformLocation(sky, 'cloth'), 5); gl.uniform1f(gl.getUniformLocation(sky, 'Z'), Z);
    gl.useProgram(splat); gl.uniform1i(gl.getUniformLocation(splat, 'N'), N);
    var quad = gl.createBuffer(), ids = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, ids); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.enable(gl.BLEND); gl.viewport(0, 0, cv.width, cv.height);

    // draw far to near: the depth of a Gaussian in the air only depends on its fourth random number, so one sort is enough
    var order = new Uint32Array(N);
    for (i = 0; i < N; i++) order[i] = i;
    order.sort(function (a, b) { return sd[a * 4 + 3] - sd[b * 4 + 3] || a - b; });
    gl.bufferData(gl.ARRAY_BUFFER, order, gl.STATIC_DRAW);
    var u = function (prog, n) { return gl.getUniformLocation(prog, n); };
    var skyR = u(sky, 'R'), skyP = u(sky, 'p'), skyO = u(sky, 'O'), sR = u(splat, 'R'), sP = u(splat, 'p'), sT = u(splat, 'T'), sO = u(splat, 'O'), sV = u(splat, 'V');
    return {
      cv: cv, count: N, first: A.length,
      setNext: function (list) { var fb = fill(list); upload('pB', 2, fb[0]); upload('cB', 3, fb[1]); },
      paint: function (p, T, hand) {
        gl.useProgram(sky); gl.blendFunc(gl.ONE, gl.ZERO);
        gl.uniform2f(skyR, W, H); gl.uniform1f(skyP, p); gl.uniform2f(skyO, hand.x, hand.y);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
        gl.useProgram(splat); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(sR, W, H); gl.uniform1f(sP, p); gl.uniform1f(sT, T);
        gl.uniform2f(sO, hand.x, hand.y); gl.uniform2f(sV, hand.vx, hand.vy);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, N);
      },
      end: function () { cv.remove(); var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    };
  }

  /* ---------- sliding ---------- */
  function listen(opt) {
    var st = null, target = 0, p = 0, T = 0, idle = 0, last = 0, ready = false, waited = 0, over = false, held = false;
    var hand = {x: 0, y: 0, vx: -1, vy: 0}, drag = null;
    var plain = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var leave = function () { if (!over) { over = true; opt.onFallback(); } };
    function start() {
      if (plain || !frame) { leave(); return false; }
      try { st = stage(); } catch (e) { leave(); return false; }
      target = p = waited = 0; ready = false;
      st.paint(0, T, hand);
      document.body.appendChild(st.cv);
      st.cv.getBoundingClientRect(); st.cv.style.opacity = 1;
      var mine = st;
      setTimeout(function () { if (st === mine) opt.onCover(); }, 180);
      last = performance.now();
      requestAnimationFrame(step);
      return true;
    }
    function push(d) { // d: share of the whole transition
      if (over) return;
      if (!st && (d <= 0 || !start())) return;
      target = Math.max(0, Math.min(1, target + d)); idle = 0;
    }
    function step(now) {
      if (!st || over) return;
      var dt = Math.min(.05, (now - last) / 1000);
      last = now; idle += dt; T += dt;
      if (!ready && loaded) { try { st.setNext(sampleNext()); ready = true; last = performance.now(); } catch (e) { leave(); return; } }
      // one slide is enough: once let go it carries on by itself; a tiny one drifts back
      if (!held && idle > .06) target = target > .05 ? Math.min(1, target + dt * .75) : Math.max(0, target - dt * .3);
      var want = ready ? target : Math.min(target, .45), cap = dt * .38; // the homepage is still loading: hover in the air
      p += Math.max(-cap, Math.min(cap, (want - p) * (1 - Math.exp(-dt * 6))));
      if (want === 1 && p > .97) p = 1; // everything has settled by then
      if (!ready && p > .43 && (waited += dt) > 6) { leave(); return; }
      st.paint(p, T, hand);
      if (p === 1) { finish(); return; }
      if (target === 0 && !held && p < .004) { cancel(); return; }
      requestAnimationFrame(step);
    }
    function finish() { // the real homepage is under the canvas; show it, then open it
      over = true;
      frame.style.zIndex = 949; frame.style.opacity = 1;
      st.cv.style.transition = 'opacity .35s ease'; st.cv.style.opacity = 0;
      setTimeout(function () { location.href = opt.next(); }, 380);
    }
    function cancel() {
      var old = st;
      st = null; opt.onUncover(); old.cv.style.opacity = 0;
      setTimeout(old.end, 200);
    }
    // drag or swipe on the map: the lights come loose under the hand and follow its direction
    addEventListener('pointerdown', function (e) {
      if (over || e.button || !st && !opt.area(e.clientX, e.clientY) || /^(INPUT|BUTTON|A)$/.test(e.target.tagName)) return;
      drag = {id: e.pointerId, x: e.clientX, y: e.clientY, at: 0, dir: null};
    });
    addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y, len = Math.hypot(dx, dy);
      if (!drag.dir) {
        if (len < 9) return;
        drag.dir = [dx / len, dy / len]; held = true;
        if (!st) { hand.x = drag.x; hand.y = drag.y; hand.vx = drag.dir[0]; hand.vy = drag.dir[1]; }
      }
      var now = (dx * drag.dir[0] + dy * drag.dir[1]) / Math.min(innerWidth, 900);
      push(now - drag.at); drag.at = now;
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { addEventListener(t, function () { drag = null; held = false; }); });
    addEventListener('wheel', function (e) { // trackpad or wheel, sideways too
      e.preventDefault();
      var d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? Math.abs(e.deltaX) : e.deltaY) * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1);
      if (!st) { var on = opt.area(e.clientX, e.clientY), c = opt.centre(); hand.x = on ? e.clientX : c[0]; hand.y = on ? e.clientY : c[1]; hand.vx = -.8; hand.vy = -.6; }
      push(d / 1300);
    }, {passive: false});
    addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT' || /^(BUTTON|A)$/.test(e.target.tagName) && /^( |Enter)$/.test(e.key)) return;
      if (/^(ArrowDown|ArrowRight|PageDown|Enter| )$/.test(e.key)) { e.preventDefault(); if (!st) { var c = opt.centre(); hand.x = c[0]; hand.y = c[1]; } push(.12); }
      if (/^(ArrowUp|ArrowLeft|PageUp)$/.test(e.key)) { e.preventDefault(); push(-.2); }
    });
    addEventListener('resize', function () { if (st && !over) cancel(); });
  }
  window.SplatTransition = {prepare: prepare, listen: listen, stage: stage, sampleNext: sampleNext, ready: function () { return loaded; }};
})();

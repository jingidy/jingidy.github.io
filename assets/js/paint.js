/* Watercolor helpers for the painting of the table: the paper's tooth, washes
   (used for the paint box lid and the sketchbook), and pencil lines. No libraries. Washes are built the way real ones dry: many
   thin, slightly different layers of transparent pigment (after Tyler Hobbs'
   polygon-deformation technique), darker where the edge dries, grainy where
   the paper's tooth catches pigment. */
(function () {
  'use strict';

  var PIG = {
    indigo:    [64, 80, 140],
    ultramarine:[102, 120, 202],
    cerulean:  [100, 184, 168],
    rose:      [212, 104, 132],
    vermilion: [224, 118, 112],
    ochre:     [232, 192, 84],
    sienna:    [222, 146, 112],
    sap:       [122, 170, 98],
    violet:    [122, 134, 204]
  };
  var DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* ---------- randomness ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    var u = 1 - r(), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* ---------- the paper ---------- */
  // Tileable value noise: the cold-press tooth of the paper.
  function paperTile(size) {
    size = size || 512;
    var r = rng(7);
    var H = new Float32Array(size * size);
    var octaves = [[4, .30], [8, .22], [16, .2], [32, .14], [64, .1], [128, .07], [256, .05]];
    octaves.forEach(function (o) {
      var g = o[0], amp = o[1], grid = new Float32Array(g * g);
      for (var i = 0; i < grid.length; i++) grid[i] = r();
      var cell = size / g;
      // (each column's cell and blend are the same on every row: worked out once per octave)
      var X0 = new Int32Array(size), X1 = new Int32Array(size), FX = new Float64Array(size);
      for (var xc = 0; xc < size; xc++) {
        var gxc = xc / cell, xi = Math.floor(gxc), fxc = gxc - xi;
        X0[xc] = xi; X1[xc] = (xi + 1) % g; FX[xc] = fxc * fxc * (3 - 2 * fxc);
      }
      for (var y = 0; y < size; y++) {
        var gy = y / cell, y0 = Math.floor(gy), fy = gy - y0, y1 = (y0 + 1) % g;
        fy = fy * fy * (3 - 2 * fy);
        for (var x = 0; x < size; x++) {
          var x0 = X0[x], x1 = X1[x], fx = FX[x];
          var a = grid[y0 * g + x0], b = grid[y0 * g + x1], c = grid[y1 * g + x0], d = grid[y1 * g + x1];
          H[y * size + x] += amp * ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy);
        }
      }
    });
    // only the tooth's height is used: it decides where pigment granulates
    var hv = document.createElement('canvas'); hv.width = hv.height = size;
    var hctx = hv.getContext('2d'), him = hctx.createImageData(size, size);
    for (var i2 = 0; i2 < size * size; i2++) {
      var hv8 = Math.max(0, Math.min(255, (H[i2] - 0.25) * 280));
      him.data[i2 * 4] = him.data[i2 * 4 + 1] = him.data[i2 * 4 + 2] = hv8; him.data[i2 * 4 + 3] = 255;
    }
    hctx.putImageData(him, 0, 0);
    return { height: hv };
  }

  /* ---------- polygons ---------- */
  function deform(pts, depth, v, r) {
    var p = pts;
    for (var d = 0; d < depth; d++) {
      var out = [];
      for (var i = 0; i < p.length; i++) {
        var a = p[i], b = p[(i + 1) % p.length];
        var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        out.push(a);
        out.push([(a[0] + b[0]) / 2 + gauss(r) * len * v, (a[1] + b[1]) / 2 + gauss(r) * len * v]);
      }
      p = out; v *= 0.62;
    }
    return p;
  }
  function rectPoly(x, y, w, h, r) {
    var pts = [], n = 4;
    for (var i = 0; i < n; i++) pts.push([x + w * i / n, y + (r() - .5) * 2]);
    for (i = 0; i < n; i++) pts.push([x + w + (r() - .5) * 2, y + h * i / n]);
    for (i = 0; i < n; i++) pts.push([x + w - w * i / n, y + h + (r() - .5) * 2]);
    for (i = 0; i < n; i++) pts.push([x + (r() - .5) * 2, y + h - h * i / n]);
    return pts;
  }
  function circlePoly(cx, cy, rad, n) {
    var pts = [];
    for (var i = 0; i < n; i++) { var t = i / n * Math.PI * 2; pts.push([cx + Math.cos(t) * rad, cy + Math.sin(t) * rad]); }
    return pts;
  }
  function strokePoly(x0, x1, cy, th, r) {
    // a flat brush dragged left to right: blunt start, tapering dry end
    var top = [], bot = [], n = 18, wave = (r() - .5) * th * 0.5;
    for (var i = 0; i <= n; i++) {
      var u = i / n, x = x0 + (x1 - x0) * u;
      var taper = Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.55 + 0.45 * u * u + 0.08)), 0.45);
      var yc = cy + Math.sin(u * Math.PI) * wave - u * th * 0.15;
      top.push([x, yc - th / 2 * taper]);
      bot.push([x, yc + th / 2 * taper * (0.85 + 0.15 * u)]);
    }
    return top.concat(bot.reverse());
  }
  function tracePath(ctx, p) {
    ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
    for (var i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    ctx.closePath();
  }
  function centroid(p) {
    var x = 0, y = 0; p.forEach(function (q) { x += q[0]; y += q[1]; });
    return [x / p.length, y / p.length];
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function darker(c, k) { return [c[0] * k | 0, c[1] * k | 0, c[2] * k | 0]; }

  var grain = null;
  function grainPattern(ctx) {
    if (!grain) {
      grain = document.createElement('canvas'); grain.width = grain.height = 96;
      var g = grain.getContext('2d'), r = rng(11), im = g.createImageData(96, 96);
      for (var i = 0; i < 96 * 96; i++) {
        var v = r();
        im.data[i * 4 + 3] = v > 0.72 ? (v - 0.72) * 700 : 0;
      }
      g.putImageData(im, 0, 0);
    }
    return ctx.createPattern(grain, 'repeat');
  }

  /* ---------- a wash ---------- */
  // opts: color (rgb), shape: patch|graded|stroke|dab, dense (bool), seed
  function makeWash(w, h, opts) {
    var r = rng(opts.seed || 1);
    var col = opts.color, shape = opts.shape || 'patch';
    var m = opts.margin || 8;
    var base, dense = !!opts.dense;
    if (shape === 'stroke') base = strokePoly(m, w - m, h / 2, h - m * 2, r);
    else if (shape === 'dab') base = circlePoly(w / 2, h / 2, Math.min(w, h) / 2 - m, 12);
    else base = rectPoly(m, m, w - m * 2, h - m * 2, r);
    base = deform(base, shape === 'stroke' ? 2 : 3, shape === 'stroke' ? 0.05 : 0.09, r);
    var layers = dense ? 56 : (shape === 'graded' ? 34 : 40);
    var alpha = dense ? 0.058 : (shape === 'stroke' ? 0.042 : 0.045);
    var steps = [];
    var c = centroid(base);
    // where the brush touched (still drawn from the same random sequence, so each wash keeps its shape)
    var origin = shape === 'stroke' ? [m, h / 2] : [c[0] + (r() - .5) * w * .3, c[1] + (r() - .5) * h * .3];
    for (var i = 0; i < layers; i++) {
      var p = deform(base, 3, 0.035 + r() * 0.05, r);
      steps.push({ p: p, a: alpha * (0.7 + r() * 0.6), edge: r() < 0.5, mot: [r(), r(), r()] });
    }
    return { w: w, h: h, col: col, shape: shape, steps: steps, base: base, origin: origin, r: r, dense: dense };
  }

  function drawStep(ctx, W, s) {
    var col = W.col, p = s.p;
    tracePath(ctx, p);
    if (W.shape === 'graded') {
      var g = ctx.createLinearGradient(0, 0, W.w * 0.25, W.h);
      g.addColorStop(0, rgba(col, s.a * 1.5));
      g.addColorStop(0.55, rgba(col, s.a * 0.45));
      g.addColorStop(1, rgba(col, s.a * 0.12));
      ctx.fillStyle = g;
    } else ctx.fillStyle = rgba(col, s.a);
    ctx.fill();
    if (s.edge) { // pigment drying at the rim
      ctx.lineWidth = 1.1; ctx.strokeStyle = rgba(darker(col, 0.8), s.a * (W.shape === 'graded' ? 0.6 : 1.1)); ctx.stroke();
    }
  }

  function finish(ctx, W) {
    var r = W.r, col = W.col;
    ctx.save();
    // mottling: pigment settles unevenly
    ctx.globalCompositeOperation = 'source-atop';
    for (var i = 0; i < 9; i++) {
      var x = r() * W.w, y = r() * W.h, rad = (0.15 + r() * 0.35) * Math.max(W.w, W.h);
      var g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, rgba(darker(col, 0.75), 0.09)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W.w, W.h);
    }
    // granulation
    ctx.globalAlpha = W.dense ? 0.25 : 0.35;
    ctx.fillStyle = grainPattern(ctx);
    ctx.fillRect(0, 0, W.w, W.h);
    ctx.globalAlpha = 1;
    // a back-run or two on big washes: a pale bloom with a hard dark rim
    if (W.w > 200 && W.h > 120 && !W.dense) {
      ctx.globalCompositeOperation = 'destination-out';
      var bx = W.w * (0.55 + r() * 0.35), by = W.h * (0.3 + r() * 0.5), br = 18 + r() * 26;
      var bl = deform(circlePoly(bx, by, br, 10), 3, 0.12, r);
      tracePath(ctx, bl); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(darker(col, 0.7), 0.35); ctx.stroke();
    }
    ctx.restore();
    // paper tooth left white where the brush skipped
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = W.dense ? 0.18 : 0.3; ctx.fillStyle = grainPattern(ctx);
    ctx.translate(37, 53); ctx.fillRect(-37, -53, W.w, W.h); ctx.restore();
  }

  /* paint a wash into a canvas */
  function paint(canvas, W) {
    var ctx = canvas.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W.w, W.h);
    W.steps.forEach(function (s) { drawStep(ctx, W, s); });
    finish(ctx, W);
  }

  // graphite: lots of short, faint, slightly wandering strokes
  function pencilLine(ctx, x0, y0, x1, y1, r, weight) {
    var len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(len / 18));
    for (var pass = 0; pass < 3; pass++) {
      ctx.beginPath();
      ctx.lineWidth = (0.6 + r() * 0.5) * (weight || 1);
      ctx.strokeStyle = 'rgba(64,66,80,' + (0.22 + r() * 0.18) + ')';
      var off = (r() - .5) * 1.2;
      ctx.moveTo(x0 + (r() - .5) * 3, y0 + off);
      for (var i = 1; i <= n; i++) {
        var u = i / n;
        ctx.lineTo(x0 + (x1 - x0) * u + (r() - .5) * 1.2, y0 + (y1 - y0) * u + off + Math.sin(u * 7 + pass) * 0.5 + (r() - .5) * 0.8);
      }
      ctx.stroke();
    }
  }
  // a quick flat wash straight onto a texture canvas: a few thin, wobbly
  // layers of the same colour, each drying with a slightly darker rim.
  // Used for the room's big surfaces (floor boards, the tabletop, the wall).
  function washRect(ctx, x, y, w, h, col, a, r, opts) {
    opts = opts || {};
    var layers = opts.layers || 5, v = opts.wobble == null ? 0.05 : opts.wobble;
    for (var i = 0; i < layers; i++) {
      var p = deform(rectPoly(x, y, w, h, r), 4, v * (0.6 + r() * 0.8), r);
      tracePath(ctx, p);
      ctx.fillStyle = rgba(col, a * (0.7 + r() * 0.6)); ctx.fill();
      if (r() < 0.6) { ctx.lineWidth = opts.rim || 1.6; ctx.strokeStyle = rgba(darker(col, 0.78), a * (opts.rimA == null ? 1.4 : opts.rimA)); ctx.stroke(); }
    }
  }

  /* ---------- washes for the page itself ----------
     Clean, modern washes for the page's structure (buttons, cards, rules and
     section strokes): a few transparent layers of one colour, each edge
     wandering a little differently, darker where the edge dried, and a slight
     unevenness of density. No grain and no paper texture. */
  function wobbly(x, y, w, h, amp, r, step) {
    var ph = [r() * 6.28, r() * 6.28, r() * 6.28], f = [0.019 + r() * 0.01, 0.047 + r() * 0.02, 0.11 + r() * 0.05];
    function n(t) { return (Math.sin(t * f[0] + ph[0]) * 0.55 + Math.sin(t * f[1] + ph[1]) * 0.3 + Math.sin(t * f[2] + ph[2]) * 0.15) * amp; }
    var pts = [], t = 0;
    [[x, y, 1, 0, w], [x + w, y, 0, 1, h], [x + w, y + h, -1, 0, w], [x, y + h, 0, -1, h]].forEach(function (e) {
      var nn = Math.max(2, Math.round(e[4] / step));
      for (var i = 0; i < nn; i++) {
        var u = i / nn * e[4], d = n(t + u);
        pts.push([e[0] + e[2] * u + e[3] * d, e[1] + e[3] * u - e[2] * d]);
      }
      t += e[4];
    });
    return pts;
  }
  function canvasFor(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * DPR)); c.height = Math.max(1, Math.ceil(h * DPR));
    var ctx = c.getContext('2d'); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return { c: c, ctx: ctx };
  }
  // o: seed, margin, amp (edge wander, px), base (first layer's alpha), layers, alpha, rim (darkening), rimA, mottle
  function pageWash(w, h, col, o) {
    o = o || {};
    var r = rng(o.seed || 1), m = o.margin == null ? 3 : o.margin, amp = o.amp == null ? 2 : o.amp;
    var k = canvasFor(w, h), ctx = k.ctx;
    var layers = o.layers || 5, step = 12;
    for (var i = 0; i <= layers; i++) {
      var first = i === 0, j = first ? 0 : 1.2;
      var p = wobbly(m + (r() - 0.5) * j, m + (r() - 0.5) * j, w - 2 * m, h - 2 * m, amp * (first ? 1 : 0.6 + r() * 0.7), r, step);
      tracePath(ctx, p);
      ctx.fillStyle = rgba(col, first ? (o.base == null ? 0.7 : o.base) : (o.alpha || 0.1) * (0.7 + r() * 0.6)); ctx.fill();
      if (first || r() < 0.55) {
        ctx.lineJoin = 'round'; ctx.lineWidth = first ? 1.4 : 0.9;
        ctx.strokeStyle = rgba(darker(col, o.rim || 0.78), (o.rimA == null ? 0.45 : o.rimA) * (first ? 1 : 0.6)); ctx.stroke();
      }
    }
    // a wash is never one flat density: a few soft blooms where pigment settled
    ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    for (var b = 0; b < (o.mottle == null ? 4 : o.mottle); b++) {
      var bx = r() * w, by = r() * h, rad = (0.3 + r() * 0.5) * Math.max(w, h);
      var g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
      g.addColorStop(0, rgba(darker(col, 0.86), 0.12)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
    return k.c;
  }
  // a single brush stroke across the width: thick (th px) in the middle,
  // tapering and breaking up toward its dry end; used for rules and section strokes
  function brushStroke(w, h, col, o) {
    o = o || {};
    var r = rng(o.seed || 1), th = o.th || 1.2, k = canvasFor(w, h), ctx = k.ctx;
    var cy = h / 2, n = Math.max(24, Math.round(w / 10));
    var ph = r() * 6.28, ph2 = r() * 6.28, fq = 2 + r() * 2;
    for (var pass = 0; pass < (o.layers || 2); pass++) {
      var top = [], bot = [], off = (r() - 0.5) * th * 0.4;
      for (var i = 0; i <= n; i++) {
        var u = i / n, x = u * w;
        var taper = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.98)), o.dry ? 0.5 : 0.25);
        var t = th * (0.75 + 0.25 * Math.sin(u * fq * 6.28 + ph + pass)) * taper * (o.dry ? (1 - 0.45 * u) : 1);
        var y = cy + off + Math.sin(u * 3.1 + ph2) * (o.bow || 0.6);
        top.push([x, y - t / 2]); bot.push([x, y + t / 2]);
      }
      tracePath(ctx, top.concat(bot.reverse()));
      ctx.fillStyle = rgba(col, (o.alpha || 0.35) * (0.75 + r() * 0.5)); ctx.fill();
    }
    if (o.dry) {
      // the dry end: the brush skips, leaving streaks of bare page
      ctx.save(); ctx.globalCompositeOperation = 'destination-out';
      for (var s = 0; s < 14; s++) {
        var sx = w * (0.45 + r() * 0.55), sy = cy + (r() - 0.5) * th;
        ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + r() * 0.5) + ')';
        ctx.fillRect(sx, sy, w * (0.1 + r() * 0.3), 0.6 + r() * 1.4);
      }
      ctx.restore();
    }
    return k.c;
  }

  /* A button: a dense wash of one colour in a roundish shape, built up in
     many thin layers as in round 6, version 3 (each drying with a slightly
     darker rim, pigment settling unevenly), with a loose ink line drawn round
     it, a little off the wash, running on past where it started, as a
     technical pen does. o: seed, margin, radius, layers, alpha, ink (rgb), inkA */
  function roundPoly(x, y, w, h, rad, step) {
    var pts = [], cs = [[x + w - rad, y + rad, -Math.PI / 2], [x + w - rad, y + h - rad, 0], [x + rad, y + h - rad, Math.PI / 2], [x + rad, y + rad, Math.PI]];
    var edge = [w - 2 * rad, h - 2 * rad, w - 2 * rad, h - 2 * rad];
    cs.forEach(function (c, k) {
      var na = Math.max(4, Math.round(rad * Math.PI / 2 / step));
      for (var i = 0; i < na; i++) { var t = c[2] + i / na * Math.PI / 2; pts.push([c[0] + Math.cos(t) * rad, c[1] + Math.sin(t) * rad]); }
      var t1 = c[2] + Math.PI / 2, ex = Math.cos(t1) * rad + c[0], ey = Math.sin(t1) * rad + c[1];
      var ne = Math.max(1, Math.round(edge[(k + 1) % 4] / step)), dir = [[0, 1], [-1, 0], [0, -1], [1, 0]][k];
      for (var j = 0; j < ne; j++) pts.push([ex + dir[0] * edge[(k + 1) % 4] * j / ne, ey + dir[1] * edge[(k + 1) % 4] * j / ne]);
    });
    return pts;
  }
  function pillWash(w, h, col, o) {
    o = o || {};
    var r = rng(o.seed || 1), m = o.margin == null ? 4 : o.margin;
    var k = canvasFor(w, h), ctx = k.ctx;
    var iw = w - 2 * m, ih = h - 2 * m, rad = Math.min(ih / 2, o.radius || ih * 0.42);
    var base = deform(roundPoly(m, m, iw, ih, rad, 7), 1, 0.05, r);
    var layers = o.layers || 30, a = o.alpha || 0.08;
    ctx.lineJoin = 'round';
    for (var i = 0; i < layers; i++) {
      var p = deform(base, 2, 0.05 + r() * 0.08, r);
      var dx = (r() - 0.5) * 3.2, dy = (r() - 0.5) * 1.8;
      p = p.map(function (q) { return [q[0] + dx, q[1] + dy]; });
      tracePath(ctx, p);
      ctx.fillStyle = rgba(col, a * (0.7 + r() * 0.6)); ctx.fill();
      if (r() < 0.55) { ctx.lineWidth = 1.1; ctx.strokeStyle = rgba(darker(col, 0.72), a * 2.2); ctx.stroke(); }
    }
    ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    for (var b = 0; b < 7; b++) {
      var bx = r() * w, by = r() * h, br = (0.12 + r() * 0.3) * w;
      var g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      g.addColorStop(0, rgba(b % 3 ? darker(col, 0.8) : [255, 236, 220], b % 3 ? 0.16 : 0.12)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 0.14; ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h);
    ctx.restore();
    if (o.ink) {
      // the pen line: round the same shape, set a little off it, wandering
      // gently, starting anywhere and running on a little past its start
      var ring = roundPoly(m - 1.2, m - 1.0, iw + 2.4, ih + 2.0, Math.min((ih + 2) / 2, rad + 1), 3);
      var n = ring.length, st = Math.floor(r() * n), run = Math.round(n * (1.06 + r() * 0.05));
      var ox = (r() < 0.5 ? -1 : 1) * (1.6 + r() * 1.6), oy = (r() < 0.5 ? -1 : 1) * (0.8 + r() * 1.0), ph = r() * 6.28, cx = w / 2, cy = h / 2;
      ctx.beginPath();
      for (var s2 = 0; s2 <= run; s2++) {
        var q = ring[(st + s2) % n], u = s2 / n;
        var nx = q[0] - cx, ny = q[1] - cy, nl = Math.hypot(nx, ny) || 1;
        var wob = Math.sin(u * 6.28 * 2 + ph) * 1.1 + Math.sin(u * 6.28 * 5 + ph * 2) * 0.4 - 1.4 + u * 1.6;
        var x = q[0] + ox + nx / nl * wob, y = q[1] + oy + ny / nl * wob;
        if (s2) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.lineCap = 'round'; ctx.lineWidth = o.inkW || 1.2;
      ctx.strokeStyle = rgba(o.ink, o.inkA == null ? 0.78 : o.inkA); ctx.stroke();
    }
    return k.c;
  }

  /* A button's bloom, for when it's pointed at: more of the same pigment
     dropped into the wash. It deepens the wash and runs a little way out
     past the button's edge into damp paper, paler as it goes, and dries
     there in a soft, darker tide line, with a pale back-run or two inside.
     The canvas is the button's size plus pad on every side. */
  function bloomWash(w, h, col, o) {
    o = o || {};
    var r = rng(o.seed || 1), pad = o.pad == null ? 12 : o.pad;
    var k = canvasFor(w, h), ctx = k.ctx;
    var iw = w - 2 * pad, ih = h - 2 * pad, rad = ih * 0.46;
    ctx.lineJoin = 'round';
    // the bleed: pale pigment spreading out into the paper
    for (var i = 0; i < 7; i++) {
      var sp = pad * (0.3 + 0.62 * i / 6) * (0.85 + r() * 0.3), sy = sp * 0.72;
      var p = deform(roundPoly(pad - sp, pad - sy, iw + 2 * sp, ih + 2 * sy, Math.min((ih + 2 * sy) / 2, rad + sy), 6), 3, 0.06 + r() * 0.07, r);
      tracePath(ctx, p);
      ctx.fillStyle = rgba(col, 0.055 * (0.7 + r() * 0.6)); ctx.fill();
      if (i === 6 || (i === 4 && r() < 0.6)) { ctx.lineWidth = 1; ctx.strokeStyle = rgba(darker(col, 0.74), 0.1 + r() * 0.06); ctx.stroke(); }
    }
    // the wash deepening inside the button
    var core = deform(roundPoly(pad + 1, pad + 1, iw - 2, ih - 2, rad, 7), 1, 0.04, r);
    for (var j = 0; j < 12; j++) {
      var q = deform(core, 2, 0.04 + r() * 0.06, r), dx = (r() - 0.5) * 3, dy = (r() - 0.5) * 1.6;
      q = q.map(function (v) { return [v[0] + dx, v[1] + dy]; });
      tracePath(ctx, q); ctx.fillStyle = rgba(darker(col, 0.86), 0.06 * (0.7 + r() * 0.6)); ctx.fill();
    }
    // a pale back-run or two where the new water pushed the pigment aside
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    for (var b = 0; b < 2; b++) {
      var bx = pad + iw * (0.2 + r() * 0.6), by = pad + ih * (0.3 + r() * 0.4), br = ih * (0.18 + r() * 0.12);
      var bl = deform(circlePoly(bx, by, br, 10), 3, 0.14, r);
      tracePath(ctx, bl); ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fill();
    }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = 0.12; ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return k.c;
  }

  /* Fine value noise over a canvas's pixels (cell: the size of its features,
     in device px), for the wandering edges and grain of a wash painted pixel
     by pixel. */
  function noiseField(W, H, cell, r) {
    var gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2, g = new Float32Array(gw * gh), out = new Float32Array(W * H);
    for (var i = 0; i < g.length; i++) g[i] = r();
    for (var y = 0; y < H; y++) {
      var fy = y / cell, y0 = fy | 0, ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
      for (var x = 0; x < W; x++) {
        var fx = x / cell, x0 = fx | 0, tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
        var a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
        out[y * W + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
      }
    }
    return out;
  }
  function smooth(a, b, x) { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }
  // signed distance to a rounded rectangle (x, y, w, h, corner radius), < 0 inside
  function sdRound(px, py, x, y, w, h, rad) {
    var cx = x + w / 2, cy = y + h / 2, qx = Math.abs(px - cx) - w / 2 + rad, qy = Math.abs(py - cy) - h / 2 + rad;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
  }

  /* A button pointed at: a richer pigment (a crimson) is charged into its
     wet wash right where the pointer touched it, and floods through the
     whole wash in a fifth of a second, wet-in-wet. Its front wanders in
     soft lobes and pushes a darker tide of pigment ahead of it; it settles
     pooled darker along the wash's rim, and where the water went in it
     pushes the pigment aside into a paler bloom with a cauliflower edge
     and a dark ring (a back-run). Granular, mottled, never flat.
     The canvas is the button's own box (masked to its wash in CSS).
     draw(t, ox, oy): t seconds after it touched, at (ox, oy) in CSS px.
     o.water: no pigment, only clear water. It runs from where it touched
     into a loose pool of its own shape round o.inner (the words' box,
     [x, y, w, h] in the canvas), spilling about o.spill ([x, y] px) past
     it and furthest toward where it went in, its outline wandering in
     lobes and o.wob px of ripple: the paper darkens a shade, its grain
     rises, and the pool's edge dries to a faint darker tide line (none
     with o.tide false: inside a control's own ink ring, a tide line would
     read as a second ring). o.col is a neutral paper shadow. */
  function floodHover(w, h, o) {
    o = o || {};
    var r = rng(o.seed || 1), D = DPR, W = Math.max(1, Math.ceil(w * D)), H = Math.max(1, Math.ceil(h * D));
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d'), im = ctx.createImageData(W, H), px = im.data;
    var n1 = noiseField(W, H, 7 * D, r), n2 = noiseField(W, H, 2.4 * D, r), gr = noiseField(W, H, 1.1 * D, r), mo = noiseField(W, H, 22 * D, r);
    var col = o.col || [122, 24, 58], m = o.margin == null ? 5 : o.margin, rad = Math.min((h - 2 * m) / 2, o.radius || (h - 2 * m) * 0.42);
    var dur = o.dur || 0.2, BR = h * 0.62;
    // the rim, worked out once. o.blot: no shape to fill, just a round-ish
    // spot of pigment (o.blot px across its middle) where it went in
    var rim = new Float32Array(W * H), blot = o.blot || 0, water = !!o.water, wob = o.wob == null ? 4 : o.wob;
    if (!blot && !water) for (var y = 0; y < H; y++) for (var x = 0; x < W; x++)
      rim[y * W + x] = 1 - smooth(0, 6, -sdRound(x / D, y / D, m, m, w - 2 * m, h - 2 * m, rad));
    var base = o.alpha || 0.055, pool = null, poolAt = '';
    var inn = o.inner || [m, m, w - 2 * m, h - 2 * m], sp = o.spill || [8, 6];
    var ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28];
    // water: the pool's shape for water let in at (ox, oy), as how far inside
    // it each pixel is (px). An ellipse round the words, swollen in lobes and
    // toward where it went in, its edge rippled, kept clear of the canvas's edge
    function poolFor(ox, oy) {
      var key = Math.round(ox) + ',' + Math.round(oy);
      if (pool && poolAt === key) return pool;
      pool = rim; poolAt = key;
      var mx = inn[0] + inn[2] / 2, my = inn[1] + inn[3] / 2;
      var cl = function (v, k) { return Math.max(-k, Math.min(k, v)); };
      var cx = mx + cl((ox - mx) * 0.3, sp[0] * 0.35), cy = my + cl((oy - my) * 0.3, sp[1] * 0.35);
      var ax = inn[2] / 2 + sp[0], ay = inn[3] / 2 + sp[1], L = (sp[0] + sp[1]) / 2;
      var te = Math.atan2((oy - cy) / ay, (ox - cx) / ax);
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
        var j0 = y * W + x, X = x / D, Y = y / D, dx = (X - cx) / ax, dy = (Y - cy) / ay;
        var q = Math.hypot(dx, dy) || 1e-4, th = Math.atan2(dy, dx), lean = Math.max(0, Math.cos(th - te));
        // px inside the ellipse (which runs o.spill past the words), then
        // lobes and the run toward where it went in, in px of the spill
        // (it runs out further than it pulls in, so the words stay under it)
        var lb = 0.45 * Math.sin(2 * th + ph[0]) + 0.3 * Math.sin(3 * th + ph[1]) + 0.15 * Math.sin(5 * th + ph[2]);
        var lobes = L * ((lb > 0 ? lb * 1.3 : lb * 0.3) + 1.6 * lean * lean);
        var e = (1 - q) / (Math.hypot(dx / ax, dy / ay) / q) + lobes + (mo[j0] - 0.5) * wob * 1.4 + (n1[j0] - 0.5) * wob * 0.7;
        rim[j0] = Math.min(e, Math.min(X, Y, w - X, h - Y) - 3);
      }
      return pool;
    }
    function draw(t, ox, oy) {
      if (blot) { ox = Math.min(Math.max(ox, blot + 4), w - blot - 4); oy = Math.min(Math.max(oy, blot + 4), h - blot - 4); }
      if (water) { ox = Math.min(Math.max(ox, inn[0]), inn[0] + inn[2]); oy = Math.min(Math.max(oy, inn[1]), inn[1] + inn[3]); poolFor(ox, oy); }
      var far = blot || Math.max(Math.hypot(ox, oy), Math.hypot(w - ox, oy), Math.hypot(ox, h - oy), Math.hypot(w - ox, h - oy)) + 18;
      var u = Math.min(1, Math.max(0, t / dur)), R = far * (1 - Math.pow(1 - u, 2.2));
      var amp = (blot ? 6 : 16) * Math.min(1, R / 40);
      for (var py = 0; py < H; py++) {
        var yy = py / D;
        for (var qx = 0; qx < W; qx++) {
          var j = py * W + qx, o4 = j * 4, xx = qx / D;
          var s = R + (n1[j] - 0.5) * amp + (n2[j] - 0.5) * 5 - Math.hypot(xx - ox, yy - oy);
          if (water) {
            var e = pool[j], f = Math.min(s, e);
            if (f < -1.2) { px[o4 + 3] = 0; continue; }
            var front = (1 - smooth(0, 6, s)) * (1 - u), edge = o.tide === false ? 0 : (1 - smooth(0, 2.2, e)) * smooth(0.4, 1, u);
            var aw = smooth(-0.7, 0.7, f) * (base * (1 + (mo[j] - 0.5) * 0.8) + base * 2.2 * Math.max(front, edge)) * (0.5 + 0.6 * n2[j] + 0.5 * gr[j]);
            px[o4] = col[0]; px[o4 + 1] = col[1]; px[o4 + 2] = col[2]; px[o4 + 3] = Math.min(255, aw * 255);
            continue;
          }
          if (s < -1.2) { px[o4 + 3] = 0; continue; }
          var inside = smooth(-1.2, 1.2, s), tide = 1 - smooth(0, 7, s) * (1 - 0.25 * u);
          var a = inside * (0.46 + 0.3 * tide + 0.24 * rim[j] + (mo[j] - 0.5) * 0.32) * (0.72 + 0.56 * gr[j]);
          var dk = 1 - 0.22 * Math.max(tide * (1 - u * 0.6), rim[j]);
          // the back-run: paler inside, a dark ring where it stopped
          var br = BR * smooth(0.25, 1, u) + (n1[j] - 0.5) * 12 + (n2[j] - 0.5) * 3 - Math.hypot(xx - ox, yy - oy);
          var inB = smooth(-1, 1, br), ringB = inB * (1 - smooth(0, 3.5, br));
          if (blot) {
            // a spot: richest in the middle, thinning a little to its edge,
            // which dries a touch darker; no paler back-run
            var dist = Math.hypot(xx - ox, yy - oy);
            a *= 0.68 * (1 - 0.4 * smooth(0, far, dist));
            dk = Math.min(dk, 1 - 0.16 * (1 - smooth(0, 3, s)));
          } else {
            a = a * (1 - 0.62 * inB) + ringB * 0.32;
            dk = Math.min(dk, 1 - 0.25 * ringB);
          }
          px[o4] = col[0] * dk; px[o4 + 1] = col[1] * dk; px[o4 + 2] = col[2] * dk; px[o4 + 3] = Math.min(255, a * 255);
        }
      }
      ctx.putImageData(im, 0, 0);
    }
    return { canvas: c, draw: draw, dur: dur };
  }

  /* Where a sheet of the page meets a window onto the painting, the
     painting ends the way a watercolor wash ends on paper: a soft, uneven
     edge that wanders in long swells and shorter ripples, hard in places
     and feathered in others. The sheet meets the painting by that edge
     alone: no dark line, grain or shadow along it. The canvas is the
     page's colour on the sheet's side, clear on the painting's.
     o.edges: 't' (the painting above, the sheet below) or 'b' (the sheet
     above, the painting below); o.inset: the edge's mean line, px in from
     the sheet's side of the strip; o.col: the page. */
  function washEdge(w, h, o) {
    o = o || {};
    var r = rng(o.seed || 1), D = DPR, W = Math.max(1, Math.ceil(w * D)), H = Math.max(1, Math.ceil(h * D));
    var top = (o.edges || 'b') === 't', inset = o.inset == null ? 11 : o.inset;
    var col = o.col || [252, 252, 251];
    // the edge's line, per column (px, + pushes the sheet out toward the painting)
    var ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28], amp = [4.4 + r() * 1.8, 2 + r() * 1, 0.45];
    var wl = [170 + r() * 110, 40 + r() * 24, 11 + r() * 5], sw = 320 + r() * 200;
    var E = new Float32Array(W);
    for (var x = 0; x < W; x++) {
      var xc = x / D, v = 0;
      for (var k = 0; k < 3; k++) v += Math.sin(xc / wl[k] * 6.28 + ph[k]) * amp[k];
      E[x] = v * (0.75 + 0.45 * Math.sin(xc / sw * 6.28 + ph[3]));   // the unevenness swells and settles along the edge
    }
    var n = noiseField(W, H, 3.2 * D, r), m = noiseField(W, H, 26 * D, r);
    var k2 = document.createElement('canvas'); k2.width = W; k2.height = H;
    var ctx = k2.getContext('2d'), im = ctx.createImageData(W, H), px = im.data;
    function sm(a, b, t) { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }
    for (var py = 0; py < H; py++) {
      var yc = py / D;
      for (var qx = 0; qx < W; qx++) {
        var j = py * W + qx;
        var eY = top ? h - inset - E[qx] : inset + E[qx];
        var dd = top ? yc - eY : eY - yc;                         // + into the sheet
        // crisp (but never sharp) along most of it, and in long stretches
        // feathered out softly, as where the paper was still damp
        var fz = sm(0.42, 0.72, m[j]);
        var crisp = sm(-1.5, 1.5, dd + (n[j] - 0.5) * 1.3);
        var soft = sm(-7, 3, dd + (n[j] - 0.5) * 3);
        var aP = crisp + (soft - crisp) * fz;
        if (aP <= 0.001) continue;
        var o4 = j * 4;
        px[o4] = col[0]; px[o4 + 1] = col[1]; px[o4 + 2] = col[2]; px[o4 + 3] = aP * 255;
      }
    }
    ctx.putImageData(im, 0, 0);
    return k2;
  }

  window.Paint = { PIG: PIG, rng: rng, makeWash: makeWash, paint: paint, pencilLine: pencilLine, paperTile: paperTile, washRect: washRect, pageWash: pageWash, brushStroke: brushStroke, pillWash: pillWash, bloomWash: bloomWash, floodHover: floodHover, washEdge: washEdge, DPR: DPR };

  /* ---------- go ---------- */
  // The paper's tooth is only used inside the painting, for granulation. The
  // page itself is a clean, smooth sheet.
  window.Paint.paper = paperTile(512);
})();

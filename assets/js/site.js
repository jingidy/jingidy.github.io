/* Page behaviour that isn't the painting. */
(function () {
  'use strict';
  /* The navigation stays with you. At the top of the page it sits as it is;
     once you scroll, it docks to the top of the screen, still on its pill
     of frosted glass, and the section you're in is marked with the page's
     mint highlight. */
  var top = document.querySelector('.top'), nav = top && top.querySelector('.top__nav');
  if (top && nav) {
    var stuck = false, lift = '';
    var dock = function () {
      var on = window.scrollY > 24;
      if (on !== stuck) { stuck = on; top.classList.toggle('is-stuck', on); }
      // how far the header slides up when docked, so only the row of links shows
      // (written only when it changes, so scrolling doesn't restyle the header)
      var l = Math.max(0, nav.offsetTop - 8) + 'px';
      if (l !== lift) { lift = l; top.style.setProperty('--lift', l); }
    };
    dock();
    addEventListener('scroll', dock, { passive: true });
    addEventListener('resize', dock);
    var links = Array.prototype.slice.call(nav.querySelectorAll('a[href^="#"]:not(.btn)'));
    var secs = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    var allSecs = document.querySelectorAll('main .sec'), was;
    var here = function () {
      var y = innerHeight * 0.35, cur = null;
      allSecs.forEach(function (sec) { if (sec.getBoundingClientRect().top <= y) cur = sec; });
      if (cur === was) return; was = cur;
      links.forEach(function (a, i) {
        var on = secs[i] === cur;
        a.classList.toggle('is-here', on);
        if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
    };
    here();
    addEventListener('scroll', here, { passive: true });

    /* Phones: the menu button opens the links under the bar. A link, Esc or a
       tap anywhere else closes it (Esc puts focus back on the button). */
    var menu = top.querySelector('.top__menu');
    if (menu) {
      var setOpen = function (open, refocus) {
        top.classList.toggle('is-open', open);
        menu.setAttribute('aria-expanded', open ? 'true' : 'false');
        menu.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
        if (!open && refocus) menu.focus();
      };
      menu.addEventListener('click', function () { setOpen(!top.classList.contains('is-open')); });
      nav.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && top.classList.contains('is-open')) setOpen(false, true); });
      document.addEventListener('click', function (e) { if (top.classList.contains('is-open') && !top.contains(e.target)) setOpen(false); });
      matchMedia('(min-width: 600px)').addEventListener('change', function (m) { if (m.matches) setOpen(false); });
    }
  }

  /* A project's images: a gallery. Opened from the screenshot (table.js
     calls Viewer.open when the camera has come in on a project and its
     print, or the label under it, is clicked; on phones and tablets, its
     window onto the painting; without the 3D table, the print), or from
     "See N images".
     A clean white sheet slides up over everything (laid out below, where
     the sheet is built). Steps with the arrows, the map, the arrow keys
     (Home and End too) or a swipe on the picture; closes with Close or Esc.
     Focus moves in, stays in, and goes back to where it came from; the page
     behind is inert while it's open. */
  var still0 = matchMedia('(prefers-reduced-motion: reduce)');
  var P0 = window.Paint;
  var shots = {};
  Array.prototype.forEach.call(document.querySelectorAll('.piece'), function (piece) {
    var ol = piece.querySelector('[data-shots]'); if (!ol) return;
    var key = piece.id.replace(/^work-/, ''), nm = piece.querySelector('.piece__name');
    var btn = piece.querySelector('[data-shots-open]');
    // Generated from content/gallery.json (tools/render-gallery.py). The list holds
    // sections, as on the old site: an li.shots__sec with its heading (data-sec),
    // the result it shows (data-sec-impact), the text all its images share (its
    // <p>s, shown once, at the section) and its images in a nested <ol>. An image
    // is one li (data-src) or a pair shown together (a span per image, each with
    // its own label); data-title is its own title, data-head the result it shows
    // (led with when it's open), and its text only what's said of it alone. With
    // data-video, it's a recording, and data-src its first frame.
    var items = [];
    function item(li, sec) {
      var parts = li.hasAttribute('data-src') ? [li] : Array.prototype.slice.call(li.querySelectorAll('[data-src]'));
      return {
        imgs: parts.map(function (p) {
          return { src: p.getAttribute('data-src'), w: +p.getAttribute('data-w'), h: +p.getAttribute('data-h'),
                   video: p.getAttribute('data-video') || '',
                   label: p === li ? '' : p.getAttribute('data-label') || '', note: p.getAttribute('data-note') || '' };
        }),
        title: li.getAttribute('data-title') || '', head: li.getAttribute('data-head') || '',
        sec: sec, cap: li.textContent.trim()
      };
    }
    Array.prototype.forEach.call(ol.children, function (li) {
      if (!li.classList.contains('shots__sec')) { items.push(item(li, null)); return; }
      var sec = {
        heading: li.getAttribute('data-sec') || '', impact: li.getAttribute('data-sec-impact') || '',
        text: Array.prototype.filter.call(li.children, function (c) { return c.tagName === 'P'; }).map(function (p) { return p.textContent.trim(); })
      };
      var inner = li.querySelector('ol');
      if (inner) Array.prototype.forEach.call(inner.children, function (x) { items.push(item(x, sec)); });
    });
    shots[key] = {
      key: key, name: nm ? nm.firstChild.textContent.trim() : key, btn: btn, items: items,
      count: items.reduce(function (n, it) { return n + it.imgs.length; }, 0)
    };
    if (btn) { btn.hidden = false; btn.addEventListener('click', function () { Viewer.open(key, btn); }); }
  });

  /* The ink line: a loose pen line, drawn as an SVG path. Seeded, so each
     thing keeps its own wobble; it starts anywhere and runs on a little
     past where it began, as a technical pen does. p: 2 is an ellipse,
     higher is squarer. */
  function rnd(seed) { return P0 && P0.rng ? P0.rng(seed) : Math.random; }
  function inkPath(w, h, p, seed, m) {
    var r = rnd(seed), n = 96, st = r() * 6.283, run = 1.05 + r() * 0.05, ph = r() * 6.283;
    var cx = w / 2, cy = h / 2, ax = w / 2 - (m == null ? 1.5 : m), ay = h / 2 - (m == null ? 1.5 : m), d = '';
    for (var i = 0; i <= Math.round(n * run); i++) {
      var u = i / n, a = st + u * 6.283, c = Math.cos(a), s = Math.sin(a);
      var ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / p), ey = Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
      var wob = Math.sin(u * 12.57 + ph) * 0.8 + Math.sin(u * 31.4 + ph * 2) * 0.3 - 0.7 + u * 1.3;
      d += (i ? 'L' : 'M') + (cx + ex * (ax + wob)).toFixed(1) + ' ' + (cy + ey * (ay + wob)).toFixed(1);
    }
    return d;
  }
  function inkSvg(w, h, p, seed, cls) {
    return '<svg class="' + (cls || 'ink') + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + inkPath(w, h, p, seed) + '"/></svg>';
  }
  // the icons, drawn freehand with the same pen
  var ICON = {
    prev: '<path d="M14.6 5.3c-2.2 2.1-4.4 4.3-6.3 6.8 1.9 2.4 4.2 4.6 6.5 6.7"/>',
    next: '<path d="M9.4 5.3c2.2 2.1 4.4 4.3 6.3 6.8-1.9 2.4-4.2 4.6-6.5 6.7"/>',
    close: '<path d="M6.4 6.2c3.9 3.7 7.6 7.6 11.3 11.7M17.5 6c-3.8 3.9-7.6 7.8-11.2 11.8"/>',
    play: '<path d="M8.3 5.6c-.2 4.3-.1 8.6.2 12.9 3.6-2 7.1-4.2 10.4-6.6-3.4-2.3-7-4.4-10.6-6.3z"/>',
    pause: '<path d="M9 5.8c-.2 4.1-.1 8.3.1 12.4M15.1 5.7c.1 4.2.1 8.4-.1 12.6"/>',
    zoom: '<path d="M10.6 4.6c3.4-.2 6 2.4 6 5.8 0 3.3-2.6 6-5.9 6-3.4.1-6.1-2.6-6.1-5.9 0-3.3 2.6-5.8 6-5.9z"/><path d="M15 15.1c1.5 1.4 2.9 2.9 4.3 4.4M10.6 7.9c0 1.7 0 3.3.1 5M8.1 10.5c1.7-.1 3.3-.1 5 0"/>',
    open: '<path d="M4.2 9.4c0-1.8-.1-3.5.1-5.2 1.7-.1 3.4-.1 5.1 0M14.6 4.1c1.8 0 3.5-.1 5.2.1.1 1.7.1 3.4 0 5.1M19.8 14.6c0 1.8.1 3.5-.1 5.2-1.7.1-3.4.1-5.1 0M9.4 19.9c-1.8 0-3.5.1-5.2-.1-.1-1.7-.1-3.4 0-5.1"/><path d="M8.6 15.4c2.3-2.3 4.5-4.5 6.8-6.8M11.2 8.4c1.4 0 2.8-.1 4.2.1.1 1.4.1 2.8 0 4.2"/>'
  };
  function icon(k) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>'; }

  /* The viewer: one sheet, one zoom. On wide screens the picture fills most
     of it, as large as fits, with its name, "N of M" and the arrows on one
     line under it and the section's description under that (about three
     lines, with More). Beside it runs the project's map: the project's name
     and Close, then every section in order, its result (rose serif) over its
     topic (sans), and under them all of its images as small prints, sized
     once when the sheet opens so the whole map fits. Choosing an image never
     scrolls or rearranges the map; the one showing has a thin pink ink edge
     and its section's heading a shade darker. On phones: the picture, its
     name and the arrows, then the map (each section's prints in a row that
     scrolls sideways), then the description. */
  var vw = document.createElement('div');
  vw.className = 'viewer'; vw.hidden = true;
  vw.setAttribute('role', 'dialog'); vw.setAttribute('aria-modal', 'true'); vw.setAttribute('aria-labelledby', 'viewer-t');
  vw.innerHTML =
    '<div class="viewer__main"><div class="viewer__open">' +
      '<div class="viewer__stage"><div class="viewer__print"></div></div>' +
      '<div class="viewer__bar">' +
        '<p class="viewer__cap" aria-hidden="true"></p>' +
        '<div class="viewer__step">' +
          '<p class="viewer__n" aria-hidden="true"><b></b> <span></span></p>' +
          '<button type="button" class="vround viewer__prev" aria-label="Previous image">' + inkSvg(50, 50, 2, 82) + icon('prev') + '</button>' +
          '<button type="button" class="vround viewer__next" aria-label="Next image">' + inkSvg(50, 50, 2, 83) + icon('next') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="viewer__about">' +
        '<div class="viewer__desc" id="viewer-desc"></div>' +
        '<button type="button" class="link viewer__more" aria-expanded="false" aria-controls="viewer-desc">More</button>' +
      '</div>' +
    '</div></div>' +
    '<div class="viewer__map">' +
      '<div class="viewer__head">' +
        '<h2 class="viewer__t" id="viewer-t"><span></span><span class="vh"> images</span></h2>' +
        '<button type="button" class="vclose">' + icon('close') + '<span>Close</span></button>' +
      '</div>' +
      '<ol class="viewer__secs" aria-label="All images, by section"></ol>' +
    '</div>' +
    '<p class="vh" aria-live="polite"></p>';
  document.body.appendChild(vw);
  var vPrint = vw.querySelector('.viewer__print'),
      vName = vw.querySelector('.viewer__t span'), vN = vw.querySelector('.viewer__n b'), vOf = vw.querySelector('.viewer__n span'),
      vPrev = vw.querySelector('.viewer__prev'), vNext = vw.querySelector('.viewer__next'), vClose = vw.querySelector('.vclose'),
      vStage = vw.querySelector('.viewer__stage'), vMain = vw.querySelector('.viewer__main'), vMap = vw.querySelector('.viewer__map'),
      vSecs = vw.querySelector('.viewer__secs'), vLive = vw.querySelector('[aria-live]'), vCap = vw.querySelector('.viewer__cap'),
      vDesc = vw.querySelector('.viewer__desc'), vMore = vw.querySelector('.viewer__more'),
      vBar = vw.querySelector('.viewer__bar'), vAbout = vw.querySelector('.viewer__about'), vOpen = vw.querySelector('.viewer__open'),
      vHead = vw.querySelector('.viewer__head'), vStep = vw.querySelector('.viewer__step');
  var descTall = 0;   // the project's longest description, as it reads on a wide screen
  var cur = null, at = 0, back = null, hideT = 0, rows = [], secEls = [], descFor = null;
  var behind = [document.querySelector('.skip'), document.querySelector('.top'), document.querySelector('main')].filter(Boolean);
  var narrow = matchMedia('(max-width: 899px)'), phone = matchMedia('(max-width: 599px)');
  var esc = function (t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;'); };

  // the viewer's own washes for its controls on glass, painted once (a plain flat colour until then)
  var MINT = [150, 220, 184];   // the mint highlight
  function wash(el, prop, canvas) {
    if (!canvas || !canvas.toBlob) return;
    canvas.toBlob(function (b) {
      if (!b) return;
      if (el['_' + prop]) URL.revokeObjectURL(el['_' + prop]);
      el['_' + prop] = URL.createObjectURL(b);
      el.style.setProperty(prop, 'url("' + el['_' + prop] + '")');
    });
  }
  var painted = false;
  function paintOnce() {
    if (painted || !P0 || !P0.pillWash) return; painted = true;
    try {
      wash(vw, '--v-gold', P0.pillWash(60, 60, MINT, { seed: 711, margin: 4, radius: 26, layers: 18, alpha: 0.12 }));
      wash(vw, '--v-link', P0.brushStroke(160, 18, MINT, { seed: 715, th: 15, alpha: 0.6, layers: 3, bow: 1 }));
    } catch (e) {}
  }

  /* The picture, as large as the stage allows (never more than a little past
     its own size), in its ink line. A pair stands side by side at one height,
     each with its label over it. A page-long screenshot is fitted to the
     width instead and the stage scrolls down it. */
  function labHeight() {
    var h = 0;
    Array.prototype.forEach.call(vPrint.children, function (f) { var c = f.querySelector('figcaption'); if (c) h = Math.max(h, c.offsetHeight + 16); });
    return h;
  }
  function fit(again) {
    if (!cur) return;
    var it = cur.items[at], cs = getComputedStyle(vStage), n = it.imgs.length, gap = parseFloat(getComputedStyle(vPrint).columnGap) || 0;
    var sw = vStage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - gap * (n - 1);
    var pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    /* The stage keeps one height for the whole project, so the name, "N of M"
       and the arrows under it never move as you step, and every picture is
       as large as fits in it. On a wide screen it's the room the line under
       it and the project's longest description leave (never under 55% of the
       window: past that, the column scrolls as one); on tablets, the stage's
       own height in the stylesheet. */
    var sh;
    if (!narrow.matches) {
      var ms = getComputedStyle(vMain);
      var room = vMain.clientHeight - parseFloat(ms.paddingTop) - parseFloat(ms.paddingBottom) - vBar.offsetHeight
        - parseFloat(getComputedStyle(vAbout).paddingTop) - descTall;
      var h = Math.floor(Math.max(room, innerHeight * 0.55));
      vStage.style.height = h + 'px';
      sh = h - pad;
    } else if (phone.matches) { vStage.style.height = ''; sh = innerHeight * 0.7; }   // phones: the picture's own height, the column's width
    else { vStage.style.height = ''; sh = vStage.clientHeight - pad; }
    var figs = vPrint.children, labH = labHeight();
    var ar = it.imgs.reduce(function (s, m) { return s + m.w / m.h; }, 0);
    var tall = ar < 0.42;
    vStage.classList.toggle('is-scroll', tall);
    var H = Math.min(sh - labH, sw / ar), W = Math.min(sw / n, 620);
    // a wide screen: every picture the stage's full height, its foot on its
    // name; one too wide for the column at that height fits the width instead,
    // in the middle of the stage. Elsewhere, never much past its own size
    var byH = !narrow.matches && !tall;
    vStage.classList.toggle('is-wide', byH && sw / ar < sh - labH);
    if (!byH) it.imgs.forEach(function (m) { var d = dens(m.src); H = Math.min(H, m.h / d * 1.25); W = Math.min(W, m.w / d * 1.25); });
    var cols = [];
    it.imgs.forEach(function (m, k) {
      var f = figs[k]; if (!f) return;
      var w = Math.max(40, Math.floor(tall ? W : H * m.w / m.h)), h = Math.max(30, Math.floor(tall ? W * m.h / m.w : H));
      var img = f.querySelector('.viewer__img'), fr = f.querySelector('.viewer__frame');
      img.style.width = w + 'px'; img.style.height = h + 'px';
      // (shown smaller than its own size: it can be opened at 100%)
      var zb = f.querySelector('.vzoomin'), big = !!zb && (img.naturalWidth || m.w) / dens(m.src) > w * 1.12;
      if (zb) zb.hidden = !big;
      f.querySelector('.viewer__pic').classList.toggle('can-zoom', big);
      cols.push(w + 'px');
      var fw = w + 14, fh = h + 14;
      fr.setAttribute('viewBox', '0 0 ' + fw + ' ' + fh);
      fr.firstChild.setAttribute('d', inkPath(fw, fh, 60, 730 + at * 3 + k, 2));
    });
    vPrint.style.gridTemplateColumns = cols.join(' ');
    if (!again && !tall && Math.abs(labHeight() - labH) > 2) fit(true);
  }
  // An image's name. None when it's its section's only image, or its name is
  // its section's heading: the section already names it.
  function solo(it) {
    return !!(it.sec && (it.sec.count === 1 || it.title === it.sec.heading));
  }
  function capHtml(it) {
    var name = solo(it) ? '' : (it.title || '');
    var head = it.head && !(it.sec && it.sec.impact === it.head) ? it.head : '';
    var bits = [];
    if (name) bits.push('<span class="vcap__t">' + esc(name) + '</span>');
    if (head) bits.push('<span class="vcap__head">' + esc(head) + '</span>');
    if (it.title && it.cap) bits.push('<span class="vcap__p">' + esc(it.cap) + '</span>');
    else if (!it.title && it.cap) bits.push('<span class="vcap__t">' + esc(it.cap) + '</span>');
    return bits.join('<span class="vcap__dot" aria-hidden="true">·</span>');
  }
  function capText(it) {
    return [it.sec && it.sec.impact, it.sec && it.sec.heading, it.head !== (it.sec && it.sec.impact) && it.head,
      solo(it) ? '' : it.title, it.imgs.some(function (m) { return m.video; }) ? 'Video' : '', it.cap].filter(Boolean).join('. ');
  }
  /* A recording plays as it did on the old site, muted, looping and inline,
     from its first frame; with reduced motion it waits on that frame. A round
     of glass over its corner pauses and plays it. */
  function videoEl(m, f) {
    var v = document.createElement('video');
    v.className = 'viewer__img'; v.muted = true; v.loop = true; v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('loop', ''); v.setAttribute('preload', 'auto');
    v.poster = m.src; v.src = m.video;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'vround vplay';
    b.innerHTML = inkSvg(44, 44, 2, 84) + '<span class="vplay__i"></span>';
    var mark = function () {
      var on = !v.paused;
      b.querySelector('.vplay__i').innerHTML = icon(on ? 'pause' : 'play');
      b.setAttribute('aria-label', on ? 'Pause the video' : 'Play the video');
    };
    v.addEventListener('play', mark); v.addEventListener('pause', mark);
    b.addEventListener('click', function () { if (v.paused) v.play().catch(function () {}); else v.pause(); });
    mark();
    if (!still0.matches) { v.autoplay = true; v.play().catch(function () {}); }
    f.querySelector('.viewer__pic').appendChild(b);
    return v;
  }
  var onStill = function () {
    Array.prototype.forEach.call(vPrint.querySelectorAll('video'), function (v) {
      if (still0.matches) v.pause(); else v.play().catch(function () {});
    });
  };
  if (still0.addEventListener) still0.addEventListener('change', onStill); else if (still0.addListener) still0.addListener(onStill);

  // the section's description: about three lines, with More to read it all
  function setMore(open) {
    vMore.setAttribute('aria-expanded', open ? 'true' : 'false');
    vMore.textContent = open ? 'Less' : 'More';
    if (open && !narrow.matches) vStage.style.flex = '0 0 ' + vStage.offsetHeight + 'px';
    else vStage.style.flex = '';
    vDesc.classList.toggle('is-open', open);
    vMain.classList.toggle('is-more', open);
    if (!open) { vMain.scrollTop = 0; vDesc.style.minHeight = ''; }
    checkMore();
  }
  // a description that fits needs no More (its place is kept, so nothing under it moves)
  function checkMore() {
    var off = !vDesc.classList.contains('is-open') && !(vDesc.scrollHeight > vDesc.clientHeight + 2);
    vMore.classList.toggle('is-off', off); vDesc.classList.toggle('is-whole', off);
    vMore.tabIndex = off ? -1 : 0;
  }
  function showDesc(sec, reset) {
    if (sec === descFor) return;
    descFor = sec;
    // phones: read open, it stays open for the next section, and never gets
    // shorter, so the sheet above it can't be pulled up under your finger
    var keep = !reset && narrow.matches && vDesc.classList.contains('is-open');
    if (keep) vDesc.style.minHeight = Math.ceil(vDesc.getBoundingClientRect().height) + 'px';
    vDesc.innerHTML = (sec && sec.text.length ? sec.text : []).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
    vAbout.scrollTop = 0;
    if (keep) checkMore(); else setMore(false);
  }
  vMore.addEventListener('click', function () { setMore(vMore.getAttribute('aria-expanded') !== 'true'); });

  /* An image shown smaller than its own size can be opened at 100%: a round
     of glass with a magnifier over its corner, or a click on the image. The
     full-size view covers the sheet; drag (or scroll) to look around, and a
     click anywhere, Close or Esc goes back to the sheet. */
  var zm = document.createElement('div');
  zm.className = 'vzoom'; zm.hidden = true;
  zm.setAttribute('role', 'dialog'); zm.setAttribute('aria-modal', 'true'); zm.setAttribute('aria-label', 'Image at full size');
  zm.innerHTML = '<div class="vzoom__pan"><img class="vzoom__img" alt="" draggable="false"></div>' +
    '<button type="button" class="vclose vzoom__x">' + icon('close') + '<span>Close</span></button>';
  vw.appendChild(zm);
  var zPan = zm.querySelector('.vzoom__pan'), zImg = zm.querySelector('.vzoom__img'), zX = zm.querySelector('.vzoom__x');
  var zBack = null, zDrag = null, zMoved = false;
  zPan.tabIndex = -1;   // (a click or drag on it keeps focus inside, so Esc and the arrows still work)
  // an image's pixel density, from its name (scale-02@2x.jpg: two pixels to a
  // point, so it's 100% at half its pixel size); 1 when the name doesn't say
  function dens(src) { var d = /@(\d)x\.\w+$/.exec(src || ''); return d ? +d[1] : 1; }
  function zoomBtn(m, img, f) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'vround vzoomin'; b.hidden = true;
    b.setAttribute('aria-label', 'See this image at full size');
    b.innerHTML = icon('zoom');
    b.addEventListener('click', function () { openZoom(m, img, null); });
    img.addEventListener('click', function (e) { if (!b.hidden) openZoom(m, img, e); });
    f.querySelector('.viewer__pic').appendChild(b);
  }
  function openZoom(m, img, e) {
    var r = img.getBoundingClientRect();
    // the point clicked stays under the pointer; from the button, the middle
    var fx = e ? (e.clientX - r.left) / r.width : 0.5, fy = e ? (e.clientY - r.top) / r.height : 0.5;
    var d = dens(m.src), nw = (img.naturalWidth || m.w) / d, nh = (img.naturalHeight || m.h) / d;
    zImg.src = img.currentSrc || img.src; zImg.alt = capText(cur.items[at]);
    zImg.style.width = nw + 'px'; zImg.style.height = nh + 'px';
    zBack = document.activeElement;
    zm.hidden = false;
    var cx = e ? e.clientX : innerWidth / 2, cy = e ? e.clientY : innerHeight / 2;
    zPan.scrollLeft = zImg.offsetLeft + fx * nw - cx;
    zPan.scrollTop = zImg.offsetTop + fy * nh - cy;
    zPan.classList.toggle('is-fit', zPan.scrollWidth <= zPan.clientWidth + 1 && zPan.scrollHeight <= zPan.clientHeight + 1);
    zX.focus({ preventScroll: true });
  }
  function closeZoom(quiet) {
    if (zm.hidden) return;
    zm.hidden = true; zImg.removeAttribute('src');
    if (!quiet) {
      var to = zBack && vw.contains(zBack) && zBack.offsetParent ? zBack : vPrint.querySelector('.vzoomin:not([hidden])') || vClose;
      to.focus({ preventScroll: true });
    }
  }
  // drag to look around (a finger scrolls it natively); a click that didn't drag closes it
  zPan.addEventListener('pointerdown', function (e) {
    zMoved = false;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    zDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: zPan.scrollLeft, t: zPan.scrollTop };
    try { zPan.setPointerCapture(e.pointerId); } catch (err) {}
  });
  zPan.addEventListener('pointermove', function (e) {
    if (!zDrag || e.pointerId !== zDrag.id) return;
    var dx = e.clientX - zDrag.x, dy = e.clientY - zDrag.y;
    if (!zMoved && Math.abs(dx) + Math.abs(dy) > 4) { zMoved = true; zPan.classList.add('is-drag'); }
    if (zMoved) { zPan.scrollLeft = zDrag.l - dx; zPan.scrollTop = zDrag.t - dy; }
  });
  function endDrag() { zDrag = null; zPan.classList.remove('is-drag'); }
  zPan.addEventListener('pointerup', endDrag);
  zPan.addEventListener('pointercancel', endDrag);
  zm.addEventListener('click', function () { if (zMoved) { zMoved = false; return; } closeZoom(); });
  zm.addEventListener('keydown', function (e) {
    e.stopPropagation();
    var k = e.key, d = 80;
    if (k === 'Escape') { e.preventDefault(); closeZoom(); }
    else if (k === 'Tab') { e.preventDefault(); zX.focus(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); zPan.scrollLeft -= d; }
    else if (k === 'ArrowRight') { e.preventDefault(); zPan.scrollLeft += d; }
    else if (k === 'ArrowUp') { e.preventDefault(); zPan.scrollTop -= d; }
    else if (k === 'ArrowDown') { e.preventDefault(); zPan.scrollTop += d; }
  });

  /* Phones: "N of M" and the arrows go up into the bar with the name and
     Close, which stays at the top as the sheet scrolls. The picture showing,
     its name and the description open right under its own section's prints,
     in one column that scrolls. Stepping into another section moves them
     there; the section stays where it was on the screen, then glides up to
     just under the bar. */
  function place(how) {
    if (phone.matches) { if (vStep.parentNode !== vHead) vHead.insertBefore(vStep, vClose); }
    else if (vStep.parentNode !== vBar) vBar.appendChild(vStep);
    var home = vMain;
    if (phone.matches && cur && secEls.length) {
      var sec = cur.items[at].sec;
      home = secEls.filter(function (el) { return el._sec === sec; })[0] || secEls[0];
    }
    if (vOpen.parentNode === home) return;
    var y0 = home.getBoundingClientRect().top;
    home.appendChild(vOpen);
    if (home === vMain || !how || (how === 'auto' && home === secEls[0])) return;
    vw.scrollTop += home.getBoundingClientRect().top - y0;
    vw.scrollTo({ top: vw.scrollTop + home.getBoundingClientRect().top - vHead.offsetHeight,
      behavior: how === 'smooth' && !still0.matches ? 'smooth' : 'auto' });
  }
  function show(i, dir) {
    var list = cur.items, n = list.length;
    at = (i + n) % n;
    var it = list[at];
    place(dir ? 'smooth' : 'auto');
    if (dir && !still0.matches) { vPrint.style.setProperty('--dir', dir); vPrint.classList.add('is-in'); }
    vPrint.classList.toggle('is-pair', it.imgs.length > 1);
    vPrint.textContent = '';
    var left = it.imgs.length;
    it.imgs.forEach(function (m) {
      var f = document.createElement('figure');
      f.className = 'viewer__fig';
      f.innerHTML = (m.label ? '<figcaption class="viewer__lab"><b></b>' + (m.note ? '<span></span>' : '') + '</figcaption>' : '') +
        '<div class="viewer__pic"><img class="viewer__img" alt=""><svg class="ink viewer__frame" aria-hidden="true"><path/></svg></div>';
      if (m.label) { f.querySelector('b').textContent = m.label; if (m.note) f.querySelector('figcaption span').textContent = m.note; }
      var img = f.querySelector('img');
      var done = function () { if (--left <= 0) requestAnimationFrame(function () { vPrint.classList.remove('is-in'); }); };
      if (m.video) {
        var v = videoEl(m, f);
        v.width = m.w; v.height = m.h; v.setAttribute('aria-label', it.title || 'Video');
        img.replaceWith(v);
        vPrint.appendChild(f);
        done();
        return;
      }
      img.width = m.w; img.height = m.h;
      zoomBtn(m, img, f);
      img.onload = function () { fit(); done(); };
      img.src = m.src;
      vPrint.appendChild(f);
      if (img.complete) { img.onload(); img.onload = null; }
    });
    vStage.scrollTop = 0;
    vN.textContent = at + 1; vOf.textContent = 'of ' + n;
    vCap.innerHTML = capHtml(it);
    vLive.textContent = 'Image ' + (at + 1) + ' of ' + n + '. ' + capText(it);
    vPrev.disabled = vNext.disabled = n < 2;
    var focusIn = vSecs.contains(document.activeElement);
    rows.forEach(function (b, k) {
      var on = k === at;
      b.classList.toggle('is-on', on);
      if (on && b._water) b._water.dry();
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.tabIndex = on ? 0 : -1;
    });
    secEls.forEach(function (el) { el.classList.toggle('is-cur', el._sec === it.sec); });
    showDesc(it.sec);
    fit();
    // never scrolls the map: focus follows without moving anything
    if (focusIn && rows[at]) rows[at].focus({ preventScroll: true });
    [list[(at + 1) % n], list[(at - 1 + n) % n]].forEach(function (x) { x.imgs.forEach(function (m) { var im = new Image(); im.src = m.src; }); });
  }
  // an image's small copy for the map (assets/img/view/thumb/, about twice its largest size there)
  function thumbOf(src) { return src.replace('assets/img/view/', 'assets/img/view/thumb/').replace(/@\dx(?=\.\w+$)/, ''); }
  function build(s) {
    vMain.appendChild(vOpen);
    vSecs.textContent = ''; rows = []; secEls = []; descFor = undefined;
    var sec, row = null;
    s.items.forEach(function (it, k) {
      if (!row || it.sec !== sec) {
        sec = it.sec;
        var li = document.createElement('li');
        li.className = 'vsec' + (sec && sec.impact ? ' has-impact' : '');
        li._sec = sec;
        li.innerHTML = (sec ? '<p class="vsec__h">' + (sec.impact ? '<span class="vsec__impact">' + esc(sec.impact) + '</span>' : '') +
          '<span class="vsec__topic">' + esc(sec.heading) + '</span></p>' : '') + '<ul class="vsec__row" role="list"></ul>';
        vSecs.appendChild(li); secEls.push(li);
        row = li.querySelector('ul');
      }
      var cell = document.createElement('li'), b = document.createElement('button');
      b.type = 'button'; b.className = 'vthumb';
      b.setAttribute('aria-label', 'Image ' + (k + 1) + ' of ' + s.items.length + ': ' + capText(it));
      b.innerHTML = '<span class="vthumb__img">' +
        it.imgs.map(function (m) { return '<img alt="" decoding="async" src="' + thumbOf(m.src) + '">'; }).join('') +
        (it.imgs.some(function (m) { return m.video; }) ? '<span class="vthumb__play" aria-hidden="true">' + icon('play') + '</span>' : '') +
        '</span>' + inkSvg(100, 76, 9, 760 + k, 'ink vthumb__ink');
      // (a small copy made for the map; the image itself if there isn't one)
      Array.prototype.forEach.call(b.querySelectorAll('.vthumb__img img'), function (im, j) {
        im.onerror = function () { im.onerror = null; im.src = it.imgs[j].src; };
      });
      b.addEventListener('click', function () { if (k !== at) show(k, k > at ? 1 : -1); });
      cell.appendChild(b); row.appendChild(cell); rows.push(b);
    });
  }
  /* Sized once, when the sheet opens (and when the window changes): the
     largest prints at which the whole map fits on a wide screen. On phones
     the rows scroll sideways, at one size. Every caption is measured too, so
     the line under the picture keeps one height as you step. */
  function layout() {
    if (!cur) return;
    var h;
    if (narrow.matches) h = 50;
    else {
      var max = Math.min(96, Math.round(innerHeight / 8)), min = 40;
      for (h = max; h > min; h -= 2) {
        vw.style.setProperty('--th', h + 'px');
        if (vMap.scrollHeight <= vMap.clientHeight + 1) break;
      }
    }
    vw.style.setProperty('--th', h + 'px');
    vMap.classList.toggle('is-scroll', !narrow.matches && vMap.scrollHeight > vMap.clientHeight + 1);
    vCap.style.minHeight = '';
    var tallest = 0, keep = vCap.innerHTML;
    cur.items.forEach(function (it) { vCap.innerHTML = capHtml(it); tallest = Math.max(tallest, Math.ceil(vCap.getBoundingClientRect().height)); });
    vCap.innerHTML = keep;
    vCap.style.minHeight = phone.matches ? '' : tallest + 'px';   // (phones: the arrows are up top, so nothing under it needs to stay put)
    descTall = 0;
    if (!narrow.matches) cur.items.forEach(function (it) {
      vDesc.innerHTML = (it.sec && it.sec.text.length ? it.sec.text : []).map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('');
      descTall = Math.max(descTall, Math.ceil(vDesc.getBoundingClientRect().height));
    });
    var d = descFor; descFor = undefined; showDesc(d, true);
  }
  var Viewer = window.Viewer = {
    has: function (key) { return !!shots[key]; },
    isOpen: function () { return !!cur; },
    open: function (key, from, index) {
      var s = shots[key]; if (!s) return false;
      paintOnce();
      cur = s; Cue.hide();
      back = from || (document.activeElement && document.activeElement !== document.body ? document.activeElement : s.btn);
      vName.textContent = s.name;
      clearTimeout(hideT);
      behind.forEach(function (el) { el.inert = true; });
      document.documentElement.classList.add('is-viewing');
      vw.hidden = false;
      vw.scrollTop = 0; vMain.scrollTop = 0; vMap.scrollTop = 0;
      // how many images each section holds: a section's only image needs no name of its own
      s.items.forEach(function (it) { if (it.sec) it.sec.count = 0; });
      s.items.forEach(function (it) { if (it.sec) it.sec.count++; });
      descFor = undefined; setMore(false);
      build(s);
      at = Math.max(0, Math.min(s.items.length - 1, index | 0));
      show(at, 0);
      layout();
      fit();
      void vw.offsetWidth; vw.classList.add('is-open');
      vClose.focus({ preventScroll: true });
      return true;
    },
    close: function () {
      if (!cur) return;
      closeZoom(true);
      cur = null;
      Array.prototype.forEach.call(vPrint.querySelectorAll('video'), function (v) { v.pause(); });
      behind.forEach(function (el) { el.inert = false; });
      document.documentElement.classList.remove('is-viewing');
      vw.classList.remove('is-open');
      hideT = setTimeout(function () { vw.hidden = true; vMain.appendChild(vOpen); vPrint.textContent = ''; vSecs.textContent = ''; rows = []; secEls = []; }, still0.matches ? 0 : 300);
      if (back && back.focus) back.focus({ preventScroll: true });
      window.dispatchEvent(new Event('viewer:close'));
      Cue.again();
    },
    // table.js: where the screenshot is on the screen while the camera is in on it
    cue: function (s) { Cue.place(s); },
    cueHot: function (on) { Cue.hot(on); }
  };
  vPrev.addEventListener('click', function () { show(at - 1, -1); });
  vNext.addEventListener('click', function () { show(at + 1, 1); });
  vClose.addEventListener('click', Viewer.close);
  var rzT = 0;
  addEventListener('resize', function () { if (!cur) return; place(); fit(); clearTimeout(rzT); rzT = setTimeout(function () { layout(); fit(); }, 120); });
  vw.addEventListener('keydown', function (e) {
    var inMap = vSecs.contains(e.target);
    if (e.key === 'Escape') { e.preventDefault(); Viewer.close(); }
    else if (e.key === 'ArrowRight' || (e.key === 'ArrowDown' && inMap)) { e.preventDefault(); show(at + 1, 1); }
    else if (e.key === 'ArrowLeft' || (e.key === 'ArrowUp' && inMap)) { e.preventDefault(); show(at - 1, -1); }
    else if (e.key === 'Home') { e.preventDefault(); if (at) show(0, -1); }
    else if (e.key === 'End') { e.preventDefault(); if (at !== cur.items.length - 1) show(cur.items.length - 1, 1); }
    else if (e.key === 'Tab') {
      // focus stays inside: Close, a video's play button, the two arrows, More, the image showing in the map
      var zs = Array.prototype.slice.call(vPrint.querySelectorAll('.vplay, .vzoomin:not([hidden])'));
      var f = (narrow.matches ? [vClose].concat(zs, [vPrev, vNext, vMore, rows[at]])
                              : [vClose, rows[at]].concat(zs, [vPrev, vNext, vMore]))
        .filter(function (b) { return b && !b.disabled && !b.classList.contains('is-off') && b.offsetParent; });
      var i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
  // the page behind never scrolls while it's open; only a part of the sheet that can scroll does
  function scrolls(t, dx) {
    for (var el = t; el && el !== document.documentElement; el = el.parentNode) {
      if (el.nodeType !== 1) continue;
      var cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
      if (dx && /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
      if (el === vw) break;
    }
    return false;
  }
  vw.addEventListener('wheel', function (e) { if (!scrolls(e.target, Math.abs(e.deltaX) > Math.abs(e.deltaY))) e.preventDefault(); }, { passive: false });
  // a swipe on the picture steps through
  var sx = 0, sy = 0, sId = null;
  vStage.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse') return; sId = e.pointerId; sx = e.clientX; sy = e.clientY; });
  vStage.addEventListener('pointercancel', function () { sId = null; });
  vStage.addEventListener('pointerup', function (e) {
    if (e.pointerId !== sId) return; sId = null;
    var dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.3) show(at + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  });

  /* The affordance. A screenshot that opens says so the way a print to be
     enlarged is marked up: four ink crop marks drawn round its corners as
     the camera comes in on it, and under it a short label, "See N
     images", with the same marks in its icon. Pointed at, the marks open
     out a little and the mint highlight brushes in under the label. In the
     painting it follows the screenshot (table.js says where); on phones and
     tablets it marks the project's window onto the painting; without the
     3D table, the print. */
  function marksHtml() {
    var s = '<span class="vmarks" aria-hidden="true">';
    ['tl', 'tr', 'br', 'bl'].forEach(function (c, k) {
      s += '<svg class="vmark vmark--' + c + '" viewBox="0 0 30 30"><path d="M2.5 ' + (27 - k * 0.6) + 'C2.3 19 2.4 10.8 2.9 2.8 10.6 2.4 18.9 2.3 ' + (27.4 - k * 0.5) + ' 2.6"/></svg>';
    });
    return s + '</span>';
  }
  function labelHtml(s) { return icon('open') + '<span>See ' + s.count + ' images</span>'; }
  var Cue = (function () {
    var box = document.createElement('div');
    box.className = 'vcue'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = marksHtml() + '<button type="button" class="vcue__label" tabindex="-1"></button>';
    document.body.appendChild(box);
    var lab = box.querySelector('.vcue__label'), key = null, last = null;
    lab.addEventListener('click', function () { if (key && shots[key]) Viewer.open(key, shots[key].btn); });
    function hide() { box.classList.remove('is-on', 'is-hot'); }
    function place(s) {
      last = s;
      if (!s || cur || !shots[s.key]) { hide(); key = null; return; }
      if (key !== s.key) { key = s.key; lab.innerHTML = labelHtml(shots[key]); }
      var w = s.x1 - s.x0, h = s.y1 - s.y0;
      if (h < 150 || w < 200) { hide(); return; }
      box.style.transform = 'translate(' + Math.round(s.x0) + 'px,' + Math.round(s.y0) + 'px)';
      box.style.width = Math.round(w) + 'px'; box.style.height = Math.round(h) + 'px';
      // the label just under the print if there's room, else just inside its lower edge
      box.classList.toggle('is-inside', s.y1 + 58 > innerHeight);
      box.classList.add('is-on');
    }
    return {
      place: place, hide: hide,
      hot: function (on) { box.classList.toggle('is-hot', !!on && box.classList.contains('is-on')); },
      again: function () { setTimeout(function () { place(last); }, 320); }
    };
  })();
  // the label's stroke of mint, painted once the page is quiet
  if (P0 && P0.brushStroke) (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(function () {
    try { wash(document.documentElement, '--v-cue', P0.brushStroke(200, 18, MINT, { seed: 716, th: 15, alpha: 0.6, layers: 3, bow: 1 })); } catch (e) {}
  });
  Object.keys(shots).forEach(function (key) {
    var piece = document.getElementById('work-' + key);
    ['.slot', '.print'].forEach(function (sel) {
      var host = piece.querySelector(sel); if (!host) return;
      var c = document.createElement('span');
      c.className = 'vcue vcue--in is-on'; c.setAttribute('aria-hidden', 'true');
      c.innerHTML = marksHtml() + '<span class="vcue__label">' + labelHtml(shots[key]) + '</span>';
      host.appendChild(c);
    });
  });
  // on phones and tablets, a project's window onto the painting opens it; without the 3D table, its print does
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('.piece .slot, .piece .print img, .piece .print .vcue');
    if (!t) return;
    var piece = t.closest('.piece'), key = piece.id.replace(/^work-/, '');
    if (shots[key]) Viewer.open(key, shots[key].btn);
  });

  /* The intake form is sent through Web3Forms, which emails Jing each inquiry
     (Reply-To is the visitor's email). It asks for the three things Jing needs to
     reply (a name, an email and a few sentences), says plainly what's missing
     under the field itself, and otherwise sends it without leaving the page. */
  var form = document.querySelector('[data-intake]');
  if (form) {
    // a project's call to action picks its answer in the form (data-need) and brings a
    // starter line into "A few details", unless the box already has something in it
    // (the link itself scrolls to the form)
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[data-note]');
      if (!a) return;
      var box = form.elements.about, need = a.dataset.need && form.querySelector('input[name="need"][value="' + a.dataset.need + '"]');
      if (need) { need.checked = true; form.dispatchEvent(new Event('change')); }
      if (a.dataset.note && box && !box.value.trim()) {
        box.value = a.dataset.note;
        // the box grows to show all of it, blanks included (and its painted edge is redrawn to match)
        box.style.height = '';
        if (box.scrollHeight > box.clientHeight) box.style.height = (box.scrollHeight + box.offsetHeight - box.clientHeight) + 'px';
        form.dispatchEvent(new Event('change'));
      }
    });
    var CHECKS = {
      name: function (v) { return v ? '' : 'Add your name, so I know who to reply to.'; },
      email: function (v, el) { return !v ? 'Add an email I can reply to.' : (el.validity && el.validity.typeMismatch ? 'That email looks incomplete.' : ''); },
      about: function (v) { return v ? '' : 'Tell me in a few sentences what you’re looking for.'; }
    };
    var mark = function (el, msg) {
      var f = el.closest('.field'), err = f && f.querySelector('.field__err');
      if (!f) return;
      f.classList.toggle('is-bad', !!msg);
      if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
      if (err) err.textContent = msg;
    };
    Object.keys(CHECKS).forEach(function (k) {
      var el = form.elements[k];
      if (el) el.addEventListener('input', function () { if (el.closest('.field').classList.contains('is-bad')) mark(el, CHECKS[k](el.value.trim(), el)); });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var note = form.querySelector('[data-intake-note]'), first = null;
      Object.keys(CHECKS).forEach(function (k) {
        var el = form.elements[k]; if (!el) return;
        var msg = CHECKS[k](el.value.trim(), el);
        mark(el, msg);
        if (msg && !first) first = el;
      });
      if (!note.dataset.idle) note.dataset.idle = note.textContent;  // the note as written in the page
      if (first) { first.focus(); note.textContent = note.dataset.idle; return; }
      var btn = form.querySelector('[type="submit"]');
      if (btn.disabled) return;
      btn.disabled = true;
      note.textContent = 'Sending…';
      // the email's subject, from work-with-me.toml's pattern, with who wrote and what
      // they picked filled in (Web3Forms reads the "subject" field)
      var subj = form.elements.subject, picked = form.querySelector('input[name="need"]:checked');
      var what = picked && picked.closest('label') ? picked.closest('label').textContent.trim() : '';
      if (subj && subj.dataset.subject) subj.value = subj.dataset.subject
        .replace(/\{name\}/g, form.elements.name.value.trim()).replace(/\{need\}/g, what);
      fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form)
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !j.success) throw new Error(r.status);
      }); }).then(function () {
        form.reset();
        form.dispatchEvent(new Event('change'));  // repaint the chosen answer
        note.textContent = 'Thanks, it’s sent. I’ll reply by email soon.';
      }).catch(function () {
        note.textContent = 'Sorry, that didn’t send. Please try again in a moment.';
      }).then(function () { btn.disabled = false; });
    });
  }

  /* The page's own watercolor, in the colours of the sunny painting. Buttons
     and chosen options are washes of vermilion (the chosen answer in Work
     with me lies on a pale one), the form sits on a pale wash of mint,
     rules are fine strokes of
     diluted umber, and each section opens on a broad stroke of amber light. Each is
     painted once to its element's size (and again only if that size changes).
     A few key words carry the page's one highlight, a stroke of the same mint.
     Without JavaScript or canvas the page keeps plain, flat versions. */
  var P = window.Paint;
  if (!P || !P.pageWash || !window.URL || !HTMLCanvasElement.prototype.toBlob) return;
  var root = document.documentElement;

  var VERMILION = [156, 48, 78];   // the rose accent (a missing field's line)
  var PINK = [246, 186, 200];       // the buttons: a light pink wash, with deep rose type on it
  var PINK_DEEP = [232, 146, 170];  // the flood a button takes when pointed at, the pressed bloom and a chosen answer's dab
  var SUN = [150, 220, 184];        // the one highlight, mint, from the inspiration's sky (#96dcb8)
  var AMBER = [118, 204, 162];      // the section strokes, a deeper mint (#76cca2)
  var INK = [78, 90, 140];           // a warm umber

  // set a painted canvas as a CSS image on el, then (once it's there) add cls
  // a painted canvas, encoded once however many elements show it (rules,
  // strokes and edges are shared round the page); each element still gets
  // its own URL for it
  function blobOf(canvas, cb) {
    if (canvas._blob) { cb(canvas._blob); return; }
    if (canvas._wait) { canvas._wait.push(cb); return; }
    canvas._wait = [cb];
    canvas.toBlob(function (b) {
      var w = canvas._wait; canvas._wait = null;
      if (!b) return;
      canvas._blob = b;
      w.forEach(function (f) { f(b); });
    });
  }
  function setImage(el, prop, canvas, cls) {
    blobOf(canvas, function (b) {
      var old = el['_' + prop], url = URL.createObjectURL(b), img = new Image();
      // swapped in only once it's decoded, so the old one never gives way to a blank frame
      var put = function () {
        el['_' + prop] = url;
        el.style.setProperty(prop, 'url("' + url + '")');
        if (cls) el.classList.add(cls);
        if (old) setTimeout(function () { URL.revokeObjectURL(old); }, 2000);   // once the new one has been drawn
      };
      img.src = url;
      if (img.decode) img.decode().then(put, put); else put();
    });
  }
  function seedOf(i, k) { return 101 + i * 37 + k; }

  var jobs = [];
  // paint each matching element's background to its size
  function washes(sel, make) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (el, i) {
      jobs.push(function () {
        var w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
        if (w < 4 || h < 4) return;
        // the wash is stretched to the box, so a small change in height (the
        // form's chosen answer opening a longer or shorter line) keeps it
        if (el._washW === w && el._washH && Math.abs(h - el._washH) < el._washH * 0.25) return;
        el._washW = w; el._washH = h;
        setImage(el, '--wash', make(w, h, i), 'is-washed');
      });
    });
  }
  // every call to action: a dense, roundish wash of vermilion with a loose ink line round it,
  // and the deeper wash it takes when pressed (the button's ::before, 9px and 13px past its box)
  washes('.btn', function (w, h, i) {
    return P.pillWash(w, h, PINK, { seed: seedOf(i, 1), margin: 5, layers: 22, alpha: 0.11, ink: [30, 34, 54], inkA: 0.8, inkW: 1.15 });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.btn'), function (el, i) {
    jobs.push(function () {
      var w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (w < 4 || h < 4 || el._bloomKey === w + 'x' + h) return;
      el._bloomKey = w + 'x' + h;
      setImage(el, '--bloom', P.bloomWash(w + 26, h + 18, PINK_DEEP, { seed: seedOf(i, 6), pad: 13 }), null);
    });
  });
  /* Pointed at, a button's wash is charged with a richer pigment, a
     crimson, right where the pointer touched it, and it floods through the
     whole wash in a fifth of a second, wet-in-wet, settling darker at the
     rim with a pale back-run where it went in (Paint.floodHover, masked to
     the button's own wash). Let go, and it dries back. A tap floods it from
     the finger; keyboard focus floods it from its left. With reduced motion
     it simply appears, settled. */
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  // host: the element the wash is painted behind (el itself, or a part of it);
  // o.padX, o.padY: how far past host's box it may spread
  function wetter(el, host, cls, col, seed, margin, o) {
    var padX = o.padX || 0, padY = o.padY || 0;
    var box = document.createElement('span'); box.className = cls;
    if (!o.water) box.setAttribute('aria-hidden', 'true');   // (the water's box is only a canvas: kept clear of the rules for a link's arrow)
    host.appendChild(box);
    var fx = null, raf = 0, t0 = 0, ox = 0, oy = 0;
    // laid out for the button's size (and again only if that changes)
    function make() {
      var w = Math.round(host.offsetWidth) + 2 * padX, h = Math.round(host.offsetHeight) + 2 * padY, inner = null;
      if (o.water) {
        // the water pools round the words (or a control's icon box, o.drop):
        // its canvas is that box with room all round for the pool to spill
        var hb = host.getBoundingClientRect(), tb = hb;
        if (!o.drop) {   // (the words that show: not a hidden note for screen readers)
          var rg = document.createRange(), l = 1e9, t = 1e9, rr = -1e9, bt = -1e9;
          Array.prototype.forEach.call(host.childNodes, function (n) {
            if (n === box || (n.matches && n.matches('.vh'))) return;
            rg.selectNode(n);
            Array.prototype.forEach.call(rg.getClientRects(), function (q) {
              if (q.width < 1 || q.height < 1) return;
              l = Math.min(l, q.left); t = Math.min(t, q.top); rr = Math.max(rr, q.right); bt = Math.max(bt, q.bottom);
            });
          });
          if (rr > l) tb = { left: l, top: t, width: rr - l, height: bt - t };
        }
        var iw = Math.round(tb.width) - 2 * (o.inset || 0), ih = Math.round(tb.height) - 2 * (o.inset || 0);
        w = iw + 2 * padX; h = ih + 2 * padY; inner = [padX, padY, iw, ih];
        box.style.left = Math.round(tb.left - hb.left + (o.inset || 0) - padX) + 'px';
        box.style.top = Math.round(tb.top - hb.top + (o.inset || 0) - padY) + 'px';
        box.style.width = w + 'px'; box.style.height = h + 'px';
      }
      if (w < 4 || h < 4) return null;
      if (fx && fx.key === w + 'x' + h) return fx;
      fx = P.floodHover(w, h, { col: col, seed: seed, margin: margin, radius: h * 0.42, water: o.water, inner: inner, spill: o.spill, wob: o.wob, tide: o.tide, dur: o.dur });
      fx.key = w + 'x' + h;
      box.textContent = ''; box.appendChild(fx.canvas);
      return fx;
    }
    function play(now) {
      var t = (now - t0) / 1000;
      fx.draw(t, ox, oy);
      if (t < fx.dur + 0.05 && host.classList.contains('is-wet')) raf = requestAnimationFrame(play);
    }
    function wet(x, y) {
      // (the print showing already has its pink ink edge: no water over it)
      if (el.disabled || el.classList.contains('is-on') || !make() || host.classList.contains('is-wet')) return;
      ox = x; oy = y;   // (in the wash's own box)
      host.classList.add('is-wet');
      cancelAnimationFrame(raf); clearTimeout(el._dry);
      if (still.matches) { fx.draw(9, ox, oy); return; }
      t0 = performance.now(); fx.draw(0, ox, oy);
      raf = requestAnimationFrame(play);
    }
    function dry() { cancelAnimationFrame(raf); host.classList.remove('is-wet'); }
    function at(e) { if (!make()) return; var b = box.getBoundingClientRect(); wet(e.clientX - b.left, e.clientY - b.top); }
    function key() { if (make()) wet(padX + Math.min(24, (box.offsetWidth - 2 * padX) * 0.15), box.offsetHeight / 2); }
    el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') at(e); });
    el.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') dry(); });
    el.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') at(e); });
    el.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') el._dry = setTimeout(dry, 260); });
    el.addEventListener('pointercancel', function (e) { if (e.pointerType !== 'mouse') dry(); });
    el.addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) key(); });
    el.addEventListener('focusout', dry);
    return { make: make, wet: wet, dry: dry, at: at, key: key };
  }
  function splash(sel, cls, col, margin, k) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (el, i) {
      jobs.push(wetter(el, el, cls, col, seedOf(i, k), margin, {}).make);   // ready before it's first pointed at
    });
  }
  splash('.btn', 'btn__wet', PINK_DEEP, 5, 11);

  /* Everything else you can point at on the paper is wetted with clear
     water, no pigment: a text link (going somewhere) and the nav's links,
     and the small controls (the quotes' arrows, the viewer's arrows and
     thumbnails). It lands where the pointer came in and runs into a loose
     pool of its own shape round the words (or the icon), spilling past
     them, furthest the way it came in: the paper darkens a shade, its grain
     rises, and the pool's edge dries to a faint tide line. Let go, and it
     dries back. Taps and keyboard focus wet it the same way as a button's
     flood. (What sits on frosted glass keeps the mint stroke instead.)
     Each is set up the first time it's pointed at or focused, so the
     viewer's controls, made later, are wetted too. */
  var WATER = [24, 26, 34];   // the page's ink (--ink), laid on so thin it only darkens the paper
  var WET = [
    // sel: what's pointed at; host: where the water lies (default: itself);
    // spill: how far past the words (or icon) it runs [x, y], px
    { sel: '.top__nav > a:not(.btn)', spill: [8, 5] },
    { sel: '.aside .link', spill: [5, 4], wob: 2.5 },   // in running text: close to the words
    { sel: '.link', spill: [11, 8] },
    { sel: '.essay', host: '.essay__go', spill: [10, 7] },
    // (the index on phones and tablets only; on wide screens the labels are
    // glass pills over the painting, which keep their mint stroke: decided
    // by the screen, not the label's current look, which is the plain index
    // until the painting is ready)
    { sel: '.on-table a', host: function (a) { return matchMedia('(min-width: 900px)').matches ? null : a; }, spill: [10, 7], wob: 3 },
    { sel: '.vclose:not(.vzoom__x)', spill: [8, 6] },
    { sel: '.recs__nav button', spill: [4, 4], inset: 6, drop: true, wob: 2 },
    // (the viewer's arrows have their own ink ring: the drop stays inside it,
    // with no tide line, so pointing at one never draws a second ring)
    { sel: '.vround:not(.vplay):not(.vzoomin)', spill: [4, 4], inset: 6, drop: true, wob: 2, tide: false },
    // (a print in a row that scrolls sideways, on a phone: a smaller pool, round
    // its picture, whose canvas stays inside the row, so the row never gets
    // room to scroll up and down or past its ends; pad: its room, [x, y] px)
    { sel: '.vthumb', spill: [5, 5], drop: true, wob: 3,
      inRow: { spill: [3, 1.5], inset: 5, wob: 1.5, pad: [10, 7] } }
  ];
  var nWet = 0;
  // room round the words for the pool, its lobes and its run: never cut off by its canvas
  function pad(w, k) { return w.pad ? w.pad[k] : Math.ceil(w.spill[k] + (w.spill[0] + w.spill[1]) * 1.6 + 6); }
  function watered(el, w) {
    if (el._water !== undefined) return el._water;
    var row = w.inRow && el.parentNode && el.parentNode.parentNode;
    if (row && getComputedStyle(row).overflowX === 'auto') w = Object.assign({}, w, w.inRow);
    var host = !w.host ? el : typeof w.host === 'function' ? w.host(el) : el.querySelector(w.host);
    el._water = host ? wetter(el, host, 'water', WATER, seedOf(nWet++, 17), 0,
      { water: true, padX: pad(w, 0), padY: pad(w, 1), spill: w.spill, inset: w.inset, drop: w.drop, wob: w.wob, tide: w.tide, dur: 0.32 }) : null;
    return el._water;
  }
  // the innermost thing the event is on that takes water, set up if it's new
  function wetTarget(t) {
    var best = null, bw = null;
    if (!t || !t.closest) return null;
    WET.forEach(function (w) {
      var el = t.closest(w.sel);
      if (el && (!best || (best !== el && best.contains(el)))) { best = el; bw = w; }
    });
    if (!best || best._water !== undefined) return null;
    return watered(best, bw);
  }
  // (only the first time: after that its own listeners take over)
  document.addEventListener('pointerover', function (e) { var c = e.pointerType === 'mouse' && wetTarget(e.target); if (c) c.at(e); });
  document.addEventListener('pointerdown', function (e) { var c = e.pointerType !== 'mouse' && wetTarget(e.target); if (c) c.at(e); }, true);
  document.addEventListener('focusin', function (e) { var c = wetTarget(e.target); if (c && e.target.matches(':focus-visible')) c.key(); });
  if (form) form.addEventListener('change', function () { run(); });

  /* The first screen's quotes: one at a time, each for a few seconds, then
     the next fades in over it. Underneath, which one of how many, with
     buttons to step back and on (a step starts its time afresh). It holds
     while pointed at or focused, and with reduced motion they simply stack,
     all three showing. */
  (function () {
    var list = document.querySelector('.hero__recs'), recs = list ? list.children : [];
    if (recs.length < 2 || still.matches) return;
    var HOLD = 6500, n = recs.length, on = 0, ran = 0, held = false;
    var arrow = function (d) { return '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
    var nav = document.createElement('div'); nav.className = 'recs__nav';
    nav.innerHTML = '<button type="button" aria-label="Previous quote">' + arrow('M8.5 3 4.5 7l4 4') + '</button>' +
      '<span></span>' +
      '<button type="button" aria-label="Next quote">' + arrow('M5.5 3l4 4-4 4') + '</button>';
    var count = nav.querySelector('span');
    list.parentNode.insertBefore(nav, list.nextSibling);
    list.classList.add('is-turning');
    function show(k) {
      on = (k + n) % n; ran = 0;
      for (var i = 0; i < n; i++) recs[i].classList.toggle('is-on', i === on);
      count.textContent = (on + 1) + ' / ' + n;
    }
    show(0);
    nav.firstChild.addEventListener('click', function () { show(on - 1); });
    nav.lastChild.addEventListener('click', function () { show(on + 1); });
    setInterval(function () {
      if (held || document.hidden) return;
      ran += 100;
      if (ran >= HOLD) show(on + 1);
    }, 100);
    [list, nav].forEach(function (el) {
      el.addEventListener('pointerenter', function () { held = true; });
      el.addEventListener('pointerleave', function () { held = false; });
      el.addEventListener('focusin', function () { held = true; });
      el.addEventListener('focusout', function () { held = false; });
    });
  })();

  /* Phones and tablets: the words lie on sheets of the page sliding over
     the painting, and where one meets a window onto the painting, the
     painting ends as a watercolor wash does on paper: a soft, uneven edge,
     and nothing else, no dark line or shadow along it (see site.css). The
     edges are painted to the screen's width, a few of each so neighbouring
     sheets differ. */
  var narrow = matchMedia('(max-width: 899px)');
  var PAPER = [252, 252, 251];      // the page (--bg)
  var DK = 32;                      // the edge's strip, px (--dk)
  var sheetT = document.querySelectorAll('.hero__more, .piece, .sec__head, .intake');
  var sheetB = document.querySelectorAll('.on-table, .piece, .aside, .prose, #work-with-me .sec__head');
  var edgeW = 0;
  jobs.push(function () {
    if (!narrow.matches) return;
    var w = innerWidth;
    if (w === edgeW) return; edgeW = w;
    var tops = [0, 1, 2].map(function (k) { return P.washEdge(w, DK, { col: PAPER, edges: 't', seed: 500 + k }); });
    var bots = [0, 1, 2].map(function (k) { return P.washEdge(w, DK, { col: PAPER, edges: 'b', seed: 520 + k }); });
    Array.prototype.forEach.call(sheetT, function (el, k) { setImage(el, '--edge-t', tops[k % 3], null); });
    Array.prototype.forEach.call(sheetB, function (el, k) { setImage(el, '--edge-b', bots[(k + 1) % 3], null); });
  });
  if (narrow.addEventListener) narrow.addEventListener('change', later);
  // the one highlight behind key words: a quick, loose stroke of mint,
  // laid over the lower part of the words
  washes('.hl', function (w, h, i) {
    var bh = Math.max(8, Math.round(h * (h > 60 ? 0.42 : 0.56)));
    return P.brushStroke(w, bh, SUN, { seed: seedOf(i, 4), th: bh * 0.92, alpha: 0.46, layers: 3, bow: bh * 0.06 });
  });
  washes('.intake', function (w, h, i) {
    return P.pageWash(w, h, [210, 240, 224], { seed: seedOf(i, 3), margin: 4, amp: 3, base: 0.2, layers: 4, alpha: 0.045, rim: 0.8, rimA: 0.42, mottle: 4 });
  });

  // rules and section strokes: a few of each, shared round the page
  var RULES = [], STROKES = [];
  var ruleTargets = [
    ['.top__name span', 'rule-t'], ['.stats dt', 'rule-t'],
    ['.essays', 'rule-t'], ['.essay', 'rule-b']
  ];
  jobs.push(function () {
    if (RULES.length) return;
    for (var i = 0; i < 4; i++) RULES.push(P.brushStroke(1200, 4, INK, { seed: 300 + i, th: 1.15, alpha: 0.3, layers: 2, bow: 0.5 }));
    for (var j = 0; j < 5; j++) STROKES.push(P.brushStroke(460, 18, AMBER, { seed: 400 + j, th: 13, alpha: 0.42, layers: 3, bow: 1.4, dry: true }));
    var n = 0;
    ruleTargets.forEach(function (t) {
      Array.prototype.forEach.call(document.querySelectorAll(t[0]), function (el) {
        setImage(el, '--rule', RULES[n++ % RULES.length], t[1]);
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.sec'), function (el, k) { setImage(el, '--stroke', STROKES[k % STROKES.length], 'is-stroked'); });
    var vt = document.querySelector('.viewer__t'); if (vt) setImage(vt, '--stroke', STROKES[2], null);
    // the nav's mark under the section you're in, and the project labels'
    // hover on their glass pills: a quick stroke of mint, under the words
    var LINKS = [0, 1, 2, 3].map(function (k) { return P.brushStroke(220, 18, SUN, { seed: 312 + k, th: 15.5, alpha: 0.6, layers: 3, bow: 1 }); });
    Array.prototype.forEach.call(document.querySelectorAll('.top__nav > a:not(.btn), .on-table a b'), function (el, k) {
      setImage(el, '--linkwash', LINKS[k % LINKS.length], null);
    });
  });

  // the form's drawn parts change size without the window doing so (a field
  // being stretched): repaint them then too
  if (window.ResizeObserver && form) {
    var ro = new ResizeObserver(function () { later(); });
    Array.prototype.forEach.call(form.querySelectorAll('.field__box'), function (el) { ro.observe(el); });
  }
  function run() { jobs.forEach(function (j) { try { j(); } catch (e) {} }); root.classList.add('washed'); }
  var t = 0;
  function later() { clearTimeout(t); t = setTimeout(run, 180); }
  // painted just after the first paint, so it never holds up the page
  (window.requestIdleCallback || function (f) { setTimeout(f, 60); })(run);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  addEventListener('resize', later);
})();

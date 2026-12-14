/* Research Impact page: renders the charts and tables from the JSON files in assets/data.
   Everything is drawn with DOM APIs and textContent (data never goes through innerHTML). */
(function () {
  'use strict';
  var root = document.getElementById('impact');
  if (!root) return;

  var NS = 'http://www.w3.org/2000/svg';
  var CLASSES = [
    { id: 'independent', name: 'Independent', slot: 1 },
    { id: 'coauthor', name: 'Co-author', slot: 2 },
    { id: 'self', name: 'Self-citation', slot: 3 },
    { id: 'collaborator', name: 'Other collaborator', slot: 2 },
    { id: 'institutional', name: 'Same institution', slot: 2 },
    { id: 'unverified', name: 'Unverified', slot: 3 }
  ];
  var CLASS_NAME = {};
  CLASSES.forEach(function (c) { CLASS_NAME[c.id] = c.name; });
  var ROLE = { first: 'First author', co: 'Co-author' };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function link(href, text) {
    var a = el('a', null, text);
    a.href = href;
    if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }
  function fmtDate(iso, long) {
    var p = iso.split('-');
    var m = MONTHS[+p[1] - 1];
    return long ? m + ' ' + (+p[2]) + ', ' + p[0] : m + ' ' + (+p[2]);
  }
  function pct(n, d) { return d ? Math.round(100 * n / d) : 0; }
  function key(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40); }
  function css(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
  function getJSON(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.json(); }); }

  /* ---------- Shared tooltip: same content on hover and keyboard focus ---------- */
  var tip = $('viz-tip');
  function showTip(target, value, label, evt) {
    tip.textContent = '';
    tip.appendChild(el('strong', null, value));
    tip.appendChild(el('span', null, label));
    tip.hidden = false;
    var r = target.getBoundingClientRect();
    var x = evt && evt.clientX != null ? evt.clientX : r.left + r.width / 2;
    var y = evt && evt.clientY != null ? evt.clientY : r.top;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)) + 'px';
    tip.style.top = Math.max(8, y - h - 12) + 'px';
  }
  function hideTip() { tip.hidden = true; }
  function bindTip(node, value, label) {
    node.addEventListener('pointermove', function (e) { showTip(node, value, label, e); });
    node.addEventListener('pointerleave', hideTip);
    node.addEventListener('focus', function () { showTip(node, value, label); });
    node.addEventListener('blur', hideTip);
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideTip(); });

  function niceStep(range, ticks) {
    var raw = range / ticks, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  }

  /* ---------- Line chart: total citations over time ---------- */
  function lineChart(mount, pts) {
    mount.textContent = '';
    var W = Math.max(200, mount.clientWidth), H = 240, m = { t: 18, r: 40, b: 30, l: 36 };
    var t = pts.map(function (p) { return Date.parse(p.date); });
    var v = pts.map(function (p) { return p.citations; });
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    var step = niceStep(Math.max(hi - lo, 5), 4);
    var y0 = Math.max(0, Math.floor((lo - step / 2) / step) * step), y1 = Math.ceil((hi + step / 4) / step) * step;
    var t0 = t[0], t1 = t[t.length - 1] === t0 ? t0 + 864e5 : t[t.length - 1];
    var X = function (x) { return m.l + (x - t0) / (t1 - t0) * (W - m.l - m.r); };
    var Y = function (y) { return m.t + (1 - (y - y0) / (y1 - y0)) * (H - m.t - m.b); };
    var s = svg('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true', class: 'viz__svg' });
    for (var g = y0; g <= y1 + 1e-9; g += step) {
      s.appendChild(svg('line', { x1: m.l, x2: W - m.r, y1: Y(g), y2: Y(g), class: 'viz__grid' }));
      var tl = svg('text', { x: m.l - 8, y: Y(g) + 4, 'text-anchor': 'end', class: 'viz__tick' }); tl.textContent = g; s.appendChild(tl);
    }
    [0, pts.length - 1].forEach(function (i, j) {
      var xl = svg('text', { x: X(t[i]), y: H - 8, 'text-anchor': j ? 'end' : 'start', class: 'viz__tick' });
      xl.textContent = fmtDate(pts[i].date); s.appendChild(xl);
    });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(t[i]).toFixed(1) + ' ' + Y(v[i]).toFixed(1); }).join(' ');
    s.appendChild(svg('path', { d: d, class: 'viz__line' }));
    var cross = svg('line', { y1: m.t, y2: H - m.b, class: 'viz__cross', visibility: 'hidden' });
    s.appendChild(cross);
    pts.forEach(function (p, i) {
      s.appendChild(svg('circle', { cx: X(t[i]), cy: Y(v[i]), r: i === pts.length - 1 ? 5 : 4, class: 'viz__dot' }));
    });
    var end = svg('text', { x: X(t[t.length - 1]) + 9, y: Y(v[v.length - 1]) + 4, class: 'viz__val' });
    end.textContent = v[v.length - 1]; s.appendChild(end);
    mount.appendChild(s);
    // Crosshair: snaps to the nearest recorded date
    var hit = el('div', 'viz__hit');
    hit.tabIndex = 0;
    hit.setAttribute('role', 'img');
    hit.setAttribute('aria-label', 'Total citations rose from ' + v[0] + ' on ' + fmtDate(pts[0].date, true) + ' to ' + v[v.length - 1] + ' on ' + fmtDate(pts[pts.length - 1].date, true) + '. Use the left and right arrow keys to read each point.');
    hit.style.cssText = 'left:' + m.l + 'px;top:' + m.t + 'px;width:' + (W - m.l - m.r) + 'px;height:' + (H - m.t - m.b) + 'px';
    var cur = pts.length - 1;
    function show(i, evt) {
      cur = i;
      cross.setAttribute('x1', X(t[i])); cross.setAttribute('x2', X(t[i])); cross.setAttribute('visibility', 'visible');
      var r = mount.getBoundingClientRect();
      showTip(hit, v[i] + ' citations', fmtDate(pts[i].date, true), evt || { clientX: r.left + X(t[i]), clientY: r.top + Y(v[i]) });
    }
    hit.addEventListener('pointermove', function (e) {
      var r = mount.getBoundingClientRect(), x = e.clientX - r.left, best = 0;
      t.forEach(function (tt, i) { if (Math.abs(X(tt) - x) < Math.abs(X(t[best]) - x)) best = i; });
      show(best, e);
    });
    hit.addEventListener('pointerleave', function () { cross.setAttribute('visibility', 'hidden'); hideTip(); });
    hit.addEventListener('focus', function () { show(cur); });
    hit.addEventListener('blur', function () { cross.setAttribute('visibility', 'hidden'); hideTip(); });
    hit.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        show(Math.max(0, Math.min(pts.length - 1, cur + (e.key === 'ArrowRight' ? 1 : -1))));
      }
    });
    mount.appendChild(hit);
  }

  /* ---------- Column chart: citations by year ---------- */
  function colChart(mount, rows, partialYear) {
    mount.textContent = '';
    var W = Math.max(200, mount.clientWidth), H = 240, m = { t: 22, r: 12, b: 30, l: 36 };
    var hi = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    var step = niceStep(Math.max(hi, 5), 4), y1 = Math.ceil(hi / step) * step;
    var Y = function (y) { return m.t + (1 - y / y1) * (H - m.t - m.b); };
    var band = (W - m.l - m.r) / rows.length, bw = Math.min(24, band * 0.5);
    var s = svg('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true', class: 'viz__svg' });
    for (var g = 0; g <= y1 + 1e-9; g += step) {
      s.appendChild(svg('line', { x1: m.l, x2: W - m.r, y1: Y(g), y2: Y(g), class: 'viz__grid' }));
      var tl = svg('text', { x: m.l - 8, y: Y(g) + 4, 'text-anchor': 'end', class: 'viz__tick' }); tl.textContent = g; s.appendChild(tl);
    }
    rows.forEach(function (r, i) {
      var cx = m.l + band * (i + 0.5), x = cx - bw / 2, y = Y(r[1]), h = H - m.b - y, rad = Math.min(4, h);
      // 4px rounded data end, square at the baseline
      var p = 'M' + x + ' ' + (H - m.b) + 'V' + (y + rad) + 'Q' + x + ' ' + y + ' ' + (x + rad) + ' ' + y + 'H' + (x + bw - rad) +
        'Q' + (x + bw) + ' ' + y + ' ' + (x + bw) + ' ' + (y + rad) + 'V' + (H - m.b) + 'Z';
      s.appendChild(svg('path', { d: p, class: 'viz__bar' }));
      var val = svg('text', { x: cx, y: y - 7, 'text-anchor': 'middle', class: 'viz__val' }); val.textContent = r[1]; s.appendChild(val);
      var xl = svg('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'viz__tick' });
      xl.textContent = r[0] + (r[0] === partialYear ? ' (so far)' : ''); s.appendChild(xl);
    });
    mount.appendChild(s);
    rows.forEach(function (r, i) {
      var hit = el('div', 'viz__hit viz__hit--bar');
      hit.tabIndex = 0;
      hit.setAttribute('role', 'img');
      hit.setAttribute('aria-label', r[0] + ': ' + r[1] + ' citations' + (r[0] === partialYear ? ' so far' : ''));
      hit.style.cssText = 'left:' + (m.l + band * i) + 'px;top:' + m.t + 'px;width:' + band + 'px;height:' + (H - m.t - m.b) + 'px';
      bindTip(hit, r[1] + ' citations', r[0] + (r[0] === partialYear ? ', so far' : ''));
      mount.appendChild(hit);
    });
  }

  /* ---------- Tall segmented bar: citing papers by relationship ---------- */
  function segBar(mount, legend, counts, total) {
    mount.textContent = ''; legend.textContent = '';
    var parts = CLASSES.filter(function (c) { return counts[c.id]; });
    parts.forEach(function (c) {
      var n = counts[c.id], share = pct(n, total);
      var b = el('span', 'segbar__part segbar__part--' + c.slot);
      b.style.flexGrow = n;
      b.tabIndex = 0;
      b.setAttribute('aria-label', c.name + ': ' + n + ' of ' + total + ' papers (' + share + '%)');
      var lab = el('span', 'segbar__label', share + '%');
      b.appendChild(lab);
      bindTip(b, n + ' of ' + total + ' papers (' + share + '%)', c.name);
      mount.appendChild(b);
      var li = el('li');
      li.appendChild(el('span', 'legend__key legend__key--' + c.slot));
      li.appendChild(el('span', null, c.name + ' · ' + n + (n === 1 ? ' paper' : ' papers')));
      legend.appendChild(li);
    });
    mount.setAttribute('aria-label', 'Citing papers by relationship: ' + parts.map(function (c) { return c.name + ' ' + counts[c.id]; }).join(', '));
    // Print a share only where it fits inside its block
    requestAnimationFrame(function () {
      [].forEach.call(mount.children, function (b) {
        var lab = b.firstChild;
        lab.hidden = lab.scrollWidth + 16 > b.clientWidth;
      });
    });
  }

  /* ---------- Render everything ---------- */
  Promise.all([
    getJSON('assets/data/scholar.json'),
    getJSON('assets/data/citation-history.json'),
    getJSON('assets/data/impact-papers.json'),
    getJSON('assets/data/impact.json'),
    getJSON('assets/data/impact-highlights.json').catch(function () { return {}; })
  ]).then(function (res) {
    var sch = res[0], hist = res[1].points, reg = res[2], imp = res[3], hl = res[4];
    var papers = reg.papers, citing = imp.citing, cname = imp.countries;
    var byKey = {};
    papers.forEach(function (p) { byKey[p.key] = p; });

    // Scholar citations per paper, matched on title
    var schByTitle = {};
    (sch.papers || []).forEach(function (p) { schByTitle[key(p.title)] = p.citations; });
    papers.forEach(function (p) { p.scholar = schByTitle[key(p.title)]; });

    var counts = {};
    citing.forEach(function (c) { counts[c['class']] = (counts[c['class']] || 0) + 1; });
    var indep = counts.independent || 0;
    // Reach counts only independent citing papers, so my own team's papers never inflate it
    var ext = citing.filter(function (c) { return c['class'] === 'independent'; });
    var insts = {}, ctry = {};
    ext.forEach(function (c) {
      c.institutions.forEach(function (i) { insts[i] = 1; });
      c.countries.forEach(function (x) { ctry[x] = 1; });
    });
    var nInst = Object.keys(insts).length, nCountries = Object.keys(ctry).length;
    var published = papers.filter(function (p) { return p.status !== 'review'; }).length;

    /* Source line and tiles */
    $('impact-source').textContent = 'Google Scholar figures as of ' + fmtDate(sch.updated, true) + '; citing papers from OpenAlex and Semantic Scholar as of ' + fmtDate(imp.updated, true) + '. Updated automatically.';
    var T = { citations: sch.citations, h: sch.h_index, citing: citing.length, indep: pct(indep, citing.length) + '%',
      countries: nCountries, institutions: nInst, published: published, review: '+' + (papers.length - published) + ' under review' };
    [].forEach.call(document.querySelectorAll('[data-k]'), function (n) { if (T[n.dataset.k] != null) n.textContent = T[n.dataset.k]; });

    /* Growth */
    var first = hist[0], last = hist[hist.length - 1];
    var gain = last.citations - first.citations;
    $('growth-sub').textContent = 'Up ' + gain + ' citations (' + pct(gain, first.citations) + '%) since tracking began on ' + fmtDate(first.date, true) + '. A point is added each time the Google Scholar total changes.';
    var years = Object.keys(sch.by_year || {}).sort().map(function (y) { return [y, sch.by_year[y]]; });
    var thisYear = String(new Date().getFullYear());
    function drawCharts() {
      lineChart($('line-chart'), hist);
      if (years.length) colChart($('col-chart'), years, thisYear);
    }
    drawCharts();
    hist.forEach(function (p) {
      var tr = el('tr'); tr.appendChild(el('td', null, fmtDate(p.date, true))); tr.appendChild(el('td', null, p.citations)); $('line-table').appendChild(tr);
    });
    years.forEach(function (r) {
      var tr = el('tr'); tr.appendChild(el('td', null, r[0] + (r[0] === thisYear ? ' (so far)' : ''))); tr.appendChild(el('td', null, r[1])); $('col-table').appendChild(tr);
    });
    if (window.ResizeObserver) {
      var lastW = 0, pending;
      new ResizeObserver(function () {
        var w = $('line-chart').clientWidth;
        if (Math.abs(w - lastW) < 2) return;
        lastW = w; clearTimeout(pending); pending = setTimeout(drawCharts, 80);
      }).observe($('line-chart'));
    }

    /* Who cites */
    $('who-num').textContent = pct(indep, citing.length) + '%';
    $('who-text').textContent = indep + ' of the ' + citing.length + ' papers citing my work come from researchers with no shared authorship and no shared institution.';
    segBar($('segbar'), $('who-legend'), counts, citing.length);

    /* Reach */
    var byC = {};
    ext.forEach(function (c) {
      c.countries.forEach(function (cc) {
        var o = byC[cc] || (byC[cc] = { code: cc, n: 0, insts: {}, papers: [] });
        o.n++; o.papers.push(c);
        c.institutions.forEach(function (i) { o.insts[i] = 1; });
      });
    });
    var ranked = Object.keys(byC).map(function (k) { return byC[k]; }).sort(function (a, b) { return b.n - a.n || cname[a.code].localeCompare(cname[b.code]); });
    var located = ext.filter(function (c) { return c.countries.length; });
    var intl = located.filter(function (c) { return c.countries.some(function (cc) { return cc !== 'US'; }); }).length;
    var minis = [[nCountries, 'countries'], [nInst, 'institutions'], [pct(intl, located.length) + '%', 'of located papers have an author outside the U.S.']];
    minis.forEach(function (mm) { var li = el('li'); li.appendChild(el('b', null, mm[0])); li.appendChild(el('span', null, ' ' + mm[1])); $('reach-minis').appendChild(li); });
    $('reach-sub').textContent = 'Where the independent citing authors work, for the ' + located.length + ' of ' + ext.length + ' independent citing papers with affiliation data. A paper with authors in two countries counts once in each. Select a country to see the institutions and papers.';
    var maxN = ranked.length ? ranked[0].n : 1, SHOW = 10, list = $('ranked');
    ranked.forEach(function (o, i) {
      var li = el('li', 'ranked__row');
      if (i >= SHOW) li.hidden = true;
      var b = el('button', 'ranked__btn');
      b.type = 'button';
      b.setAttribute('aria-expanded', 'false');
      b.appendChild(el('span', 'ranked__name', cname[o.code]));
      var track = el('span', 'ranked__track');
      var bar = el('span', 'ranked__bar'); bar.style.width = (100 * o.n / maxN) + '%';
      track.appendChild(bar);
      track.appendChild(el('span', 'ranked__val', o.n));
      b.appendChild(track);
      b.appendChild(el('span', 'sr-only', o.n === 1 ? ' citing paper' : ' citing papers'));
      var panel = el('div', 'ranked__panel'); panel.hidden = true;
      panel.id = 'country-' + o.code; b.setAttribute('aria-controls', panel.id);
      panel.appendChild(el('p', 'ranked__insts', Object.keys(o.insts).sort().join(' · ') || 'Institution not listed'));
      var ul = el('ul');
      o.papers.forEach(function (c) { var pli = el('li'); pli.appendChild(link(c.url, c.title)); pli.appendChild(el('span', null, ' (' + (c.year || 'n.d.') + ')')); ul.appendChild(pli); });
      panel.appendChild(ul);
      b.addEventListener('click', function () { var open = b.getAttribute('aria-expanded') === 'true'; b.setAttribute('aria-expanded', String(!open)); panel.hidden = open; });
      li.appendChild(b); li.appendChild(panel); list.appendChild(li);
    });
    if (ranked.length > SHOW) {
      var more = $('ranked-more');
      more.hidden = false;
      more.textContent = 'Show all ' + ranked.length + ' countries';
      more.setAttribute('aria-controls', 'ranked');
      more.setAttribute('aria-expanded', 'false');
      more.addEventListener('click', function () {
        var open = more.getAttribute('aria-expanded') === 'true';
        [].forEach.call(list.children, function (li, i) { if (i >= SHOW) li.hidden = open; });
        more.setAttribute('aria-expanded', String(!open));
        more.textContent = open ? 'Show all ' + ranked.length + ' countries' : 'Show top ' + SHOW;
      });
    }

    /* How others build on it */
    (hl.extensions || []).forEach(function (x) {
      var card = el('article', 'ext');
      card.appendChild(el('p', 'ext__kicker', x.kind + ' · ' + byKey[x.cites].short));
      var h = el('h3', 'ext__title'); h.appendChild(link(x.url, x.title)); card.appendChild(h);
      card.appendChild(el('p', 'ext__meta', x.authors + ' · ' + x.where + ' · ' + x.venue));
      card.appendChild(el('p', 'ext__summary', x.summary));
      x.quotes.forEach(function (q) { var bq = el('blockquote', 'ext__quote'); bq.appendChild(el('p', null, '“' + q + '”')); card.appendChild(bq); });
      $('extensions').appendChild(card);
    });
    citing.filter(function (c) { return c.influential && c['class'] !== 'self'; }).forEach(function (c) {
      var li = el('li');
      li.appendChild(link(c.url, c.title));
      var who = c.authors.slice(0, 3).join(', ') + (c.authors.length > 3 ? ' et al.' : '');
      var where = c.countries.map(function (cc) { return cname[cc]; }).join(', ');
      li.appendChild(el('span', 'influential__meta', [who, where, c.year, 'cites ' + c.cites.map(function (k) { return byKey[k].short; }).join(', ')].filter(Boolean).join(' · ')));
      $('influential').appendChild(li);
    });

    /* Paper by paper */
    var rows = papers.map(function (p) {
      var cs = citing.filter(function (c) { return c.cites.indexOf(p.key) >= 0; });
      var cc = {};
      cs.forEach(function (c) { c.countries.forEach(function (x) { cc[x] = 1; }); });
      return { p: p, short: p.short, year: p.year, role: p.role, scholar: p.scholar == null ? -1 : p.scholar,
        citing: cs.length, indep: cs.filter(function (c) { return c['class'] === 'independent'; }).length, countries: Object.keys(cc).length,
        indexed: p.openalex.length + p.s2.length > 0 };
    });
    function drawPapers(field, dir) {
      rows.sort(function (a, b) {
        var x = a[field], y = b[field];
        var r = typeof x === 'string' ? x.localeCompare(y) : x - y;
        return (dir === 'ascending' ? r : -r) || b.scholar - a.scholar;
      });
      var tb = $('paper-rows'); tb.textContent = '';
      rows.forEach(function (r) {
        var tr = el('tr'), td = el('td');
        td.appendChild(link(r.p.url, r.p.short));
        td.appendChild(el('span', 'impact-table__venue', r.p.venue + (r.p.award ? ' · ' + r.p.award + ' Award' : '')));
        tr.appendChild(td);
        tr.appendChild(el('td', null, r.year));
        tr.appendChild(el('td', null, ROLE[r.role]));
        tr.appendChild(el('td', 'num', r.scholar < 0 ? 'Not yet' : r.scholar));
        tr.appendChild(el('td', 'num', r.indexed ? r.citing : 'Not yet'));
        tr.appendChild(el('td', 'num', r.indexed ? r.indep : '—'));
        tr.appendChild(el('td', 'num', r.indexed ? r.countries : '—'));
        tb.appendChild(tr);
      });
    }
    var ths = document.querySelectorAll('#paper-table th');
    [].forEach.call(ths, function (th) {
      th.querySelector('button').addEventListener('click', function () {
        var f = this.dataset.sort, cur = th.getAttribute('aria-sort');
        var dir = cur === 'descending' ? 'ascending' : cur === 'ascending' ? 'descending' : (/short|role/.test(f) ? 'ascending' : 'descending');
        [].forEach.call(ths, function (o) { o.setAttribute('aria-sort', 'none'); });
        th.setAttribute('aria-sort', dir);
        drawPapers(f, dir);
      });
    });
    drawPapers('scholar', 'descending');

    /* Every citing paper */
    var selP = $('cite-paper'), selC = $('cite-class'), q = $('cite-q');
    papers.filter(function (p) { return citing.some(function (c) { return c.cites.indexOf(p.key) >= 0; }); }).forEach(function (p) {
      var o = el('option', null, p.short); o.value = p.key; selP.appendChild(o);
    });
    CLASSES.filter(function (c) { return counts[c.id]; }).forEach(function (c) { var o = el('option', null, c.name); o.value = c.id; selC.appendChild(o); });
    function drawCiting() {
      var term = q.value.trim().toLowerCase(), fp = selP.value, fc = selC.value, n = 0;
      var tb = $('cite-rows'); tb.textContent = '';
      citing.forEach(function (c) {
        if (fp && c.cites.indexOf(fp) < 0) return;
        if (fc && c['class'] !== fc) return;
        var where = c.countries.map(function (cc) { return cname[cc]; });
        var hay = [c.title, c.venue, c.authors.join(' '), c.institutions.join(' '), where.join(' ')].join(' ').toLowerCase();
        if (term && hay.indexOf(term) < 0) return;
        n++;
        var tr = el('tr');
        tr.appendChild(el('td', null, c.year || 'n.d.'));
        var td = el('td');
        td.appendChild(link(c.url, c.title));
        var who = c.authors.slice(0, 4).join(', ') + (c.authors.length > 4 ? ' et al.' : '');
        td.appendChild(el('span', 'impact-table__venue', [who, c.venue].filter(Boolean).join(' · ')));
        tr.appendChild(td);
        tr.appendChild(el('td', null, c.cites.map(function (k) { return byKey[k].short; }).join(', ')));
        tr.appendChild(el('td', null, where.join(', ') || 'Not listed'));
        tr.appendChild(el('td', null, CLASS_NAME[c['class']]));
        tb.appendChild(tr);
      });
      $('cite-count').textContent = 'Showing ' + n + ' of ' + citing.length + ' citing papers';
    }
    var deb;
    q.addEventListener('input', function () { clearTimeout(deb); deb = setTimeout(drawCiting, 150); });
    selP.addEventListener('change', drawCiting);
    selC.addEventListener('change', drawCiting);
    drawCiting();

    root.removeAttribute('aria-busy');
  }).catch(function () {
    var p = el('p', 'impact-note', 'The impact data could not be loaded. Please refresh the page.');
    root.insertBefore(p, root.firstChild);
    root.removeAttribute('aria-busy');
  });
})();

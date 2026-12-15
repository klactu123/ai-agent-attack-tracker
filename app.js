/* AI Agent Attack Tracker: reads data/incidents.csv and draws the page. */
(function () {
  'use strict';

  const START = '2025-11-01';
  const parseDay = d3.utcParse('%Y-%m-%d');
  const fmtKey = d3.utcFormat('%Y-%m-%d');
  const niceDay = d3.utcFormat('%b %-d, %Y');
  const $ = (id) => document.getElementById(id);
  const setText = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const isIncident = (r) => r.record_type === 'Incident';
  const isArtex = (r) => !!r.artex && r.artex !== 'No';
  const today = d3.utcDay.floor(new Date());
  let range = 'all';

  // ---- Calculations -------------------------------------------------------

  function daily(rows) {
    const byDay = new Map();
    for (const r of rows.filter(isIncident)) {
      const e = byDay.get(r.reported) || { n: 0, artex: 0, events: [] };
      e.n += 1; if (isArtex(r)) e.artex += 1; e.events.push(r.event);
      byDay.set(r.reported, e);
    }
    const out = []; const win = []; let run = 0;
    for (const d of d3.utcDay.range(parseDay(START), d3.utcDay.offset(today, 1))) {
      const e = byDay.get(fmtKey(d)) || { n: 0, artex: 0, events: [] };
      run += e.n; win.push(e.n); if (win.length > 30) run -= win.shift();
      out.push({ d, incidents: e.n, artex: e.artex, rolling: run, events: e.events.join('; ') });
    }
    return out;
  }

  function summary(rows) {
    const inc = rows.filter(isIncident);
    const ago = (r) => Math.round((today - parseDay(r.reported)) / 864e5);
    const count = (a, b) => inc.filter((r) => { const x = ago(r); return x >= a && x <= b; }).length;
    const latest = d3.max(inc.filter((r) => ago(r) >= 0), (r) => r.reported) || null;
    const s = {
      last7: count(0, 6), prev7: count(7, 13), last30: count(0, 29), prev30: count(30, 59),
      total: inc.length, artex: inc.filter(isArtex).length,
      breaches: inc.filter((r) => /breach|theft/i.test(r.outcome || '')).length,
      latest, since: latest ? ago({ reported: latest }) : null
    };
    s.chg7 = s.last7 - s.prev7; s.chg30 = s.last30 - s.prev30;
    return s;
  }

  const countBy = (rows, key, fallback) => d3.rollups(rows.filter(isIncident), (v) => v.length, (r) => r[key] || fallback)
    .map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

  function byCountry(rows) {
    const m = new Map();
    for (const r of rows.filter(isIncident)) {
      for (const c of (r.countries || '').split(';').map((s) => s.trim()).filter(Boolean)) {
        const e = m.get(c) || { name: c, n: 0, artex: 0, events: [] };
        e.n += 1; if (isArtex(r)) e.artex += 1; e.events.push(r.event); m.set(c, e);
      }
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }

  // Optional `places` column: "Name@lat,lon;Name@lat,lon", filled only when a source names the place.
  function byPlace(rows) {
    const m = new Map();
    for (const r of rows.filter(isIncident)) {
      for (const p of (r.places || '').split(';').map((s) => s.trim()).filter(Boolean)) {
        const [name, ll] = p.split('@');
        const [lat, lon] = (ll || '').split(',').map(Number);
        if (!name || !isFinite(lat) || !isFinite(lon)) continue;
        const e = m.get(name) || { name: name.trim(), lat, lon, n: 0, artex: 0, events: [] };
        e.n += 1; if (isArtex(r)) e.artex += 1; e.events.push(r.event); m.set(name, e);
      }
    }
    return [...m.values()];
  }

  // ---- Drawing --------------------------------------------------------------

  function drawSummary(s) {
    setText('asof', niceDay(today));
    setText('l30', s.last30); setText('p30', s.prev30);
    setText('l30noun', s.last30 === 1 ? 'incident was' : 'incidents were');
    setText('dir', s.chg30 > 0 ? 'up from' : s.chg30 < 0 ? 'down from' : 'the same as');
    setText('tot', s.total); setText('artexn', s.artex);
    setText('last7', s.last7); setText('last30', s.last30);
    setText('since', s.since == null ? '—' : s.since);
    setText('latest', s.latest ? niceDay(parseDay(s.latest)) : 'none yet');
    setText('breaches', s.breaches);
    for (const [id, v] of [['chg7', s.chg7], ['chg30', s.chg30]]) {
      const e = $(id);
      e.textContent = v > 0 ? '+' + v : v < 0 ? '−' + Math.abs(v) : '0';
      e.className = v > 0 ? 'at-up' : v < 0 ? 'at-down' : 'at-flat';
    }
  }

  function placeTip(tip, host, px, py) {
    const tw = tip.offsetWidth;
    const w = host.clientWidth;
    tip.style.left = Math.max(0, Math.min(w - tw, px + 12 + tw > w ? px - tw - 12 : px + 12)) + 'px';
    tip.style.top = Math.max(0, py) + 'px';
  }

  function drawTrend(all) {
    const host = $('trend');
    host.replaceChildren();
    const rows = range === 'all' ? all : all.slice(-Number(range));
    const W = Math.max(280, host.clientWidth || 600);
    const H = 260;
    const m = { top: 12, right: 12, bottom: 28, left: 30 };
    const x = d3.scaleUtc().domain([rows[0].d, d3.utcDay.offset(rows[rows.length - 1].d, 1)]).range([m.left, W - m.right]);
    const ymax = Math.max(2, d3.max(rows, (r) => Math.max(r.incidents, r.rolling)));
    const y = d3.scaleLinear().domain([0, ymax]).nice().range([H - m.bottom, m.top]);
    const svg = d3.select(host).append('svg').attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img').attr('aria-label', 'Incidents reported per day, with the running 30-day total');
    svg.append('g').attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickValues(y.ticks(Math.min(5, y.domain()[1])).filter(Number.isInteger)).tickFormat(d3.format('d')).tickSize(-(W - m.left - m.right)))
      .call((g) => g.select('.domain').remove());
    const span = rows.length;
    const want = Math.max(2, Math.floor((W - m.left - m.right) / 120));
    const every = span <= 100 ? d3.utcWeek.every(Math.max(1, Math.ceil(span / 7 / want))) : d3.utcMonth.every(Math.max(1, Math.ceil(span / 30 / want)));
    svg.append('g').attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).ticks(every).tickFormat(span <= 100 ? d3.utcFormat('%b %-d') : d3.utcFormat('%b ’%y')).tickSizeOuter(0))
      .call((g) => g.selectAll('.tick').filter((t) => x(t) < m.left + 20 || x(t) > W - m.right - 20).remove());
    const bw = Math.max(2, (x(d3.utcDay.offset(rows[0].d, 1)) - x(rows[0].d)) * 0.8);
    const hits = rows.filter((r) => r.incidents > 0);
    svg.append('g').selectAll('rect').data(hits).join('rect').attr('class', 'at-bar')
      .attr('x', (r) => x(r.d)).attr('width', bw).attr('y', (r) => y(r.incidents)).attr('height', (r) => y(0) - y(r.incidents));
    svg.append('g').selectAll('rect').data(hits.filter((r) => r.artex > 0)).join('rect').attr('class', 'at-bar-artex')
      .attr('x', (r) => x(r.d)).attr('width', bw).attr('y', (r) => y(r.artex)).attr('height', (r) => y(0) - y(r.artex));
    svg.append('g').selectAll('circle').data(hits).join('circle')
      .attr('class', (r) => r.artex > 0 ? 'at-cap at-cap-artex' : 'at-cap')
      .attr('cx', (r) => x(r.d) + bw / 2).attr('cy', (r) => y(r.incidents)).attr('r', 3.5);
    svg.append('path').datum(rows).attr('class', 'at-trend')
      .attr('d', d3.line().x((r) => x(r.d) + bw / 2).y((r) => y(r.rolling)));
    const end = rows[rows.length - 1];
    svg.append('circle').attr('class', 'at-dot at-dot-live').attr('cx', x(end.d) + bw / 2).attr('cy', y(end.rolling)).attr('r', 3.5);
    const guide = svg.append('line').attr('class', 'at-guide').attr('y1', m.top).attr('y2', H - m.bottom).attr('visibility', 'hidden');
    const tip = el('div', 'at-tip'); tip.hidden = true; host.append(tip);
    const bis = d3.bisector((r) => r.d).center;
    svg.append('rect').attr('class', 'at-hit').attr('x', m.left).attr('y', m.top).attr('width', W - m.left - m.right).attr('height', H - m.top - m.bottom)
      .on('pointermove', (ev) => {
        const [px] = d3.pointer(ev);
        const r = rows[Math.max(0, Math.min(rows.length - 1, bis(rows, x.invert(px - bw / 2))))];
        const gx = x(r.d) + bw / 2;
        guide.attr('x1', gx).attr('x2', gx).attr('visibility', 'visible');
        const parts = [el('strong', null, niceDay(r.d)),
          el('span', null, `${r.incidents} ${r.incidents === 1 ? 'incident' : 'incidents'} reported` + (r.artex ? ` (${r.artex} ARTEX-linked)` : '')),
          el('span', null, `${r.rolling} in the 30 days to this date`)];
        if (r.events) parts.push(el('span', 'at-tip-ev', r.events));
        tip.replaceChildren(...parts); tip.hidden = false;
        placeTip(tip, host, gx * host.clientWidth / W, 8);
      })
      .on('pointerleave', () => { tip.hidden = true; guide.attr('visibility', 'hidden'); });
  }

  function drawBars(id, items) {
    const host = $(id);
    host.replaceChildren();
    const max = d3.max(items, (r) => r.n) || 1;
    for (const r of items) {
      const row = el('div', 'at-bar-row');
      const track = el('div', 'at-bar-track');
      const fill = el('div', 'at-bar-fill');
      fill.style.width = (r.n / max * 100) + '%';
      track.append(fill);
      row.append(el('span', 'at-bar-label', r.name), track, el('span', 'at-bar-val', r.n));
      host.append(row);
    }
  }

  function drawMap(world, countries, unplaced, places) {
    const host = $('map');
    host.replaceChildren();
    const byName = new Map(countries.map((r) => [r.name, r]));
    const max = d3.max(countries, (r) => r.n) || 1;
    const shade = (n) => 0.3 + 0.7 * (max > 1 ? (n - 1) / (max - 1) : 1);
    const land = topojson.feature(world, world.objects.countries).features.filter((f) => f.properties.name !== 'Antarctica');
    const fc = { type: 'FeatureCollection', features: land };
    const W = Math.max(280, host.clientWidth || 600);
    const proj = d3.geoNaturalEarth1().fitWidth(W, fc);
    const path = d3.geoPath(proj);
    const H = Math.ceil(path.bounds(fc)[1][1]) + 2;
    const svg = d3.select(host).append('svg').attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img').attr('aria-label', 'World map shaded by the number of AI-agent incidents reported against each country, with pulsing beacons on countries hit by ARTEX-linked attacks');
    const tip = el('div', 'at-tip'); tip.hidden = true;
    svg.append('path').datum({ type: 'Sphere' }).attr('class', 'at-sphere').attr('d', path);
    svg.append('path').datum(d3.geoGraticule10()).attr('class', 'at-grat').attr('d', path);
    svg.append('g').selectAll('path').data(land).join('path')
      .attr('class', (f) => byName.has(f.properties.name) ? 'at-land at-land-hit' : 'at-land')
      .attr('d', path)
      .attr('fill-opacity', (f) => byName.has(f.properties.name) ? shade(byName.get(f.properties.name).n) : null)
      .on('pointermove', (ev, f) => {
        const r = byName.get(f.properties.name);
        const parts = [el('strong', null, f.properties.name), el('span', null, r ? `${r.n} ${r.n === 1 ? 'incident' : 'incidents'}` + (r.artex ? `, ${r.artex} ARTEX-linked` : '') : 'No incidents reported')];
        if (r) parts.push(el('span', 'at-tip-ev', r.events.join('; ')));
        tip.replaceChildren(...parts); tip.hidden = false;
        const [px, py] = d3.pointer(ev, host);
        placeTip(tip, host, px, py - 10);
      })
      .on('pointerleave', () => { tip.hidden = true; });
    const hit = land.filter((f) => byName.has(f.properties.name));
    const at = (f) => path.centroid(f);
    const steady = hit.filter((f) => !byName.get(f.properties.name).artex);
    const beacons = hit.filter((f) => byName.get(f.properties.name).artex);
    svg.append('g').selectAll('circle').data(steady).join('circle').attr('class', 'at-steady')
      .attr('cx', (f) => at(f)[0]).attr('cy', (f) => at(f)[1]).attr('r', (f) => 2.5 + byName.get(f.properties.name).n);
    const bg = svg.append('g').selectAll('g').data(beacons).join('g');
    for (const cls of ['at-ripple', 'at-ripple at-ripple-2']) {
      bg.append('circle').attr('class', cls).attr('cx', (f) => at(f)[0]).attr('cy', (f) => at(f)[1]).attr('r', 4);
    }
    bg.append('circle').attr('class', 'at-beacon-core').attr('cx', (f) => at(f)[0]).attr('cy', (f) => at(f)[1]).attr('r', 4);
    const pts = places.map((p) => ({ ...p, xy: proj([p.lon, p.lat]) })).filter((p) => p.xy);
    const pg = svg.append('g').selectAll('g').data(pts).join('g').attr('class', (p) => p.artex ? 'at-place at-place-artex' : 'at-place');
    pg.filter((p) => p.artex).append('circle').attr('class', 'at-ripple').attr('cx', (p) => p.xy[0]).attr('cy', (p) => p.xy[1]).attr('r', 3);
    pg.append('circle').attr('class', 'at-place-dot').attr('cx', (p) => p.xy[0]).attr('cy', (p) => p.xy[1]).attr('r', 3)
      .on('pointermove', (ev, p) => {
        tip.replaceChildren(el('strong', null, p.name), el('span', null, `${p.n} ${p.n === 1 ? 'incident' : 'incidents'} named here` + (p.artex ? `, ${p.artex} ARTEX-linked` : '')), el('span', 'at-tip-ev', p.events.join('; ')));
        tip.hidden = false;
        const [px, py] = d3.pointer(ev, host);
        placeTip(tip, host, px, py - 10);
      })
      .on('pointerleave', () => { tip.hidden = true; });
    host.append(tip);

    const key = $('mapkey');
    key.replaceChildren();
    const zero = el('span'); const zi = el('i', 'at-key-zero'); zero.append(zi, document.createTextNode('0')); key.append(zero);
    for (const s of [...new Set([1, Math.ceil(max / 2), max])]) {
      const w = el('span'); const i = el('i'); i.style.opacity = shade(s);
      w.append(i, document.createTextNode(String(s))); key.append(w);
    }
    const b = el('span'); b.append(el('i', 'at-key-beacon'), document.createTextNode('ARTEX-linked')); key.append(b);
    const st = el('span'); st.append(el('i', 'at-key-steady'), document.createTextNode('Other incidents')); key.append(st);
    if (pts.length) { const pl = el('span'); pl.append(el('i', 'at-key-place'), document.createTextNode('Named state or city')); key.append(pl); }

    drawBars('countries', countries);
    const chips = $('unplaced');
    chips.replaceChildren();
    for (const r of unplaced) {
      const c = el('span', 'at-chip at-chip-other', r.name + ' ');
      c.append(el('b', null, r.n));
      chips.append(c);
    }
  }

  function drawLedger(rows) {
    const tb = $('ledger');
    tb.replaceChildren();
    const mode = $('ledger-filter').value;
    const list = rows.filter((r) => mode === 'all' || (mode === 'artex' ? isArtex(r) : isIncident(r)))
      .slice().sort((a, b) => (b.reported || '').localeCompare(a.reported || ''));
    for (const r of list) {
      const tr = el('tr');
      tr.append(el('td', 'at-date', r.reported ? niceDay(parseDay(r.reported)) : ''));
      const ev = el('td');
      ev.append(el('span', 'at-ev', r.event), el('span', 'at-imp', (isIncident(r) ? '' : r.record_type + ' · ') + (r.impact || '')));
      tr.append(ev, el('td', null, r.region || ''), el('td', null, r.actor || ''));
      const ax = el('td');
      ax.append(el('span', 'at-chip ' + (r.artex === 'Named' ? 'at-chip-named' : r.artex === 'Suspected' ? 'at-chip-suspected' : 'at-chip-other'), r.artex || 'No'));
      tr.append(ax, el('td', null, r.outcome || ''));
      const src = el('td');
      if (/^https?:\/\//.test(r.source_url || '')) {
        const a = el('a', null, r.source_name || 'Source');
        a.href = r.source_url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        src.append(a);
      } else src.textContent = r.source_name || '';
      tr.append(src);
      tb.append(tr);
    }
  }

  function drawRelated(items) {
    const ul = $('related');
    ul.replaceChildren();
    const list = items.slice().sort((a, b) => (b.published || '').localeCompare(a.published || ''));
    for (const r of list) {
      const li = el('li', 'at-rel');
      const meta = el('span', 'at-rel-meta', [r.published ? niceDay(parseDay(r.published)) : '', r.source_name].filter(Boolean).join(' · '));
      let title;
      if (/^https?:\/\//.test(r.source_url || '')) {
        title = el('a', 'at-ev', r.title);
        title.href = r.source_url; title.target = '_blank'; title.rel = 'noopener noreferrer';
      } else title = el('span', 'at-ev', r.title);
      li.append(meta, title, el('span', 'at-imp', r.summary || ''));
      ul.append(li);
    }
    $('related-section').hidden = list.length === 0;
  }

  function parseCsv(text) {
    const [head, ...body] = d3.csvParseRows(text);
    return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? '' : r[i]])));
  }

  // Related articles load on their own so a problem there never blocks the tracker.
  d3.text('data/related.csv', { cache: 'no-cache' }).then((t) => drawRelated(parseCsv(t)))
    .catch(() => { $('related-section').hidden = true; });

  // ---- Load -----------------------------------------------------------------

  Promise.all([
    // Parse rows by hand: d3.csv builds row objects with Function(), which the page's security policy blocks.
    d3.text('data/incidents.csv', { cache: 'no-cache' }).then(parseCsv),
    d3.json('data/countries-110m.json'),
    d3.json('data/meta.json', { cache: 'no-cache' }).catch(() => null)
  ]).then(([rows, world, meta]) => {
    if (meta && meta.updated_at) {
      const t = new Date(meta.updated_at);
      if (!isNaN(t)) setText('updated', d3.utcFormat('%b %-d, %Y at %H:%M UTC')(t));
    }
    const days = daily(rows);
    const s = summary(rows);
    const countries = byCountry(rows);
    const unplaced = countBy(rows.filter((r) => !r.countries), 'region', 'Undisclosed');
    const places = byPlace(rows);
    const redraw = () => {
      drawTrend(days);
      drawMap(world, countries, unplaced, places);
    };
    drawSummary(s);
    drawBars('regions', countBy(rows, 'region', 'Undisclosed'));
    drawBars('actors', countBy(rows, 'actor_type', 'Unattributed'));
    drawLedger(rows);
    redraw();

    document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
      range = b.dataset.range;
      document.querySelectorAll('[data-range]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      drawTrend(days);
    }));
    $('ledger-filter').addEventListener('change', () => drawLedger(rows));
    let lastW = document.querySelector('.at').clientWidth;
    window.addEventListener('resize', () => {
      const w = document.querySelector('.at').clientWidth;
      if (w !== lastW) { lastW = w; redraw(); }
    });
  }).catch(() => {
    $('load-error').hidden = false;
  });
})();

/* Y26 위생용품 손익 대시보드 (PWA) */
(() => {
  'use strict';

  // ───────── 상수 ─────────
  const M = {
    volume: {name: 'Volume', unit: 'MT', tail: 'MT로', profit: false},
    gross: {name: 'Gross Sales', unit: '백만원', tail: '백만원으로', profit: false},
    net: {name: 'Net Sales', unit: '백만원', tail: '백만원으로', profit: false},
    ebit: {name: 'EBIT', unit: '백만원', tail: '백만원으로', profit: true},
    ebitda: {name: 'EBITDA', unit: '백만원', tail: '백만원으로', profit: true}
  };
  const METRIC_KEYS = Object.keys(M);
  const ENT = {MSS: 'MSS 전체(MG 포함)', SS: 'SS', MO: 'MO', MG: 'MG'};
  const CATS = ['WT', 'SN', 'AD', 'BD', 'WKT', 'SKT', 'Mask', 'Etc.'];
  const PW_KEY = 'hygiene-pl-pw';
  const STATE_KEY = 'hygiene-pl-state';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* 무시 */ } }
  };

  // ───────── 상태 ─────────
  const state = Object.assign({entity: 'MSS', period: 'ytd', metric: 'ebit', cat: 'Total'},
    (() => { try { return JSON.parse(store.get(STATE_KEY)) || {}; } catch { return {}; } })());
  let DATA = null;      // {rows:[{metric,entity,category,year,month,value}], lastMonth, source, generatedAt}
  let encrypted = false;

  function setState(patch) {
    Object.assign(state, patch);
    store.set(STATE_KEY, JSON.stringify(state));
    render();
  }

  // ───────── 형식 ─────────
  const f1 = d3.format(',.1f');
  const ok = (v) => v != null && isFinite(v);
  const num = (v) => ok(v) ? f1(v) : '—';
  const sgn = (v) => ok(v) ? (v > 0 ? '+' : '') + f1(v) : '—';
  const pct = (v) => ok(v) ? (v > 0 ? '+' : '') + d3.format('.1f')(v) + '%' : '—';
  const tone = (v) => !ok(v) || v === 0 ? '' : (v > 0 ? 'up' : 'down');
  const r1 = (v) => v == null ? null : Math.round(v * 10) / 10;
  const periodLabel = (per) => per === 'ytd' ? `1~${DATA.lastMonth}월 누계` : `${per}월`;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ───────── 집계 ─────────
  const inPer = (m) => state.period === 'ytd' ? m <= DATA.lastMonth : m === Number(state.period);
  function sumOf(filter) {
    let n = 0, s = 0;
    for (const r of DATA.rows) if (filter(r)) { n++; s += r.value; }
    return n ? s : null;
  }

  function calcKpi() {
    const ent = state.entity;
    const sum = (metric, year) => sumOf((r) => r.entity === ent && r.category === 'Total' && r.metric === metric && r.year === year && inPer(r.month));
    const net26 = sum('net', 2026), net25 = sum('net', 2025);
    return METRIC_KEYS.map((metric) => {
      const y26 = sum(metric, 2026), y25 = sum(metric, 2025), profit = M[metric].profit;
      return {
        metric, y26: r1(y26), y25: r1(y25),
        gap: y26 == null || y25 == null ? null : r1(y26 - y25),
        pct: !profit && y26 != null && y25 ? r1((y26 / y25 - 1) * 100) : null,
        margin26: profit && y26 != null && net26 ? r1(y26 / net26 * 100) : null,
        margin25: profit && y25 != null && net25 ? r1(y25 / net25 * 100) : null
      };
    });
  }

  function calcByCat() {
    const rows = DATA.rows.filter((r) => r.entity === state.entity && r.metric === state.metric && inPer(r.month));
    return CATS.filter((c) => rows.some((r) => r.category === c)).map((category) => {
      const s = (y) => rows.reduce((a, r) => r.category === category && r.year === y ? a + r.value : a, 0);
      const y26 = s(2026), y25 = s(2025);
      return {category, y26: r1(y26), y25: r1(y25), gap: r1(y26 - y25)};
    });
  }

  function calcTrend() {
    const rows = DATA.rows.filter((r) => r.entity === state.entity && r.metric === state.metric && r.category === state.cat);
    if (!rows.length) return [];
    const v = (y, m) => { const r = rows.find((x) => x.year === y && x.month === m); return r ? r1(r.value) : null; };
    return d3.range(1, 13).map((month) => ({month, y25: v(2025, month), y26: v(2026, month)}));
  }

  function calcHeat() {
    return DATA.rows
      .filter((r) => r.entity === state.entity && r.metric === state.metric && r.year === 2026 && r.category !== 'Total')
      .map((r) => ({category: r.category, month: r.month, value: r1(r.value)}))
      .sort((a, b) => CATS.indexOf(a.category) - CATS.indexOf(b.category) || a.month - b.month);
  }

  function calcMatrix() {
    const rows = DATA.rows.filter((r) => r.entity === state.entity && inPer(r.month));
    return CATS.concat('Total').filter((c) => rows.some((r) => r.category === c)).map((category) => {
      const s = (metric, y) => {
        const rs = rows.filter((r) => r.category === category && r.metric === metric && r.year === y);
        return rs.length ? rs.reduce((a, r) => a + r.value, 0) : null;
      };
      const o = {category};
      for (const m of METRIC_KEYS) {
        const a = s(m, 2026), b = s(m, 2025);
        o[m] = r1(a);
        o[m + '_gap'] = a == null || b == null ? null : r1(a - b);
      }
      const n = s('net', 2026), e = s('ebit', 2026);
      o.ebit_margin = n && e != null ? r1(e / n * 100) : null;
      return o;
    });
  }

  // ───────── DOM 도우미 ─────────
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function msg(box, text) { box.appendChild(el('div', 'hd-msg', text)); }
  function measure(svg, texts) {
    const g = svg.append('g').attr('opacity', 0);
    let w = 0;
    texts.forEach((t) => { const n = g.append('text').text(t).node(); w = Math.max(w, n.getComputedTextLength() || String(t).length * 7); });
    g.remove();
    return w;
  }
  function legend(box, items) {
    const lg = el('div', 'hd-legend');
    items.forEach(([label, color]) => {
      const it = el('span');
      const sw = el('span', 'hd-sw');
      sw.style.background = color;
      it.append(sw, document.createTextNode(label));
      lg.appendChild(it);
    });
    box.appendChild(lg);
  }
  function tip(box) {
    const t = el('div', 'hd-tip');
    t.hidden = true;
    box.appendChild(t);
    return {
      show(title, lines, x, y) {
        const head = el('div', 't', title);
        const body = lines.map(([k, v, cls]) => { const row = el('div'); row.append(el('span', 'k', k), el('span', cls || '', v)); return row; });
        t.replaceChildren(head, ...body);
        t.hidden = false;
        const W = box.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
        let left = x + 12; if (left + tw > W) left = Math.max(0, x - tw - 12);
        let top = y - th - 8; if (top < 0) top = y + 14;
        t.style.left = left + 'px';
        t.style.top = top + 'px';
      },
      hide() { t.hidden = true; }
    };
  }
  const B = (t) => el('b', '', t);
  const T = (t) => document.createTextNode(t);

  // ───────── 글자·카드 ─────────
  function renderText(kpi, bycat) {
    const mm = M[state.metric];
    $$('.js-mname').forEach((e) => { e.textContent = mm.name; });
    $$('.js-pname').forEach((e) => { e.textContent = `${ENT[state.entity]} · ${periodLabel(state.period)}`; });
    $('#t-lastm').textContent = `Y26 ${DATA.lastMonth}월`;
    $('#t-source').textContent = `데이터: ${DATA.source || '—'}${DATA.generatedAt ? ' · 갱신 ' + new Date(DATA.generatedAt).toLocaleString('ko-KR') : ''}`;

    const r = kpi.find((x) => x.metric === state.metric);
    const p = $('#takeaway');
    const parts = [T(`${ENT[state.entity]}의 ${periodLabel(state.period)} ${mm.name} 실적은 `)];
    if (!r || r.y26 == null) {
      parts.push(T('데이터가 없습니다.'));
    } else {
      parts.push(B(num(r.y26)), T(mm.tail));
      if (r.gap != null) {
        const g = B(sgn(r.gap)); const t = tone(r.gap); if (t) g.className = t;
        const dir = r.gap === 0 ? '' : mm.profit ? (r.gap > 0 ? ' (개선)' : ' (악화)') : (r.gap > 0 ? ' (증가)' : ' (감소)');
        parts.push(T(', 전년 동기 대비 '), g, T(dir + '입니다.'));
      } else parts.push(T(' 입니다.'));
      if (bycat.length > 1) {
        const best = bycat.reduce((a, b) => b.gap > a.gap ? b : a), worst = bycat.reduce((a, b) => b.gap < a.gap ? b : a);
        const bb = B(`${best.category} ${sgn(best.gap)}`), ww = B(`${worst.category} ${sgn(worst.gap)}`);
        parts.push(T(' 카테고리별 전년 대비 증감은 최대 '), bb, T(', 최소 '), ww, T('입니다.'));
      }
    }
    p.replaceChildren(...parts);
  }

  function renderKpis(kpi) {
    const box = $('#kpis');
    box.replaceChildren(...kpi.map((r) => {
      const mm = M[r.metric];
      const b = el('button', 'hd-kpi' + (r.metric === state.metric ? ' is-on' : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', r.metric === state.metric ? 'true' : 'false');
      b.addEventListener('click', () => setState({metric: r.metric}));
      const gap = el('span', 'gap');
      if (r.gap == null) gap.textContent = '—';
      else {
        gap.append(el('span', tone(r.gap), sgn(r.gap)));
        if (r.pct != null) gap.append(T(' ('), el('span', tone(r.pct), pct(r.pct)), T(')'));
        gap.append(T(' 전년 동기 대비'));
      }
      let sub;
      if (mm.profit && r.margin26 != null) sub = `마진 ${num(r.margin26)}% · 전년 ${num(r.margin25)}%`;
      else sub = `전년 동기 ${num(r.y25)}`;
      b.append(el('span', 'lab', `${mm.name} (${mm.unit})`), el('span', 'val', num(r.y26)), gap, el('span', 'sub', sub));
      return b;
    }));
  }

  function renderMatrix(rows) {
    const cols = [['volume', 'v', 1], ['volume_gap', 'g'], ['gross', 'v', 1], ['gross_gap', 'g'], ['net', 'v', 1], ['net_gap', 'g'],
      ['ebit', 'v', 1], ['ebit_gap', 'g'], ['ebit_margin', 'p'], ['ebitda', 'v', 1], ['ebitda_gap', 'g']];
    $('#tbl-matrix').replaceChildren(...rows.map((r) => {
      const tr = el('tr', r.category === 'Total' ? 'total' : '');
      tr.appendChild(el('td', '', r.category));
      cols.forEach(([f, kind, grp]) => {
        const v = r[f];
        const td = el('td', grp ? 'grp' : '');
        if (kind === 'g') { td.textContent = sgn(v); const t = tone(v); if (t) td.classList.add(t); }
        else if (kind === 'p') td.textContent = v == null ? '—' : num(v) + '%';
        else td.textContent = num(v);
        tr.appendChild(td);
      });
      return tr;
    }));
  }

  // ───────── 차트 ─────────
  function renderCatbars(rows) {
    const box = $('#chart-cat'), mm = M[state.metric];
    box.replaceChildren();
    if (!rows.length) { msg(box, '선택한 법인에 이 항목의 데이터가 없습니다.'); return; }
    const c0 = css('--accent'), cm = css('--bar-muted');
    legend(box, [['Y26', c0], ['Y25 (전년 동기)', cm]]);
    const W = Math.max(280, box.clientWidth), rowH = 36, axisH = 22, H = rows.length * rowH + axisH;
    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img').attr('aria-label', `카테고리별 ${mm.name} Y26과 전년 동기 비교 (${mm.unit})`);
    const labW = measure(svg, rows.map((r) => r.category)) + 12;
    const gapW = measure(svg, rows.map((r) => sgn(r.gap)).concat(['Δ'])) + 10;
    const valW = measure(svg, rows.map((r) => num(r.y26))) + 8;
    const vals = rows.flatMap((r) => [r.y26, r.y25]);
    const lo = Math.min(0, d3.min(vals)), hi = Math.max(0, d3.max(vals));
    const x = d3.scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice()
      .range([labW + (lo < 0 ? valW : 0), W - gapW - (hi > 0 ? valW : 0)]);
    const tickN = Math.max(2, Math.floor((x.range()[1] - x.range()[0]) / 80));
    svg.append('g').attr('transform', `translate(0,${rows.length * rowH})`)
      .call(d3.axisBottom(x).ticks(tickN).tickSize(-rows.length * rowH).tickFormat(d3.format(',~f')))
      .selectAll('text').attr('dy', '1.1em');
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', rows.length * rowH).style('stroke', css('--ref'));
    svg.append('text').attr('x', W).attr('y', -2).attr('text-anchor', 'end').text('Δ');
    const tt = tip(box);
    const g = svg.selectAll('g.hd-row').data(rows).join('g').attr('class', 'hd-row').attr('transform', (r, i) => `translate(0,${i * rowH})`);
    g.append('rect').attr('width', W).attr('height', rowH).style('fill', 'transparent');
    g.append('text').attr('y', rowH / 2).attr('dy', '0.35em').attr('class', (r) => r.category === state.cat ? 'strong' : 'lab').text((r) => r.category);
    const bar = (v) => ({x: Math.min(x(0), x(v)), w: Math.max(1, Math.abs(x(v) - x(0)))});
    g.append('rect').attr('y', 6).attr('height', 13).attr('rx', 2).attr('x', (r) => bar(r.y26).x).attr('width', (r) => bar(r.y26).w).style('fill', c0);
    g.append('rect').attr('y', 22).attr('height', 8).attr('rx', 2).attr('x', (r) => bar(r.y25).x).attr('width', (r) => bar(r.y25).w).style('fill', cm);
    g.append('text').attr('y', 12.5).attr('dy', '0.35em').attr('class', 'lab')
      .attr('x', (r) => r.y26 < 0 ? x(r.y26) - 4 : x(r.y26) + 4).attr('text-anchor', (r) => r.y26 < 0 ? 'end' : 'start').text((r) => num(r.y26));
    g.append('text').attr('x', W).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('class', (r) => tone(r.gap) || 'lab').text((r) => sgn(r.gap));
    g.on('pointermove', (ev, r) => {
      const [mx, my] = d3.pointer(ev, box);
      tt.show(`${r.category} · ${mm.name} (${mm.unit})`, [['Y26', num(r.y26)], ['Y25', num(r.y25)], ['Δ', sgn(r.gap), tone(r.gap)]], mx, my);
    }).on('pointerleave', () => tt.hide()).on('click', (ev, r) => setState({cat: r.category}));
  }

  function renderTrend(rows) {
    const box = $('#chart-trend'), mm = M[state.metric];
    box.replaceChildren();
    if (!rows.length) { msg(box, `${ENT[state.entity]}에는 ${state.cat}의 ${mm.name} 데이터가 없습니다.`); return; }
    const c0 = css('--accent'), cm = css('--bar-muted');
    legend(box, [['Y26', c0], ['Y25', cm]]);
    const W = Math.max(280, box.clientWidth), H = 270, mt = 10, mb = 24;
    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img').attr('aria-label', `${state.cat} ${mm.name} 월별 추이, Y26과 Y25 (${mm.unit})`);
    const vals = rows.flatMap((r) => [r.y25, r.y26]).filter((v) => v != null);
    const lo = Math.min(0, d3.min(vals)), hi = Math.max(0, d3.max(vals));
    const y = d3.scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice().range([H - mb, mt]);
    const fmt = d3.format(',~f');
    const ml = measure(svg, y.ticks(5).map(fmt)) + 10, mr = measure(svg, ['Y26', 'Y25']) + 12;
    const x = d3.scaleLinear().domain([1, 12]).range([ml, W - mr]);
    svg.append('g').attr('transform', `translate(${ml},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - mr - ml)).tickFormat(fmt)).selectAll('text').attr('dx', '-4');
    const months = (W - mr - ml) < 380 ? [1, 3, 5, 7, 9, 11] : d3.range(1, 13);
    svg.append('g').attr('transform', `translate(0,${H - mb})`).call(d3.axisBottom(x).tickValues(months).tickSize(0).tickFormat((m) => `${m}월`)).selectAll('text').attr('dy', '1.2em');
    if (lo < 0) svg.append('line').attr('x1', ml).attr('x2', W - mr).attr('y1', y(0)).attr('y2', y(0)).style('stroke', css('--ref'));
    const line = (key) => d3.line().defined((r) => r[key] != null).x((r) => x(r.month)).y((r) => y(r[key]));
    svg.append('path').datum(rows).attr('d', line('y25')).style('fill', 'none').style('stroke', cm).style('stroke-width', 2);
    svg.append('path').datum(rows).attr('d', line('y26')).style('fill', 'none').style('stroke', c0).style('stroke-width', 2.5);
    svg.append('g').selectAll('circle').data(rows.filter((r) => r.y26 != null)).join('circle')
      .attr('cx', (r) => x(r.month)).attr('cy', (r) => y(r.y26)).attr('r', 3).style('fill', c0);
    const e26 = rows.filter((r) => r.y26 != null).pop(), e25 = rows.filter((r) => r.y25 != null).pop();
    const ends = [];
    if (e26) ends.push({t: 'Y26', x: x(e26.month), y: y(e26.y26), cls: 'strong'});
    if (e25) ends.push({t: 'Y25', x: x(e25.month), y: y(e25.y25), cls: ''});
    if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) < 14 && Math.abs(ends[0].x - ends[1].x) < 30) {
      const mid = (ends[0].y + ends[1].y) / 2, s = ends[0].y <= ends[1].y ? -1 : 1;
      ends[0].y = mid + s * 7; ends[1].y = mid - s * 7;
    }
    svg.append('g').selectAll('text').data(ends).join('text').attr('x', (e) => e.x + 6).attr('y', (e) => e.y).attr('dy', '0.35em').attr('class', (e) => e.cls).text((e) => e.t);
    const rule = svg.append('line').attr('y1', mt).attr('y2', H - mb).style('stroke', css('--ref')).attr('visibility', 'hidden');
    const tt = tip(box);
    svg.append('rect').attr('x', ml).attr('y', mt).attr('width', W - mr - ml).attr('height', H - mt - mb).style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [px] = d3.pointer(ev, svg.node());
        const m = Math.max(1, Math.min(12, Math.round(x.invert(px))));
        const r = rows[m - 1];
        rule.attr('x1', x(m)).attr('x2', x(m)).attr('visibility', 'visible');
        const [mx, my] = d3.pointer(ev, box);
        const gap = r.y26 != null && r.y25 != null ? r1(r.y26 - r.y25) : null;
        tt.show(`${m}월 · ${state.cat} ${mm.name}`, [['Y26', num(r.y26)], ['Y25', num(r.y25)], ['Δ', sgn(gap), tone(gap)]], mx, my);
      })
      .on('pointerleave', () => { rule.attr('visibility', 'hidden'); tt.hide(); });
  }

  function renderHeat(rows) {
    const box = $('#chart-heat'), mm = M[state.metric];
    box.replaceChildren();
    if (!rows.length) { msg(box, '선택한 법인에 이 항목의 데이터가 없습니다.'); return; }
    const cats = [...new Set(rows.map((r) => r.category))];
    const months = d3.range(1, d3.max(rows, (r) => r.month) + 1);
    const W = Math.max(280, box.clientWidth), headH = 20, ch = 30, H = headH + cats.length * ch;
    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
      .attr('role', 'img').attr('aria-label', `Y26 카테고리별 월별 ${mm.name} (${mm.unit})`);
    const labW = measure(svg, cats) + 12, cw = (W - labW) / months.length;
    const maxAbs = d3.max(rows, (r) => Math.abs(r.value)) || 1;
    const okC = css('--ok'), badC = css('--bad'), c0 = css('--accent');
    const fill = (v) => mm.profit ? (v >= 0 ? okC : badC) : c0;
    const narrow = cw < 44;
    const short = (v) => (narrow || Math.abs(v) >= 100) ? d3.format(',.0f')(v) : d3.format('.1f')(v);
    svg.append('g').selectAll('text').data(months).join('text').attr('x', (m) => labW + (m - 0.5) * cw).attr('y', 12).attr('text-anchor', 'middle').text((m) => `${m}월`);
    svg.append('g').selectAll('text').data(cats).join('text').attr('y', (c, i) => headH + i * ch + ch / 2).attr('dy', '0.35em').attr('class', 'lab').text((c) => c);
    const tt = tip(box);
    const cell = svg.append('g').selectAll('g').data(rows).join('g')
      .attr('transform', (r) => `translate(${labW + (r.month - 1) * cw},${headH + cats.indexOf(r.category) * ch})`);
    cell.append('rect').attr('x', 1).attr('y', 1).attr('width', Math.max(1, cw - 2)).attr('height', ch - 2).attr('rx', 3)
      .style('fill', (r) => fill(r.value)).style('fill-opacity', (r) => 0.08 + 0.55 * Math.abs(r.value) / maxAbs);
    if (cw >= 26) {
      cell.append('text').attr('x', cw / 2).attr('y', ch / 2).attr('dy', '0.35em').attr('text-anchor', 'middle').attr('class', 'lab')
        .style('font-size', narrow ? '9.5px' : null).text((r) => short(r.value));
    }
    cell.on('pointermove', (ev, r) => {
      const [mx, my] = d3.pointer(ev, box);
      tt.show(`${r.category} · ${r.month}월`, [[`${mm.name} (${mm.unit})`, num(r.value)]], mx, my);
    }).on('pointerleave', () => tt.hide());
  }

  // ───────── 전체 그리기 ─────────
  function syncControls() {
    $('#f-entity').value = state.entity;
    $('#f-cat').value = state.cat;
    const sel = $('#f-period');
    if (!sel.options.length) {
      sel.append(new Option(periodLabel('ytd'), 'ytd'));
      for (let m = DATA.lastMonth; m >= 1; m--) sel.append(new Option(`${m}월`, String(m)));
    }
    if (state.period !== 'ytd' && !(Number(state.period) >= 1 && Number(state.period) <= DATA.lastMonth)) state.period = 'ytd';
    sel.value = state.period;
    $$('.hd-seg button').forEach((b) => {
      const on = b.dataset.m === state.metric;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function render() {
    if (!DATA) return;
    if (!ENT[state.entity]) state.entity = 'MSS';
    if (!M[state.metric]) state.metric = 'ebit';
    syncControls();
    const kpi = calcKpi(), bycat = calcByCat();
    renderText(kpi, bycat);
    renderKpis(kpi);
    renderCatbars(bycat);
    renderTrend(calcTrend());
    renderHeat(calcHeat());
    renderMatrix(calcMatrix());
  }

  function bindControls() {
    $('#f-entity').addEventListener('change', (e) => setState({entity: e.target.value}));
    $('#f-period').addEventListener('change', (e) => setState({period: e.target.value}));
    $('#f-cat').addEventListener('change', (e) => setState({cat: e.target.value}));
    $$('.hd-seg button').forEach((b) => b.addEventListener('click', () => setState({metric: b.dataset.m})));
    let w = 0, timer = null;
    const ro = new ResizeObserver(() => {
      const nw = $('#app').clientWidth;
      if (nw === w) return;
      w = nw;
      clearTimeout(timer);
      timer = setTimeout(render, 120);
    });
    ro.observe($('#app'));
    $('#btn-lock').addEventListener('click', () => { store.del(PW_KEY); location.reload(); });
  }

  // ───────── 데이터 로드 / 비밀번호 ─────────
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function decrypt(enc, pw) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({name: 'PBKDF2', salt: b64(enc.salt), iterations: enc.iter, hash: 'SHA-256'},
      base, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({name: 'AES-GCM', iv: b64(enc.iv)}, key, b64(enc.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  function start(raw) {
    const cols = raw.columns;
    DATA = {
      rows: raw.rows.map((a) => Object.fromEntries(cols.map((c, i) => [c, a[i]]))),
      lastMonth: raw.lastMonth,
      source: raw.source,
      generatedAt: raw.generatedAt
    };
    $('#lock').hidden = true;
    $('#status').hidden = true;
    $('#app').hidden = false;
    $('#btn-lock').hidden = !encrypted;
    bindControls();
    render();
  }

  function showLock(enc) {
    $('#status').hidden = true;
    $('#lock').hidden = false;
    const form = $('#lock-form'), btn = $('#lock-btn'), err = $('#lock-err');
    $('#lock-pw').focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = $('#lock-pw').value;
      btn.disabled = true; err.hidden = true;
      try {
        const data = await decrypt(enc, pw);
        if ($('#lock-remember').checked) store.set(PW_KEY, pw);
        start(data);
      } catch {
        err.hidden = false;
        btn.disabled = false;
      }
    });
  }

  async function boot() {
    let raw, why = '';
    try {
      const res = await fetch('data.json', {cache: 'no-cache'});
      if (!res.ok) { why = `서버 응답 ${res.status}`; throw new Error(why); }
      try { raw = await res.json(); } catch { why = '데이터 대신 다른 페이지가 왔습니다(사이트 비밀번호·로그인 화면 등)'; throw new Error(why); }
    } catch {
      if (!why) why = navigator.onLine ? '사이트에 연결할 수 없습니다' : '인터넷에 연결되어 있지 않습니다';
      const s = $('#status');
      s.replaceChildren(
        el('div', '', '데이터를 불러오지 못했습니다.'),
        el('div', 'hd-note', `원인: ${why}`),
        el('div', 'hd-note', `주소: ${location.href}`)
      );
      const retry = el('button', 'hd-install', '다시 시도');
      retry.style.marginTop = '12px';
      retry.addEventListener('click', () => location.reload());
      s.appendChild(retry);
      return;
    }
    if (raw.encrypted) {
      encrypted = true;
      if (!(window.crypto && crypto.subtle)) {
        $('#status').textContent = '이 브라우저(또는 http 주소)에서는 암호화된 데이터를 열 수 없습니다. https 주소로 접속해 주세요.';
        return;
      }
      const saved = store.get(PW_KEY);
      if (saved) {
        try { start(await decrypt(raw.encrypted, saved)); return; } catch { store.del(PW_KEY); }
      }
      showLock(raw.encrypted);
    } else {
      start(raw);
    }
  }

  // ───────── 설치 (PWA) ─────────
  function setupInstall() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* 오프라인 지원 없이 계속 */ });
    }
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    let deferred = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferred = e;
      $('#btn-install').hidden = false;
    });
    $('#btn-install').addEventListener('click', async () => {
      if (!deferred) return;
      deferred.prompt();
      await deferred.userChoice.catch(() => null);
      deferred = null;
      $('#btn-install').hidden = true;
    });
    window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !standalone && !store.get('hygiene-pl-ioshint')) {
      $('#ios-hint').hidden = false;
      $('#ios-hint-close').addEventListener('click', () => { $('#ios-hint').hidden = true; store.set('hygiene-pl-ioshint', '1'); });
    }
  }

  setupInstall();
  boot();
})();

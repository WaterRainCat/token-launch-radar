// Token Launch Radar's dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view, a compare tray and the live-token set. No
// network: every byte it shows is in data.js. Routing lives in location.hash
// so each view has a link: #/ for the board, #/protocol/<slug> for one
// protocol, #/filter/<cat> and #/chain/<name> for a filtered board,
// #/pin/<slug,slug> for a comparison, #/live for the live-token view.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, pins: [] };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // impliedValueOf, the model's one function, recomputed here from the
  // snapshot figures so the page checks the number board.json carries.
  function impliedValueOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + model.maturity_range * Math.sqrt(Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days);
    var breadth = 1 + Math.min(Math.max((row.chains ? row.chains.length : 1) - 1, 0), model.breadth_max_chains) * model.breadth_step;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity * breadth));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = (r.name + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ') + ' ' + r.slug).toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function rowBySlug(slug) {
    var found = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) found = r; });
    return found;
  }

  var SOURCE_LABEL = { 'watchlist': 'watchlist', 'above-floor': 'above floor', 'early': 'early' };
  var SOURCE_NOTE = {
    'watchlist': 'On the house watchlist: at least the floor of TVL and no token on record.',
    'above-floor': 'Above the floor but off the house watchlist, ranked anyway: the watchlist is a floor, never a ceiling.',
    'early': 'Early radar: pre-token and below the floor.'
  };

  function sortedRows(list) {
    var key = state.sort, dir = state.dir;
    var val = function (r) {
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? -1 : r.age_days;
      if (key === 'name') return r.name.toLowerCase();
      return r.implied_value_usd;
    };
    return list.slice().sort(function (a, b) {
      var va = val(a), vb = val(b);
      if (va < vb) return -dir;
      if (va > vb) return dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }

  function writeHash() {
    var h = '#/';
    if (state.selected) h = '#/protocol/' + encodeURIComponent(state.selected);
    else if (state.tab === 'live') h = '#/live';
    else if (state.pins.length) h = '#/pin/' + state.pins.map(encodeURIComponent).join(',');
    else if (state.chain !== 'all') h = '#/chain/' + encodeURIComponent(state.chain);
    else if (state.category !== 'all') h = '#/filter/' + encodeURIComponent(state.category);
    if (location.hash !== h) history.replaceState(null, '', h);
  }

  function readHash() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/protocol\/(.+)$/);
    if (m) { state.selected = decodeURIComponent(m[1]); state.tab = 'pre-token'; return; }
    state.selected = null;
    m = h.match(/^#\/pin\/(.+)$/);
    if (m) {
      state.pins = m[1].split(',').map(decodeURIComponent).filter(function (s) { return rowBySlug(s); }).slice(0, 4);
      state.tab = 'pre-token';
      return;
    }
    m = h.match(/^#\/chain\/([^/]+)(?:\/pin\/(.+))?$/);
    if (m) {
      state.chain = decodeURIComponent(m[1]);
      if (m[2]) state.pins = m[2].split(',').map(decodeURIComponent).filter(function (s) { return rowBySlug(s); }).slice(0, 4);
      state.tab = 'pre-token';
      return;
    }
    m = h.match(/^#\/filter\/(.+)$/);
    if (m) { state.category = decodeURIComponent(m[1]); state.tab = 'pre-token'; return; }
    if (h === '#/live') { state.tab = 'live'; return; }
    state.tab = 'pre-token';
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'dot' }), el('b', { text: 'Token Launch Radar' })),
      el('div', { class: 'meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      ));
  }

  function hero() {
    var a = DATA.accounting;
    var excluded = a.excluded_pass_through + a.excluded_versioned + a.excluded_wrapped_name;
    var seg = function (n, cls, label) {
      return el('i', { class: cls, style: 'width:' + ((n / a.total) * 100).toFixed(2) + '%', title: label + ': ' + n });
    };
    var legend = function (cls, label, n) {
      return el('span', { class: 'legend' }, el('i', { class: cls }), label + ' ', el('b', { text: String(n) }));
    };
    return el('section', { class: 'hero' },
      el('div', null,
        el('h1', { text: a.total + ' protocols accounted for, ' + a.ranked + ' pre-token ranked by implied value' }),
        el('p', { html: 'Every protocol in the snapshot is counted once, below. The house watchlist is the floor, never the ceiling: its <strong>' + a.watchlist + ' / ' + a.watchlist + '</strong> protocols (at least <strong>' + fmtUsd(DATA.floor_usd) + '</strong> of TVL, no token on record) are all ranked, and so are the <strong>' + a.above_floor + '</strong> pre-token protocols above that floor the house list leaves out and the <strong>' + a.early + '</strong> below it on the early radar — <strong>' + a.ranked + ' rows</strong> by one model. Implied value is a claim about what a token would be worth if the record stayed as it is — not a prediction that one is issued, and not a price.' }),
        el('div', { class: 'accounting', role: 'img', 'aria-label': 'Accounting of all ' + a.total + ' protocols: ' + a.ranked + ' ranked pre-token, ' + a.live + ' already trade and are set aside, ' + excluded + ' excluded as pass-through or versioned products.' },
          seg(a.watchlist, 'seg-watch', 'Watchlist ranked'),
          seg(a.above_floor, 'seg-above', 'Above the floor, off the house list, ranked'),
          seg(a.early, 'seg-early', 'Early radar ranked'),
          seg(a.live, 'seg-live', 'Token already trades, set aside'),
          seg(excluded, 'seg-excluded', 'Excluded pass-through or versioned')
        ),
        el('div', { class: 'legends' },
          legend('seg-watch', 'Watchlist', a.watchlist),
          legend('seg-above', 'Above floor, off-list', a.above_floor),
          legend('seg-early', 'Early radar', a.early),
          legend('seg-live', 'Already trades, set aside', a.live),
          legend('seg-excluded', 'Excluded pass-through', excluded)
        ),
        el('p', { class: 'sub', text: 'Excluded: ' + a.excluded_pass_through + ' wrapped, staked or bridged pass-through products of tokens that already trade, ' + a.excluded_versioned + ' versioned pools, ' + a.excluded_wrapped_name + ' wrapped-name products. ' + a.watchlist + ' + ' + a.above_floor + ' + ' + a.early + ' + ' + a.live + ' + ' + excluded + ' = ' + a.total + '.' })
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { text: 'Watchlist covered' }), el('b', { text: a.watchlist + ' / ' + a.watchlist })),
        el('div', { class: 'stat' }, el('span', { text: 'Pre-token rows ranked' }), el('b', { text: String(a.ranked) })),
        el('div', { class: 'stat' }, el('span', { text: 'Above floor, off the house list' }), el('b', { text: String(a.above_floor) })),
        el('div', { class: 'stat' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(a.early) })),
        el('div', { class: 'stat' }, el('span', { text: 'Already trades, set aside' }), el('b', { text: String(a.live) })),
        el('div', { class: 'stat' }, el('span', { text: 'Excluded pass-through' }), el('b', { text: String(excluded) }))
      ));
  }

  function controls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; state.selected = null; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; state.selected = null; writeHash(); render(); });
    var chainCounts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
    var chains = Object.keys(chainCounts).sort(function (x, y) { return chainCounts[y] - chainCounts[x] || (x < y ? -1 : 1); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; state.selected = null; writeHash(); render(); });
    var sorts = [['implied', 'Implied value'], ['tvl', 'TVL'], ['growth', '7-day growth'], ['age', 'Age'], ['name', 'Name']];
    var sortSel = el('select', { id: 'sort', 'aria-label': 'Sort the board' },
      sorts.map(function (s) { return el('option', { value: s[0], text: s[1], selected: s[0] === state.sort ? 'selected' : null }); })
    );
    sortSel.addEventListener('change', function () { state.sort = sortSel.value; state.dir = state.sort === 'name' ? 1 : -1; render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token (' + DATA.board_size + ')', onclick: function () { state.tab = 'pre-token'; state.selected = null; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token (' + DATA.live_size + ')', onclick: function () { state.tab = 'live'; state.selected = null; writeHash(); render(); } });
    return el('div', { class: 'bar' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('label', { for: 'sort', text: 'Sort by' }), sortSel),
      el('div', { class: 'field' }, el('span', { text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' of ' + DATA.board_size + ' rows shown' : 'top ' + DATA.live.length + ' of ' + DATA.live_size + ' live-token protocols' })
    );
  }

  function sortHead(key, label, numeric) {
    var btn = el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } render(); } },
      label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ▼' : ' ▲' }) : null);
    return el('th', { scope: 'col', class: numeric ? 'num' : null }, btn);
  }

  function pinButton(r) {
    var pinned = state.pins.indexOf(r.slug) >= 0;
    var btn = el('button', {
      class: 'pin' + (pinned ? ' on' : ''), type: 'button',
      'aria-pressed': pinned ? 'true' : 'false',
      'aria-label': (pinned ? 'Unpin ' : 'Pin ') + r.name + ' for comparison',
      text: pinned ? 'Pinned' : 'Pin',
      onclick: function (e) {
        e.stopPropagation();
        if (pinned) state.pins = state.pins.filter(function (s) { return s !== r.slug; });
        else if (state.pins.length < 4) state.pins = state.pins.concat(r.slug);
        writeHash();
        render();
      }
    });
    btn.addEventListener('keydown', function (e) { e.stopPropagation(); });
    return btn;
  }

  function comparePanel() {
    var pinned = state.pins.map(rowBySlug).filter(Boolean);
    if (!pinned.length) return null;
    var cell = function (label, value) {
      return el('div', null, el('span', { text: label }), el('b', { text: value }));
    };
    return el('section', { class: 'panel compare', 'aria-label': 'Pinned protocols compared' },
      el('div', { class: 'compare-head' },
        el('h2', { text: 'Compare — ' + pinned.length + ' pinned' }),
        el('button', { class: 'back', type: 'button', text: 'Clear pins', onclick: function () { state.pins = []; writeHash(); render(); } })
      ),
      el('div', { class: 'compare-grid' }, pinned.map(function (r) {
        return el('article', { class: 'compare-card' },
          el('div', { class: 'name' }, el('b', { text: '#' + r.rank + ' ' + r.name }),
            el('span', { text: (r.category || 'Other') + ' · ' + SOURCE_LABEL[r.source] })),
          cell('Implied value', fmtUsd(r.implied_value_usd)),
          cell('TVL', fmtUsd(r.tvl_usd)),
          cell('7-day growth', fmtPct(r.change_7d)),
          cell('Age with no token', fmtAge(r.age_days)),
          cell('Category multiple', r.category_multiple.toFixed(2) + '×'),
          cell('Growth × maturity × breadth', r.growth_multiplier.toFixed(2) + ' × ' + r.maturity_multiplier.toFixed(2) + ' × ' + r.breadth_multiplier.toFixed(2)),
          cell('Chains', (r.chains || []).join(', ') || 'one chain'),
          el('button', { class: 'back', type: 'button', text: 'Open detail →', onclick: function () { state.selected = r.slug; writeHash(); render(); } })
        );
      }))
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); } })
      ));
    }
    var max = 0;
    DATA.rows.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var gc = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'aria-current': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { state.selected = r.slug; writeHash(); render(); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.selected = r.slug; writeHash(); render(); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'one chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + gc, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'value-cell' },
          el('div', { class: 'value-bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'tag src-' + r.source, title: SOURCE_NOTE[r.source], text: SOURCE_LABEL[r.source] })),
        el('td', null, pinButton(r))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { text: 'Pre-token protocols, strongest implied value first: watchlist, above-floor off-list and early rows in one ranking. Select a row for its model breakdown and farm plan; pin up to four to compare them.' }),
        el('thead', null, el('tr', null,
          sortHead('implied', 'Rank', true),
          sortHead('name', 'Protocol', false),
          sortHead('tvl', 'TVL', true),
          sortHead('growth', '7d', true),
          sortHead('age', 'Age', true),
          sortHead('implied', 'Implied value', true),
          el('th', { scope: 'col', text: 'Source' }),
          el('th', { scope: 'col', text: 'Compare' })
        )),
        tbody
      )));
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'tag live', text: 'trades' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'one chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'tag live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { text: 'Tokens already trading: ' + DATA.live_size + ' protocols set aside from the pre-token ranking, the largest ' + DATA.live.length + ' by market cap shown. Their market cap is a fact, not a model.' }),
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Status' }),
          el('th', { scope: 'col', text: 'Protocol' }),
          el('th', { scope: 'col', class: 'num', text: 'TVL' }),
          el('th', { scope: 'col', class: 'num', text: '7d' }),
          el('th', { scope: 'col', class: 'num', text: 'Market cap' }),
          el('th', { scope: 'col', text: 'Token' })
        )),
        tbody
      )));
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How the value model works' }),
      el('p', { html: 'Every row is scored by one function, <strong>impliedValueOf</strong>, from the snapshot figures alone. No protocol name is special-cased and no row is hand-picked.' }),
      el('div', { class: 'formula', text: 'implied = round( tvl_usd × categoryMultiple(category) × (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 × ' + m.growth_weight + ') × (0.70 + 0.30 × √(min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ')) × (1 + 0.02 × min(chains − 1, ' + m.breadth_max_chains + ')) )' }),
      el('dl', null,
        el('div', null, el('dt', { text: 'Category multiple' }), el('dd', { text: 'What a dollar of TVL is worth depends on the job: lending 0.38x, DEXs 0.30x, bridges 0.10x, exchanges 0.08x.' })),
        el('div', null, el('dt', { text: 'Growth' }), el('dd', { text: 'The 7-day TVL change, clamped so one freak week cannot decide the board.' })),
        el('div', null, el('dt', { text: 'Maturity' }), el('dd', { text: 'Age since first listing: fast early, flattening toward 1.00x after four years with no token.' })),
        el('div', null, el('dt', { text: 'Breadth' }), el('dd', { text: 'Up to 1.10x for protocols live on six or more chains.' }))
      ),
      el('p', { text: 'Coverage is accounting, not a shortlist: the board ranks the whole watchlist, every pre-token protocol above the floor the house list leaves out, and the early radar below it; the cover counts where all ' + DATA.accounting.total + ' snapshot protocols went, and each row is tagged with its source.' }),
      el('p', { text: '“Records no token” means DefiLlama records none for the protocol — it is not proof that no token exists. A protocol on this board may still have a token its DefiLlama record does not carry.' })
    );
  }

  function detailView(row) {
    var recomputed = impliedValueOf(row, DATA.model);
    var match = recomputed === row.implied_value_usd;
    var steps = row.farm_steps || [];
    return el('section', { class: 'panel detail', 'aria-labelledby': 'detail-title' },
      el('div', { class: 'detail-head' },
        el('div', null,
          el('button', { class: 'back', type: 'button', text: '← Back to the board', onclick: function () { state.selected = null; writeHash(); render(); } }),
          el('h2', { id: 'detail-title', text: 'Rank ' + row.rank + ' — ' + row.name }),
          el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'one chain') + ' · listed ' + (row.listed_at || 'on an unknown date') })
        ),
        el('span', { class: 'tag src-' + row.source, title: SOURCE_NOTE[row.source], text: SOURCE_LABEL[row.source] + ' · no token on record' })
      ),
      el('div', { class: 'grid' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: '7-day growth' }), el('b', { class: row.change_7d !== null && row.change_7d < 0 ? 'neg' : 'pos', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { text: row.category_multiple.toFixed(2) + '×' })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { text: row.growth_multiplier.toFixed(4) + '×' })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { text: row.maturity_multiplier.toFixed(4) + '×' })),
        el('div', null, el('span', { text: 'Breadth multiplier' }), el('b', { text: row.breadth_multiplier.toFixed(2) + '×' })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'check', text: 'impliedValueOf recomputes this row as ' + fmtUsd(recomputed) + (match ? ' — the same number board.json carries.' : ' — which differs from the board: the data would be stale.') + ' An estimate, not a price.' }),
      el('div', null,
        el('h3', { text: 'Farm plan — seven steps' }),
        el('ol', { class: 'steps' }, steps.map(function (s) {
          var at = s.indexOf(' Cost: ');
          var action = at >= 0 ? s.slice(0, at) : s;
          var tail = at >= 0 ? s.slice(at + 1) : '';
          return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
        }))
      ),
      el('p', { class: 'note', text: '“No token on record” means DefiLlama records none for ' + row.name + ' — not proof that no token exists. Never pay to claim an airdrop, and claim only from the link the protocol itself publishes.' })
    );
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'wrap' });
    shell.appendChild(header());
    var row = state.selected ? rowBySlug(state.selected) : null;
    if (row) {
      // Detail stands alone so the whole farm plan reads on one screen.
      shell.appendChild(detailView(row));
    } else {
      state.selected = null;
      shell.appendChild(hero());
      shell.appendChild(controls());
      if (state.tab === 'live') {
        shell.appendChild(liveTable());
      } else {
        var compare = comparePanel();
        if (compare) shell.appendChild(compare);
        shell.appendChild(boardTable());
        shell.appendChild(modelPanel());
      }
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
  }

  readHash();
  render();
  window.addEventListener('hashchange', function () { readHash(); render(); });
})();

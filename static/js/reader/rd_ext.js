// Reader preview extensions and authentication gate.
(function () {
  'use strict';
  var KEY = 'rdx_v1';
  var DB_URL = 'https://iyye-hayyam-default-rtdb.firebaseio.com/reader_ext.json';
  var root = document.documentElement;
  var gate = document.getElementById('rdxGate');
  var gateMsg = document.getElementById('rdxGateMsg');
  var signInBtn = document.getElementById('rdxSignInBtn');
  var gateSignOutBtn = document.getElementById('rdxGateSignOutBtn');
  var readerShell = document.getElementById('readerShell');
  var stream = document.getElementById('stream');
  var textPane = document.getElementById('textPane');
  var drawerRoot = document.getElementById('footnoteDrawerRoot');
  var MARK_RE = /[֑-ׇֽֿׁׂׅׄ]/;
  var MARKS_G = /[֑-ׇֽֿׁׂׅׄ]/g;
  var D = null;
  var lineToNote = {};
  var blockAfter = {};

  // ---------- small helpers ----------
  function get(k) { try { return localStorage.getItem(KEY + '.' + k); } catch (e) { return null; } }
  var warned = false;
  function put(k, v) {
    try { localStorage.setItem(KEY + '.' + k, v); }
    catch (e) {
      if (!warned) { warned = true; alert('This browser is not saving notes. They stay while the page is open; use Export before closing.'); }
    }
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, text, title) {
    var b = el('button', 'btn ' + cls, text);
    b.type = 'button';
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    return b;
  }
  function sync(fn) {
    var sc = window.ReaderApp && window.ReaderApp.getSyncController && window.ReaderApp.getSyncController();
    if (sc && sc.preserveAnchorAndRun) sc.preserveAnchorAndRun(fn); else fn();
  }
  function drawerOpen() { return !!(window.FootnoteDrawer && window.FootnoteDrawer.isOpen && window.FootnoteDrawer.isOpen()); }
  function narrow() {
    var mp = window.ReaderApp && window.ReaderApp.getMobilePager && window.ReaderApp.getMobilePager();
    return !!(mp && mp.isNarrow && mp.isNarrow());
  }

  // ---------- state ----------
  var nikOn = get('nik') === '1';
  var enOn = get('en') === '1';
  var sbsOn = get('layout') !== 'stacked';   // side by side unless turned off; a narrow text pane stays stacked
  var fnEnOn = enOn;
  var oursOn = get('ours') !== '0';
  var wasDrawerOpen = false;
  var bFnEn = null;
  var NOTES = [];
  try { NOTES = JSON.parse(get('notes') || '[]') || []; } catch (e) { NOTES = []; }
  function saveNotes() { put('notes', JSON.stringify(NOTES)); refreshCounts(); }

  // ---------- toolbar ----------
  var tools = document.querySelector('.bar-tools');
  var settingsWrap = document.getElementById('settingsWrap');
  var bNik = btn('rdx-tb', 'נִקּוּד', 'Niqqud on/off (N: tap to toggle, hold to peek)');
  var bEn = btn('rdx-tb', 'EN', 'English on/off (E: tap to toggle, hold panel to peek)');
  var bLay = btn('rdx-tb rdx-lay', '', 'English beside the Hebrew, or under it (L)');
  var bOurs = btn('rdx-tb', '◆', 'Our notes on/off: ◆ on the text, ◇ for a source');
  var bExp = btn('rdx-tb rdx-exp', '⤓ 💬 0', 'Export notes (JSON)');
  var bHelp = btn('rdx-tb rdx-helpbtn', '?', 'Keyboard shortcuts (?)');
  var bOut = btn('rdx-tb rdx-out', 'Sign out', 'Sign out');
  bOut.hidden = true;
  [bNik, bEn, bLay, bOurs, bExp, bHelp, bOut].forEach(function (b) { tools.insertBefore(b, settingsWrap); });

  var settingsPop = document.getElementById('settingsPop');
  var mirrors = [];
  if (settingsPop) {
    var grp = el('div', 'group rdx-popgroup');
    grp.setAttribute('role', 'group');
    grp.setAttribute('aria-label', 'Preview tools');
    [bNik, bEn, bLay, bOurs, bExp, bHelp, bOut].forEach(function (orig) {
      var m = btn('rdx-tb' + (orig === bLay ? ' rdx-lay' : ''), orig.textContent, orig.title);
      m.hidden = orig.hidden;
      m.addEventListener('click', function () { orig.click(); });
      mirrors.push([orig, m]);
      grp.appendChild(m);
    });
    settingsPop.appendChild(grp);
  }
  function syncMirrors() {
    mirrors.forEach(function (pair) {
      pair[1].textContent = pair[0].textContent;
      pair[1].hidden = pair[0].hidden;
      if (pair[0].hasAttribute('aria-pressed')) pair[1].setAttribute('aria-pressed', pair[0].getAttribute('aria-pressed'));
    });
  }
  var title = document.querySelector('.bar-title');
  if (title) title.appendChild(el('span', 'rdx-badge', 'Preview'));

  function setLayout(sbs) {
    sbsOn = sbs;
    put('layout', sbs ? 'sbs' : 'stacked');
    bLay.setAttribute('aria-pressed', sbs ? 'true' : 'false');
    syncMirrors();
    sync(function () { root.classList.toggle('rdx-sbs', sbs); });
  }
  function setNik(on) {
    nikOn = on;
    put('nik', on ? '1' : '0');
    bNik.setAttribute('aria-pressed', on ? 'true' : 'false');
    syncMirrors();
    sync(function () { applyAllNik(); });
  }
  function setFnEn(on) {
    fnEnOn = Boolean(on);
    drawerRoot.classList.toggle('rdx-fn-en-on', fnEnOn);
    drawerRoot.classList.toggle('rdx-fn-en-off', !fnEnOn);
    if (bFnEn) bFnEn.setAttribute('aria-pressed', fnEnOn ? 'true' : 'false');
    if (fnEnOn) {
      var box = drawerRoot.querySelector('.rdx-fn-en');
      var bodyEl = drawerRoot.querySelector('.fn-drawer-body');
      if (box && bodyEl) {
        var br = box.getBoundingClientRect();
        var vr = bodyEl.getBoundingClientRect();
        if (br.top >= vr.bottom - 20) {
          bodyEl.scrollTop += br.top - vr.top - 12;
        }
      }
    }
  }
  function setEn(on) {
    enOn = on;
    put('en', on ? '1' : '0');
    bEn.setAttribute('aria-pressed', on ? 'true' : 'false');
    syncMirrors();
    sync(function () { root.classList.toggle('rdx-noen', !on); });
    setFnEn(on);
  }
  bNik.setAttribute('aria-pressed', nikOn ? 'true' : 'false');
  bEn.setAttribute('aria-pressed', enOn ? 'true' : 'false');
  root.classList.toggle('rdx-noen', !enOn);
  bLay.setAttribute('aria-pressed', sbsOn ? 'true' : 'false');
  root.classList.toggle('rdx-sbs', sbsOn);
  bOurs.setAttribute('aria-pressed', oursOn ? 'true' : 'false');
  root.classList.toggle('rdx-noours', !oursOn);
  setFnEn(enOn);
  syncMirrors();
  bNik.addEventListener('click', function () { setNik(!nikOn); });
  bEn.addEventListener('click', function () { setEn(!enOn); });
  bLay.addEventListener('click', function () { setLayout(!sbsOn); });
  bOurs.addEventListener('click', function () {
    oursOn = !oursOn; put('ours', oursOn ? '1' : '0');
    bOurs.setAttribute('aria-pressed', oursOn ? 'true' : 'false'); syncMirrors();
    sync(function () { root.classList.toggle('rdx-noours', !oursOn); });
  });

  // ---------- niqqud on line spans ----------
  var nikInfo = new WeakMap();
  var nikStats = { applied: 0, mismatch: [] };
  function lineKey(span) {
    if (stream.contains(span)) return span.getAttribute('data-para') + '|' + span.getAttribute('data-line-idx');
    return span.getAttribute('data-para') + '|' + span.getAttribute('data-line-id');
  }
  // ---------- our own notes (◆ on the text, ◇ for a source) ----------
  // The sign itself is drawn by CSS, so the line's text (selection, copy, niqqud) is unchanged.
  function addOurs(span) {
    var list = D && D.ours && D.ours[lineKey(span)];
    if (!list) return;
    for (var i = list.length - 1; i >= 0; i--) {
      var w = document.createTreeWalker(span, NodeFilter.SHOW_TEXT), n, pos = 0;
      while ((n = w.nextNode()) && pos + n.data.length < list[i][0]) pos += n.data.length;
      if (!n) continue;
      var src = list[i][1].every(function (x) { return x.k === 'src'; });
      var b = el('button', 'rdx-our' + (src ? ' src' : ''));
      b.type = 'button';
      b.setAttribute('aria-label', src ? 'Our note: source' : 'Our note');
      b.rdxOurs = list[i][1];
      if (list[i][0] - pos < n.data.length) n.splitText(list[i][0] - pos);
      n.parentNode.insertBefore(b, n.nextSibling);
    }
  }
  var oursBox = el('div', 'rdx-pop rdx-ours');
  oursBox.hidden = true;
  oursBox.setAttribute('role', 'dialog');
  oursBox.setAttribute('aria-label', 'Our note');
  drawerRoot.appendChild(oursBox);
  var oursFrom = null;
  function closeOurs() { oursBox.hidden = true; if (oursFrom && document.contains(oursFrom)) oursFrom.focus(); oursFrom = null; }
  function link(l) { var a = el('a', null, l[0]); a.href = l[1]; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
  function openOurs(b) {
    oursBox.textContent = '';
    var head = el('div', 'rdx-pop-head');
    head.appendChild(el('span', 'rdx-pop-lbl', 'Our note, not in the print'));
    var x = btn('rdx-x', '✕', 'Close (Esc)'); x.addEventListener('click', closeOurs); head.appendChild(x);
    oursBox.appendChild(head);
    b.rdxOurs.forEach(function (n) {
      var d = el('div', 'rdx-our-n');
      if (n.k === 'src') {
        var h = el('p', null); h.appendChild(n.ok ? link(n.l[0]) : el('span', null, n.s));
        if (!n.ok) h.appendChild(el('span', 'rdx-unconf', 'Not confirmed'));
        d.appendChild(h);
        if (n.why) d.appendChild(el('p', 'rdx-our-s', n.why));
        if (n.t) d.appendChild(el('p', 'rdx-our-s', n.t));
      } else {
        if (n.k === 'hint') d.appendChild(el('p', 'rdx-our-s', n.ok ? 'On the mark inside the word' : 'On the mark inside the word. A suggestion, not yet reviewed.'));
        var t = el('p', n.k === 'defus' ? 'rdx-our-he' : null, n.t); t.setAttribute('dir', n.k === 'defus' ? 'rtl' : 'ltr'); d.appendChild(t);
        if (n.l && n.l.length) { var p = el('p', 'rdx-our-s'); n.l.forEach(function (l, i) { if (i) p.appendChild(document.createTextNode(' · ')); p.appendChild(link(l)); }); d.appendChild(p); }
      }
      oursBox.appendChild(d);
    });
    oursFrom = b; oursBox.hidden = false;
    var r = b.getBoundingClientRect(), w = oursBox.offsetWidth, h = oursBox.offsetHeight, y = r.bottom + 6;
    if (y + h > innerHeight - 12) y = Math.max(12, r.top - h - 6);
    oursBox.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left - w / 2)) + 'px'; oursBox.style.top = y + 'px';
    x.focus();
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target, b = t && t.closest && t.closest('.rdx-our');
    if (b) { ev.preventDefault(); ev.stopPropagation(); if (oursFrom === b) closeOurs(); else openOurs(b); }
    else if (!oursBox.hidden && !oursBox.contains(t)) { oursBox.hidden = true; oursFrom = null; }
  }, true);
  function prepNik(span) {
    span.setAttribute('data-rdxn', '1');
    addOurs(span);
    var v = D && D.niqqud ? D.niqqud[lineKey(span)] : null;
    if (!v) return;
    var nodes = [];
    var w = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = w.nextNode())) nodes.push(n);
    var plain = nodes.map(function (x) { return x.data; });
    if (plain.join('') !== v.replace(MARKS_G, '')) {
      nikStats.mismatch.push(lineKey(span));
      return;
    }
    var vow = [], p = 0;
    for (var i = 0; i < plain.length; i++) {
      var out = '';
      for (var c = 0; c < plain[i].length; c++) {
        out += v.charAt(p++);
        while (p < v.length && MARK_RE.test(v.charAt(p))) out += v.charAt(p++);
      }
      vow.push(out);
    }
    nikInfo.set(span, { nodes: nodes, plain: plain, vow: vow });
    nikStats.applied++;
    setSpanNik(span, nikOn);
  }
  function setSpanNik(span, on) {
    var info = nikInfo.get(span);
    if (!info) return;
    for (var i = 0; i < info.nodes.length; i++) {
      var want = on ? info.vow[i] : info.plain[i];
      if (info.nodes[i].data !== want) info.nodes[i].data = want;
    }
  }
  function allSpans() {
    var a = Array.prototype.slice.call(stream.querySelectorAll('.rline[data-rdxn]'));
    return a.concat(Array.prototype.slice.call(drawerRoot.querySelectorAll('.rline[data-rdxn]')));
  }
  function applyAllNik() { allSpans().forEach(function (s) { setSpanNik(s, nikOn); }); }

  // ---------- English rendering ----------
  function renderEn(container, text) {
    var s = String(text || '');
    var parts = s.split(/(\[\[fn:fn_\d+\]\])/g);
    parts.forEach(function (part) {
      var m = /^\[\[fn:(fn_\d+)\]\]$/.exec(part);
      if (m) {
        container.appendChild(el('sup', 'rdx-fnm', '(' + (D.fn_markers[m[1]] || '*') + ')'));
        return;
      }
      var bits = part.split(/\*\*([\s\S]+?)\*\*/g);
      for (var i = 0; i < bits.length; i++) {
        if (!bits[i]) continue;
        if (i % 2) container.appendChild(el('b', null, bits[i]));
        else container.appendChild(document.createTextNode(bits[i]));
      }
    });
  }
  function pagesLabel(pages) {
    if (!pages.length) return '';
    return pages.length === 1 ? 'p. ' + pages[0] : 'pp. ' + pages[0] + '–' + pages[pages.length - 1];
  }
  function makeEnBlock(bi) {
    var b = D.blocks[bi];
    var box = el('div', 'rdx-en');
    box.setAttribute('dir', 'ltr');
    box.setAttribute('lang', 'en');
    box.setAttribute('data-block', String(bi));
    if (!b.items.length) box.appendChild(el('p', 'rdx-pending', '(translation pending)'));
    fillItems(box, b);
    return box;
  }
  // One Hebrew paragraph = one English paragraph: its parts, which can end mid-sentence, are joined.
  function fillItems(box, b) {
    var one = b.groups.length === 1, p = null;
    b.items.forEach(function (it, j) {
      if (!p || !one) { p = el('p', 'rdx-en-p'); box.appendChild(p); }
      else p.appendChild(document.createTextNode(' '));
      var seg = el('span', 'rdx-seg'); seg.setAttribute('data-j', String(j));
      if (it.en) renderEn(seg, it.en);
      else { seg.className += ' rdx-pending'; seg.textContent = '(translation pending)'; }
      p.appendChild(seg);
    });
  }

  // ---------- decorate the stream as pages mount ----------
  function decorateStream() {
    if (!D) return;
    var blocks = stream.querySelectorAll('.para-block:not([data-rdx]), h1.chapter[data-para]:not([data-rdx])');
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      b.setAttribute('data-rdx', '1');
      var gid = b.getAttribute('data-para') || b.getAttribute('data-flow-para');
      if (!gid) continue;
      b.setAttribute('data-rdx-gid', gid);
      if (b.classList.contains('para-block')) {
        var cb = btn('rdx-cbtn', '💬', 'Comment on this paragraph');
        cb.setAttribute('data-rdx-id', gid);
        b.insertBefore(cb, b.firstChild);
      }
      var bi = blockAfter[gid];
      if (bi != null && !stream.querySelector('.rdx-en[data-block="' + bi + '"]')) {
        // The English stays outside .para-block: that element's height drives the scan sync.
        var pair = el('div', 'rdx-pair');
        b.parentNode.insertBefore(pair, b);
        pair.appendChild(b);
        pair.appendChild(makeEnBlock(bi));
      }
    }
    var spans = stream.querySelectorAll('.rline[data-line-id]:not([data-rdxn])');
    for (var j = 0; j < spans.length; j++) prepNik(spans[j]);
    if (blocks.length) refreshCounts();
  }

  // ---------- footnote drawer ----------
  var lastTrigger = null;
  function currentNoteId() {
    var s = drawerRoot.querySelector('.fn-para .rline[data-line-id]');
    return s ? lineToNote[s.getAttribute('data-line-id')] || null : null;
  }
  function decorateDrawer() {
    if (!D) return;
    var spans = drawerRoot.querySelectorAll('.rline[data-line-id]:not([data-rdxn])');
    for (var j = 0; j < spans.length; j++) prepNik(spans[j]);
    var firstPara = drawerRoot.querySelector('.fn-para');
    if (firstPara) {
      var body = firstPara.parentNode;
      if (!body.querySelector('.rdx-fn-en')) {
        var fns = [];
        body.querySelectorAll('.fn-para > .rline[data-line-id]').forEach(function (s) {
          var nid = lineToNote[s.getAttribute('data-line-id')];
          var fn = nid && D.notes[nid] && D.notes[nid].fn;
          if (fn && fns.indexOf(fn) < 0) fns.push(fn);
        });
        var box = el('div', 'rdx-en rdx-fn-en');
        box.setAttribute('dir', 'ltr');
        box.setAttribute('lang', 'en');
        var nid0 = currentNoteId();
        if (nid0 && D.notes[nid0] && D.notes[nid0].partial) {
          box.appendChild(el('p', 'rdx-pending', 'In the English source this note is part of note (' + (D.fn_markers[D.notes[nid0].fn] || '') + '); its English is shown here.'));
        }
        if (!fns.length) box.appendChild(el('p', 'rdx-pending', '(translation pending)'));
        fns.forEach(function (fn) {
          var p = el('p', 'rdx-en-p');
          if (D.fn_en[fn]) renderEn(p, D.fn_en[fn]);
          else { p.className += ' rdx-pending'; p.textContent = '(translation pending)'; }
          box.appendChild(p);
        });
        body.appendChild(box);
      }
    }
    var close = drawerRoot.querySelector('.fn-close-btn');
    if (close && !close.parentNode.querySelector('.rdx-fen')) {
      var actions = close.parentNode;
      var back = btn('fn-btn rdx-back', '↩ Back to text', 'Back to where this note is cited');
      bFnEn = btn('fn-btn rdx-fen', 'En.', 'En. — English translation (E)');
      bFnEn.title = 'English translation (E)';
      bFnEn.setAttribute('dir', 'ltr');
      bFnEn.setAttribute('aria-pressed', fnEnOn ? 'true' : 'false');
      var com = btn('fn-btn rdx-fcbtn', '💬', 'Comment on this note');
      actions.insertBefore(com, close);
      actions.insertBefore(bFnEn, com);
      actions.insertBefore(back, bFnEn);
      back.addEventListener('click', backToText);
      bFnEn.addEventListener('click', function () { setFnEn(!fnEnOn); });
      com.addEventListener('click', function () {
        var nid = currentNoteId();
        if (nid) openPop(noteTarget(nid), '', com.getBoundingClientRect());
      });
    }
    refreshCounts();
  }
  function backToText() {
    var nid = currentNoteId();
    var target = lastTrigger && document.contains(lastTrigger) ? lastTrigger : null;
    if (!target && nid && D && D.notes[nid] && D.notes[nid].ref) {
      target = stream.querySelector('.rline[data-line-id="' + D.notes[nid].ref + '"]');
    }
    if (window.FootnoteDrawer && window.FootnoteDrawer.close) window.FootnoteDrawer.close();
    if (!target) return;
    if (narrow()) { var t = document.getElementById('mobileTabText'); if (t) t.click(); }
    setTimeout(function () {
      target.scrollIntoView({ block: 'center' });
      target.classList.remove('rdx-flash'); void target.offsetWidth; target.classList.add('rdx-flash');
    }, 60);
  }
  stream.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest && ev.target.closest('[data-fn-trigger]');
    if (t) lastTrigger = t;
    var cb = ev.target && ev.target.closest && ev.target.closest('.rdx-cbtn');
    if (cb) {
      ev.stopPropagation();
      openPop(paraTarget(cb.getAttribute('data-rdx-id')), '', cb.getBoundingClientRect());
    }
  }, true);

  // ---------- notes / comments ----------
  function paraTarget(gid) {
    var g = (D && D.groups[gid]) || { pages: [0], start: '' };
    var neon = [];
    var b = D && D.blocks[g.block];
    if (b) b.items.forEach(function (it) { if (neon.indexOf(it.id) < 0) neon.push(it.id); });
    return { id: gid, kind: 'paragraph', page: g.pages[0], pages: g.pages, label: 'Paragraph ' + gid + ' · p. ' + g.pages.join('–'),
             start: g.start, neon: neon };
  }
  function noteTarget(nid) {
    var n = (D && D.notes[nid]) || {};
    return { id: 'note:' + nid, kind: 'footnote', page: n.page, label: 'Note (' + (n.marker || '') + ') · p. ' + n.page,
             start: '', neon: n.fn ? [n.fn] : [] };
  }
  function countFor(id) { return NOTES.filter(function (x) { return x.id === id; }).length; }
  function refreshCounts() {
    bExp.textContent = '⤓ 💬 ' + NOTES.length;
    syncMirrors();
    document.querySelectorAll('.rdx-cbtn').forEach(function (b) {
      var k = countFor(b.getAttribute('data-rdx-id'));
      b.textContent = k ? '💬' + k : '💬';
      b.classList.toggle('has', k > 0);
    });
    var fc = drawerRoot.querySelector('.rdx-fcbtn');
    if (fc) {
      var nid = currentNoteId();
      var k2 = nid ? countFor('note:' + nid) : 0;
      fc.textContent = k2 ? '💬' + k2 : '💬';
      fc.classList.toggle('has', k2 > 0);
    }
  }

  var pop = el('div', 'rdx-pop');
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Note');
  var popHead = el('div', 'rdx-pop-head');
  var popLbl = el('span', 'rdx-pop-lbl');
  var popClose = btn('rdx-x', '✕', 'Close (Esc)');
  popHead.appendChild(popLbl); popHead.appendChild(popClose);
  var popQuote = el('div', 'rdx-pop-quote'); popQuote.setAttribute('dir', 'rtl'); popQuote.setAttribute('lang', 'he');
  var popList = el('ul', 'rdx-pop-list');
  var popText = el('textarea', 'rdx-pop-text');
  popText.placeholder = 'Write a comment… (⌘↵ saves, Esc closes)';
  popText.setAttribute('dir', 'auto');
  var popFoot = el('div', 'rdx-pop-foot');
  var popSave = btn('rdx-save', 'Save', 'Save (⌘↵)');
  popFoot.appendChild(popSave);
  [popHead, popQuote, popList, popText, popFoot].forEach(function (x) { pop.appendChild(x); });
  drawerRoot.appendChild(pop);
  var popTarget = null;

  function renderPopList() {
    popList.textContent = '';
    NOTES.filter(function (x) { return x.id === popTarget.id; }).forEach(function (x) {
      var li = el('li');
      if (x.quote) { var q = el('span', 'rdx-q', '“' + x.quote + '”'); q.setAttribute('dir', 'rtl'); li.appendChild(q); }
      var t = el('span', 'rdx-t', x.text); t.setAttribute('dir', 'auto'); li.appendChild(t);
      li.appendChild(el('span', 'rdx-when', String(x.created || '').slice(0, 16).replace('T', ' ')));
      var d = btn('rdx-x', '✕', 'Delete this comment');
      d.addEventListener('click', function () {
        if (!confirm('Delete this comment?')) return;
        NOTES = NOTES.filter(function (y) { return y !== x; });
        saveNotes(); renderPopList();
      });
      li.appendChild(d);
      popList.appendChild(li);
    });
    popList.hidden = !popList.firstChild;
  }
  function openPop(target, quote, rect) {
    popTarget = target;
    popLbl.textContent = target.label;
    popQuote.textContent = quote || '';
    popQuote.hidden = !quote;
    popText.value = '';
    renderPopList();
    pop.hidden = false;
    var w = pop.offsetWidth, h = pop.offsetHeight;
    var x = rect ? rect.left : (innerWidth - w) / 2;
    var y = rect ? rect.bottom + 8 : innerHeight / 3;
    x = Math.max(12, Math.min(innerWidth - w - 12, x));
    if (y + h > innerHeight - 12) y = Math.max(12, (rect ? rect.top : innerHeight / 2) - h - 8);
    pop.style.left = x + 'px';
    pop.style.top = y + 'px';
    popText.focus();
  }
  function closePop() { pop.hidden = true; popTarget = null; }
  function savePop() {
    var t = popText.value.trim();
    if (t && popTarget) {
      NOTES.push({ id: popTarget.id, kind: popTarget.kind, page: popTarget.page, quote: popQuote.hidden ? '' : popQuote.textContent,
                   text: t, created: new Date().toISOString(), neon: popTarget.neon, start: popTarget.start });
      saveNotes();
    }
    closePop();
  }
  popSave.addEventListener('click', savePop);
  popClose.addEventListener('click', closePop);
  popText.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); savePop(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); }
  });

  bExp.addEventListener('click', function () {
    var items = NOTES.map(function (x) {
      return { id: x.id, kind: x.kind, page: x.page, quote: x.quote || '', quote_plain: (x.quote || '').replace(MARKS_G, ''),
               comment: x.text, time: x.created, english_ids: x.neon || [], hebrew_start: x.start || '' };
    });
    var data = { source: 'Iyye Hayyam preview', exported: new Date().toISOString(), count: items.length, comments: items };
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'iyye_preview_notes_' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });

  // ---------- English panel (E) ----------
  var enp = el('div', 'rdx-enp');
  enp.hidden = true;
  enp.setAttribute('dir', 'ltr');
  var enpHead = el('div', 'rdx-pop-head');
  var enpLbl = el('span', 'rdx-pop-lbl', 'English');
  var enpClose = btn('rdx-x', '✕', 'Close (E or Esc)');
  enpHead.appendChild(enpLbl); enpHead.appendChild(enpClose);
  var enpBody = el('div', 'rdx-enp-body'); enpBody.setAttribute('lang', 'en');
  enp.appendChild(enpHead); enp.appendChild(enpBody);
  document.body.appendChild(enp);
  enpClose.addEventListener('click', function () { openEnp(false); });
  var enpBlock = -1, lastSeg = '';

  function caretAt(x, y) {
    if (document.caretPositionFromPoint) { var p = document.caretPositionFromPoint(x, y); return p && { node: p.offsetNode, off: p.offset }; }
    if (document.caretRangeFromPoint) { var r = document.caretRangeFromPoint(x, y); return r && { node: r.startContainer, off: r.startOffset }; }
    return null;
  }
  function enPosFor(span, node, off) {
    var lp = D && D.line_pos ? D.line_pos[lineKey(span)] : null;
    if (!lp) return null;
    var frac = 0;
    if (node && span.contains(node)) {
      var r = document.createRange(); r.setStart(span, 0);
      try { r.setEnd(node, off); frac = r.toString().length / Math.max(1, span.textContent.length); } catch (e) { frac = 0; }
    }
    var b = D.blocks[lp[0]];
    if (!b || !b.items.length) return { bi: lp[0], j: 0, f: 0 };
    var pos = lp[1] + frac * lp[2];
    var j = 0;
    for (var i = 0; i < b.items.length; i++) if (b.items[i].w <= pos) j = i;
    var start = b.items[j].w, end = j + 1 < b.items.length ? b.items[j + 1].w : b.words;
    return { bi: lp[0], j: j, f: Math.max(0, Math.min(1, (pos - start) / Math.max(1, end - start))) };
  }
  function fillEnp(bi) {
    if (bi === enpBlock) return;
    enpBlock = bi; lastSeg = '';
    enpBody.textContent = '';
    var b = D && D.blocks[bi];
    if (!b) return;
    enpLbl.textContent = 'English · ' + pagesLabel(b.pages);
    fillItems(enpBody, b);
    if (!b.items.length) enpBody.appendChild(el('p', 'rdx-pending', '(translation pending)'));
  }
  function textRange(rootEl, a, z) {
    var w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT), pos = 0, r = document.createRange(), started = false, n;
    while ((n = w.nextNode())) {
      var L = n.data.length;
      if (!started && a <= pos + L) { r.setStart(n, Math.max(0, a - pos)); started = true; }
      if (started && z <= pos + L) { r.setEnd(n, Math.max(0, z - pos)); return r; }
      pos += L;
    }
    return started ? r : null;
  }
  function highlightEn(j, f) {
    var p = enpBody.querySelector('[data-j="' + j + '"]');
    if (!p) return;
    var txt = p.textContent, target = Math.round(f * txt.length);
    var NOEND = /(?:\b(?:R|Rabbi|Rab|ch|chap|p|pp|cf|ibid|no|nos|vol|fol|ff|v|vv|ed|i\.e|e\.g|viz|etc|[A-Z])\.|\(\?\))\s*$/;
    var re = /[^.;:?!]+[.;:?!]*["”’)\]]*\s*/g, segs = [], m;
    while ((m = re.exec(txt)) && m[0].length) {
      var prev = segs[segs.length - 1];
      if (prev && NOEND.test(txt.slice(prev[0], prev[1]))) prev[1] = re.lastIndex; else segs.push([m.index, re.lastIndex]);
    }
    var si = 0;
    for (var i = 0; i < segs.length; i++) { if (target < segs[i][1]) { si = i; break; } si = i; }
    var key = enpBlock + ':' + j + ':' + si;
    if (key === lastSeg) return;
    lastSeg = key;
    var r = segs.length ? textRange(p, segs[si][0], segs[si][1]) : null;
    if (r && window.CSS && CSS.highlights && window.Highlight) CSS.highlights.set('rdxmatch', new Highlight(r));
    var rb = (r || p).getBoundingClientRect(), bb = enpBody.getBoundingClientRect();
    enpBody.scrollTop += rb.top - bb.top - bb.height / 3;
  }
  function enpFromSpan(span, node, off) {
    var ep = enPosFor(span, node, off);
    if (!ep) return;
    fillEnp(ep.bi);
    highlightEn(ep.j, ep.f);
    stream.querySelectorAll('.rdx-cur').forEach(function (x) { x.classList.remove('rdx-cur'); });
    var blk = span.closest('.para-block, h1.chapter');
    if (blk) blk.classList.add('rdx-cur');
  }
  function openEnp(on) {
    enp.hidden = !on;
    root.classList.toggle('rdx-enp-open', on);
    if (on) {
      var t = targetBlock();
      var span = t && t.querySelector('.rline[data-line-id]');
      if (span) enpFromSpan(span, null, 0);
    } else {
      enpBlock = -1;
      stream.querySelectorAll('.rdx-cur').forEach(function (x) { x.classList.remove('rdx-cur'); });
      if (window.CSS && CSS.highlights) CSS.highlights.delete('rdxmatch');
    }
  }
  var mx = 0, my = 0, hovBlock = null, mtick = false;
  document.addEventListener('pointermove', function (e) {
    mx = e.clientX; my = e.clientY;
    var b = e.target && e.target.closest && e.target.closest('#stream .para-block, #stream h1.chapter');
    if (b) hovBlock = b;
    if (enp.hidden || mtick || !D) return;
    var span = e.target && e.target.closest && e.target.closest('#stream .rline[data-line-id]');
    if (!span) return;
    mtick = true;
    requestAnimationFrame(function () {
      mtick = false;
      var c = caretAt(mx, my);
      enpFromSpan(span, c && c.node, c && c.off);
    });
  }, { passive: true });
  document.addEventListener('selectionchange', function () {
    if (enp.hidden || !D) return;
    var sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.anchorNode) return;
    var e0 = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    var span = e0 && e0.closest && e0.closest('#stream .rline[data-line-id]');
    if (span) enpFromSpan(span, sel.anchorNode, sel.anchorOffset);
  });

  // ---------- help ----------
  var help = el('div', 'rdx-help');
  help.hidden = true;
  var card = el('div', 'rdx-help-card');
  card.setAttribute('dir', 'ltr');
  var hh = el('div', 'rdx-pop-head');
  hh.appendChild(el('b', null, 'Keyboard shortcuts'));
  var hClose = btn('rdx-x', '✕', 'Close');
  hh.appendChild(hClose);
  card.appendChild(hh);
  card.appendChild(el('p', 'rdx-help-note', 'Shortcuts act on the paragraph under the mouse, or where text is selected, or the top paragraph on screen.'));
  var tbl = el('table');
  [['N', 'Niqqud on/off (tap to toggle, hold to peek)'],
   ['E', 'English panel at the bottom (or toggle English inside an open footnote) — tap to toggle, hold to peek; highlights the sentence matching where you are in the Hebrew'],
   ['L', 'English beside the Hebrew, or under it (needs English on and a wide enough screen)'],
   ['C', 'Quick note here (select Hebrew first to quote it); ⌘↵ saves'],
   ['M', 'Printed scan on/off (on a phone: switch Text / Printed)'],
   ['?', 'This list'],
   ['Esc', 'Close whatever is open']].forEach(function (r) {
    var tr = el('tr'); var a = el('td'); a.appendChild(el('kbd', null, r[0])); tr.appendChild(a); tr.appendChild(el('td', null, r[1])); tbl.appendChild(tr);
  });
  card.appendChild(tbl);
  card.appendChild(el('p', 'rdx-help-note',
    'AI English draft and Dicta niqqud, both unreviewed. ' +
    'English is shown in blocks: each block ends where the Hebrew paragraphs and the English paragraphs end together, so it can cover several Hebrew paragraphs. ' +
    'Notes are kept in this browser only; use ⤓ 💬 to export them as JSON and send the file to the owner.'));
  help.appendChild(card);
  drawerRoot.appendChild(help);
  function showHelp(on) { help.hidden = !on; }
  bHelp.addEventListener('click', function () { showHelp(help.hidden); });
  hClose.addEventListener('click', function () { showHelp(false); });
  help.addEventListener('click', function (e) { if (e.target === help) showHelp(false); });

  // ---------- keyboard ----------
  function selBlock() {
    var sel = getSelection();
    if (sel && !sel.isCollapsed && sel.anchorNode) {
      var e0 = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      var b = e0 && e0.closest && e0.closest('#stream .para-block, #stream h1.chapter');
      if (b) return b;
    }
    return null;
  }
  function topBlock() {
    var top = textPane.getBoundingClientRect().top + 60;
    var all = stream.querySelectorAll('.para-block, h1.chapter');
    for (var i = 0; i < all.length; i++) if (all[i].getBoundingClientRect().bottom > top) return all[i];
    return all[0] || null;
  }
  function targetBlock() {
    var s = selBlock();
    if (s) return s;
    if (hovBlock && document.contains(hovBlock)) {
      var r = hovBlock.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) return hovBlock;
    }
    return topBlock();
  }
  function quickNote() {
    var sel = getSelection(), quote = '', rect = null;
    if (drawerOpen()) {
      var nid = currentNoteId();
      if (!nid) return;
      if (sel && !sel.isCollapsed && drawerRoot.contains(sel.anchorNode)) { quote = sel.toString().trim().slice(0, 400); rect = sel.getRangeAt(0).getBoundingClientRect(); }
      openPop(noteTarget(nid), quote, rect);
      return;
    }
    var b = targetBlock();
    if (!b) return;
    var gid = b.getAttribute('data-rdx-gid') || b.getAttribute('data-para') || b.getAttribute('data-flow-para');
    if (sel && !sel.isCollapsed && b.contains(sel.anchorNode)) { quote = sel.toString().trim().slice(0, 400); rect = sel.getRangeAt(0).getBoundingClientRect(); }
    openPop(paraTarget(gid), quote, rect || { left: mx || innerWidth / 2 - 200, top: my, bottom: (my || innerHeight / 3) + 12 });
  }
  function toggleScan() {
    if (narrow()) {
      var mp = window.ReaderApp.getMobilePager();
      var onScan = mp.getScreen && mp.getScreen() === 'scan';
      var t = document.getElementById(onScan ? 'mobileTabText' : 'mobileTabScan');
      if (t) t.click();
    } else {
      var s = document.getElementById('scanToggle');
      if (s) s.click();
    }
  }
  function typing(e) {
    var t = e.target;
    return t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type !== 'checkbox') || t.tagName === 'SELECT' || t.isContentEditable);
  }
  function externalModalOpen() {
    return !!(
      (window.ReaderFlag && window.ReaderFlag.isOpen && window.ReaderFlag.isOpen()) ||
      (window.MicroView && window.MicroView.isOpen && window.MicroView.isOpen())
    );
  }
  var HOLD_MS = 250;
  var holdKeys = {};
  function shortcutKey(e) {
    if (e.isComposing) return '';
    var k = (e.key || '').toLowerCase();
    if (k === 'n' || k === 'e' || k === 'c' || k === 'm' || k === 'l') return k;
    if (e.code === 'KeyN') return 'n';
    if (e.code === 'KeyE') return 'e';
    if (e.code === 'KeyC') return 'c';
    if (e.code === 'KeyM') return 'm';
    if (e.code === 'KeyL') return 'l';
    return '';
  }
  function releaseAllHolds(revert) {
    ['e', 'n'].forEach(function (k) {
      var st = holdKeys[k];
      if (!st) return;
      delete holdKeys[k];
      if (revert) st.restore(st.prev);
    });
  }
  document.addEventListener('keydown', function (e) {
    if (externalModalOpen()) return;
    if (e.key === 'Escape') {
      var closed = true;
      if (!help.hidden) showHelp(false);
      else if (!oursBox.hidden) closeOurs();
      else if (!pop.hidden) closePop();
      else if (!enp.hidden) { delete holdKeys.e; openEnp(false); }
      else closed = false;
      if (closed) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    if (!D || readerShell.hidden || typing(e)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!pop.hidden) return;
    var k = shortcutKey(e);
    var isHelpKey = e.key === '?' || (e.code === 'Slash' && e.shiftKey);
    if (!help.hidden && !isHelpKey) return;
    if (k === 'n' || k === 'e') {
      e.preventDefault();
      if (e.repeat) {
        if (holdKeys[k]) holdKeys[k].repeated = true;
        return;
      }
      if (holdKeys[k]) return;
      if (k === 'n') {
        var nSt = { prev: nikOn, startedAt: Date.now(), repeated: false, restore: setNik };
        holdKeys.n = nSt;
        setNik(!nikOn);
        nSt.startedAt = Date.now();
      } else if (drawerOpen()) {
        var feSt = { prev: fnEnOn, startedAt: Date.now(), repeated: false, restore: setFnEn };
        holdKeys.e = feSt;
        setFnEn(!fnEnOn);
        feSt.startedAt = Date.now();
      } else {
        var eSt = { prev: !enp.hidden, startedAt: Date.now(), repeated: false, restore: openEnp };
        holdKeys.e = eSt;
        openEnp(enp.hidden);
        eSt.startedAt = Date.now();
      }
      return;
    }
    if (e.repeat) return;
    if (k === 'c') quickNote();
    else if (k === 'm') { if (!drawerOpen()) toggleScan(); }
    else if (k === 'l') { if (enOn) setLayout(!sbsOn); }
    else if (isHelpKey) showHelp(help.hidden);
    else return;
    e.preventDefault();
  }, true);
  document.addEventListener('keyup', function (e) {
    var k = shortcutKey(e);
    if ((k !== 'n' && k !== 'e') || !holdKeys[k]) return;
    var st = holdKeys[k];
    delete holdKeys[k];
    if (st.repeated || (Date.now() - st.startedAt >= HOLD_MS)) {
      st.restore(st.prev);
    }
  }, true);
  window.addEventListener('blur', function () { releaseAllHolds(true); });

  // ---------- RTDB normalization ----------
  function toArr(v) {
    if (Array.isArray(v)) return v;
    if (!v || typeof v !== 'object') return [];
    var keys = Object.keys(v).filter(function (k) { return /^\d+$/.test(k); })
      .sort(function (a, b) { return Number(a) - Number(b); });
    if (!keys.length) return [];
    var out = [];
    for (var i = 0; i < keys.length; i++) out[Number(keys[i])] = v[keys[i]];
    return out;
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var rawBlocks = toArr(raw.blocks);
    var blocks = rawBlocks.map(function (b) {
      b = b || {};
      var rawItems = toArr(b.items);
      var items = rawItems.map(function (it) {
        it = it || {};
        return {
          id: it.id != null ? it.id : '',
          k: it.k != null ? it.k : 0,
          n: it.n != null ? it.n : 1,
          en: it.en !== undefined ? it.en : null,
          w: it.w != null ? it.w : 0
        };
      });
      return {
        groups: toArr(b.groups),
        after: b.after != null ? b.after : '',
        pages: toArr(b.pages),
        items: items,
        words: b.words != null ? b.words : 0
      };
    });

    var groups = {};
    var rawGroups = raw.groups && typeof raw.groups === 'object' ? raw.groups : {};
    Object.keys(rawGroups).forEach(function (gid) {
      var g = rawGroups[gid] || {};
      groups[gid] = {
        pids: toArr(g.pids),
        pages: toArr(g.pages),
        block: g.block != null ? g.block : 0,
        start: g.start != null ? g.start : ''
      };
    });

    var linePos = {};
    var rawPos = raw.line_pos && typeof raw.line_pos === 'object' ? raw.line_pos : {};
    Object.keys(rawPos).forEach(function (k) {
      linePos[k] = toArr(rawPos[k]);
    });

    var notes = {};
    var rawNotes = raw.notes && typeof raw.notes === 'object' ? raw.notes : {};
    Object.keys(rawNotes).forEach(function (nid) {
      var n = rawNotes[nid] || {};
      notes[nid] = {
        page: n.page != null ? n.page : 0,
        marker: n.marker !== undefined ? n.marker : null,
        fn: n.fn !== undefined ? n.fn : null,
        partial: !!n.partial,
        ref: n.ref !== undefined ? n.ref : null,
        lines: toArr(n.lines)
      };
    });

    return {
      built: raw.built != null ? raw.built : '',
      blocks: blocks,
      groups: groups,
      line_pos: linePos,
      niqqud: (raw.niqqud && typeof raw.niqqud === 'object') ? raw.niqqud : {},
      notes: notes,
      ours: (raw.ours && typeof raw.ours === 'object') ? raw.ours : {},
      fn_en: (raw.fn_en && typeof raw.fn_en === 'object') ? raw.fn_en : {},
      fn_markers: (raw.fn_markers && typeof raw.fn_markers === 'object') ? raw.fn_markers : {}
    };
  }

  // ---------- gate & boot ----------
  var pending = false;
  function schedule() {
    if (pending || !D) return;
    pending = true;
    setTimeout(function () { pending = false; decorateStream(); decorateDrawer(); }, 30);
  }
  new MutationObserver(schedule).observe(stream, { childList: true, subtree: true });
  new MutationObserver(function (muts) {
    var open = drawerOpen();
    if (open !== wasDrawerOpen) {
      wasDrawerOpen = open;
      if (open && !enp.hidden) openEnp(false);
      if (fnEnOn !== enOn) setFnEn(enOn);
    }
    for (var i = 0; i < muts.length; i++) {
      if (muts[i].type === 'childList') { schedule(); break; }
    }
  }).observe(drawerRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  function resetReaderDecorations() {
    allSpans().forEach(function (s) {
      setSpanNik(s, false);
      s.removeAttribute('data-rdxn');
    });
    document.querySelectorAll('.rdx-our').forEach(function (n) { n.remove(); });
    oursBox.hidden = true; oursBox.textContent = ''; oursFrom = null;
    stream.querySelectorAll('.rdx-en, .rdx-cbtn').forEach(function (n) { n.remove(); });
    stream.querySelectorAll('.rdx-pair').forEach(function (n) {
      while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n);
      n.remove();
    });
    stream.querySelectorAll('[data-rdx]').forEach(function (n) { n.removeAttribute('data-rdx'); n.removeAttribute('data-rdx-gid'); });
    drawerRoot.querySelectorAll('.rdx-fn-en').forEach(function (n) { n.remove(); });
    wasDrawerOpen = false;
    setFnEn(enOn);
    nikStats = { applied: 0, mismatch: [] };
    closePop();
    openEnp(false);
    showHelp(false);
  }

  function lockToGate(msg, showIn, showOut) {
    D = null;
    releaseAllHolds(false);
    blockAfter = {};
    lineToNote = {};
    resetReaderDecorations();
    readerShell.hidden = true;
    readerShell.inert = true;
    bOut.hidden = true;
    syncMirrors();
    gateMsg.textContent = msg;
    signInBtn.hidden = !showIn;
    gateSignOutBtn.hidden = !showOut;
    gate.hidden = false;
  }

  function showDenied() {
    lockToGate('This preview is not available to this account.', false, true);
  }

  function unlockWithData(raw) {
    D = normalizeData(raw);
    if (!D) {
      lockToGate('Unable to load preview.', false, true);
      return;
    }
    blockAfter = {};
    lineToNote = {};
    D.blocks.forEach(function (b, i) { blockAfter[b.after] = i; });
    Object.keys(D.notes).forEach(function (nid) {
      D.notes[nid].lines.forEach(function (l) { lineToNote[l] = nid; });
    });
    bOut.hidden = false;
    syncMirrors();
    gate.hidden = true;
    readerShell.hidden = false;
    readerShell.inert = false;
    schedule();
    requestAnimationFrame(function () {
      window.dispatchEvent(new Event('resize'));
      var sc = window.ReaderApp && window.ReaderApp.getSyncController && window.ReaderApp.getSyncController();
      if (sc && sc.resync) sc.resync();
    });
  }

  function getFreshToken(user, force) {
    if (force) return user.getIdToken(true);
    if (typeof user.getIdTokenResult === 'function') {
      return user.getIdTokenResult().then(function (res) {
        var exp = res && res.expirationTime ? Date.parse(res.expirationTime) : 0;
        var expired = !exp || exp <= Date.now() + 60000;
        return user.getIdToken(expired);
      }).catch(function () {
        return user.getIdToken(true);
      });
    }
    return user.getIdToken(false);
  }

  var loadSeq = 0;
  function loadForUser(user, forceRefresh, seq) {
    return getFreshToken(user, forceRefresh).then(function (token) {
      if (seq !== loadSeq) return null;
      return fetch(DB_URL + '?auth=' + encodeURIComponent(token), { cache: 'no-store' });
    }).then(function (res) {
      if (!res || seq !== loadSeq) return null;
      if (res.status === 401 && !forceRefresh) {
        return loadForUser(user, true, seq);
      }
      if (res.status === 401 || res.status === 403) {
        showDenied();
        return null;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json().then(function (data) {
        if (seq !== loadSeq) return;
        if (!data || typeof data !== 'object') {
          showDenied();
          return;
        }
        unlockWithData(data);
      });
    });
  }

  function initAuth() {
    var fb = window.firebase;
    if (!fb || typeof fb.auth !== 'function') {
      lockToGate('Unable to initialize sign-in.', false, false);
      return;
    }
    if ((!fb.apps || !fb.apps.length) && window.FIREBASE_CONFIG) {
      fb.initializeApp(window.FIREBASE_CONFIG);
    }
    var auth = fb.auth();

    function doSignOut() {
      loadSeq++;
      if (window.ReaderFlag && typeof window.ReaderFlag.clearAuthSession === 'function') {
        window.ReaderFlag.clearAuthSession();
      }
      auth.signOut().catch(function () {});
    }
    bOut.addEventListener('click', doSignOut);
    gateSignOutBtn.addEventListener('click', doSignOut);

    signInBtn.addEventListener('click', function () {
      var provider = new fb.auth.GoogleAuthProvider();
      if (typeof provider.setCustomParameters === 'function') {
        provider.setCustomParameters({ prompt: 'select_account' });
      }
      gateMsg.textContent = 'Signing in…';
      signInBtn.disabled = true;
      auth.signInWithPopup(provider).catch(function (err) {
        signInBtn.disabled = false;
        var code = err && err.code ? String(err.code) : '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          gateMsg.textContent = 'Sign in with Google to open this preview.';
        } else if (code === 'auth/popup-blocked') {
          gateMsg.textContent = 'Sign-in popup was blocked. Allow popups for this site and try again.';
        } else {
          gateMsg.textContent = 'Sign-in failed. Please try again.';
        }
      });
    });

    auth.onAuthStateChanged(function (user) {
      signInBtn.disabled = false;
      var seq = ++loadSeq;
      if (!user) {
        if (window.ReaderFlag && typeof window.ReaderFlag.clearAuthSession === 'function') {
          window.ReaderFlag.clearAuthSession();
        }
        lockToGate('Sign in with Google to open this preview.', true, false);
        return;
      }
      if (!user.emailVerified) {
        showDenied();
        return;
      }
      lockToGate('Loading…', false, true);
      loadForUser(user, false, seq).catch(function () {
        if (seq !== loadSeq) return;
        lockToGate('Unable to load preview.', false, true);
      });
    });
  }

  initAuth();

  window.ReaderExt = {
    stats: function () {
      return {
        niqqudLines: nikStats.applied,
        niqqudMismatch: nikStats.mismatch.slice(),
        notes: NOTES.length,
        englishBlocksShown: stream.querySelectorAll('.rdx-en').length
      };
    },
    normalize: normalizeData
  };
})();

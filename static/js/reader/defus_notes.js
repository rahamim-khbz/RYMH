/* Marks words where the text differs from the printed book. A tap shows what the print has.
   The sign is drawn by CSS on an empty button, so the text of the line (selection, copy, reports) is unchanged. */
(function () {
  'use strict';
  var stream = document.getElementById('stream');
  var drawer = document.getElementById('footnoteDrawerRoot');
  if (!stream || !window.fetch) return;
  var DATA = {}, from = null, at = null;

  var box = document.createElement('div');
  box.className = 'dn-pop'; box.id = 'dnPop'; box.hidden = true; box.dir = 'rtl'; box.lang = 'he';
  box.setAttribute('role', 'status');
  document.body.appendChild(box);

  function close(refocus) {
    if (box.hidden) return;
    box.hidden = true;
    if (from) { from.setAttribute('aria-expanded', 'false'); if (refocus && document.contains(from)) from.focus(); }
    from = null;
  }
  function open(b) {
    close(false);
    box.textContent = b.dnText;
    box.hidden = false; from = b; b.setAttribute('aria-expanded', 'true');
    var r = at = b.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, y = r.top - h - 8;
    if (y < 8) y = r.bottom + 8;
    box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    box.style.top = y + 'px';
  }
  function mark(span) {
    if (span.hasAttribute('data-dn')) return;
    span.setAttribute('data-dn', '1');
    var para = span.getAttribute('data-para');
    var list = DATA[para + '|' + span.getAttribute('data-line-id')];
    if (!list) return;
    var text = span.textContent;
    for (var i = list.length - 1; i >= 0; i--) {
      var end = list[i][0], word = list[i][1];
      if (text.slice(end - word.length, end) !== word) continue;   // the line changed since: no sign rather than a wrong one
      var w = document.createTreeWalker(span, NodeFilter.SHOW_TEXT), n, pos = 0;
      while ((n = w.nextNode()) && pos + n.data.length < end) pos += n.data.length;
      if (!n) continue;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'dn-mark'; b.dnText = 'בדפוס: ' + list[i][2];
      b.setAttribute('aria-label', 'נוסח הדפוס'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'dnPop');
      if (end - pos < n.data.length) n.splitText(end - pos);
      n.parentNode.insertBefore(b, n.nextSibling);
    }
  }
  function scan() {
    [stream, drawer].forEach(function (r) {
      if (r) r.querySelectorAll('[data-line-id]:not([data-dn])').forEach(mark);
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('.dn-mark');
    if (b) { e.preventDefault(); e.stopPropagation(); if (from === b) close(false); else open(b); }
    else if (!box.contains(e.target)) close(false);
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); e.stopImmediatePropagation(); close(true); }
  }, true);
  function moved() {   // the word went elsewhere: close; a small shift while the page settles does not count
    if (!from) return;
    var r = from.getBoundingClientRect();
    if (!document.contains(from) || Math.abs(r.top - at.top) > 24 || Math.abs(r.left - at.left) > 24) close(false);
  }
  window.addEventListener('resize', moved);
  document.addEventListener('scroll', moved, true);

  fetch('reader_data/defus_notes.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) {
    DATA = d || {};
    scan();
    var mo = new MutationObserver(scan);
    mo.observe(stream, { childList: true, subtree: true });
    if (drawer) mo.observe(drawer, { childList: true, subtree: true });
  }).catch(function () {});
})();

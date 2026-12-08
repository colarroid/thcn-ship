/* ==========================================================================
   The Hope Nation Church Scholarship page: behaviour
   1. Application window (upcoming / open / closed) from the real dates
   2. Offer row dots, FAQ accordion, sticky Apply bar, WhatsApp share
   3. Eligibility checker
   ========================================================================== */
(function () {
  'use strict';

  /* --- SETTINGS ------------------------------------------------------------
     APPLY_URL: where "Apply now" goes, the application form page (filled in by build.py).
     The application window comes from the server (/site-config.js, set by the
     APPLICATIONS_* environment variables), so the page, the form and the server
     always agree. The dates below are only a fallback.
       Opens  Mon 7 Dec 2026 00:00 WAT (UTC+1)
       Closes Mon 21 Dec 2026 23:59 WAT
     Preview any state by adding ?state=upcoming, ?state=open or ?state=closed
     to the page address.
     ------------------------------------------------------------------------ */
  var CFG = window.THNC_CONFIG || {};
  var APPLY_URL = '{{APPLY_URL}}';
  var OPENS_AT = CFG.opensAt || Date.UTC(2026, 11, 6, 23, 0, 0);
  var CLOSES_AT = CFG.closesAt || Date.UTC(2026, 11, 21, 22, 59, 59, 999);

  var root = document.getElementById('thnc-scholarship');
  if (!root) return;
  function $$(sel) { return [].slice.call(root.querySelectorAll(sel)); }

  /* Forces a state for testing (APPLICATIONS_FORCE_STATE on the server). Empty when live. */
  var FORCE_STATE = CFG.forceState || '';

  function getState() {
    var p = new URLSearchParams(window.location.search).get('state');
    if (p === 'upcoming' || p === 'open' || p === 'closed') return p;
    if (FORCE_STATE) return FORCE_STATE;
    var now = Date.now();
    if (now < OPENS_AT) return 'upcoming';
    return now <= CLOSES_AT ? 'open' : 'closed';
  }
  var state = getState();

  /* Dates in Lagos time, e.g. "Monday, 7 December 2026", from the configured window. */
  function lagos(t, opts) {
    return new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Africa/Lagos' }, opts)).format(new Date(t));
  }
  function longDate(t) {
    return lagos(t, { weekday: 'long' }) + ', ' + lagos(t, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  var OPENS_TEXT = 'Applications open on ' + longDate(OPENS_AT);
  function closesText() {
    if (lagos(Date.now(), { dateStyle: 'short' }) === lagos(CLOSES_AT, { dateStyle: 'short' })) return 'Applications close today at 11:59pm';
    return 'Applications close on ' + longDate(CLOSES_AT);
  }

  function applyHref(forWhat) {
    return APPLY_URL + (forWhat ? (APPLY_URL.indexOf('?') > -1 ? '&' : '?') + 'for=' + forWhat : '');
  }

  function applyWindowState() {
    $$('[data-when]').forEach(function (el) {
      el.hidden = el.getAttribute('data-when').split(' ').indexOf(state) === -1;
    });
    $$('[data-apply]').forEach(function (a) {
      if (state === 'closed') { a.hidden = true; return; }
      if (state === 'upcoming') {
        a.setAttribute('aria-disabled', 'true');
        a.removeAttribute('href');
        a.setAttribute('role', 'link');
        a.title = OPENS_TEXT;
      } else {
        a.setAttribute('href', applyHref(a.getAttribute('data-for')));
      }
    });
    $$('.window-status').forEach(function (pill) {
      pill.setAttribute('data-state', state);
      if (state === 'upcoming') pill.textContent = OPENS_TEXT;
      if (state === 'open') pill.textContent = closesText();
      if (state === 'closed') pill.textContent = 'Applications are now closed';
    });
  }

  /* --- Offer row dots (phones) --- */
  function initOfferRow() {
    var row = root.querySelector('#offer-row');
    var dots = $$('[data-offer-dot]');
    if (!row || !dots.length) return;
    var cards = [].slice.call(row.querySelectorAll('.sch-offer'));
    function update() {
      var left = row.getBoundingClientRect().left, best = 0, bestDist = Infinity;
      cards.forEach(function (c, i) {
        var d = Math.abs(c.getBoundingClientRect().left - left);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      dots.forEach(function (d, i) { d.classList.toggle('is-active', i === best); });
    }
    row.addEventListener('scroll', function () { window.requestAnimationFrame(update); }, { passive: true });
    dots.forEach(function (d, i) {
      d.addEventListener('click', function () { row.scrollTo({ left: cards[i].offsetLeft - cards[0].offsetLeft, behavior: 'smooth' }); });
    });
    update();
  }

  /* --- Documents: pick your group, tick each document as it's ready (nothing saved) --- */
  function initDocs() {
    var tabs = $$('.sch-seg [role="tab"]');
    var done = root.querySelector('[data-docs-done]');
    var total = root.querySelector('[data-docs-total]');
    var bar = root.querySelector('[data-docs-bar]');
    if (!tabs.length) return;
    function panel(t) { return document.getElementById(t.getAttribute('aria-controls')); }
    function count() {
      var p = panel(tabs.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; })[0]);
      var boxes = p.querySelectorAll('input[type="checkbox"]');
      var n = p.querySelectorAll('input:checked').length;
      done.textContent = n;
      total.textContent = boxes.length;
      bar.style.width = (boxes.length ? n / boxes.length * 100 : 0) + '%';
    }
    function select(t, focus) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', String(on));
        x.tabIndex = on ? 0 : -1;
        panel(x).hidden = !on;
      });
      if (focus) t.focus();
      count();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t); });
      t.addEventListener('keydown', function (e) {
        var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (j === null) return;
        e.preventDefault();
        select(tabs[(j + tabs.length) % tabs.length], true);
      });
    });
    root.querySelector('#docs').addEventListener('change', count);
    count();
  }

  /* --- FAQ: one open at a time --- */
  function initFaq() {
    var buttons = $$('.sch-faq__btn');
    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var willOpen = btn.getAttribute('aria-expanded') !== 'true';
        buttons.forEach(function (b) {
          b.setAttribute('aria-expanded', 'false');
          document.getElementById(b.getAttribute('aria-controls')).hidden = true;
        });
        if (willOpen) {
          btn.setAttribute('aria-expanded', 'true');
          document.getElementById(btn.getAttribute('aria-controls')).hidden = false;
        }
      });
    });
  }

  /* --- Sticky Apply bar (phones): shows after the hero button, hides again at the final call to action --- */
  function initSticky() {
    var bar = root.querySelector('#sticky-apply');
    var heroBtn = root.querySelector('#hero-apply');
    var cta = root.querySelector('#apply');
    if (!bar || !heroBtn || !('IntersectionObserver' in window)) return;
    var heroPassed = false, ctaVis = false;
    function update() { bar.classList.toggle('is-visible', heroPassed && !ctaVis); }
    /* only once the hero button has scrolled up out of view, not while it is still below */
    new IntersectionObserver(function (e) {
      heroPassed = !e[0].isIntersecting && e[0].boundingClientRect.top < 0; update();
    }).observe(heroBtn);
    if (cta) new IntersectionObserver(function (e) { ctaVis = e[0].isIntersecting; update(); }).observe(cta);
  }

  /* --- WhatsApp share --- */
  var SHARE_TEXT = 'The Hope Nation Church Scholarship 2026/2027 is open to 100L, DE 200L (Unilag) and 200L (Medilag) students: school fees, laptops, and internship & mentorship. Apply by 21 December: ';
  function initShare() {
    var link = window.location.href.split('#')[0].split('?')[0];
    $$('[data-share-wa]').forEach(function (a) {
      a.href = 'https://wa.me/?text=' + encodeURIComponent(SHARE_TEXT + link);
      a.target = '_blank';
      a.rel = 'noopener';
    });
  }

  /* --- Eligibility checker --- */
  var YES_NO = [{ value: 'Yes', label: 'Yes' }, { value: 'No', label: 'No' }];
  var QUESTIONS = [
    { id: 'level', label: 'Which describes you in the 2026/2027 session?', endsOn: ['neither'], options: [
      { value: 'unilag100', label: '100L at the University of Lagos' },
      { value: 'unilag_de200', label: '200L Direct Entry at the University of Lagos' },
      { value: 'medilag200', label: '200L at the College of Medicine (Idi-Araba)' },
      { value: 'neither', label: 'Neither' }
    ] },
    { id: 'registered', label: 'Are you registered for the 2026/2027 session?', endsOn: ['No'], options: YES_NO },
    { id: 'born_again', label: 'Are you a Christian? Are you born again?', endsOn: ['No'], options: YES_NO },
    { id: 'mentorship', label: 'Are you open to mentorship and discipleship?', endsOn: ['No'], options: YES_NO }
  ];

  function initChecker() {
    var dlg = root.querySelector('#checker');
    var form = root.querySelector('#checker-form');
    var result = root.querySelector('#checker-result');
    if (!dlg || !form) return;
    var opener = null;

    form.innerHTML = QUESTIONS.map(function (q) {
      var opts = q.options.map(function (o, i) {
        var id = 'chk-' + q.id + '-' + i;
        return '<div class="sch-choice"><input type="radio" name="chk-' + q.id + '" id="' + id + '" value="' + o.value + '">' +
               '<label for="' + id + '">' + o.label + '</label></div>';
      }).join('');
      return '<fieldset><legend>' + q.label + '</legend><div class="sch-choices' + (q.options.length <= 2 ? ' sch-choices--inline' : '') + '">' + opts + '</div></fieldset>';
    }).join('');

    function evaluate() {
      var missing = false, ends = false;
      QUESTIONS.forEach(function (q) {
        var el = form.querySelector('input[name="chk-' + q.id + '"]:checked');
        if (!el) { missing = true; return; }
        if (q.endsOn.indexOf(el.value) > -1) ends = true;
      });
      if (missing && !ends) { result.innerHTML = ''; return; }
      if (ends) {
        result.innerHTML = '<div class="sch-result sch-result--no"><h3>Not this year</h3>' +
          '<p>Thank you for your interest. Based on your answers, you are not eligible for this year’s scholarship.</p></div>';
        return;
      }
      var next;
      if (state === 'open') next = '<a class="sch-btn sch-btn--primary" href="' + applyHref() + '">Apply now</a>';
      else if (state === 'upcoming') next = '<p><strong>' + OPENS_TEXT + '.</strong> Come back then — it takes about 15 minutes.</p>';
      else next = '<p><strong>Applications are now closed.</strong></p>';
      result.innerHTML = '<div class="sch-result sch-result--yes"><h3>You can apply</h3>' +
        '<p>Based on your answers, you can apply for The Hope Nation Church Scholarship.</p>' + next + '</div>';
    }
    form.addEventListener('change', function () {
      evaluate();
      if (result.firstChild) result.scrollIntoView({ block: 'nearest' });
    });

    $$('[data-open-checker]').forEach(function (b) {
      b.addEventListener('click', function () {
        opener = b; form.reset(); result.innerHTML = '';
        if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      });
    });
    function close() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); if (opener) opener.focus(); }
    $$('[data-close-checker]').forEach(function (b) { b.addEventListener('click', close); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
  }

  function init() {
    applyWindowState();
    initOfferRow();
    initDocs();
    initFaq();
    initSticky();
    initShare();
    initChecker();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

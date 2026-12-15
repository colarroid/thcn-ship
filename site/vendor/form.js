/* ==========================================================================
   form.js  (v2)
   Renders and runs the application form from js/form-fields.js.

   Saving and sending:
     localStorage  hn2_draft   saved progress on this device (answers only, never files)
     HN.api (form-bridge.js)   duplicate check, document uploads and submit, to this site's server
   Each document starts uploading as soon as it is chosen, with its own progress bar; the step
   can't be continued (and the application can't be submitted) until every upload has finished.
   Chosen files are kept in memory only, so they are lost on reload by design.

   The form adapts to the student's ADMISSION ROUTE (Step 1) and to the
   OPPORTUNITIES they tick (Step 2). Steps and fields that don't apply are
   skipped, and the step counter ("Step 4 of 9") follows.

   Sections
     A. Helpers and state
     B. Conditions and validation
     C. Rendering a step
     D. Field behaviour (typing, ranking, uploads, counters)
     E. Navigation, saving and resuming
     F. Review, duplicate check, submit and confirmation
   ========================================================================== */
(function () {
  'use strict';

  var STEPS = window.HN_FORM.steps;
  var OPPS = window.HN_FORM.opportunities;
  var K_DRAFT = 'hn2_draft';
  var API = window.HN && window.HN.api;
  var busy = false;   /* a duplicate check or the submission is running */
  var PRIVACY_URL = 'https://thehopenation.church/';

  var root = document.getElementById('form-root');
  var st = {
    step: 0,
    answers: {},
    files: {},        /* id -> File (memory only) */
    fileNames: {},    /* id -> name, remembered in the draft so we can ask for a re-upload */
    fileErrors: {},
    uploads: {},      /* id -> { file, status: uploading | done | error, progress 0..1, error } */
    touched: {},
    saved: false,
    returnToReview: false
  };

  /* ====================================================================
     A. HELPERS
     ==================================================================== */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function q(sel, ctx) { return (ctx || root).querySelector(sel); }
  function qa(sel, ctx) { return [].slice.call((ctx || root).querySelectorAll(sel)); }
  function lsGet(k, fallback) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: ignore */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function pad(n, len) { n = String(n); while (n.length < len) n = '0' + n; return n; }
  function findField(id) {
    for (var i = 0; i < STEPS.length; i++)
      for (var j = 0; j < STEPS[i].fields.length; j++) if (STEPS[i].fields[j].id === id) return STEPS[i].fields[j];
    return null;
  }
  function wordCount(s) { return (String(s || '').trim().match(/\S+/g) || []).length; }
  function formatMoney(d) { return d ? '₦' + Number(d).toLocaleString('en-NG') : ''; }
  function groupDigits(d) { return String(d).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function keepState(href) { return window.HN ? window.HN.withState(href) : href; }
  function oppLabel(v) { var o = OPPS.filter(function (x) { return x.value === v; })[0]; return o ? o.label : v; }
  function ordinal(n) { return ['1st', '2nd', '3rd'][n - 1] || n + 'th'; }

  /* ====================================================================
     B. CONDITIONS AND VALIDATION
     ==================================================================== */
  function evalCond(c) {
    if (!c) return true;
    if (c.all) return c.all.every(evalCond);
    var v = st.answers[c.field];
    var arr = Array.isArray(v) ? v : [];
    if (c.is !== undefined) return v === c.is;
    if (c.isNot !== undefined) return v !== c.isNot;
    if (c.in) return c.in.indexOf(v) > -1;
    if (c.includes !== undefined) return arr.indexOf(c.includes) > -1;
    if (c.includesAny) return c.includesAny.some(function (x) { return arr.indexOf(x) > -1; });
    if (c.countAtLeast !== undefined) return arr.length >= c.countAtLeast;
    return true;
  }
  function isVisible(f) { return evalCond(f.showIf); }
  /* A field is required if marked required, or if its requiredIf condition holds
     (for example: shown to everyone on a route, but required only for one route). */
  function isReq(f) { return !!f.required || (!!f.requiredIf && evalCond(f.requiredIf)); }
  function stepVisible(s) { return evalCond(s.showIf); }
  function visibleSteps() { return STEPS.filter(stepVisible); }
  /* For the counter: until the student has chosen opportunities, assume every step may apply. */
  function countedSteps() {
    var o = st.answers.opportunities;
    return o && o.length ? visibleSteps() : STEPS;
  }
  function nextStepIndex(from) {
    for (var i = from + 1; i < STEPS.length; i++) if (stepVisible(STEPS[i])) return i;
    return STEPS.length - 1;
  }
  function prevStepIndex(from) {
    for (var i = from - 1; i >= 0; i--) if (stepVisible(STEPS[i])) return i;
    return 0;
  }

  var FILE_TYPES = {
    jpg: { exts: ['jpg', 'jpeg'], mimes: ['image/jpeg'], label: 'JPG' },
    png: { exts: ['png'], mimes: ['image/png'], label: 'PNG' },
    pdf: { exts: ['pdf'], mimes: ['application/pdf'], label: 'PDF' }
  };
  function acceptList(accept) {
    var labels = accept.map(function (a) { return FILE_TYPES[a].label; });
    return labels.length > 1 ? labels.slice(0, -1).join(', ') + ' or ' + labels[labels.length - 1] : labels[0];
  }
  function checkFile(f, file) {
    var vd = f.validation, ext = (file.name.split('.').pop() || '').toLowerCase(), ok = false;
    vd.accept.forEach(function (a) {
      var t = FILE_TYPES[a];
      if (t.exts.indexOf(ext) > -1 && (!file.type || t.mimes.indexOf(file.type) > -1)) ok = true;
    });
    if (!ok) return 'That file type isn’t accepted. Please upload a ' + acceptList(vd.accept) + ' file.';
    if (file.size > vd.maxMB * 1024 * 1024) {
      return 'That file is ' + (file.size / 1048576).toFixed(1) + 'MB, which is over the ' + vd.maxMB + 'MB limit. Please choose a smaller file.';
    }
    if (file.size === 0) return 'That file is empty. Please choose another one.';
    return '';
  }

  function validUrl(v) {
    var s = /^https?:\/\//i.test(v) ? v : 'https://' + v;
    try {
      var u = new URL(s);
      return /^https?:$/.test(u.protocol) && /\.[a-z]{2,}$/i.test(u.hostname);
    } catch (e) { return false; }
  }

  function syncRanking() {
    var ops = Array.isArray(st.answers.opportunities) ? st.answers.opportunities : [];
    var r = (Array.isArray(st.answers.ranking) ? st.answers.ranking : []).filter(function (x) { return ops.indexOf(x) > -1; });
    ops.forEach(function (o) { if (r.indexOf(o) < 0) r.push(o); });
    st.answers.ranking = r;
  }
  /* Opportunities in the order the student ranked them. */
  function rankedOpportunities() {
    var ops = Array.isArray(st.answers.opportunities) ? st.answers.opportunities : [];
    if (ops.length < 2) return ops.slice();
    syncRanking();
    return st.answers.ranking.slice();
  }

  /* Returns an error message, or '' when the field is fine (or hidden). */
  function validateField(f) {
    if (f.type === 'heading' || !isVisible(f)) return '';
    var vd = f.validation || {};

    if (f.type === 'file') {
      if (st.fileErrors[f.id]) return st.fileErrors[f.id];
      if (!st.files[f.id]) return isReq(f) ? 'Please upload this document.' : '';
      var up = currentUpload(f.id);
      if (up && up.status === 'uploading') return 'Please wait for this document to finish uploading.';
      if (up && up.status === 'error') return 'This document didn’t upload. Press “Try again”.';
      return '';
    }
    if (f.type === 'checkbox') {
      return isReq(f) && !st.answers[f.id] ? 'Please tick this box to continue.' : '';
    }
    if (f.type === 'checkboxes') {
      var picked = Array.isArray(st.answers[f.id]) ? st.answers[f.id] : [];
      return isReq(f) && !picked.length ? 'Please choose at least one.' : '';
    }
    if (f.type === 'ranking') {
      var ops = Array.isArray(st.answers.opportunities) ? st.answers.opportunities : [];
      var rk = Array.isArray(st.answers.ranking) ? st.answers.ranking : [];
      var same = ops.length === rk.length && ops.every(function (o) { return rk.indexOf(o) > -1; });
      return same ? '' : 'Please put your choices in order.';
    }

    var val = String(st.answers[f.id] == null ? '' : st.answers[f.id]).trim();
    if (!val) {
      if (!isReq(f)) return '';
      if (f.type === 'radio' || f.type === 'select') return 'Please choose an option.';
      if (f.type === 'tel') return 'Please enter a phone number.';
      if (f.type === 'email') return 'Please enter your email address.';
      return 'Please fill in this field.';
    }

    if (vd.phoneNG && !/^0\d{10}$/.test(val)) {
      return 'Enter a Nigerian phone number: 11 digits, starting with 0, for example 08012345678.';
    }
    if (vd.distinctPhone) {
      var mine = st.answers.phone || '';
      var other = vd.distinctPhone === 'other_phone' ? st.answers.guardian_phone : st.answers.other_phone;
      if (val === mine) return 'That is your own phone number. A referee must have a different number.';
      if (other && val === other) return 'Both referees have the same phone number. Please give two different numbers.';
    }
    if (vd.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) {
      return 'Enter a valid email address, for example name@example.com.';
    }
    if (vd.url && !validUrl(val)) {
      return 'Enter a valid link, for example https://instagram.com/yourname.';
    }
    if (vd.differsFrom && val === st.answers[vd.differsFrom]) {
      return 'Choose a different track from your first choice.';
    }
    if (vd.jamb && !/^[A-Za-z0-9]{8,20}$/.test(val.replace(/\s+/g, ''))) {
      return 'Enter your JAMB registration number: letters and numbers only, 8 to 20 characters.';
    }
    if (f.type === 'money') {
      if (!/^\d+$/.test(val)) return 'Enter numbers only, for example 180000.';
      if (vd.min !== undefined && Number(val) < vd.min) return 'Enter an amount greater than zero.';
      if (vd.lessOrEqualTo) {
        var total = String(st.answers[vd.lessOrEqualTo] || '');
        if (total && Number(val) > Number(total)) return 'This can’t be more than your total school fees (' + formatMoney(total) + ').';
      }
    }
    if (f.type === 'number') {
      var pattern = vd.integer ? /^\d+$/ : /^\d+(\.\d+)?$/;
      if (!pattern.test(val)) return vd.integer ? 'Enter a whole number, using digits only.' : 'Enter a number, for example 3.75.';
      if (vd.decimals !== undefined && (val.split('.')[1] || '').length > vd.decimals) return 'Use no more than ' + vd.decimals + ' decimal places.';
      var n = Number(val), dec = vd.decimals === 2;
      if ((vd.min !== undefined && n < vd.min) || (vd.max !== undefined && n > vd.max)) {
        return 'Enter a ' + (dec ? 'CGPA' : 'number') + ' between ' + (dec ? Number(vd.min).toFixed(2) : vd.min) + ' and ' + (dec ? Number(vd.max).toFixed(2) : vd.max) + '.';
      }
    }
    if (vd.maxLength && val.length > vd.maxLength) return 'Please keep this to ' + vd.maxLength + ' characters or fewer.';
    if (f.type === 'textarea') {
      var w = wordCount(val);
      if (vd.wordsMin && w < vd.wordsMin) return 'Please write at least ' + vd.wordsMin + ' words. You have written ' + w + '.';
      if (vd.wordsMax && w > vd.wordsMax) return 'Please keep this to ' + vd.wordsMax + ' words or fewer. You have written ' + w + '.';
    }
    return '';
  }

  function stepErrors(step) {
    var errs = [];
    step.fields.forEach(function (f) {
      var m = validateField(f);
      if (m) errs.push({ field: f, message: m });
    });
    return errs;
  }

  /* ====================================================================
     C. RENDERING A STEP
     ==================================================================== */
  function fid(f) { return 'fld-' + f.id; }

  function labelHtml(f, tag) {
    var req = isReq(f) ? '<span class="field__req" aria-hidden="true">*</span>' : '<span class="field__opt">(optional)</span>';
    if (f.id === 'matric_number') req = '<span class="field__opt">(if you have one)</span>';
    return '<' + tag + ' class="field__label"' + (tag === 'label' ? ' for="' + fid(f) + '"' : '') + '>' + esc(f.label) + ' ' + req + '</' + tag + '>';
  }

  function describedBy(f) {
    var ids = [];
    if (f.help) ids.push('help-' + f.id);
    ids.push('err-' + f.id);
    if (f.type === 'textarea') ids.push('count-' + f.id);
    return ids.join(' ');
  }

  function trackOptionsHtml(f, val) {
    var exclude = f.excludeValueOf ? st.answers[f.excludeValueOf] : null;
    return '<option value="">' + (isReq(f) ? 'Choose…' : 'No second choice') + '</option>' +
      f.options.filter(function (o) { return o.value !== exclude; })
        .map(function (o) { return '<option value="' + esc(o.value) + '"' + (val === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('');
  }

  function renderField(f) {
    var val = st.answers[f.id] == null ? '' : st.answers[f.id];
    var help = f.help ? '<p class="field__help" id="help-' + f.id + '">' + esc(f.help) + '</p>' : '';
    var err = '<p class="field__error" id="err-' + f.id + '" aria-live="polite"></p>';
    var wrapStart = '<div class="field" data-field="' + f.id + '"' + (isVisible(f) ? '' : ' hidden') + '>';
    var html = '';

    if (f.type === 'heading') {
      return '<div class="field field--heading" data-field="' + f.id + '"><h3 class="field-heading">' + esc(f.label) + '</h3>' + help + '</div>';
    } else if (f.type === 'radio') {
      var inline = f.options.length <= 3 && f.options.every(function (o) { return o.label.length < 20; });
      html = '<fieldset class="field__fieldset" aria-describedby="' + describedBy(f) + '"><legend class="field__label">' + esc(f.label) +
        ' ' + (isReq(f) ? '<span class="field__req" aria-hidden="true">*</span>' : '<span class="field__opt">(optional)</span>') + '</legend>' + help +
        '<div class="choices' + (inline ? ' choices--inline' : '') + '">' +
        f.options.map(function (o, i) {
          var id = fid(f) + '-' + i;
          return '<div class="choice"><input type="radio" name="' + f.id + '" id="' + id + '" value="' + esc(o.value) + '"' + (val === o.value ? ' checked' : '') + '>' +
                 '<label for="' + id + '">' + esc(o.label) + '</label></div>';
        }).join('') + '</div>' +
        (f.softNote ? '<p class="field__note" id="note-' + f.id + '" role="status"' + (val === f.softNote.on ? '' : ' hidden') + '>' + esc(f.softNote.text) + '</p>' : '') +
        '</fieldset>' + err;
    } else if (f.type === 'checkboxes') {
      var picked = Array.isArray(val) ? val : [];
      html = '<fieldset class="field__fieldset" aria-describedby="' + describedBy(f) + '"><legend class="field__label">' + esc(f.label) + ' <span class="field__req" aria-hidden="true">*</span></legend>' + help +
        '<div class="choices choices--opps">' +
        f.options.map(function (o, i) {
          var id = fid(f) + '-' + i;
          return '<div class="choice choice--check choice--opp"><input type="checkbox" name="' + f.id + '" id="' + id + '" value="' + esc(o.value) + '"' + (picked.indexOf(o.value) > -1 ? ' checked' : '') + '>' +
                 '<label for="' + id + '"><span class="choice__main">' + esc(o.label) + '</span><span class="choice__meta">' + esc(o.detail) + '</span></label></div>';
        }).join('') + '</div></fieldset>' + err;
    } else if (f.type === 'ranking') {
      html = '<div role="group" aria-labelledby="lbl-' + f.id + '"><span class="field__label" id="lbl-' + f.id + '">' + esc(f.label) + ' <span class="field__req" aria-hidden="true">*</span></span>' + help +
        '<div class="rank" data-rank-box></div><p class="visually-hidden" id="rank-live" role="status" aria-live="polite"></p></div>' + err;
    } else if (f.type === 'select') {
      var optionHtml = f.excludeValueOf
        ? trackOptionsHtml(f, val)
        : '<option value="">Choose…</option>' + f.options.map(function (o) { return '<option value="' + esc(o.value) + '"' + (val === o.value ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('');
      html = labelHtml(f, 'label') + help +
        '<select class="select" id="' + fid(f) + '" name="' + f.id + '" aria-describedby="' + describedBy(f) + '"' + (isReq(f) ? ' aria-required="true"' : '') + '>' + optionHtml + '</select>' + err;
    } else if (f.type === 'textarea') {
      html = labelHtml(f, 'label') + help +
        '<textarea class="textarea" id="' + fid(f) + '" name="' + f.id + '" rows="' + (f.rows || 6) + '" aria-describedby="' + describedBy(f) + '"' + (isReq(f) ? ' aria-required="true"' : '') + '>' + esc(val) + '</textarea>' +
        '<p class="counter" id="count-' + f.id + '"><span class="counter__dot" aria-hidden="true"></span><span class="counter__text"></span></p>' + err;
    } else if (f.type === 'checkbox') {
      var label = esc(f.label);
      if (f.linkText) label = label.replace(esc(f.linkText), '<a href="' + keepState(f.linkHref) + '" target="_blank" rel="noopener">' + esc(f.linkText) + '</a>');
      html = '<div class="choice choice--check"><input type="checkbox" id="' + fid(f) + '" name="' + f.id + '"' + (val ? ' checked' : '') + ' aria-describedby="err-' + f.id + '"' + (isReq(f) ? ' aria-required="true"' : '') + '>' +
             '<label for="' + fid(f) + '">' + label + (f.optional ? ' <span class="field__opt">(optional)</span>' : '') + '</label></div>' + err;
    } else if (f.type === 'file') {
      html = '<div role="group" aria-labelledby="lbl-' + f.id + '">' +
        '<span class="field__label" id="lbl-' + f.id + '">' + esc(f.label) + ' ' + (isReq(f) ? '<span class="field__req" aria-hidden="true">*</span>' : '<span class="field__opt">(optional)</span>') + '</span>' + help +
        '<div class="upload" data-upload="' + f.id + '"></div></div>' + err;
    } else {
      var type = f.type === 'money' || f.type === 'number' ? 'text' : f.type;
      var attrs = ' type="' + type + '" id="' + fid(f) + '" name="' + f.id + '" value="' + esc(f.type === 'money' ? groupDigits(val) : val) + '"' +
        ' aria-describedby="' + describedBy(f) + '"' + (isReq(f) ? ' aria-required="true"' : '') +
        (f.autocomplete ? ' autocomplete="' + f.autocomplete + '"' : ' autocomplete="off"') +
        (f.type === 'url' ? ' inputmode="url" autocapitalize="off" spellcheck="false"' : '') +
        (f.inputmode || f.type === 'money' ? ' inputmode="' + (f.inputmode || 'numeric') + '"' : '') +
        (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '');
      var input = '<input class="input"' + attrs + (f.sameAs && st.answers[f.id + '__same'] ? ' readonly' : '') + '>';
      if (f.type === 'money') input = '<div class="input-prefix"><span class="input-prefix__sym" aria-hidden="true">₦</span>' + input + '</div>';
      html = labelHtml(f, 'label') + help + input;
      if (f.sameAs) {
        html += '<div class="choice choice--check same-as"><input type="checkbox" id="same-' + f.id + '" name="' + f.id + '__same"' + (st.answers[f.id + '__same'] ? ' checked' : '') + '>' +
                '<label for="same-' + f.id + '">' + esc(f.sameAsLabel) + '</label></div>';
      }
      html += err;
    }
    return wrapStart + html + '</div>';
  }

  function progressHtml() {
    var step = STEPS[st.step], list = countedSteps();
    var n = Math.max(1, list.indexOf(step) + 1), total = list.length;
    var segs = '';
    for (var i = 1; i <= total; i++) segs += '<span class="progress__seg' + (i < n ? ' is-done' : (i === n ? ' is-current' : '')) + '"></span>';
    return '<div class="progress"><div class="progress__label"><span class="progress__step" id="progress-text">Step ' + n + ' of ' + total + '</span>' +
      (st.saved && st.step > 0 ? '<span class="saved-note" role="status">Your progress is saved</span>' : '') + '</div>' +
      '<div class="progress__bar" role="progressbar" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' + n + '" aria-valuetext="Step ' + n + ' of ' + total + ': ' + esc(step.title) + '" aria-labelledby="progress-text">' + segs + '</div></div>';
  }
  function updateProgress() {
    var p = q('.progress'); if (p) p.outerHTML = progressHtml();
  }

  function privacyHtml() {
    return '<p class="field__help" style="text-align:center;margin-top:16px">Your information is used only to assess applications and run the programme, in line with the Nigeria Data Protection Act 2023. ' +
           '<a href="' + PRIVACY_URL + '" target="_blank" rel="noopener">Read the privacy notice</a>.</p>';
  }

  function renderStep(focus) {
    var step = STEPS[st.step];
    var isLast = st.step === STEPS.length - 1;
    var html = progressHtml() +
      '<div id="error-summary-slot"></div>' +
      '<form id="step-form" novalidate>' +
      '<h2 class="step-heading" id="step-heading" tabindex="-1">' + esc(step.title) + '</h2>' +
      '<p class="step-why">' + esc(step.why) + '</p>' +
      (step.helper ? '<p class="step-helper">' + esc(step.helper) + '</p>' : '');

    if (step.review) html += reviewHtml();

    if (step.review) {
      html += '<div class="declarations"><h3>Declarations</h3>';
      step.fields.slice(0, 4).forEach(function (f) { html += renderField(f); });
      html += '<h3>Optional</h3>';
      step.fields.slice(4).forEach(function (f) { html += renderField(f); });
      html += '</div>';
    } else {
      step.fields.forEach(function (f) { html += renderField(f); });
    }

    var back = st.step > 0 || st.returnToReview;
    var backLabel = st.returnToReview ? 'Back to review' : 'Back';
    var nextLabel = isLast ? 'Submit application' : (st.returnToReview ? 'Save and return to review' : 'Continue');
    html += '<div class="form-nav">' +
      (back ? '<button type="button" class="btn btn--outline-dark" data-nav="back">' + backLabel + '</button>' : '') +
      '<button type="submit" class="btn btn--primary" data-nav="next" data-label="' + esc(nextLabel) + '">' + nextLabel + '</button></div></form>' + privacyHtml();

    root.innerHTML = '<div class="form-card">' + html + '</div>';

    qa('[data-field] textarea').forEach(function (t) { updateCounter(t.name); });
    qa('[data-upload]').forEach(function (u) { renderUpload(u.getAttribute('data-upload')); });
    updateNavForUploads();
    renderRanking();
    if (focus !== false) {
      var h = q('#step-heading'); if (h) h.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  /* ====================================================================
     D. FIELD BEHAVIOUR
     ==================================================================== */
  function showError(f, msg) {
    var wrap = q('[data-field="' + f.id + '"]');
    if (!wrap) return;
    var el = q('#err-' + f.id, wrap);
    if (el && el.textContent !== msg) el.textContent = msg;
    wrap.classList.toggle('field--invalid', !!msg);
    qa('input:not([type=file]):not([type=checkbox]),select,textarea', wrap).forEach(function (i) {
      if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
    });
    var cb = q('input[type=checkbox][name="' + f.id + '"]', wrap);
    if (cb) { if (msg) cb.setAttribute('aria-invalid', 'true'); else cb.removeAttribute('aria-invalid'); }
  }

  function updateCounter(id) {
    var f = findField(id), el = q('#count-' + id);
    if (!f || !el) return;
    var vd = f.validation || {}, w = wordCount(st.answers[id]);
    var range = vd.wordsMin ? vd.wordsMin + ' to ' + vd.wordsMax + ' words' : 'up to ' + vd.wordsMax + ' words';
    var ok = w >= (vd.wordsMin || 0) && w <= vd.wordsMax && (w > 0 || !vd.wordsMin);
    var bad = w > vd.wordsMax;
    el.classList.toggle('is-ok', ok && w > 0);
    el.classList.toggle('is-bad', bad);
    q('.counter__text', el).textContent = w + (w === 1 ? ' word' : ' words') + ' — ' + range + (ok && w > 0 ? ' (good)' : bad ? ' (too long)' : (vd.wordsMin && w > 0 && w < vd.wordsMin ? ' (keep going)' : ''));
  }

  function refreshVisibility() {
    STEPS[st.step].fields.forEach(function (f) {
      var wrap = q('[data-field="' + f.id + '"]');
      if (wrap) wrap.hidden = !isVisible(f);
    });
  }

  function syncWhatsapp() {
    if (st.answers['whatsapp__same']) {
      st.answers.whatsapp = st.answers.phone || '';
      var w = q('#fld-whatsapp'); if (w) w.value = st.answers.whatsapp;
    }
  }

  function sanitize(f, raw) {
    var v = raw;
    if (f.type === 'tel') v = v.replace(/\D/g, '').slice(0, 11);
    else if (f.type === 'money') v = v.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    else if (f.type === 'number') v = (f.validation && f.validation.integer) ? v.replace(/\D/g, '') : v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
    return v;
  }

  /* ---------- Ranking (up / down buttons, works on phones) ---------- */
  function renderRanking(focusId, dir) {
    var box = q('[data-rank-box]');
    if (!box) return;
    syncRanking();
    var list = st.answers.ranking || [];
    box.innerHTML = '<ol class="rank__list">' + list.map(function (v, i) {
      var name = oppLabel(v);
      return '<li class="rank__item" data-rank-item="' + v + '"><span class="rank__num" aria-hidden="true">' + (i + 1) + '</span>' +
        '<span class="rank__name">' + esc(name) + '<span class="rank__pos">' + ordinal(i + 1) + ' choice</span></span>' +
        '<span class="rank__btns">' +
        '<button type="button" class="rank__btn" data-rank-move="up" data-rank-id="' + v + '" aria-label="Move ' + esc(name) + ' up"' + (i === 0 ? ' disabled' : '') + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
        '<button type="button" class="rank__btn" data-rank-move="down" data-rank-id="' + v + '" aria-label="Move ' + esc(name) + ' down"' + (i === list.length - 1 ? ' disabled' : '') + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
        '</span></li>';
    }).join('') + '</ol>';
    if (focusId) {
      var btn = q('[data-rank-move="' + dir + '"][data-rank-id="' + focusId + '"]');
      if (btn && !btn.disabled) btn.focus();
      else { var other = q('[data-rank-id="' + focusId + '"]:not(:disabled)'); if (other) other.focus(); }
    }
  }

  function moveRank(id, dir) {
    syncRanking();
    var r = st.answers.ranking, i = r.indexOf(id), j = dir === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= r.length) return;
    var tmp = r[i]; r[i] = r[j]; r[j] = tmp;
    renderRanking(id, dir);
    var live = q('#rank-live');
    if (live) live.textContent = oppLabel(id) + ' is now your ' + ordinal(j + 1) + ' choice of ' + r.length + '.';
    scheduleSave();
  }

  function refreshSecondTrack() {
    var f = findField('track_second'), sel = q('#fld-track_second');
    if (!f || !sel) return;
    if (st.answers.track_second && st.answers.track_second === st.answers.track_first) st.answers.track_second = '';
    sel.innerHTML = trackOptionsHtml(f, st.answers.track_second);
    showError(f, '');
  }

  function onInput(e) {
    var t = e.target, name = t.name;
    if (!name) return;
    if (/__same$/.test(name)) return;
    var f = findField(name);
    if (!f || f.type === 'file') return;
    if (f.type === 'checkbox' || f.type === 'radio' || f.type === 'checkboxes') return; /* handled in change */

    var raw = t.value, clean = sanitize(f, raw);
    if (f.type === 'money') {
      var caret = t.selectionStart, digitsBefore = raw.slice(0, caret).replace(/\D/g, '').length;
      t.value = groupDigits(clean);
      var pos = 0, seen = 0;
      while (pos < t.value.length && seen < digitsBefore) { if (/\d/.test(t.value[pos])) seen++; pos++; }
      try { t.setSelectionRange(pos, pos); } catch (er) {}
    } else if (clean !== raw) {
      t.value = clean;
    }
    st.answers[name] = clean;
    if (name === 'phone') syncWhatsapp();
    if (f.type === 'textarea') updateCounter(name);
    /* Validate as they type once the field has been visited or already shows an error. */
    if (st.touched[name] || q('#err-' + name).textContent) showError(f, validateField(f));
    /* Fields that depend on this one */
    STEPS[st.step].fields.forEach(function (o) {
      var vd = o.validation || {};
      if ((vd.lessOrEqualTo === name || vd.distinctPhone) && o.id !== name && st.touched[o.id]) showError(o, validateField(o));
    });
    scheduleSave();
  }

  function onChange(e) {
    var t = e.target, name = t.name;
    if (!name) return;
    if (/__same$/.test(name)) {
      st.answers[name] = t.checked;
      var base = findField(name.replace('__same', ''));
      var input = q('#fld-' + base.id);
      if (t.checked) { input.readOnly = true; syncWhatsapp(); showError(base, validateField(base)); }
      else { input.readOnly = false; input.focus(); }
      scheduleSave();
      return;
    }
    var f = findField(name);
    if (!f) return;
    if (t.type === 'file') return;   /* uploads have their own handler */

    if (f.type === 'checkboxes') {
      var list = Array.isArray(st.answers[name]) ? st.answers[name].slice() : [];
      var at = list.indexOf(t.value);
      if (t.checked && at < 0) list.push(t.value);       /* tick order = starting rank order */
      if (!t.checked && at > -1) list.splice(at, 1);
      st.answers[name] = list;
      syncRanking();
      refreshVisibility();
      renderRanking();
      updateProgress();
      showError(f, validateField(f));
    } else if (f.type === 'checkbox') {
      st.answers[name] = t.checked;
      if (st.touched[name] || t.checked) showError(f, validateField(f));
    } else if (f.type === 'radio' || f.type === 'select') {
      st.answers[name] = t.value;
      showError(f, validateField(f));
      refreshVisibility();
      if (f.softNote) { var n = q('#note-' + f.id); if (n) n.hidden = t.value !== f.softNote.on; }
      if (name === 'track_first') refreshSecondTrack();
      if (name === 'track_second') showError(f, validateField(f));
    }
    scheduleSave();
  }

  function onBlur(e) {
    var t = e.target, name = t.name;
    if (!name || /__same$/.test(name)) return;
    var f = findField(name);
    if (!f || f.type === 'file' || f.type === 'radio' || f.type === 'checkboxes') return;
    st.touched[name] = true;
    showError(f, validateField(f));
  }

  /* ---------- Uploads ---------- */
  function renderUpload(id) {
    var f = findField(id), box = q('[data-upload="' + id + '"]');
    if (!box) return;
    var file = st.files[id], vd = f.validation;
    var accept = vd.accept.map(function (a) { return FILE_TYPES[a].exts.map(function (x) { return '.' + x; }).join(','); }).join(',') + ',' +
                 vd.accept.map(function (a) { return FILE_TYPES[a].mimes.join(','); }).join(',');
    var html = '';

    if (file) {
      var isImg = /^image\//.test(file.type);
      box.classList.add('is-filled');
      if (box._url) URL.revokeObjectURL(box._url);
      box._url = isImg ? URL.createObjectURL(file) : null;
      html += '<div class="upload__file">' +
        (isImg ? '<img class="upload__thumb" src="' + box._url + '" alt="Preview of ' + esc(file.name) + '">' : '<span class="upload__thumb" aria-hidden="true">PDF</span>') +
        '<div class="upload__meta"><p class="upload__name">' + esc(file.name) + '</p><p class="upload__size">' + (file.size / 1048576 < 0.1 ? Math.max(1, Math.round(file.size / 1024)) + 'KB' : (file.size / 1048576).toFixed(1) + 'MB') + '</p>' +
        '<button type="button" class="text-link" data-remove="' + id + '" aria-label="Remove ' + esc(f.label) + ': ' + esc(file.name) + '">Remove</button></div></div>' +
        '<div class="upload__status" id="upst-' + id + '"></div>';
    } else {
      box.classList.remove('is-filled');
      if (st.fileNames[id]) html += '<p class="upload__again" role="status">You added “' + esc(st.fileNames[id]) + '” earlier. Files aren’t kept when you leave the page, so please add it again.</p>';
      html += '<div class="upload__actions">' +
        '<button type="button" class="btn btn--outline-dark btn--small" data-pick="' + id + '">Choose a file</button>' +
        '<button type="button" class="btn btn--outline-dark btn--small only-touch" data-pick="' + id + '-cam">Take a photo</button></div>' +
        '<input class="visually-hidden" tabindex="-1" aria-hidden="true" type="file" name="' + id + '" id="file-' + id + '" accept="' + accept + '">' +
        '<input class="visually-hidden" tabindex="-1" aria-hidden="true" type="file" name="' + id + '" id="file-' + id + '-cam" accept="image/*" capture="' + (f.camera || 'environment') + '">';
    }
    box.innerHTML = html;
    renderUploadStatus(id);
  }

  /* ---------- Uploading each document as soon as it is chosen ---------- */
  var uploadSessionP = null;   /* one upload folder per page visit, asked for when the first document is chosen */
  function uploadSession() {
    if (!uploadSessionP) uploadSessionP = API.startUpload();
    return uploadSessionP;
  }
  /* The upload for the document currently chosen in this field (an old one, replaced or removed, doesn't count). */
  function currentUpload(id) {
    var u = st.uploads[id];
    return u && st.files[id] && u.file === st.files[id] ? u : null;
  }
  function startUpload(id) {
    var file = st.files[id];
    if (!API || !file) return;
    var u = st.uploads[id] = { file: file, status: 'uploading', progress: 0, error: '' };
    renderUploadStatus(id);
    var fld = findField(id); if (fld) showError(fld, '');   /* a retry clears the last try's error */
    updateNavForUploads();
    uploadSession().then(function (session) {
      return API.uploadFile(session, id, file, function (p) {
        if (st.uploads[id] === u) { u.progress = p; paintUploadProgress(id); }
      }).then(function (meta) {
        st.uploaded = st.uploaded || {};
        st.uploaded[id] = { file: file, meta: meta, uploadId: session };   /* submit sends this instead of uploading again */
        if (st.uploads[id] !== u) return;
        u.status = 'done'; u.progress = 1;
        uploadChanged(id);
      });
    }).catch(function (err) {
      uploadSessionP = null;   /* the next try asks for a fresh upload folder, in case this one expired */
      if (st.uploads[id] !== u) return;
      u.status = 'error';
      u.error = (err && err.message) || 'The upload didn’t finish. Please try again.';
      uploadChanged(id);
    });
  }
  function uploadChanged(id) {
    renderUploadStatus(id);
    var f = findField(id);
    if (f) showError(f, validateField(f));
    updateNavForUploads();
  }
  function renderUploadStatus(id) {
    var el = q('#upst-' + id), box = q('[data-upload="' + id + '"]');
    if (!el || !box) return;
    var u = currentUpload(id), f = findField(id);
    box.classList.toggle('is-uploading', !!u && u.status === 'uploading');
    box.classList.toggle('is-failed', !!u && u.status === 'error');
    if (!u) { el.innerHTML = ''; return; }
    if (u.status === 'uploading') {
      var pc = Math.round(u.progress * 100);
      el.innerHTML = '<div class="upload__bar" role="progressbar" aria-label="Uploading ' + esc(f.label) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pc + '"><span style="width:' + pc + '%"></span></div>' +
        '<p class="upload__state">Uploading… <span class="upload__pc">' + pc + '%</span> <span class="upload__keep">Please keep this page open.</span></p>';
    } else if (u.status === 'done') {
      el.innerHTML = '<p class="upload__state upload__state--done" role="status"><span aria-hidden="true">✓</span> Uploaded</p>';
    } else {
      el.innerHTML = '<p class="upload__state upload__state--error" role="alert">' + esc(u.error) + '</p>' +
        '<button type="button" class="btn btn--outline-dark btn--small" data-retry="' + id + '">Try again</button>';
    }
  }
  function paintUploadProgress(id) {
    var u = currentUpload(id), el = q('#upst-' + id);
    if (!u || !el) return;
    var pc = Math.round(u.progress * 100), bar = q('.upload__bar', el), pcEl = q('.upload__pc', el);
    if (bar) { bar.setAttribute('aria-valuenow', pc); q('span', bar).style.width = pc + '%'; }
    if (pcEl) pcEl.textContent = pc + '%';
  }
  /* Continue / Submit stays locked while a document on this step is still uploading. */
  function updateNavForUploads() {
    var b = q('#step-form [data-nav="next"]');
    if (!b || busy) return;
    var uploading = STEPS[st.step].fields.some(function (f) {
      var u = f.type === 'file' && isVisible(f) && currentUpload(f.id);
      return u && u.status === 'uploading';
    });
    if (uploading) {
      b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = 'Uploading documents…';
    } else if (b.getAttribute('aria-busy') === 'true') {
      b.disabled = false; b.removeAttribute('aria-busy'); b.textContent = b.getAttribute('data-label') || 'Continue';
    }
  }

  function setFile(id, file) {
    var f = findField(id);
    var msg = checkFile(f, file);
    if (msg) {
      st.fileErrors[id] = msg;
    } else {
      delete st.fileErrors[id];
      st.files[id] = file;
      st.fileNames[id] = file.name;
    }
    renderUpload(id);
    if (!msg) startUpload(id);
    showError(f, validateField(f));
    scheduleSave();
  }

  function onFileChange(e) {
    var t = e.target;
    if (t.type !== 'file' || !t.files || !t.files[0]) return;
    setFile(t.name, t.files[0]);
  }

  function onClick(e) {
    var mv = e.target.closest('[data-rank-move]');
    if (mv) { moveRank(mv.getAttribute('data-rank-id'), mv.getAttribute('data-rank-move')); return; }
    var retry = e.target.closest('[data-retry]');
    if (retry) { startUpload(retry.getAttribute('data-retry')); return; }
    var pick = e.target.closest('[data-pick]');
    if (pick) { var inp = q('#file-' + pick.getAttribute('data-pick')); if (inp) inp.click(); return; }
    var rm = e.target.closest('[data-remove]');
    if (rm) {
      var id = rm.getAttribute('data-remove'), f = findField(id);
      delete st.files[id]; delete st.fileNames[id]; delete st.fileErrors[id]; delete st.uploads[id];
      renderUpload(id);
      updateNavForUploads();
      showError(f, '');
      var again = q('[data-pick="' + id + '"]'); if (again) again.focus();
      scheduleSave();
      return;
    }
    var edit = e.target.closest('[data-edit]');
    if (edit) { e.preventDefault(); st.returnToReview = true; goTo(Number(edit.getAttribute('data-edit'))); return; }
    var nav = e.target.closest('[data-nav="back"]');
    if (nav) { goTo(st.returnToReview ? STEPS.length - 1 : prevStepIndex(st.step)); st.returnToReview = false; return; }
    var fix = e.target.closest('[data-focus-field]');
    if (fix) { e.preventDefault(); focusField(fix.getAttribute('data-focus-field')); }
  }

  function focusField(id) {
    var wrap = q('[data-field="' + id + '"]');
    if (!wrap) return;
    var target = q('input:not([type=file]):not([readonly]),select,textarea,button[data-pick],button[data-rank-move]', wrap);
    if (target) { target.focus(); target.scrollIntoView({ block: 'center' }); }
  }

  /* ====================================================================
     E. NAVIGATION, SAVING AND RESUMING
     ==================================================================== */
  var saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { if (st.saved) saveDraft(); }, 500);
  }
  function saveDraft() {
    lsSet(K_DRAFT, { answers: st.answers, fileNames: st.fileNames, step: st.step, returnToReview: st.returnToReview, savedAt: Date.now() });
    st.saved = true;
  }
  function clearDraft() { lsDel(K_DRAFT); st.saved = false; }

  function goTo(idx) {
    st.step = Math.max(0, Math.min(STEPS.length - 1, idx));
    if (st.saved) saveDraft();
    renderStep();
  }

  function showErrorSummary(errs) {
    var slot = q('#error-summary-slot');
    slot.innerHTML = '<div class="form-error-summary" role="alert" tabindex="-1" id="error-summary"><p style="margin:0">Please fix ' + errs.length + (errs.length === 1 ? ' thing' : ' things') + ' before you continue:</p><ul>' +
      errs.map(function (e) {
        var label = e.field.label || 'This box';
        return '<li><a href="#fld-' + e.field.id + '" data-focus-field="' + e.field.id + '">' + esc(label.length > 70 ? label.slice(0, 67) + '…' : label) + '</a>: ' + esc(e.message) + '</li>';
      }).join('') + '</ul></div>';
    var s = q('#error-summary'); if (s) { s.focus(); s.scrollIntoView({ block: 'center' }); }
  }

  /* After finishing an edited step, send the student to any step that now
     needs answers (for example after adding a laptop), otherwise to review. */
  function nextAfterEdit() {
    for (var i = 0; i < STEPS.length - 1; i++) {
      if (i !== st.step && stepVisible(STEPS[i]) && stepErrors(STEPS[i]).length) return i;
    }
    return STEPS.length - 1;
  }

  function onSubmitStep(e) {
    e.preventDefault();
    var step = STEPS[st.step];
    var errs = stepErrors(step);
    step.fields.forEach(function (f) { st.touched[f.id] = true; showError(f, validateField(f)); });
    if (errs.length) { showErrorSummary(errs); return; }
    var slot = q('#error-summary-slot'); if (slot) slot.innerHTML = '';

    if (step.gate) {
      var ended = step.fields.some(function (f) { return f.endsOn.indexOf(st.answers[f.id]) > -1; });
      if (ended) { renderNotEligible(); return; }
    }
    if (step.review) { submitApplication(); return; }
    if ((step.id === 'about' || step.id === 'studies') && API) {
      if (busy) return;
      busy = true; setNavBusy('Checking…');
      /* The server checks again when the application is submitted, so a network problem here only skips the early warning. */
      API.checkDuplicate(identity()).then(function (dup) {
        busy = false;
        if (dup) renderDuplicate(); else goToNextStep();
      }, function () { busy = false; goToNextStep(); });
      return;
    }
    goToNextStep();
  }

  function setNavBusy(label) {
    var b = q('#step-form [data-nav="next"]');
    if (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = label; }
  }

  function goToNextStep() {
    st.saved = true;
    var next;
    if (st.returnToReview) {
      next = nextAfterEdit();
      if (next === STEPS.length - 1) st.returnToReview = false;
    } else {
      next = nextStepIndex(st.step);
    }
    st.step = next;
    saveDraft();
    renderStep();
  }

  function renderNotEligible() {
    clearDraft();
    root.innerHTML = '<div class="form-card"><div class="notice notice--info" role="status"><h2 id="gate-heading" tabindex="-1">Not eligible this year</h2>' +
      '<p>Thank you for your interest. Based on your answers, you are not eligible for this year’s scholarship.</p></div>' +
      '<div class="btn-row"><a class="btn btn--primary" href="' + keepState('index.html') + '">Back to the scholarship page</a>' +
      '<button type="button" class="btn btn--outline-dark" id="change-answers">Change my answers</button></div></div>' + privacyHtml();
    q('#gate-heading').focus(); window.scrollTo(0, 0);
    q('#change-answers').addEventListener('click', function () { st.step = 0; renderStep(); });
  }

  function askResume(draft) {
    var when = new Date(draft.savedAt).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    var hasFiles = Object.keys(draft.fileNames || {}).length > 0;
    var saved = { answers: draft.answers || {} };
    var oldAnswers = st.answers; st.answers = saved.answers;
    var list = countedSteps(), pos = Math.max(1, list.indexOf(STEPS[Math.min(draft.step || 0, STEPS.length - 1)]) + 1), total = list.length;
    st.answers = oldAnswers;
    root.innerHTML = '<div class="form-card"><div class="notice notice--info" role="region" aria-labelledby="resume-h"><h2 id="resume-h" tabindex="-1">Welcome back</h2>' +
      '<p>We saved your application on this device (' + esc(when) + '), at Step ' + pos + ' of ' + total + '.' +
      (hasFiles ? ' Your uploaded files aren’t kept when you leave the page, so you will be asked to add them again.' : '') + '</p></div>' +
      '<div class="btn-row"><button type="button" class="btn btn--primary" id="resume-yes">Continue where you left off</button>' +
      '<button type="button" class="btn btn--outline-dark" id="resume-no">Start again</button></div></div>';
    q('#resume-yes').addEventListener('click', function () {
      st.answers = draft.answers || {}; st.fileNames = draft.fileNames || {};
      st.step = Math.min(draft.step || 0, STEPS.length - 1); st.saved = true; st.returnToReview = !!draft.returnToReview;
      applyForParam(true);
      renderStep();
    });
    q('#resume-no').addEventListener('click', function () {
      clearDraft(); st.answers = {}; st.fileNames = {}; st.step = 0;
      applyForParam(false);
      renderStep();
    });
    q('#resume-h').focus({ preventScroll: true });
  }

  /* ?for=fees | laptop | internship pre-ticks that opportunity in Step 2. */
  function applyForParam(mergeIfPresent) {
    var want = new URLSearchParams(window.location.search).get('for');
    if (!want || !OPPS.some(function (o) { return o.value === want; })) return;
    var list = Array.isArray(st.answers.opportunities) ? st.answers.opportunities.slice() : [];
    if (list.indexOf(want) < 0) list.unshift(want);
    st.answers.opportunities = list;
    syncRanking();
  }

  /* ====================================================================
     F. REVIEW, DUPLICATES, SUBMIT AND CONFIRMATION
     ==================================================================== */
  function displayValue(f) {
    var v = st.answers[f.id];
    if (f.type === 'file') return st.files[f.id] ? st.files[f.id].name : '';
    if (f.type === 'checkbox') return v ? 'Yes' : 'No';
    if (f.type === 'checkboxes') return (Array.isArray(v) ? v : []).map(oppLabel).join(', ');
    if (f.type === 'ranking') return rankedOpportunities().map(function (o, i) { return (i + 1) + '. ' + oppLabel(o); }).join('\n');
    if (v == null || v === '') return '';
    if (f.type === 'money') return formatMoney(v);
    if (f.type === 'radio' || f.type === 'select') {
      var o = (f.options || []).filter(function (x) { return x.value === v; })[0];
      return o ? o.label : v;
    }
    if (f.id === 'whatsapp' && st.answers.whatsapp__same) return v + ' (same as phone number)';
    return v;
  }

  /* "What you are applying for", in ranked order, with tracks. */
  function appliedList() {
    return rankedOpportunities().map(function (o) {
      var label = oppLabel(o);
      if (o === 'internship') {
        var first = st.answers.track_first, second = st.answers.track_second;
        var tracks = first ? 'first choice: ' + first + (second ? '; second choice: ' + second : '') : '';
        return { value: o, label: label, extra: tracks, tracks: [first, second].filter(Boolean) };
      }
      return { value: o, label: label, extra: '' };
    });
  }

  function reviewHtml() {
    var html = '', problems = [];
    var applied = appliedList();
    html += '<section class="review-group review-group--lead" aria-labelledby="rv-applied"><div class="review-group__head"><h3 id="rv-applied">You are applying for</h3>' +
      '<button type="button" class="text-link" data-edit="1" aria-label="Edit what you are applying for">Edit</button></div>' +
      '<ol class="review-applied">' + applied.map(function (a, i) {
        return '<li><span class="review-applied__n" aria-hidden="true">' + (i + 1) + '</span><span><strong>' + esc(a.label) + '</strong>' +
          (a.extra ? '<br><span class="review-applied__extra">' + esc(a.extra) + '</span>' : '') + '</span></li>';
      }).join('') + '</ol>' +
      (applied.length > 1 ? '<p class="review-applied__note">You can receive only one award. We will consider your choices in this order.</p>' : '') +
      '</section>';

    STEPS.slice(0, STEPS.length - 1).forEach(function (step, idx) {
      if (!stepVisible(step)) return;
      var rows = '';
      step.fields.forEach(function (f) {
        if (!isVisible(f)) return;
        if (f.type === 'heading') { rows += '<div class="review-subhead">' + esc(f.label) + '</div>'; return; }
        var msg = validateField(f);
        if (msg) problems.push({ idx: idx, field: f, message: msg });
        if (f.id === 'opportunities' || f.id === 'ranking') return;   /* shown at the top */
        var val = displayValue(f), missing = false;
        if (!val) { val = f.type === 'file' ? 'Not uploaded' : (isReq(f) ? 'Missing' : 'Not answered'); missing = !!isReq(f); }
        rows += '<div class="review-row"><dt>' + esc(f.label) + '</dt><dd' + (missing ? ' class="is-missing"' : '') + '>' + esc(val) + '</dd></div>';
      });
      if (!rows) return;
      html += '<section class="review-group" aria-labelledby="rv-' + step.id + '"><div class="review-group__head"><h3 id="rv-' + step.id + '">' + esc(step.title) + '</h3>' +
        '<button type="button" class="text-link" data-edit="' + idx + '" aria-label="Edit ' + esc(step.title) + '">Edit</button></div><dl>' + rows + '</dl></section>';
    });
    var warn = '';
    if (problems.length) {
      warn = '<div class="form-error-summary" role="alert"><p style="margin:0">Some answers need your attention before you can submit:</p><ul>' +
        problems.map(function (p) { return '<li>' + esc(p.field.label.length > 70 ? p.field.label.slice(0, 67) + '…' : p.field.label) + ': ' + esc(p.message) + ' <button type="button" class="text-link" data-edit="' + p.idx + '">Edit</button></li>'; }).join('') + '</ul></div>';
    }
    return warn + html;
  }

  function normalise(kind, v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (kind === 'email') return v.toLowerCase();
    return v.replace(/\s+/g, '').toUpperCase();
  }
  function identity() {
    var jamb = isVisible(findField('jamb_number')) ? normalise('id', st.answers.jamb_number) : '';
    return {
      matric: normalise('id', st.answers.matric_number),
      jamb: jamb,
      email: normalise('email', st.answers.email),
      phone: normalise('id', st.answers.phone)
    };
  }
  function renderDuplicate() {
    root.innerHTML = '<div class="form-card"><div class="notice notice--warn" role="alert"><h2 id="dup-h" tabindex="-1">Already applied</h2>' +
      '<p>It looks like you’ve already applied: we already have an application with this email address, phone number, matriculation number or JAMB number. Only one application per student is allowed. If you think this is a mistake, contact info@thehopenation.church.</p></div>' +
      '<div class="btn-row"><a class="btn btn--primary" href="' + keepState('index.html') + '">Back to the scholarship page</a>' +
      '<button type="button" class="btn btn--outline-dark" id="dup-back">Change my answers</button></div></div>' + privacyHtml();
    q('#dup-h').focus(); window.scrollTo(0, 0);
    q('#dup-back').addEventListener('click', function () { st.returnToReview = false; st.step = 2; renderStep(); });
  }

  function submitApplication() {
    var problems = [];
    STEPS.slice(0, STEPS.length - 1).forEach(function (s) { if (stepVisible(s)) problems = problems.concat(stepErrors(s)); });
    if (problems.length) { showErrorSummary(problems); return; }
    if (busy || !API) return;
    busy = true;

    var ids = Object.keys(st.files).filter(function (k) { var ff = findField(k); return ff && isVisible(ff); });
    var total = ids.reduce(function (n, k) { return n + st.files[k].size; }, 0) || 1;
    var done = {}, uploaded = {};
    st.uploaded = st.uploaded || {};
    showSubmitting('Uploading your documents…', 0);
    function progress() {
      var sent = ids.reduce(function (n, k) { return n + (done[k] || 0) * st.files[k].size; }, 0);
      showSubmitting('Uploading your documents… ' + Math.round(sent / total * 100) + '%', sent / total);
    }

    API.startUpload().then(function (uploadId) {
      /* one file at a time: kinder to slow connections. A file already sent on an earlier try is not sent again. */
      return ids.reduce(function (chain, k) {
        return chain.then(function () {
          var prev = st.uploaded[k];
          if (prev && prev.file === st.files[k]) { uploaded[k] = prev.meta; done[k] = 1; progress(); return; }
          return API.uploadFile(uploadId, k, st.files[k], function (f) { done[k] = f; progress(); }).then(function (meta) {
            uploaded[k] = meta;
            st.uploaded[k] = { file: st.files[k], meta: meta, uploadId: uploadId };
          });
        });
      }, Promise.resolve()).then(function () {
        showSubmitting('Sending your application…', 1);
        var sessions = {};
        ids.forEach(function (k) { sessions[k] = st.uploaded[k].uploadId; });
        return API.submit({ answers: st.answers, files: uploaded, uploadSessions: sessions });
      });
    }).then(function (res) {
      busy = false;
      var summary = emailSummary();
      var applied = appliedList();
      clearDraft();
      st.uploaded = null;
      renderConfirmation(res.ref, summary, applied, !!res.emailSent);
    }, function (err) {
      busy = false;
      var data = (err && err.data) || {};
      if (data.code === 'duplicate') { renderDuplicate(); return; }
      if (data.code === 'invalid' && data.errors && data.errors.length) {
        hideSubmitting();
        showErrorSummary(data.errors.map(function (e) {
          return { field: findField(e.field) || { id: e.field, label: e.label || e.field }, message: e.message };
        }));
        return;
      }
      showSubmitError((err && err.message) || 'Something went wrong. Please try again.');
    });
  }

  function showSubmitting(label, frac) {
    var nav = q('#step-form .form-nav');
    if (!nav) return;
    var box = q('#submit-status');
    if (box && box.classList.contains('is-error')) { box.parentNode.removeChild(box); box = null; }
    if (!box) {
      nav.insertAdjacentHTML('beforebegin', '<div class="submit-status" id="submit-status" role="status" aria-live="polite"><p class="submit-status__label"></p><div class="submit-status__bar"><span></span></div><p class="submit-status__note">Please keep this page open.</p></div>');
      box = q('#submit-status');
    }
    q('.submit-status__label', box).textContent = label;
    q('.submit-status__bar span', box).style.width = Math.round(frac * 100) + '%';
    qa('#step-form .form-nav button').forEach(function (b) { b.disabled = true; });
    setNavBusy('Submitting…');
  }
  function hideSubmitting() {
    var box = q('#submit-status'); if (box) box.parentNode.removeChild(box);
    qa('#step-form .form-nav button').forEach(function (b) { b.disabled = false; b.removeAttribute('aria-busy'); });
    var next = q('#step-form [data-nav="next"]'); if (next) next.textContent = 'Submit application';
  }
  function showSubmitError(msg) {
    hideSubmitting();
    var nav = q('#step-form .form-nav');
    if (!nav) return;
    nav.insertAdjacentHTML('beforebegin', '<div class="submit-status is-error" id="submit-status" role="alert"><p class="submit-status__label">Your application hasn’t been sent yet</p><p class="submit-status__note"></p></div>');
    q('#submit-status .submit-status__note').textContent = msg + ' Your answers are still here: press “Submit application” to try again.';
    q('#submit-status').scrollIntoView({ block: 'center' });
  }

  function emailSummary() {
    var rows = [];
    STEPS.forEach(function (step) {
      if (!stepVisible(step)) return;
      step.fields.forEach(function (f) {
        if (!isVisible(f) || f.type === 'file' || f.type === 'checkbox' || f.type === 'heading' || f.type === 'checkboxes' || f.type === 'ranking') return;
        var v = displayValue(f);
        if (v) rows.push([f.label, v]);
      });
    });
    var nFiles = Object.keys(st.files).filter(function (k) { var ff = findField(k); return ff && isVisible(ff); }).length;
    rows.push(['Documents uploaded', nFiles + ' files (the files themselves are not included in this email)']);
    return rows;
  }

  function appliedHtml(applied) {
    return '<ol class="applied-list">' + applied.map(function (a) {
      return '<li><strong>' + esc(a.label) + '</strong>' + (a.extra ? ' <span class="applied-list__extra">(' + esc(a.extra) + ')</span>' : '') + '</li>';
    }).join('') + '</ol>';
  }

  /* The confirmation's "You applied for": one card per category, in order of preference. */
  var OPP_ICONS = {
    fees: '<path d="M2 9l10-5 10 5-10 5z M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5 M22 9v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    laptop: '<path d="M4 6h16v10H4z M2 19h20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    internship: '<path d="M3 8h18v12H3z M8 8V5h8v3 M3 13h18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  function appliedCardsHtml(applied) {
    var ord = ['1st', '2nd', '3rd'];
    return '<ol class="done-applied__list">' + applied.map(function (a, i) {
      var tracks = (a.tracks || []).map(function (t, j) {
        return '<span class="done-applied__track"><span>' + (j === 0 ? '1st' : '2nd') + ' track</span>' + esc(t) + '</span>';
      }).join('');
      return '<li class="done-applied__item">' +
        '<span class="done-applied__icon" aria-hidden="true"><svg viewBox="0 0 24 24">' + (OPP_ICONS[a.value] || '') + '</svg></span>' +
        '<span class="done-applied__body"><strong>' + esc(a.label) + '</strong>' + (tracks ? '<span class="done-applied__tracks">' + tracks + '</span>' : '') + '</span>' +
        (applied.length > 1 ? '<span class="done-applied__rank">' + (ord[i] || (i + 1) + 'th') + ' choice</span>' : '') +
        '</li>';
    }).join('') + '</ol>';
  }

  function renderConfirmation(ref, rows, applied, emailSent) {
    var name = (st.answers.full_name || '').split(' ')[0] || 'there';
    var email = st.answers.email || '';
    var scam = 'The Hope Nation Church will never ask you to pay any money to apply for or receive any part of this scholarship.';
    var wa = window.HN ? window.HN.shareUrl() : '#';
    /* The applicants' WhatsApp group (the same link is in src/lib/email.ts). */
    var WA_GROUP = 'https://chat.whatsapp.com/Jn1LjBCUGdoKJpIBCyLiB0';
    var waIcon = '<svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-4.2A8 8 0 1 1 8.300 18.800L4 20z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8.500c.2 2.600 2.900 5.600 6 6.500l1.200-1.300-1.800-1-.9.800c-1-.4-1.900-1.300-2.300-2.300l.8-.9-1-1.800L9 8.500z" fill="currentColor"/></svg>';

    root.innerHTML = '<div class="form-card">' +
      '<div class="done-hero" role="status">' +
      '<span class="done-hero__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
      '<h2 id="done-h" class="done-hero__title" tabindex="-1">Application received</h2>' +
      '<p class="done-hero__sub">Thank you for applying.' + (emailSent && email ? ' We’ve sent a copy to ' + esc(email) + '.' : '') + '</p>' +
      '<div class="ref-card"><span class="ref-card__label">Your reference number</span>' +
      '<span class="ref-number">' + esc(ref) + '</span>' +
      '<span class="ref-card__note">Please keep it. You’ll need it if we contact you.</span></div></div>' +
      '<section class="done-applied" aria-labelledby="done-applied-h"><div class="done-applied__head"><h3 id="done-applied-h">You applied for</h3>' +
      (applied.length > 1 ? '<span>In your order of preference</span>' : '') + '</div>' + appliedCardsHtml(applied) +
      '<p class="done-applied__next"><strong>What happens next?</strong> Shortlisted applicants will be contacted by phone.</p></section>' +
      '<section class="wa-group" aria-labelledby="wa-group-h">' +
      '<span class="wa-group__icon" aria-hidden="true">' + waIcon + '</span>' +
      '<div class="wa-group__text"><h3 id="wa-group-h">Join our WhatsApp group</h3>' +
      '<p>Get more information about the scholarship, and be the first to hear about events for students on campus.</p></div>' +
      '<a class="btn btn--wa-green" href="' + WA_GROUP + '" target="_blank" rel="noopener">' + waIcon + 'Join the group</a></section>' +
      '<p class="scam-note scam-note--light"><span><strong>Please note:</strong> ' + scam + '</span></p>' +
      '<div class="btn-row" style="margin-top:24px"><a class="btn btn--wa" href="' + esc(wa) + '" target="_blank" rel="noopener" data-share-wa>' +
      '<svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-4.2A8 8 0 1 1 8.300 18.800L4 20z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8.500c.2 2.600 2.900 5.600 6 6.500l1.200-1.300-1.800-1-.9.800c-1-.4-1.900-1.300-2.300-2.300l.8-.9-1-1.800L9 8.500z" fill="currentColor"/></svg>' +
      'Share with a friend</a>' +
      '<a class="btn btn--outline-dark" href="' + keepState('index.html') + '">Back to the scholarship page</a></div>' +

      '<section class="email-preview" aria-label="' + (emailSent ? 'Copy of your confirmation email' : 'Summary of your application') + '">' +
      '<div class="email-preview__label"><span class="email-preview__dot" aria-hidden="true"></span>' + (emailSent ? 'Copy of your confirmation email' : 'Summary of your application') + '<span>' + (emailSent ? 'Sent to ' + esc(email) : 'Keep a screenshot of this page') + '</span></div>' +
      '<div class="email-preview__head">' +
      '<span class="email-preview__avatar" aria-hidden="true">H</span>' +
      '<div class="email-preview__meta"><p class="email-preview__subject">Your application to The Hope Nation Church Scholarship — ' + esc(ref) + '</p>' +
      '<p><strong>The Hope Nation Church</strong> &lt;info@thehopenation.church&gt;</p>' +
      '<p>to ' + esc(email || 'you') + '</p></div></div>' +
      '<div class="email-preview__body">' +
      '<div class="email-preview__brand"><span>The Hope Nation Church</span><span>Scholarship 2026/2027</span></div>' +
      '<div class="email-preview__content">' +
      '<p class="email-preview__hello">Hello ' + esc(name) + ',</p>' +
      '<p>Thank you for applying for The Hope Nation Church Scholarship 2026/2027. We have received your application.</p>' +
      '<div class="email-preview__ref"><span>Your reference number</span><strong>' + esc(ref) + '</strong><span>Please keep it.</span></div>' +
      '<h4>You applied for</h4>' +
      '<ol class="email-preview__applied">' + applied.map(function (a, i) {
        return '<li><span>' + (i + 1) + '</span><div><strong>' + esc(a.label) + '</strong>' + (a.extra ? '<em>' + esc(a.extra.charAt(0).toUpperCase() + a.extra.slice(1)) + '</em>' : '') + '</div></li>';
      }).join('') + '</ol>' +
      '<details class="email-preview__answers"><summary>Your answers <span>' + rows.length + '</span></summary>' +
      '<dl>' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl></details>' +
      '<p>Shortlisted applicants will be contacted by phone.</p>' +
      '<p>For more information, join our WhatsApp group: <a href="' + WA_GROUP + '" target="_blank" rel="noopener">' + WA_GROUP.replace('https://', '') + '</a></p>' +
      '<p class="email-preview__warn"><strong>' + scam + '</strong></p>' +
      '<p class="email-preview__sign">The Hope Nation Church</p></div>' +
      '<div class="email-preview__foot">Questions? Contact <a href="mailto:info@thehopenation.church">info@thehopenation.church</a></div>' +
      '</div></section></div>';
    q('#done-h').focus({ preventScroll: true }); window.scrollTo(0, 0);
  }

  /* ====================================================================
     START
     ==================================================================== */
  function renderClosedGate(state) {
    var msg = window.HN.messages[state];
    root.innerHTML = '<div class="form-card"><div class="notice notice--info" role="status"><h2>' + (state === 'upcoming' ? 'Not open yet' : 'Applications are now closed') + '</h2><p>' + esc(msg) + '</p></div>' +
      '<div class="btn-row"><a class="btn btn--primary" href="' + keepState('index.html') + '">Back to the scholarship page</a></div></div>';
  }

  function init() {
    var state = window.HN ? window.HN.getState() : 'open';
    if (state !== 'open') { renderClosedGate(state); return; }

    root.addEventListener('input', onInput);
    root.addEventListener('change', function (e) { if (e.target.type === 'file') onFileChange(e); else onChange(e); });
    root.addEventListener('focusout', onBlur);
    root.addEventListener('click', onClick);
    root.addEventListener('submit', function (e) { if (e.target.id === 'step-form') onSubmitStep(e); });

    var draft = lsGet(K_DRAFT, null);
    if (draft && (draft.step > 0 || Object.keys(draft.answers || {}).length)) { askResume(draft); return; }
    applyForParam(false);
    renderStep(false);
  }

  document.addEventListener('DOMContentLoaded', init);
})();

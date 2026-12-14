/* ==========================================================================
   Connects the application form (vendor/form.js) to this site and its server:
   application window, links back to the scholarship page, WhatsApp share,
   the duplicate check, document uploads and the final submission.
   Must load before vendor/form.js.
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.THNC_CONFIG || {};
  var PAGE_URL = '{{PAGE_URL}}';      /* the scholarship page */
  var OPENS_AT = CFG.opensAt || Date.UTC(2026, 11, 6, 23, 0, 0);          /* Mon 7 Dec 2026 00:00 WAT */
  var CLOSES_AT = CFG.closesAt || Date.UTC(2026, 11, 21, 22, 59, 59, 999); /* Mon 21 Dec 2026 23:59 WAT */
  var FORCE_STATE = CFG.forceState || '';
  var SHARE_TEXT = 'The Hope Nation Church Scholarship 2026/2027 is open to 100L, DE 200L (Unilag) and 200L (Medilag) students: school fees, laptops, and internship & mentorship. Apply by 21 December: ';

  function getState() {
    var p = new URLSearchParams(window.location.search).get('state');
    if (p === 'upcoming' || p === 'open' || p === 'closed') return p;
    if (FORCE_STATE) return FORCE_STATE;
    var now = Date.now();
    if (now < OPENS_AT) return 'upcoming';
    return now <= CLOSES_AT ? 'open' : 'closed';
  }

  /* ---------- server calls ---------- */
  function postJSON(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) {
          var err = new Error(data.message || 'Something went wrong. Please try again.');
          err.status = r.status; err.data = data;
          throw err;
        }
        return data;
      });
    }, function () {
      throw new Error('We couldn’t reach the server. Please check your internet connection and try again.');
    });
  }

  /* Upload one file. Cloudinary: straight from the browser with a signature from our server.
     Local mode (no Cloudinary keys, for testing): to our own server. onProgress(0..1).
     A dropped connection (weak mobile data, or the phone pausing the page) is retried twice
     on its own, a few seconds apart, before the applicant sees an error. */
  var UPLOAD_RETRY_WAITS = [2000, 5000];

  /* Photos over 1MB (phone cameras make 3–8MB) are scaled down to 2000px on the longest side and
     sent as JPG, usually a tenth of the size: much likelier to get through on weak mobile data.
     Text stays readable at that size. PDFs, small photos, and any browser that can't do it send
     the original. */
  var SHRINK_OVER = 1024 * 1024, MAX_SIDE = 2000, JPG_QUALITY = 0.85;
  function shrinkPhoto(file) {
    if (!/^image\/(jpeg|png)$/.test(file.type) || file.size <= SHRINK_OVER || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
      var scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      var w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);   /* a transparent PNG gets a white background, not black */
      ctx.drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', JPG_QUALITY); });
    }).then(function (blob) {
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
    }).catch(function () { return file; });
  }

  function uploadFile(session, fieldId, original, onProgress) {
    var file;
    return shrinkPhoto(original).then(function (f) {
      file = f;
      return postJSON('/api/uploads/sign', { uploadId: session, field: fieldId, name: file.name, size: file.size, type: file.type });
    }).then(function (sig) {
      function attempt(n) {
        return sendFile(sig, session, fieldId, file, onProgress).catch(function (err) {
          if (!err.network || n >= UPLOAD_RETRY_WAITS.length) throw err;
          if (onProgress) onProgress(0);
          return new Promise(function (r) { setTimeout(r, UPLOAD_RETRY_WAITS[n]); }).then(function () { return attempt(n + 1); });
        });
      }
      return attempt(0);
    });
  }
  function sendFile(sig, session, fieldId, file, onProgress) {
    return new Promise(function (resolve, reject) {
      var fd = new FormData(), xhr = new XMLHttpRequest();
      if (sig.mode === 'cloudinary') {
        Object.keys(sig.params).forEach(function (k) { fd.append(k, sig.params[k]); });
        fd.append('api_key', sig.apiKey);
        fd.append('signature', sig.signature);
        fd.append('file', file);
        xhr.open('POST', sig.uploadUrl);
      } else {
        fd.append('uploadId', session); fd.append('field', fieldId); fd.append('token', sig.token);
        fd.append('file', file);
        xhr.open('POST', '/api/uploads/local');
      }
      xhr.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      xhr.onload = function () {
        var res = {}; try { res = JSON.parse(xhr.responseText); } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300) {
          if (onProgress) onProgress(1);
          resolve(sig.mode === 'cloudinary'
            ? { provider: 'cloudinary', publicId: res.public_id, resourceType: res.resource_type, deliveryType: res.type, format: res.format || '', bytes: res.bytes, name: file.name, mime: file.type }
            : res.file);
        } else {
          reject(new Error((res.error && res.error.message) || res.message || 'Upload failed. Please try again.'));
        }
      };
      xhr.onerror = function () {
        var err = new Error('The upload was interrupted. Please check your internet connection (Wi-Fi helps if your data is weak), keep this page open while it uploads, and try again. Documents already sent won’t be sent again.');
        err.network = true;
        reject(err);
      };
      xhr.send(fd);
    });
  }

  window.HN = {
    getState: getState,
    /* the form links to 'index.html' (and 'index.html#…') for the scholarship page */
    withState: function (href) { return href.indexOf('index.html') === 0 ? PAGE_URL + href.slice('index.html'.length) : href; },
    shareUrl: function () {
      var link = new URL(PAGE_URL, window.location.href).href;
      return 'https://wa.me/?text=' + encodeURIComponent(SHARE_TEXT + link);
    },
    messages: {
      upcoming: 'Applications open on Monday, 7 December 2026. Come back then — it takes about 15 minutes.',
      closed: 'Applications for The Hope Nation Church Scholarship 2026/2027 are now closed. Shortlisted applicants will be contacted by phone.'
    },
    api: {
      /* identity: { matric, jamb, email, phone } → resolves true when an application already exists */
      checkDuplicate: function (identity) {
        return postJSON('/api/applications/check', identity).then(function (d) { return !!d.duplicate; });
      },
      startUpload: function () { return postJSON('/api/uploads/session', {}).then(function (d) { return d.uploadId; }); },
      uploadFile: uploadFile,
      /* → { ref, emailSent } */
      submit: function (payload) { return postJSON('/api/applications', payload); }
    }
  };

  /* Each new step scrolls to the top; keep the form card in view below the fixed site header instead. */
  document.addEventListener('DOMContentLoaded', function () {
    var root = document.getElementById('form-root');
    if (!root || !('MutationObserver' in window)) return;
    var last = null;
    new MutationObserver(function () {
      var h = root.querySelector('#step-heading, #done-h, #dup-h, #gate-heading, #resume-h');
      if (!h || h === last) return;
      var first = last === null;
      last = h;
      if (first) return;
      /* runs after the form's own scrollTo(0, 0); 'instant' so the site's smooth scrolling can't stop halfway */
      window.scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + window.pageYOffset - 110), left: 0, behavior: 'instant' });
    }).observe(root, { childList: true });
  });
})();

/**
 * Runs inside a copy of the composition (Chrome headless, offline): seeks through the film and writes what text
 * is visible at each moment into `<script type="application/json" id="<id>">`. Plain ES2017.
 */
export const probeSource = (
  id: string,
  times: readonly number[],
): string => `window.addEventListener('load', function () {
  var out = { moments: [], error: '' };
  try {
    var W = window.innerWidth, H = window.innerHeight;
    var root = document.querySelector('[data-composition-id]');
    var lines = window.__timelines || {};
    var clips = Array.prototype.slice.call(document.querySelectorAll('.clip[data-start]'));
    var all = Array.prototype.slice.call(document.body.querySelectorAll('*'));
    var seek = function (t) {
      clips.forEach(function (c) {
        var from = Number(c.dataset.start), long = Number(c.dataset.duration);
        c.style.visibility = t >= from && (!(long > 0) || t < from + long) ? '' : 'hidden';
      });
      Object.keys(lines).forEach(function (k) { if (lines[k] && lines[k].seek) lines[k].seek(t, false); });
    };
    var words = function (el) {
      var t = '';
      for (var i = 0; i < el.childNodes.length; i++) if (el.childNodes[i].nodeType === 3) t += el.childNodes[i].textContent;
      return t.replace(/\\s+/g, ' ').trim();
    };
    var shown = function (el) {
      var o = 1;
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var cs = getComputedStyle(n);
        if (cs.display === 'none') return 0;
        o *= Number(cs.opacity);
      }
      return getComputedStyle(el).visibility === 'hidden' ? 0 : o;
    };
    ${JSON.stringify(times)}.forEach(function (t) {
      seek(t);
      var texts = [];
      all.forEach(function (el) {
        if (texts.length >= 120 || /^(SCRIPT|STYLE|TITLE)$/.test(el.tagName)) return;
        var text = words(el);
        if (!text) {
          return;
        }
        var r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return;
        if (shown(el) < 0.5) return;
        var cs = getComputedStyle(el), size = parseFloat(cs.fontSize) || 16;
        var zoom = el.offsetHeight ? r.height / el.offsetHeight : 1;
        texts.push({
          text: text.slice(0, 160), x: r.left / W, y: r.top / H, r: r.right / W, b: r.bottom / H,
          size: size * zoom / H, family: cs.fontFamily.slice(0, 200),
          spacing: (parseFloat(cs.letterSpacing) || 0) / size,
          upper: cs.textTransform === 'uppercase' || (text.length > 2 && text === text.toUpperCase() && /[A-Z]/.test(text))
        });
      });
      out.moments.push({ at: t, texts: texts });
    });
    if (!root) out.error = 'no composition';
  } catch (e) { out.error = String(e && e.message || e); }
  var s = document.createElement('script');
  s.type = 'application/json'; s.id = '${id}';
  s.textContent = JSON.stringify(out).replace(/</g, '\\\\u003c');
  document.body.appendChild(s);
});`

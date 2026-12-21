/* James Terminal podcast player runtime — independent module.
   Scope: playback-rate state, podcast visibility repair, mini-player rate
   control. No market/options/risk logic. Fault-isolated: any error here
   must not break the main page. Rollback: remove this script tag. */
(function () {
  'use strict';
  var VERSION = '1.1.0';
  var RATES = [1, 1.25, 1.5, 2];
  var STORE_KEY = 'jt_podcast_rate_v2';
  var chosen = 1;
  var ratePainted = new WeakMap();

  function safe(fn) { try { return fn(); } catch (e) { try { console.warn('[jt-podcast-player]', e); } catch (_) {} } }

  safe(function () {
    var n = Number(localStorage.getItem(STORE_KEY));
    if (RATES.indexOf(n) >= 0) chosen = n;
  });

  function isAudio(a) {
    return !!a && a instanceof HTMLAudioElement && !!a.closest('#sec-podcast');
  }
  function audios() {
    return Array.prototype.slice.call(document.querySelectorAll('#sec-podcast audio'));
  }
  function apply(a) {
    if (!a) return;
    safe(function () {
      if (a.playbackRate !== chosen) a.playbackRate = chosen;
      if (a.defaultPlaybackRate !== chosen) a.defaultPlaybackRate = chosen;
      if ('preservesPitch' in a) a.preservesPitch = true;
      if ('webkitPreservesPitch' in a) a.webkitPreservesPitch = true;
    });
  }
  function syncFromUI(a) {
    safe(function () {
      var wrap = a && a.closest ? a.closest('.jt-rd-audio') : null;
      var select = wrap ? wrap.querySelector('.jt-rd-rate-select') : null;
      if (!select || !select.dataset.jtRateTouched) return;
      var n = Number(select.value);
      if (RATES.indexOf(n) >= 0 && n !== chosen) {
        chosen = n;
        safe(function () { localStorage.setItem(STORE_KEY, String(n)); });
      }
    });
  }
  function correctDrift(a) {
    // WebKit (Safari/iOS) resets playbackRate to 1 on src load and seek;
    // desktop Chrome keeps it. Correct any drift, whatever the cause.
    if (!isAudio(a)) return;
    syncFromUI(a);
    if (a.playbackRate !== chosen || a.defaultPlaybackRate !== chosen) apply(a);
  }
  function paint() {
    safe(function () {
      document.querySelectorAll('#sec-podcast .podcast-rate').forEach(function (b) {
        var n = Number(b.textContent.trim().replace(/[x×]/g, ''));
        b.classList.toggle('text-emerald-400', n === chosen);
        b.classList.toggle('font-bold', n === chosen);
        b.setAttribute('aria-pressed', String(n === chosen));
      });
      document.querySelectorAll('#sec-podcast .jt-rd-rate-select, #jtMiniRate').forEach(function (select) {
        // Never overwrite a pending native dropdown selection during refresh.
        if (document.activeElement === select) return;
        if (ratePainted.get(select) === chosen && select.value === String(chosen)) return;
        if (select.value !== String(chosen)) select.value = String(chosen);
        ratePainted.set(select, chosen);
      });
    });
  }
  function setRate(rate) {
    var n = Number(rate);
    if (RATES.indexOf(n) < 0) return chosen;
    chosen = n;
    safe(function () { localStorage.setItem(STORE_KEY, String(n)); });
    audios().forEach(apply);
    paint();
    return chosen;
  }
  function refresh() {
    // Market/data refresh may re-render the episode list; rebind new
    // audio nodes and restore the chosen rate. Playback state of
    // existing nodes is never touched.
    safe(function () {
      paint();
      audios().forEach(function (a) {
        if (!a.dataset.jtRateBound) { a.dataset.jtRateBound = '1'; }
        correctDrift(a);
      });
      paint();
      miniRate();
    });
  }
  function showPodcast() {
    safe(function () {
      var pod = document.getElementById('sec-podcast');
      if (!pod) return;
      for (var el = pod; el && el !== document.body; el = el.parentElement) {
        el.hidden = false;
        el.classList.remove('section-collapsed');
        if (el.tagName === 'DETAILS') el.open = true;
      }
      var listen = document.getElementById('jtRdListen');
      if (listen) listen.hidden = false;
      if (window.jtWorkspace && window.jtWorkspace.saveSections) window.jtWorkspace.saveSections();
      window.dispatchEvent(new Event('resize'));
    });
  }
  function miniRate() {
    safe(function () {
      var mini = document.getElementById('jtMiniPlayer');
      if (!mini || document.getElementById('jtMiniRate')) return;
      var select = document.createElement('select');
      select.id = 'jtMiniRate';
      select.setAttribute('aria-label', '播放倍速');
      RATES.forEach(function (n) {
        var o = document.createElement('option');
        o.value = String(n); o.textContent = n + '×';
        select.append(o);
      });
      select.value = String(chosen);
      select.onchange = function () { setRate(select.value); };
      mini.insertBefore(select, mini.querySelector('.jt-mini-close'));
    });
  }
  function start() {
    safe(function () {
      var repaired = false;
      safe(function () { repaired = localStorage.getItem('jt_podcast_visibility_v2') === '1'; });
      if (!repaired) {
        showPodcast();
        safe(function () { localStorage.setItem('jt_podcast_visibility_v2', '1'); });
      }
      var hash = location.hash.slice(1);
      if (['sec-research', 'sec-podcast', 'zone-podcast', 'jtRdListen'].indexOf(hash) >= 0) showPodcast();
      refresh();

      ['loadstart', 'loadedmetadata', 'canplay', 'canplaythrough', 'play', 'playing', 'seeking', 'seeked', 'ratechange', 'timeupdate', 'waiting', 'durationchange', 'emptied']
        .forEach(function (type) {
          document.addEventListener(type, function (e) { correctDrift(e.target); }, true);
        });

      // Safety net: while playing, drift is corrected within 250ms
      // even if no media event fires.
      setInterval(function () {
        audios().forEach(function (a) { if (!a.paused && !a.ended) correctDrift(a); });
      }, 250);

      var pending = false;
      var observer = new MutationObserver(function () {
        if (pending) return;
        pending = true;
        requestAnimationFrame(function () { pending = false; refresh(); });
      });
      ['podcastList', 'jtPodcastArchive'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) observer.observe(el, { childList: true, subtree: true });
      });
      window.addEventListener('jt:podcast-list', refresh);
      window.addEventListener('hashchange', function () {
        if (['sec-research', 'sec-podcast', 'zone-podcast', 'jtRdListen'].indexOf(location.hash.slice(1)) >= 0) showPodcast();
      });
      document.addEventListener('change', function (e) {
        if (e.target && e.target.classList && e.target.classList.contains('jt-rd-rate-select')) {
          e.target.dataset.jtRateTouched = '1';
        }
      }, true);
      document.addEventListener('click', function (e) {
        safe(function () {
          var a = e.target.closest('a[data-jt-target],a[href="#sec-podcast"],a[href="#sec-research"]');
          var b = e.target.closest('[data-rd-target="jtRdListen"]');
          if ((a && ['sec-research', 'sec-podcast', 'zone-podcast'].indexOf(a.dataset.jtTarget || a.hash.slice(1)) >= 0) || b) showPodcast();
        });
      });
    });
  }

  // Public API + backward-compatible entry used by inline onchange handlers.
  window.jtSetPodcastRate = setRate;
  window.jtPodcastPlayer = {
    version: VERSION,
    rates: RATES.slice(),
    getRate: function () { return chosen; },
    setRate: setRate,
    refresh: refresh,
    showPodcast: showPodcast,
    applyTo: function (a) { if (isAudio(a)) { syncFromUI(a); apply(a); } },
    getState: function () {
      return { version: VERSION, chosen: chosen,
        audios: audios().map(function (a) {
          return { rate: a.playbackRate, def: a.defaultPlaybackRate,
                   paused: a.paused, t: a.currentTime, src: a.currentSrc ? a.currentSrc.slice(0, 5) : '' };
        }) };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();

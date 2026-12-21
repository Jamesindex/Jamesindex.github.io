/* James Terminal podcast player v2.0.0 — single persistent Audio, direct
   mp3 src (Shikwasa-style). Root-cause route after v179 still failed in
   Jen's Chrome: no .b64 Blob lazy-load, no per-card audio elements.
   - One Audio element created once, never recreated; list re-renders
     cannot destroy it or reset its rate.
   - src is a direct .mp3 URL assigned once per episode switch; seek /
     skip only change currentTime on the same element+src, so nothing
     resets playbackRate. Pending seek before canplay is stored and
     applied on canplay (Shikwasa _initSeek pattern).
   - Rate: chosen is the single source of truth; setter writes
     playbackRate then defaultPlaybackRate; re-applied on
     loadedmetadata/canplay/play/seeked as a safety net only.
   - Fault-isolated: errors here must not break the main page.
   Rollback: remove this script tag (index inline fallback still plays
   direct mp3 per card). */
(function () {
  'use strict';
  var VERSION = '2.0.0';
  var RATES = [1, 1.25, 1.5, 2];
  var STORE_KEY = 'jt_podcast_rate_v2';
  var chosen = 1;
  var currentFile = '';
  var currentWrap = null;
  var pendingSeek = null; // seconds, applied when metadata/canplay ready

  function safe(fn) { try { return fn(); } catch (e) { try { console.warn('[jt-podcast-player]', e); } catch (_) {} } }

  safe(function () {
    var n = Number(localStorage.getItem(STORE_KEY));
    if (RATES.indexOf(n) >= 0) chosen = n;
  });

  // The one persistent element.
  var audio = new Audio();
  audio.preload = 'metadata';
  audio.setAttribute('data-jt-persistent-audio', '1');
  safe(function () {
    audio.playbackRate = chosen;
    audio.defaultPlaybackRate = chosen;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
  });

  function applyRate() {
    safe(function () {
      if (audio.playbackRate !== chosen) audio.playbackRate = chosen;
      if (audio.defaultPlaybackRate !== chosen) audio.defaultPlaybackRate = chosen;
      if ('preservesPitch' in audio) audio.preservesPitch = true;
      if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
    });
  }

  function paint() {
    safe(function () {
      document.querySelectorAll('#sec-podcast .jt-rd-rate-select, #jtMiniRate').forEach(function (select) {
        if (document.activeElement === select) return;
        if (select.value !== String(chosen)) select.value = String(chosen);
      });
      document.querySelectorAll('#sec-podcast .podcast-rate').forEach(function (b) {
        var n = Number(b.textContent.trim().replace(/[x×]/g, ''));
        b.classList.toggle('text-emerald-400', n === chosen);
        b.classList.toggle('font-bold', n === chosen);
        b.setAttribute('aria-pressed', String(n === chosen));
      });
    });
  }

  function setRate(rate) {
    var n = Number(rate);
    if (RATES.indexOf(n) < 0) return chosen;
    chosen = n;
    safe(function () { localStorage.setItem(STORE_KEY, String(n)); });
    applyRate();
    paint();
    // Status line shows actual rate; refresh it immediately.
    safe(function () { if (currentWrap && window.syncPodcastPlayer) window.syncPodcastPlayer(audio); });
    return chosen;
  }

  // Attach the persistent element to an episode card and point it at the
  // card's direct mp3. Same file => src untouched (rate/seek preserved).
  function ensure(wrap, file) {
    if (!wrap || !file) return null;
    return safe(function () {
      // Legacy .b64 entries map to the direct mp3 twin published in v180.
      var mp3 = String(file).replace(/\.b64$/i, '.mp3');
      if (audio.parentElement !== wrap) wrap.appendChild(audio);
      currentWrap = wrap;
      if (currentFile !== mp3) {
        currentFile = mp3;
        pendingSeek = null;
        audio.src = './' + mp3;
        applyRate();
      }
      audio.dataset.podcastFile = mp3;
      paint();
      return audio;
    }) || null;
  }

  function seekTo(seconds) {
    if (!Number.isFinite(seconds)) return;
    safe(function () {
      if (Number.isFinite(audio.duration) && audio.duration > 0 && audio.readyState >= 1) {
        audio.currentTime = Math.max(0, Math.min(audio.duration, seconds));
        applyRate();
      } else {
        pendingSeek = Math.max(0, seconds);
      }
    });
  }
  function seekBy(delta) {
    if (!Number.isFinite(delta)) return;
    safe(function () {
      var base = pendingSeek !== null ? pendingSeek : (audio.currentTime || 0);
      seekTo(base + delta);
    });
  }
  function seekRatio(ratio) {
    if (!Number.isFinite(ratio)) return;
    safe(function () {
      if (Number.isFinite(audio.duration) && audio.duration > 0) seekTo(ratio * audio.duration);
      else pendingSeek = { ratio: Math.max(0, Math.min(1, ratio)) };
    });
  }
  function flushPendingSeek() {
    if (pendingSeek === null) return;
    if (!(Number.isFinite(audio.duration) && audio.duration > 0)) return;
    var target = (typeof pendingSeek === 'object') ? pendingSeek.ratio * audio.duration : pendingSeek;
    pendingSeek = null;
    safe(function () {
      audio.currentTime = Math.max(0, Math.min(audio.duration, target));
      applyRate();
    });
  }

  ['loadedmetadata', 'canplay', 'play', 'playing', 'seeked'].forEach(function (type) {
    audio.addEventListener(type, function () { flushPendingSeek(); applyRate(); });
  });
  audio.addEventListener('ratechange', function () {
    // Safety net only: primary mechanism is never resetting src/element.
    if (audio.playbackRate !== chosen) applyRate();
  });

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

  function refresh() {
    // List re-render: repaint rate UI + mini control only. The persistent
    // element and its playback state are never touched here.
    safe(function () { paint(); miniRate(); });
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
      document.addEventListener('click', function (e) {
        safe(function () {
          var a = e.target.closest('a[data-jt-target],a[href="#sec-podcast"],a[href="#sec-research"]');
          var b = e.target.closest('[data-rd-target="jtRdListen"]');
          if ((a && ['sec-research', 'sec-podcast', 'zone-podcast'].indexOf(a.dataset.jtTarget || a.hash.slice(1)) >= 0) || b) showPodcast();
        });
      });
    });
  }

  window.jtSetPodcastRate = setRate;
  window.jtPodcastPlayer = {
    version: VERSION,
    rates: RATES.slice(),
    audio: audio,
    ensure: ensure,
    seekTo: seekTo,
    seekBy: seekBy,
    seekRatio: seekRatio,
    getRate: function () { return chosen; },
    setRate: setRate,
    refresh: refresh,
    showPodcast: showPodcast,
    applyTo: function () { applyRate(); },
    getState: function () {
      return { version: VERSION, chosen: chosen, actual: audio.playbackRate,
        def: audio.defaultPlaybackRate, paused: audio.paused, t: audio.currentTime,
        file: currentFile, src: audio.currentSrc || '' };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();

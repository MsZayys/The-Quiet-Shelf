/* THE QUIET SHELF — presentation helpers only.
   No Firebase, no data access, no changes to site logic.
   Handles: page transitions, header shadow, active nav link, scroll reveal,
   reading progress bar, genre buttons' active state / #Genre links on novels page. */
(function () {
  var d = document, b = d.body, root = d.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  // Header shadow on scroll
  var header = d.querySelector('header');
  if (header) {
    var onScroll = function () { header.classList.toggle('scrolled', window.scrollY > 12); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // Active nav link
  var page = location.pathname.split('/').pop() || 'index.html';
  d.querySelectorAll('nav > a').forEach(function (a) {
    if (a.getAttribute('href') === page) a.classList.add('active');
  });

  // Scroll reveal
  var targets = d.querySelectorAll('.section-title, .feature-card, .feature-image, .story-quote, .reading-quote, .shelf-head, .spotlight, .genre-tile, .content-block, .creator-community, .rating-section, .comments-section, .translate-box');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    targets.forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
    window.addEventListener('quiet-shelf:content', function () {
      d.querySelectorAll('.shelf-head:not(.reveal), .spotlight:not(.reveal)').forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
    });
  }

  // Reading progress bar
  var bar = d.querySelector('.read-progress:not([data-manual]) span');
  if (bar) {
    var upd = function () {
      var h = root.scrollHeight - window.innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, (window.scrollY / h) * 100) : 0) + '%';
    };
    upd();
    window.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
  }

  // Genre buttons: active state, plus #Genre deep links (e.g. novels.html#Fantasy)
  var genreBtns = d.querySelectorAll('.genre-btn');
  if (genreBtns.length) {
    var setActive = function (btn) {
      genreBtns.forEach(function (x) { x.classList.toggle('active', x === btn); });
    };
    setActive(genreBtns[0]);
    genreBtns.forEach(function (btn) { btn.addEventListener('click', function () { setActive(btn); }); });
    var wanted = decodeURIComponent(location.hash.slice(1));
    var cont = d.getElementById('novelsContainer');
    if (wanted && cont) {
      var target = Array.prototype.find.call(genreBtns, function (x) { return x.dataset.genre === wanted; });
      if (target) {
        var apply = function () {
          if (cont.querySelector('.novel-card, .no-novels')) { mo.disconnect(); target.click(); return true; }
          return false;
        };
        var mo = new MutationObserver(apply);
        mo.observe(cont, { childList: true });
        apply(); // novels may already be rendered by the time this script runs
      }
    }
  }

  // Broken images: swap in a neutral placeholder instead of a broken-image icon
  var PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B6A4E"/><stop offset="1" stop-color="#493628"/></linearGradient></defs><rect width="300" height="450" fill="url(#g)"/><text x="150" y="235" font-family="Georgia,serif" font-size="26" fill="#EBD9C5" text-anchor="middle">The Quiet Shelf</text></svg>');
  d.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || img.dataset.fallback) return;
    img.dataset.fallback = '1';
    if (/avatar|default-user/i.test(img.getAttribute('src') || '') || img.classList.contains('comment-avatar')) {
      img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="#AB886D"/><circle cx="40" cy="31" r="14" fill="#F3EBDD"/><path d="M12 76c3-18 15-26 28-26s25 8 28 26z" fill="#F3EBDD"/></svg>');
    } else if (img.closest('.novel-card, .shelf-cover, .novel-cover')) {
      img.src = PLACEHOLDER;
    } else {
      img.style.visibility = 'hidden';
    }
  }, true);

  // Smooth page-leave transition for internal links
  d.addEventListener('click', function (e) {
    if (reduce || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a');
    if (!a) return;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#' || a.target === '_blank' || a.hasAttribute('download') || /^(mailto:|tel:|javascript:)/i.test(href)) return;
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.search === location.search) return;
    e.preventDefault();
    b.classList.add('leaving');
    setTimeout(function () { location.href = a.href; }, 220);
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) b.classList.remove('leaving'); });
})();

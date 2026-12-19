/* Omar Flores · shared site behaviour. No libraries.
   Theme switch (circular reveal), navbar tabs (sliding indicator + the section you are on),
   phone menu, in-page smooth links, the signature (signs once at 60% visible), newsletter form. */
(function () {
  'use strict';
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Theme ---------- */
  const THEME_COLOR = { dark: '#0e0e0d', light: '#f6f4ef' };
  function applyTheme(t) {
    root.dataset.theme = t;
    try { localStorage.setItem('theme', t); } catch (_) {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[t]);
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
      b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      b.setAttribute('aria-pressed', String(t === 'light'));
    });
    document.dispatchEvent(new CustomEvent('themechange', { detail: t }));
  }
  function switchTheme(btn) {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    if (reduce) { applyTheme(next); return; }
    if (document.startViewTransition) {
      const r = btn.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = document.startViewTransition(() => applyTheme(next));
      vt.ready.then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 700, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
    } else {
      root.classList.add('theme-fade');
      applyTheme(next);
      setTimeout(() => root.classList.remove('theme-fade'), 550);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme(root.dataset.theme === 'light' ? 'light' : 'dark');
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => b.addEventListener('click', () => switchTheme(b)));

    /* ---------- Navbar: solid once the page moves ---------- */
    const bar = document.querySelector('.nav-wrap');
    const onScrollBar = () => bar && bar.classList.toggle('is-scrolled', scrollY > 8);
    onScrollBar();
    addEventListener('scroll', onScrollBar, { passive: true });

    /* ---------- Tabs: an indicator slides to the hovered tab, and rests on the current one ---------- */
    const tabs = document.getElementById('nav-links');
    const wide = matchMedia('(min-width: 961px)');
    if (tabs) {
      const links = [...tabs.querySelectorAll('a')];
      const ind = document.createElement('span');
      ind.className = 'tab-ind';
      ind.setAttribute('aria-hidden', 'true');
      tabs.prepend(ind);
      tabs.classList.add('has-ind');
      let current = links.find((a) => a.getAttribute('aria-current') === 'page') || null;
      // instant: jump without the slide (first placement on load, font swap, resize), so a fresh page
      // never shows the pill growing in from the left edge behind the tab text
      const place = (a, instant) => {
        if (!a || !wide.matches) { ind.style.opacity = '0'; return; }
        if (instant) ind.style.transition = 'none';
        ind.style.width = a.offsetWidth + 'px';
        ind.style.transform = `translateX(${a.offsetLeft}px)`;
        ind.style.opacity = '1';
        if (instant) { void ind.offsetWidth; ind.style.transition = ''; }
      };
      const setCurrent = (a, instant) => {
        current = a;
        links.forEach((l) => l.classList.toggle('is-active', l === a));
        place(a, instant);
      };
      if (!reduce) {
        // the indicator follows the pointer over the tabs, then returns to the current tab
        links.forEach((a) => a.addEventListener('pointerenter', () => {
          links.forEach((l) => l.classList.toggle('is-active', l === a));
          place(a);
        }));
        tabs.addEventListener('pointerleave', () => setCurrent(current));
      }
      // which section is on screen (in-page tabs only)
      const spy = links.map((a) => {
        const u = new URL(a.href, location.href);
        return u.pathname === location.pathname && u.hash ? [a, document.getElementById(u.hash.slice(1))] : null;
      }).filter((p) => p && p[1]);
      if (spy.length) {
        let first = true;
        const pick = () => {
          const line = innerHeight * 0.35;
          let hit = null;
          for (const [a, sec] of spy) {
            const r = sec.getBoundingClientRect();
            if (r.top <= line && r.bottom > line) hit = a;
          }
          if (first) { first = false; setCurrent(hit, true); }
          else if (hit !== current && !tabs.matches(':hover')) setCurrent(hit);
          else if (hit !== current) current = hit;
        };
        addEventListener('scroll', pick, { passive: true });
        pick();
      } else setCurrent(current, true);
      document.fonts && document.fonts.ready.then(() => place(current, true));
      addEventListener('resize', () => place(current, true));
      wide.addEventListener('change', () => place(current, true));
    }

    /* ---------- Phone menu: full screen under the bar ---------- */
    const menuBtn = document.querySelector('.menu-toggle');
    if (menuBtn && tabs) {
      const setOpen = (open) => {
        tabs.classList.toggle('open', open);
        document.body.classList.toggle('menu-open', open);
        menuBtn.setAttribute('aria-expanded', String(open));
        menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      };
      menuBtn.addEventListener('click', () => setOpen(menuBtn.getAttribute('aria-expanded') !== 'true'));
      tabs.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
      wide.addEventListener('change', () => setOpen(false));
    }

    /* ---------- In-page links glide; keyboard focus jumps at once ---------- */
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href*="#"]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const url = new URL(a.href, location.href);
      if (url.pathname !== location.pathname || !url.hash) return;
      const t = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!t) return;
      e.preventDefault();
      t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      history.pushState(null, '', url.hash);
    });

    /* ---------- Signature: signs itself once, when 60% of it is on screen ---------- */
    document.querySelectorAll('.of-signature').forEach((autograph) => {
      if (reduce || !('IntersectionObserver' in window)) return;
      autograph.classList.add('waiting');
      const signOnce = new IntersectionObserver(([entry], observer) => {
        if (entry.intersectionRatio < 0.6) return;
        observer.disconnect();
        autograph.classList.remove('waiting');
        autograph.classList.add('signing');
        const finish = () => autograph.classList.remove('signing');
        const lastStroke = autograph.querySelector('path:last-child');
        lastStroke.addEventListener('animationend', finish, { once: true });
        lastStroke.addEventListener('animationcancel', finish, { once: true });
      }, { threshold: 0.6 });
      signOnce.observe(autograph);
    });

    /* ---------- Buttons: fill from the pointer's entry point, letters roll over ---------- */
    document.querySelectorAll('.btn').forEach((btn) => {
      const label = btn.textContent.trim();
      if (!label || btn.querySelector('.btn-roll')) return;
      if (!btn.hasAttribute('aria-label')) btn.setAttribute('aria-label', label);
      const roll = document.createElement('span');
      roll.className = 'btn-roll';
      roll.setAttribute('aria-hidden', 'true');
      [...label].forEach((c, i) => {
        const ch = c === ' ' ? '\u00a0' : c;
        const box = document.createElement('span');
        box.className = 'btn-ch';
        box.style.setProperty('--i', i);
        box.innerHTML = '<span></span><span></span>';
        box.firstChild.textContent = ch; box.lastChild.textContent = ch;
        roll.appendChild(box);
      });
      const fill = document.createElement('span');
      fill.className = 'btn-fill';
      fill.setAttribute('aria-hidden', 'true');
      btn.textContent = '';
      btn.append(fill, roll);

      const aim = (e) => {
        const r = btn.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        // big enough to cover the pill from any corner
        const d = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
        btn.style.setProperty('--x', x + 'px');
        btn.style.setProperty('--y', y + 'px');
        btn.style.setProperty('--d', d + 'px');
      };
      btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'touch') return; aim(e); btn.classList.add('is-hot'); });
      btn.addEventListener('pointerleave', (e) => { aim(e); btn.classList.remove('is-hot'); });
    });

    /* ---------- Newsletter ---------- */
    document.querySelectorAll('form[data-newsletter]').forEach((form) => {
      const input = form.querySelector('input[type="email"]');
      const status = form.querySelector('.nl-status');
      const say = (msg, err) => { if (status) { status.textContent = msg; status.classList.toggle('is-error', !!err); } };
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = (input.value || '').trim();
        if (!input.checkValidity() || !email) {
          say('Enter a valid email address, like name@domain.com.', true);
          input.focus();
          return;
        }
        const endpoint = form.dataset.endpoint;
        if (endpoint) {
          // Store the sign-up where Omar collects them; he emails each new article himself.
          const btn = form.querySelector('button[type="submit"]');
          btn.disabled = true;
          say('Adding you to the list…');
          try {
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ email, page: location.pathname, signed_up_at: new Date().toISOString() })
            });
            if (!res.ok) throw new Error(res.status);
            form.reset();
            say('You’re on the list. I’ll email you when the next article is out.');
          } catch (_) {
            say('That didn’t go through. Try again in a moment.', true);
          } finally { btn.disabled = false; }
        } else {
          // No collection point connected yet: the sign-up goes to Omar's inbox from the visitor's email app.
          const to = form.dataset.fallback || 'omar@romanalabs.com';
          location.href = 'mailto:' + to + '?subject=' + encodeURIComponent('Newsletter sign-up') +
            '&body=' + encodeURIComponent('Please send new articles to ' + email + '.');
          say('Your email app is opening. Send that email to finish signing up.');
        }
      });
    });
  });
})();

/* =====================================================================
   Lumina — Liquid Glass Login · interactions
   ===================================================================== */
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = mqReduce.matches;
  mqReduce.addEventListener?.('change', (e) => { reduceMotion = e.matches; });

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
    del: (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
  const KEYS = { theme: 'lumina-theme', accent: 'lumina-accent', remember: 'lumina-remember-id' };

  const PALETTES = {
    violet: ['#8B5CF6', '#EC4899', '#22D3EE'],
    ocean: ['#06B6D4', '#3B82F6', '#A78BFA'],
    sunset: ['#F97316', '#F43F5E', '#FACC15'],
    emerald: ['#10B981', '#06B6D4', '#A3E635'],
  };
  let palette = PALETTES[root.dataset.accent] || PALETTES.violet;

  /* =================================================================
     TOASTS
     ================================================================= */
  const toastBox = $('#toasts');
  const TOAST_ICONS = { success: 'i-check', error: 'i-alert', info: 'i-info' };
  function toast({ type = 'info', title, msg = '', duration = 3600 }) {
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `
      <svg class="i toast__icon" aria-hidden="true"><use href="#${TOAST_ICONS[type]}"/></svg>
      <div><p class="toast__title"></p>${msg ? '<p class="toast__msg"></p>' : ''}</div>
      <span class="toast__bar" style="animation-duration:${duration}ms"></span>`;
    el.querySelector('.toast__title').textContent = title;
    if (msg) el.querySelector('.toast__msg').textContent = msg;
    toastBox.appendChild(el);
    while (toastBox.children.length > 3) toastBox.firstElementChild.remove();

    let timer = setTimeout(close, duration);
    function close() {
      clearTimeout(timer);
      el.classList.add('is-leaving');
      el.addEventListener('animationend', () => el.remove(), { once: true });
    }
    el.addEventListener('click', close);
    return close;
  }

  /* =================================================================
     THEME (dark / light) + ACCENT
     ================================================================= */
  const themeToggle = $('#themeToggle');
  function syncThemeUI() {
    const dark = root.dataset.theme === 'dark';
    themeToggle.setAttribute('aria-label', dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối');
  }
  syncThemeUI();

  themeToggle.addEventListener('click', (e) => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
      root.dataset.theme = next;
      store.set(KEYS.theme, next);
      syncThemeUI();
    };
    if (!document.startViewTransition || reduceMotion) { apply(); return; }

    const r = themeToggle.getBoundingClientRect();
    const x = e.detail ? e.clientX : r.left + r.width / 2;
    const y = e.detail ? e.clientY : r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    root.classList.add('vt-theme');
    const t = document.startViewTransition(apply);
    t.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 750, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' }
      );
    }).catch(() => {});
    t.finished.finally(() => root.classList.remove('vt-theme'));
  });

  const swatches = $$('[data-accent-btn]');
  function setAccent(name, { persist = true, announce = false } = {}) {
    if (!PALETTES[name]) return;
    root.dataset.accent = name;
    palette = PALETTES[name];
    swatches.forEach((b) => {
      const on = b.dataset.accentBtn === name;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (persist) store.set(KEYS.accent, name);
    if (announce) {
      const btn = swatches.find((b) => b.dataset.accentBtn === name);
      const r = btn.getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, 26, 4);
    }
  }
  setAccent(root.dataset.accent || 'violet', { persist: false });

  swatches.forEach((btn, i) => {
    btn.addEventListener('click', () => setAccent(btn.dataset.accentBtn, { announce: true }));
    btn.addEventListener('keydown', (e) => {
      const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      const next = swatches[(i + dir + swatches.length) % swatches.length];
      setAccent(next.dataset.accentBtn);
      next.focus();
    });
  });

  /* =================================================================
     CURSOR TRAIL / PARTICLES (canvas)
     ================================================================= */
  const canvas = $('#trail');
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  const particles = [];
  const shockwaves = [];
  let lastSpawn = null;
  let canvasDirty = false;

  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resizeCanvas();

  function spawnTrail(x, y) {
    if (reduceMotion) return;
    const dist = lastSpawn ? Math.hypot(x - lastSpawn.x, y - lastSpawn.y) : 0;
    lastSpawn = { x, y };
    if (dist < 2) return;
    const n = Math.min(3, 1 + ((dist / 22) | 0));
    for (let i = 0; i < n; i++) {
      particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7 - 0.3,
        r: 1.2 + Math.random() * 2.4,
        life: 1,
        decay: 0.014 + Math.random() * 0.02,
        c: palette[(Math.random() * 3) | 0],
        g: false,
      });
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220);
  }

  function burst(x, y, count = 70, power = 8) {
    if (reduceMotion) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = power * (0.35 + Math.random() * 0.75);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - power * 0.25,
        r: 1.8 + Math.random() * 3,
        life: 1,
        decay: 0.009 + Math.random() * 0.012,
        c: palette[(Math.random() * 3) | 0],
        g: true,
      });
    }
  }

  function spawnShockwave(x, y) {
    if (reduceMotion) return;
    shockwaves.push({ x, y, r: 6, maxR: 72, life: 1, c: palette[0] });
    if (shockwaves.length > 8) shockwaves.shift();
  }

  function drawParticles() {
    if (!particles.length && !shockwaves.length) {
      if (canvasDirty) { ctx.clearRect(0, 0, innerWidth, innerHeight); canvasDirty = false; }
      return;
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    canvasDirty = true;
    ctx.globalCompositeOperation = root.dataset.theme === 'dark' ? 'lighter' : 'source-over';
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const w = shockwaves[i];
      w.r += (w.maxR - w.r) * 0.14;
      w.life -= 0.035;
      if (w.life <= 0) { shockwaves.splice(i, 1); continue; }
      ctx.globalAlpha = w.life * 0.42;
      ctx.strokeStyle = w.c;
      ctx.lineWidth = 1.6 * w.life;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy;
      if (p.g) { p.vy += 0.14; p.vx *= 0.985; p.vy *= 0.99; }
      p.life -= p.decay;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      ctx.globalAlpha = p.life * 0.9;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.35 + p.life * 0.65), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* =================================================================
     POINTER-DRIVEN SCENE (parallax, orb, ring, spotlight, card tilt)
     ================================================================= */
  const ring = $('#cursorRing');
  const dot = $('#cursorDot');
  const orb = $('#cursorOrb');
  const spot = $('#gridSpot');
  const blobs = $('#blobs');
  const hero = $('#hero');
  const card = $('#card');
  const cardWrap = $('#cardWrap');
  const lenses = $$('.lens');

  const pointer = { x: innerWidth / 2, y: innerHeight * 0.45, has: false };
  const s = {
    mx: 0, my: 0,
    ringX: pointer.x, ringY: pointer.y,
    dotX: pointer.x, dotY: pointer.y,
    orbX: pointer.x, orbY: pointer.y,
    rx: 0, ry: 0, px: 50, py: -20,
  };
  let cardRect = cardWrap.getBoundingClientRect();
  const updateRect = () => { cardRect = cardWrap.getBoundingClientRect(); };

  addEventListener('resize', () => { updateRect(); resizeCanvas(); }, { passive: true });
  addEventListener('scroll', updateRect, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(updateRect).observe(cardWrap);

  addEventListener('pointermove', (e) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (e.pointerType !== 'mouse') return;
    if (!pointer.has) {
      pointer.has = true;
      root.classList.add('has-pointer');
      s.ringX = s.dotX = s.orbX = e.clientX;
      s.ringY = s.dotY = s.orbY = e.clientY;
    }
    spawnTrail(e.clientX, e.clientY);
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', () => {
    pointer.has = false;
    root.classList.remove('has-pointer');
  });

  // Ring states
  const HOVER_SEL = 'a, button, [role="radio"], label.check, .feature';
  const TEXT_SEL = 'input[type="text"], input[type="password"], input[type="email"]';
  document.addEventListener('pointerover', (e) => {
    const t = e.target;
    const isText = !!t.closest?.(TEXT_SEL);
    const isHover = !isText && !!t.closest?.(HOVER_SEL);
    ring.classList.toggle('is-text', isText);
    ring.classList.toggle('is-hover', isHover);
    dot?.classList.toggle('is-text', isText);
    dot?.classList.toggle('is-hover', isHover);
  });
  document.addEventListener('pointerdown', (e) => {
    ring.classList.add('is-down');
    dot?.classList.add('is-down');
    if (e.pointerType === 'mouse') spawnShockwave(e.clientX, e.clientY);
  });
  document.addEventListener('pointerup', () => {
    ring.classList.remove('is-down');
    dot?.classList.remove('is-down');
  });

  function frame() {
    const w = innerWidth, h = innerHeight;
    const active = pointer.has && !reduceMotion;

    // Parallax (normalised -1..1)
    const nx = active ? (pointer.x / w) * 2 - 1 : 0;
    const ny = active ? (pointer.y / h) * 2 - 1 : 0;
    s.mx = lerp(s.mx, nx, 0.05);
    s.my = lerp(s.my, ny, 0.05);
    blobs.style.transform = `translate3d(${(s.mx * -34).toFixed(2)}px, ${(s.my * -34).toFixed(2)}px, 0)`;
    if (hero) hero.style.translate = `${(s.mx * 10).toFixed(2)}px ${(s.my * 8).toFixed(2)}px`;
    lenses.forEach((l, i) => {
      const k = i === 0 ? -22 : 28;
      l.style.translate = `${(s.mx * k).toFixed(2)}px ${(s.my * k).toFixed(2)}px`;
    });

    // Cursor ring + inner dot + orb + grid spotlight
    s.ringX = lerp(s.ringX, pointer.x, 0.24);
    s.ringY = lerp(s.ringY, pointer.y, 0.24);
    ring.style.transform = `translate3d(${s.ringX.toFixed(1)}px, ${s.ringY.toFixed(1)}px, 0)`;

    s.dotX = lerp(s.dotX, pointer.x, 0.65);
    s.dotY = lerp(s.dotY, pointer.y, 0.65);
    if (dot) dot.style.transform = `translate3d(${s.dotX.toFixed(1)}px, ${s.dotY.toFixed(1)}px, 0)`;

    s.orbX = lerp(s.orbX, pointer.x, 0.06);
    s.orbY = lerp(s.orbY, pointer.y, 0.06);
    orb.style.transform = `translate3d(${(s.orbX - 220).toFixed(1)}px, ${(s.orbY - 220).toFixed(1)}px, 0)`;

    const sx = Math.round(s.ringX - 260), sy = Math.round(s.ringY - 260);
    spot.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
    spot.style.backgroundPosition = `${-sx}px ${-sy}px`;

    // Card 3D tilt (dịu lại khi đang nhập liệu)
    const typing = document.activeElement?.matches?.('input') && card.contains(document.activeElement);
    const damp = typing ? 0.3 : 1;
    const cx = cardRect.left + cardRect.width / 2;
    const cy = cardRect.top + cardRect.height / 2;
    const dx = clamp((pointer.x - cx) / (w / 2), -1, 1);
    const dy = clamp((pointer.y - cy) / (h / 2), -1, 1);
    s.ry = lerp(s.ry, active ? dx * 7 * damp : 0, 0.07);
    s.rx = lerp(s.rx, active ? -dy * 7 * damp : 0, 0.07);
    card.style.setProperty('--rx', `${s.rx.toFixed(3)}deg`);
    card.style.setProperty('--ry', `${s.ry.toFixed(3)}deg`);

    // Specular + glowing edge follow the cursor
    const tpx = active ? ((pointer.x - cardRect.left) / cardRect.width) * 100 : 50;
    const tpy = active ? ((pointer.y - cardRect.top) / cardRect.height) * 100 : -20;
    s.px = lerp(s.px, tpx, 0.14);
    s.py = lerp(s.py, tpy, 0.14);
    card.style.setProperty('--px', `${s.px.toFixed(2)}%`);
    card.style.setProperty('--py', `${s.py.toFixed(2)}%`);

    drawParticles();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* =================================================================
     MAGNETIC BUTTONS + CURSOR GLOW + RIPPLE
     ================================================================= */
  $$('[data-magnetic]').forEach((el) => {
    const strength = parseFloat(el.dataset.magnetic) || 0.25;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--hx', `${e.clientX - r.left}px`);
      el.style.setProperty('--hy', `${e.clientY - r.top}px`);
      if (e.pointerType !== 'mouse' || reduceMotion) return;
      const x = e.clientX - r.left - r.width / 2;
      const y = e.clientY - r.top - r.height / 2;
      el.style.setProperty('--tx', `${(x * strength).toFixed(2)}px`);
      el.style.setProperty('--ty', `${(y * strength).toFixed(2)}px`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--tx', '0px');
      el.style.setProperty('--ty', '0px');
    });
  });

  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-ripple]');
    if (!el || reduceMotion) return;
    const host = el.querySelector('.fx') || el;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const span = document.createElement('span');
    span.className = 'ripple';
    span.style.width = span.style.height = `${size}px`;
    span.style.left = `${e.clientX - r.left - size / 2}px`;
    span.style.top = `${e.clientY - r.top - size / 2}px`;
    host.appendChild(span);
    span.addEventListener('animationend', () => span.remove(), { once: true });
  });

  /* =================================================================
     VIEWS (login → forgot → sent / success)
     ================================================================= */
  const viewsEl = $('#views');
  const viewEls = $$('.view', viewsEl);
  const order = viewEls.map((v) => v.dataset.view);
  let current = 'login';
  let heightTimer;

  function showView(name, { focus = true } = {}) {
    if (name === current) return;
    const idx = order.indexOf(name);
    if (idx < 0) return;

    const from = viewsEl.offsetHeight;
    viewEls.forEach((v, i) => {
      const on = i === idx;
      v.classList.toggle('is-active', on);
      v.dataset.pos = i < idx ? 'before' : i > idx ? 'after' : 'active';
      v.inert = !on;
    });
    current = name;

    // FLIP chiều cao mượt
    viewsEl.style.height = 'auto';
    const to = viewsEl.offsetHeight;
    viewsEl.style.height = `${from}px`;
    void viewsEl.offsetHeight;
    viewsEl.style.height = `${to}px`;
    clearTimeout(heightTimer);
    heightTimer = setTimeout(() => { viewsEl.style.height = 'auto'; updateRect(); }, 600);

    if (focus) {
      const target = viewEls[idx].querySelector('[data-autofocus]') || viewEls[idx].querySelector('.view__title');
      setTimeout(() => target?.focus({ preventScroll: true }), 380);
    }
  }

  $$('[data-goto]').forEach((b) => b.addEventListener('click', () => {
    const to = b.dataset.goto;
    if (to === 'forgot') {
      const id = idInput.value.trim();
      if (id.includes('@') && !forgotEmail.value) {
        forgotEmail.value = id;
        validate(forgotEmail, { silent: true });
      }
    }
    showView(to);
  }));

  /* =================================================================
     FORM VALIDATION
     ================================================================= */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const RULES = {
    id(v) {
      v = v.trim();
      if (!v) return 'Vui lòng nhập ID, email hoặc số điện thoại.';
      if (v.includes('@')) return EMAIL_RE.test(v) ? '' : 'Email chưa đúng định dạng (ví dụ: ten@email.com).';
      if (/^\+?[\d\s.-]+$/.test(v)) {
        const d = v.replace(/\D/g, '');
        return d.length >= 9 && d.length <= 12 ? '' : 'Số điện thoại cần có 9–12 chữ số.';
      }
      return v.length >= 3 ? '' : 'ID cần tối thiểu 3 ký tự.';
    },
    password(v) {
      if (!v) return 'Vui lòng nhập mật khẩu.';
      return v.length >= 6 ? '' : 'Mật khẩu cần tối thiểu 6 ký tự.';
    },
    email(v) {
      v = v.trim();
      if (!v) return 'Vui lòng nhập email.';
      return EMAIL_RE.test(v) ? '' : 'Email chưa đúng định dạng (ví dụ: ten@email.com).';
    },
    code(v) {
      v = v.trim();
      if (!v) return 'Vui lòng nhập mã xác nhận 6 số.';
      return /^\d{6}$/.test(v) ? '' : 'Mã xác nhận cần đúng 6 chữ số.';
    },
  };

  function validate(input, { silent = false } = {}) {
    const field = input.closest('.field');
    const msg = RULES[input.dataset.rule](input.value);
    const out = field.querySelector('.field__error-text');
    const invalid = !!msg && !silent;
    field.classList.toggle('is-invalid', invalid);
    field.classList.toggle('is-valid', !msg && input.value.trim() !== '');
    input.setAttribute('aria-invalid', String(invalid));
    if (invalid) out.textContent = msg;
    else setTimeout(() => { if (!field.classList.contains('is-invalid')) out.textContent = ''; }, 350);
    return !msg;
  }

  function shake(input) {
    const field = input.closest('.field');
    field.classList.remove('shake');
    void field.offsetWidth;
    field.classList.add('shake');
    field.addEventListener('animationend', () => field.classList.remove('shake'), { once: true });
  }

  $$('input[data-rule]').forEach((input) => {
    input.addEventListener('blur', () => {
      if (input.value) { input.dataset.touched = '1'; validate(input); }
    });
    input.addEventListener('input', () => {
      if (input.dataset.touched) validate(input);
      else validate(input, { silent: true });
    });
  });

  function setLoading(btn, on) {
    btn.classList.toggle('is-loading', on);
    btn.setAttribute('aria-busy', String(on));
  }

  /* ---------- Password visibility + Caps Lock ---------- */
  const idInput = $('#loginId');
  const pwInput = $('#loginPassword');
  const pwToggle = $('#pwToggle');
  const pwField = pwInput.closest('.field');

  pwToggle.addEventListener('click', () => {
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    pwToggle.setAttribute('aria-pressed', String(show));
    pwToggle.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
    const end = pwInput.value.length;
    pwInput.focus({ preventScroll: true });
    try { pwInput.setSelectionRange(end, end); } catch { /* ignore */ }
  });

  const capsCheck = (e) => {
    if (typeof e.getModifierState !== 'function') return;
    pwField.classList.toggle('caps-on', e.getModifierState('CapsLock'));
  };
  pwInput.addEventListener('keydown', capsCheck);
  pwInput.addEventListener('keyup', capsCheck);
  pwInput.addEventListener('blur', () => pwField.classList.remove('caps-on'));

  /* ---------- Remember me ---------- */
  const remember = $('#remember');
  const savedId = store.get(KEYS.remember);
  if (savedId) {
    idInput.value = savedId;
    remember.checked = true;
    validate(idInput, { silent: true });
  }

  /* =================================================================
     LOGIN
     ================================================================= */
  const loginForm = $('#loginForm');
  const loginBtn = $('#loginSubmit');
  const welcomeName = $('#welcomeName');

  function celebrate() {
    const r = card.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height * 0.28, 90, 9);
  }

  function succeed(name) {
    welcomeName.textContent = name;
    showView('success');
    setTimeout(celebrate, 350);
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    [idInput, pwInput].forEach((i) => { i.dataset.touched = '1'; });
    const okId = validate(idInput);
    const okPw = validate(pwInput);
    if (!okId || !okPw) {
      const first = !okId ? idInput : pwInput;
      [idInput, pwInput].forEach((i) => { if (i.getAttribute('aria-invalid') === 'true') shake(i); });
      first.focus();
      return;
    }

    setLoading(loginBtn, true);
    await wait(1500);
    setLoading(loginBtn, false);

    const id = idInput.value.trim();
    if (remember.checked) store.set(KEYS.remember, id); else store.del(KEYS.remember);
    succeed(id);
    toast({ type: 'success', title: 'Đăng nhập thành công', msg: 'Phiên làm việc đã được mã hóa an toàn.' });
  });

  $('#logoutBtn').addEventListener('click', () => {
    pwInput.value = '';
    pwInput.type = 'password';
    pwToggle.setAttribute('aria-pressed', 'false');
    pwToggle.setAttribute('aria-label', 'Hiện mật khẩu');
    if (!remember.checked) idInput.value = '';
    $$('.field', loginForm).forEach((f) => f.classList.remove('is-invalid', 'is-valid'));
    [idInput, pwInput].forEach((i) => { delete i.dataset.touched; i.removeAttribute('aria-invalid'); });
    if (idInput.value) validate(idInput, { silent: true });
    showView('login');
    toast({ type: 'info', title: 'Bạn đã đăng xuất', msg: 'Hẹn gặp lại bạn sớm!' });
  });

  /* ---------- Social & Passkey ---------- */
  $$('[data-provider]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.classList.contains('is-loading')) return;
      const p = btn.dataset.provider;
      setLoading(btn, true);
      toast({
        type: 'info',
        title: p === 'Passkey' ? 'Đang chờ xác thực Passkey…' : `Đang kết nối với ${p}…`,
        msg: p === 'Passkey' ? 'Dùng vân tay, Face ID hoặc khóa bảo mật của bạn.' : 'Một cửa sổ xác thực an toàn sẽ mở ra.',
        duration: 1800,
      });
      await wait(1600);
      setLoading(btn, false);
      succeed(p === 'Passkey' ? 'bạn (Passkey)' : `bạn (qua ${p})`);
    });
  });

  /* =================================================================
     SUPPLEMENTS: Hero spotlight, Strength meter, Signup, QR, OTP, Reset, Modal, Shortcuts
     ================================================================= */

  /* ---------- Hero feature card spotlight ---------- */
  $$('.feature').forEach((cardEl) => {
    cardEl.addEventListener('pointermove', (e) => {
      const r = cardEl.getBoundingClientRect();
      cardEl.style.setProperty('--fx', `${e.clientX - r.left}px`);
      cardEl.style.setProperty('--fy', `${e.clientY - r.top}px`);
    });
  });

  /* ---------- Extra password toggles + Password strength meter ---------- */
  $$('[data-pw-toggle]').forEach((btn) => {
    const input = $(`#${btn.dataset.pwToggle}`);
    if (!input) return;
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
      const end = input.value.length;
      input.focus({ preventScroll: true });
      try { input.setSelectionRange(end, end); } catch { /* ignore */ }
    });
  });

  const STRENGTH_TEXT = [
    'Tối thiểu 6 ký tự, nên có chữ hoa & số',
    'Yếu — nên dài hơn hoặc thêm chữ số',
    'Trung bình — thêm chữ hoa hoặc ký tự đặc biệt',
    'Khá mạnh — mức bảo mật tốt',
    'Rất mạnh — mật khẩu an toàn tối ưu',
  ];
  function calcStrength(v) {
    if (!v) return 0;
    let score = 0;
    if (v.length >= 6) score += 1;
    if (v.length >= 10) score += 1;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score += 1;
    if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) score += 1;
    else if (/\d/.test(v) && score < 3) score += 1;
    return clamp(score, 1, 4);
  }
  $$('input[data-strength]').forEach((input) => {
    const meter = $(`#${input.dataset.strength}`);
    const label = meter?.querySelector('.strength__label');
    if (!meter || !label) return;
    input.addEventListener('input', () => {
      const lv = calcStrength(input.value);
      meter.dataset.level = String(lv);
      label.textContent = STRENGTH_TEXT[lv];
    });
  });

  /* ---------- Sign Up Flow ---------- */
  const signupForm = $('#signupForm');
  const signupId = $('#signupId');
  const signupEmail = $('#signupEmail');
  const signupPassword = $('#signupPassword');
  const signupSubmit = $('#signupSubmit');

  signupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fields = [signupId, signupEmail, signupPassword];
    fields.forEach((i) => { i.dataset.touched = '1'; });
    const results = fields.map((i) => validate(i));
    if (results.includes(false)) {
      fields.forEach((i, idx) => { if (!results[idx]) shake(i); });
      fields[results.indexOf(false)].focus();
      return;
    }
    setLoading(signupSubmit, true);
    await wait(1400);
    setLoading(signupSubmit, false);
    const display = signupId.value.trim();
    idInput.value = signupEmail.value.trim();
    validate(idInput, { silent: true });
    succeed(display);
    toast({ type: 'success', title: 'Tạo tài khoản thành công', msg: `Chào mừng ${display} gia nhập Lumina!` });
    signupForm.reset();
    const m = $('#signupStrength');
    if (m) { m.dataset.level = '0'; m.querySelector('.strength__label').textContent = STRENGTH_TEXT[0]; }
    $$('.field', signupForm).forEach((f) => f.classList.remove('is-invalid', 'is-valid'));
    fields.forEach((i) => { delete i.dataset.touched; i.removeAttribute('aria-invalid'); });
  });

  /* ---------- QR Code Login Flow ---------- */
  const qrBox = $('#qrBox');
  const qrSvg = $('#qrSvg');
  const qrTimerEl = $('#qrTimer');
  const qrRefreshBtn = $('#qrRefresh');
  const qrSimulateBtn = $('#qrSimulate');
  let qrInterval;

  function renderQR() {
    if (!qrSvg) return;
    const size = 21;
    const rects = [];
    const finder = (ox, oy) => {
      rects.push(`<rect x="${ox}" y="${oy}" width="7" height="7" rx="1.4" fill="currentColor"/>`);
      rects.push(`<rect x="${ox + 1}" y="${oy + 1}" width="5" height="5" rx="0.9" fill="#fff"/>`);
      rects.push(`<rect x="${ox + 2}" y="${oy + 2}" width="3" height="3" rx="0.5" fill="currentColor"/>`);
    };
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);

    const inFinder = (x, y) =>
      (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8);
    const inLogo = (x, y) => x >= 8 && x <= 12 && y >= 8 && y <= 12;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (inFinder(x, y) || inLogo(x, y)) continue;
        const timing = (x === 6 || y === 6) && (x + y) % 2 === 0;
        if (timing || Math.random() > 0.48) {
          rects.push(`<rect x="${x + 0.08}" y="${y + 0.08}" width="0.84" height="0.84" rx="0.22" fill="currentColor"/>`);
        }
      }
    }
    qrSvg.innerHTML = rects.join('');
  }

  function startQRCountdown() {
    clearInterval(qrInterval);
    let left = 60;
    if (qrTimerEl) qrTimerEl.innerHTML = `Hiệu lực còn <strong>${left}s</strong>`;
    qrInterval = setInterval(() => {
      if (current !== 'qr') { clearInterval(qrInterval); return; }
      left -= 1;
      if (left <= 0) {
        refreshQR();
      } else if (qrTimerEl) {
        qrTimerEl.innerHTML = `Hiệu lực còn <strong>${left}s</strong>`;
      }
    }, 1000);
  }

  function refreshQR() {
    qrBox?.classList.add('is-refreshing');
    setTimeout(() => {
      renderQR();
      qrBox?.classList.remove('is-refreshing');
      startQRCountdown();
    }, 220);
  }

  renderQR();
  qrRefreshBtn?.addEventListener('click', () => {
    refreshQR();
    toast({ type: 'info', title: 'Đã làm mới mã QR', msg: 'Mã QR mới có hiệu lực trong 60 giây.', duration: 2200 });
  });

  qrSimulateBtn?.addEventListener('click', async () => {
    if (qrSimulateBtn.classList.contains('is-loading')) return;
    setLoading(qrSimulateBtn, true);
    toast({ type: 'info', title: 'Đã quét từ thiết bị di động', msg: 'Đang xác thực phiên bảo mật…', duration: 1600 });
    await wait(1400);
    setLoading(qrSimulateBtn, false);
    clearInterval(qrInterval);
    succeed('bạn (qua Mã QR)');
  });

  /* ---------- OTP / Passwordless Flow ---------- */
  const otpForm = $('#otpForm');
  const otpStep1 = $('#otpStep1');
  const otpStep2 = $('#otpStep2');
  const otpTarget = $('#otpTarget');
  const otpDesc = $('#otpDesc');
  const otpSendBtn = $('#otpSendBtn');
  const otpVerifyBtn = $('#otpVerifyBtn');
  const otpGrid = $('#otpGrid');
  const otpDigits = $$('.otp-digit', otpGrid || document);
  const otpDemoHint = $('#otpDemoHint');
  const otpChangeTarget = $('#otpChangeTarget');
  let activeOtpCode = '';

  function resetOtpUI() {
    if (!otpStep1 || !otpStep2) return;
    otpStep1.hidden = false;
    otpStep2.hidden = true;
    otpDesc.textContent = 'Nhập Email hoặc SĐT để nhận mã xác thực 6 số một lần.';
    otpDigits.forEach((d) => { d.value = ''; d.classList.remove('is-filled'); });
  }

  otpSendBtn?.addEventListener('click', async () => {
    otpTarget.dataset.touched = '1';
    if (!validate(otpTarget)) { shake(otpTarget); otpTarget.focus(); return; }
    setLoading(otpSendBtn, true);
    await wait(1000);
    setLoading(otpSendBtn, false);

    activeOtpCode = String(Math.floor(100000 + Math.random() * 900000));
    otpStep1.hidden = true;
    otpStep2.hidden = false;
    otpDesc.innerHTML = `Nhập mã 6 số đã gửi tới <strong></strong>`;
    otpDesc.querySelector('strong').textContent = otpTarget.value.trim();
    otpDemoHint.innerHTML = `Mã xác thực demo: <strong>${activeOtpCode}</strong>`;
    viewsEl.style.height = 'auto';
    updateRect();
    otpDigits[0]?.focus();
    toast({ type: 'success', title: 'Đã gửi mã OTP', msg: `Mã demo của bạn là ${activeOtpCode}.`, duration: 4500 });
  });

  otpChangeTarget?.addEventListener('click', () => {
    resetOtpUI();
    viewsEl.style.height = 'auto';
    updateRect();
    otpTarget.focus();
  });

  otpDigits.forEach((input, idx) => {
    input.addEventListener('input', () => {
      const clean = input.value.replace(/\D/g, '');
      input.value = clean.slice(-1);
      input.classList.toggle('is-filled', !!input.value);
      if (input.value && idx < otpDigits.length - 1) otpDigits[idx + 1].focus();
      if (otpDigits.every((d) => d.value.length === 1)) otpForm.requestSubmit();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && idx > 0) {
        otpDigits[idx - 1].value = '';
        otpDigits[idx - 1].classList.remove('is-filled');
        otpDigits[idx - 1].focus();
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        otpDigits[idx - 1].focus();
      } else if (e.key === 'ArrowRight' && idx < otpDigits.length - 1) {
        otpDigits[idx + 1].focus();
      }
    });
    input.addEventListener('paste', (e) => {
      const text = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
      if (!text) return;
      e.preventDefault();
      text.split('').forEach((ch, i) => {
        if (otpDigits[i]) {
          otpDigits[i].value = ch;
          otpDigits[i].classList.add('is-filled');
        }
      });
      const focusIdx = Math.min(text.length, otpDigits.length - 1);
      otpDigits[focusIdx].focus();
      if (text.length === 6) otpForm.requestSubmit();
    });
  });

  otpForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (otpStep2.hidden) { otpSendBtn.click(); return; }
    const entered = otpDigits.map((d) => d.value).join('');
    if (entered.length < 6 || (activeOtpCode && entered !== activeOtpCode)) {
      otpGrid.classList.remove('shake');
      void otpGrid.offsetWidth;
      otpGrid.classList.add('shake');
      toast({
        type: 'error',
        title: entered.length < 6 ? 'Chưa đủ 6 chữ số' : 'Mã OTP chưa khớp',
        msg: activeOtpCode ? `Vui lòng nhập đúng mã demo: ${activeOtpCode}.` : 'Vui lòng kiểm tra lại mã.',
      });
      otpDigits.find((d) => !d.value)?.focus() || otpDigits[5].focus();
      return;
    }
    setLoading(otpVerifyBtn, true);
    await wait(1200);
    setLoading(otpVerifyBtn, false);
    const user = otpTarget.value.trim();
    resetOtpUI();
    succeed(`${user} (OTP)`);
    toast({ type: 'success', title: 'Xác thực OTP thành công', msg: 'Đăng nhập không mật khẩu đã hoàn tất.' });
  });

  /* ---------- Reset Password Flow (completes Forgot Password) ---------- */
  const resetForm = $('#resetForm');
  const resetCode = $('#resetCode');
  const resetPassword = $('#resetPassword');
  const resetSubmit = $('#resetSubmit');

  resetForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    [resetCode, resetPassword].forEach((i) => { i.dataset.touched = '1'; });
    const okCode = validate(resetCode);
    const okPw = validate(resetPassword);
    if (!okCode || !okPw) {
      if (!okCode) shake(resetCode);
      if (!okPw) shake(resetPassword);
      (!okCode ? resetCode : resetPassword).focus();
      return;
    }
    setLoading(resetSubmit, true);
    await wait(1200);
    setLoading(resetSubmit, false);
    if (forgotEmail.value.trim()) {
      idInput.value = forgotEmail.value.trim();
      validate(idInput, { silent: true });
    }
    resetForm.reset();
    const rm = $('#resetStrength');
    if (rm) { rm.dataset.level = '0'; rm.querySelector('.strength__label').textContent = STRENGTH_TEXT[0]; }
    $$('.field', resetForm).forEach((f) => f.classList.remove('is-invalid', 'is-valid'));
    [resetCode, resetPassword].forEach((i) => { delete i.dataset.touched; i.removeAttribute('aria-invalid'); });
    showView('login');
    toast({ type: 'success', title: 'Đã cập nhật mật khẩu', msg: 'Bạn có thể đăng nhập ngay bằng mật khẩu mới.' });
  });

  /* Hook into view transitions for QR timer & OTP prefill */
  $$('[data-goto]').forEach((b) => b.addEventListener('click', () => {
    const to = b.dataset.goto;
    if (to === 'qr') {
      renderQR();
      startQRCountdown();
    } else {
      clearInterval(qrInterval);
    }
    if (to === 'otp') {
      resetOtpUI();
      const id = idInput.value.trim();
      if (id && !otpTarget.value) {
        otpTarget.value = id;
        validate(otpTarget, { silent: true });
      }
    }
    if (to === 'reset') {
      const demoReset = String(Math.floor(100000 + Math.random() * 900000));
      toast({ type: 'info', title: 'Mẹo thử nghiệm', msg: `Bạn có thể nhập bất kỳ mã 6 số nào (ví dụ: ${demoReset}).`, duration: 4000 });
    }
  }));

  /* ---------- Legal Liquid Glass Modal ---------- */
  const modal = $('#legalModal');
  const modalTitle = $('#modalTitle');
  const modalBody = $('#modalBody');
  let modalTrigger = null;

  const LEGAL_DOCS = {
    terms: {
      title: 'Điều khoản sử dụng',
      html: `
        <h4>1. Tài khoản &amp; Định danh</h4>
        <p>Khi sử dụng Lumina, bạn cam kết cung cấp thông tin chính xác và bảo vệ thông tin đăng nhập, khóa Passkey hoặc thiết bị xác thực của mình.</p>
        <h4>2. Phương thức xác thực</h4>
        <p>Lumina hỗ trợ đăng nhập bằng mật khẩu, Google, GitHub, Apple, Microsoft, Facebook, X, Discord, Passkey, Mã QR và OTP một lần nhằm mang lại sự linh hoạt tối đa.</p>
        <h4>3. Quyền riêng tư &amp; An toàn</h4>
        <p>Mọi phiên hoạt động đều tuân thủ tiêu chuẩn mã hóa hiện đại. Bạn có thể thu hồi quyền truy cập hoặc đăng xuất khỏi mọi thiết bị bất cứ lúc nào.</p>`,
    },
    privacy: {
      title: 'Chính sách bảo mật',
      html: `
        <h4>1. Mã hóa đầu-cuối</h4>
        <p>Thông tin xác thực của bạn được truyền tải qua giao thức TLS 1.3 và lưu trữ an toàn với chuẩn mã hóa AES-256.</p>
        <h4>2. Dữ liệu cục bộ trên trình duyệt</h4>
        <p>Lumina chỉ lưu tùy chọn giao diện (chế độ Sáng/Tối, màu chủ đạo và ID ghi nhớ khi bạn chọn) ngay trên trình duyệt của bạn.</p>
        <h4>3. Không chia sẻ bên thứ ba</h4>
        <p>Chúng tôi không bán hoặc chia sẻ dữ liệu cá nhân cho bên thứ ba ngoài phạm vi xác thực mà bạn chủ động cấp phép.</p>`,
    },
  };

  function openModal(kind, trigger) {
    const doc = LEGAL_DOCS[kind];
    if (!doc || !modal) return;
    modalTrigger = trigger || null;
    modalTitle.textContent = doc.title;
    modalBody.innerHTML = doc.html;
    modal.hidden = false;
    modal.querySelector('.modal__close')?.focus();
  }

  function closeModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    modalTrigger?.focus();
    modalTrigger = null;
  }

  $$('[data-modal]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      openModal(link.dataset.modal, link);
    });
  });
  $$('[data-modal-close]').forEach((el) => el.addEventListener('click', closeModal));

  /* ---------- Keyboard Shortcuts ---------- */
  const ACCENT_ORDER = ['violet', 'ocean', 'sunset', 'emerald'];
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modal && !modal.hidden) { closeModal(); return; }
      if (current !== 'login' && current !== 'success') {
        clearInterval(qrInterval);
        showView('login');
      }
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        themeToggle.click();
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        setAccent(ACCENT_ORDER[Number(e.key) - 1], { announce: true });
      }
    }
  });

  /* =================================================================
     FORGOT PASSWORD
     ================================================================= */
  const forgotForm = $('#forgotForm');
  const forgotEmail = $('#forgotEmail');
  const forgotBtn = $('#forgotSubmit');
  const sentEmail = $('#sentEmail');
  const resendBtn = $('#resendBtn');
  let countdown;

  function startCountdown(sec = 30) {
    clearInterval(countdown);
    resendBtn.disabled = true;
    let left = sec;
    resendBtn.textContent = `Gửi lại sau ${left}s`;
    countdown = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(countdown);
        resendBtn.disabled = false;
        resendBtn.textContent = 'Gửi lại email';
      } else {
        resendBtn.textContent = `Gửi lại sau ${left}s`;
      }
    }, 1000);
  }

  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    forgotEmail.dataset.touched = '1';
    if (!validate(forgotEmail)) { shake(forgotEmail); forgotEmail.focus(); return; }
    setLoading(forgotBtn, true);
    await wait(1300);
    setLoading(forgotBtn, false);
    sentEmail.textContent = forgotEmail.value.trim();
    showView('sent');
    startCountdown(30);
    toast({ type: 'success', title: 'Đã gửi liên kết', msg: 'Liên kết đặt lại có hiệu lực trong 15 phút.' });
  });

  resendBtn.addEventListener('click', () => {
    startCountdown(30);
    toast({ type: 'success', title: 'Đã gửi lại email', msg: `Kiểm tra hộp thư ${sentEmail.textContent}.` });
  });

  /* =================================================================
     HERO STATS COUNT-UP
     ================================================================= */
  $$('[data-count]').forEach((el, i) => {
    if (reduceMotion || getComputedStyle(el).display === 'none') return;
    const target = parseFloat(el.dataset.count);
    const dec = parseInt(el.dataset.decimals || '0', 10);
    const suffix = el.dataset.suffix || '';
    const dur = 1800;
    const start = performance.now() + 700 + i * 120;
    const ease = (t) => 1 - Math.pow(2, -10 * t);
    el.textContent = (0).toFixed(dec) + suffix;
    const tick = (now) => {
      const t = clamp((now - start) / dur, 0, 1);
      el.textContent = (target * ease(t)).toFixed(dec) + suffix;
      if (t < 1) requestAnimationFrame(tick);
      else el.textContent = target.toFixed(dec) + suffix;
    };
    requestAnimationFrame(tick);
  });
})();

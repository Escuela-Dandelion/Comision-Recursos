// v2026-12-22b — 💬 muestra resueltos/total en barra
(function () {

  /* ── CONFIG ── */
  const CFG = Object.assign({
    selector:  '.slide, section',
    accent:    '#B8EFE4',
    bg:        '#3F3F53',
    bottom:    '28px',
    projectId: null,
  }, window.LOOPIN || {});

  /* ── FIREBASE (centralizado loopin-hub) ── */
  const FB_CONFIG = {
    apiKey:            'AIzaSyAuBLPfkD1Q_glAvon7AX-foqIflCChXnk',
    authDomain:        'loopin-hub.firebaseapp.com',
    projectId:         'loopin-hub',
    storageBucket:     'loopin-hub.firebasestorage.app',
    messagingSenderId: '525490494017',
    appId:             '1:525490494017:web:24ddc073d26a8f7f5404c0',
  };

  /* ── SLIDES ── */
  const SLIDES = Array.from(document.querySelectorAll(CFG.selector));
  const N = SLIDES.length;
  if (N === 0) return;

  /* ── STATE ── */
  let current      = 0;
  let commentMode  = false;
  let currentUser  = null;
  let pinsData     = {};
  let pinElements  = {};       // { [pinId]: domEl }
  let panelView    = 'list';   // 'list' | 'thread'
  let openPinId    = null;
  let db, auth;
  const PROJECT_ID   = CFG.projectId;
  const HAS_COMMENTS = !!PROJECT_ID;
  const SINGLE_PAGE  = N === 1;

  /* ── ESTILOS ── */
  const styleEl = document.createElement('style');
  styleEl.textContent = `
    #lp-bar {
      position:fixed; bottom:${CFG.bottom}; left:50%; transform:translateX(-50%);
      background:${CFG.bg}; border-radius:32px; padding:7px 20px;
      display:flex; align-items:center; gap:12px;
      z-index:10001; box-shadow:0 4px 24px rgba(0,0,0,.35);
      user-select:none; cursor:default;
      font-family:-apple-system,'Inter','Segoe UI',sans-serif;
    }
    .lp-btn {
      background:transparent; border:none; color:${CFG.accent};
      font-size:13px; cursor:pointer; padding:4px 10px;
      border-radius:16px; font-family:inherit; font-weight:600;
      transition:background .15s; line-height:1;
    }
    .lp-btn:hover { background:rgba(255,255,255,.12); }
    .lp-btn:disabled { opacity:.35; cursor:default; }
    #lp-cbtn.on { background:rgba(255,255,255,.18); }
    #lp-counter { color:#fff; font-size:12px; font-weight:600; min-width:44px; text-align:center; }
    .lp-sep { width:1px; height:16px; background:rgba(255,255,255,.2); flex-shrink:0; }
    #lp-title {
      color:rgba(255,255,255,.65); font-size:11px; font-weight:500;
      max-width:200px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    }
    /* Pins */
    .lp-pin {
      position:absolute; width:26px; height:26px;
      border-radius:50% 50% 50% 0; transform:rotate(-45deg);
      background:${CFG.accent}; display:flex; align-items:center; justify-content:center;
      cursor:pointer; z-index:9998; margin-left:-13px; margin-top:-13px;
      box-shadow:0 2px 8px rgba(0,0,0,.3); transition:transform .15s;
    }
    .lp-pin:hover { transform:rotate(-45deg) scale(1.15); }
    .lp-pnum { transform:rotate(45deg); font-size:10px; font-weight:700; color:#333; }
    .lp-pin.resolved { background:#ccc; }
    .lp-pin.active-pin { box-shadow:0 0 0 3px ${CFG.accent}, 0 2px 8px rgba(0,0,0,.3); }
    .comment-mode { cursor:crosshair !important; }
    .comment-mode * { cursor:crosshair !important; }
    .comment-mode .lp-pin { cursor:grab !important; }
    .comment-mode .lp-pin.dragging-pin { cursor:grabbing !important; transition:none; }
    .comment-mode #lp-bar, .comment-mode #lp-bar * { cursor:default !important; }
    .comment-mode .lp-btn { cursor:pointer !important; }
    /* Panel */
    #lp-panel {
      position:fixed; top:64px; right:20px;
      width:320px; height:460px; min-height:200px; max-height:95vh;
      background:#fff; border-radius:12px;
      box-shadow:0 8px 32px rgba(0,0,0,.18);
      z-index:10000; display:none; flex-direction:column; overflow:hidden;
      font-family:-apple-system,'Inter','Segoe UI',sans-serif;
    }
    #lp-panel.open { display:flex; }
    .lpp-hdr {
      padding:12px 14px 10px; border-bottom:1px solid #f0f0f0;
      cursor:move; user-select:none;
      display:flex; align-items:center; gap:8px; flex-shrink:0;
    }
    #lpp-back {
      background:none; border:none; cursor:pointer; font-size:13px;
      color:#aaa; padding:0 4px 0 0; line-height:1; flex-shrink:0;
    }
    #lpp-back:hover { color:#333; }
    .lpp-hdr-title { font-size:13px; font-weight:700; color:#333; flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .lpp-hdr-actions { display:flex; gap:5px; }
    .lpp-action-btn {
      font-size:11px; color:#aaa; cursor:pointer; padding:3px 9px;
      border-radius:12px; border:1px solid #eee; background:#fff; white-space:nowrap;
    }
    .lpp-resolve:hover { background:#f0fdf4; color:#059669; border-color:#bbf7d0; }
    .lpp-del:hover { background:#fff0f0; color:#dc2626; border-color:#fecaca; }
    .lpp-close { background:none; border:none; cursor:pointer; font-size:15px; color:#ccc; padding:0; line-height:1; flex-shrink:0; }
    .lpp-close:hover { color:#555; }
    /* Lista de pins */
    #lpp-list-view { display:flex; flex-direction:column; flex:1; overflow:hidden; }
    #lpp-pin-list { flex:1; overflow-y:auto; }
    .lpp-pin-item {
      display:flex; align-items:flex-start; gap:10px;
      padding:11px 14px; border-bottom:1px solid #f5f5f5; cursor:pointer;
      transition:background .1s;
    }
    .lpp-pin-item:hover { background:#fafafa; }
    .lpp-pin-badge {
      width:22px; height:22px; border-radius:50% 50% 50% 0; transform:rotate(-45deg);
      background:${CFG.accent}; display:flex; align-items:center; justify-content:center;
      flex-shrink:0; margin-top:2px;
    }
    .lpp-pin-badge.resolved { background:#ddd; }
    .lpp-pin-badge span { transform:rotate(45deg); font-size:9px; font-weight:700; color:#333; }
    .lpp-pin-info { flex:1; min-width:0; }
    .lpp-pin-author { font-size:11px; font-weight:700; color:#555; }
    .lpp-pin-preview { font-size:12px; color:#888; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .lpp-pin-status { font-size:10px; color:#aaa; margin-top:3px; }
    .lpp-empty-list { padding:32px 16px; text-align:center; color:#ccc; font-size:13px; }
    #lpp-new-btn {
      display:block; width:calc(100% - 28px); margin:10px 14px;
      background:${CFG.bg}; color:${CFG.accent}; border:none; border-radius:20px;
      padding:9px; font-size:12px; font-weight:700; cursor:pointer; text-align:center;
      flex-shrink:0;
    }
    #lpp-new-btn:hover { opacity:.85; }
    /* Vista hilo */
    #lpp-thread-view { display:none; flex-direction:column; flex:1; overflow:hidden; }
    .lpp-threads { flex:1; overflow-y:auto; padding:12px 14px; display:flex; flex-direction:column; gap:10px; }
    .lpp-thread { display:flex; gap:9px; }
    .lpp-avatar { width:26px; height:26px; border-radius:50%; flex-shrink:0; object-fit:cover; background:#e8e8e8; }
    .lpp-bubble { background:#f5f5f5; border-radius:10px; padding:7px 11px; flex:1; }
    .lpp-author { font-size:11px; font-weight:700; color:#555; }
    .lpp-text { font-size:13px; color:#333; margin-top:2px; word-break:break-word; }
    .lpp-time { font-size:10px; color:#bbb; margin-top:3px; }
    .lp-resize { height:7px; cursor:ns-resize; background:transparent; flex-shrink:0; }
    .lpp-actions { padding:9px 14px; border-top:1px solid #f0f0f0; display:flex; gap:7px; align-items:center; flex-shrink:0; }
    .lpp-input {
      flex:1; border:1px solid #e0e0e0; border-radius:20px; padding:7px 13px;
      font-size:13px; outline:none; font-family:inherit;
    }
    .lpp-input:focus { border-color:${CFG.accent}; }
    .lpp-send {
      background:${CFG.bg}; color:${CFG.accent}; border:none;
      border-radius:20px; padding:7px 13px; font-size:12px; font-weight:700;
      cursor:pointer; flex-shrink:0;
    }
    .lpp-send:hover { opacity:.85; }
    /* Auth */
    #lp-auth-overlay {
      display:none; position:fixed; inset:0; background:rgba(0,0,0,.45);
      z-index:10002; align-items:center; justify-content:center;
    }
    #lp-auth-overlay.open { display:flex; }
    .lp-auth-card {
      background:#fff; border-radius:16px; padding:32px 28px; width:300px;
      text-align:center; box-shadow:0 8px 40px rgba(0,0,0,.2);
      font-family:-apple-system,'Inter','Segoe UI',sans-serif;
    }
    .lp-auth-title { font-size:16px; font-weight:700; color:#333; margin-bottom:8px; }
    .lp-auth-sub { font-size:13px; color:#888; margin-bottom:24px; }
    .lp-google-btn {
      display:flex; align-items:center; justify-content:center; gap:10px;
      background:#4285F4; color:#fff; border:none; border-radius:8px;
      padding:11px 20px; font-size:14px; font-weight:600; cursor:pointer; width:100%;
    }
    .lp-google-btn:hover { background:#3367d6; }
    .lp-auth-cancel { margin-top:14px; font-size:12px; color:#aaa; cursor:pointer; }
    .lp-auth-cancel:hover { color:#555; }
  `;
  document.head.appendChild(styleEl);

  /* ── BARRA ── */
  const bar = document.createElement('div');
  bar.id = 'lp-bar';
  bar.innerHTML = `
    ${!SINGLE_PAGE ? `
      <button class="lp-btn" id="lp-prev" title="Anterior">&#9664;</button>
      <span id="lp-counter">1 / ${N}</span>
      <button class="lp-btn" id="lp-next" title="Siguiente">&#9654;</button>
      <div class="lp-sep"></div>
      <span id="lp-title"></span>
    ` : ''}
    ${HAS_COMMENTS ? `${!SINGLE_PAGE ? '<div class="lp-sep"></div>' : ''}<button class="lp-btn" id="lp-cbtn">&#128172;</button><button class="lp-btn" id="lp-add" title="Agregar comentario" style="font-size:17px;padding:2px 10px">+</button>` : ''}
  `;
  document.body.appendChild(bar);

  /* ── PANEL ── */
  let panel;
  if (HAS_COMMENTS) {
    panel = document.createElement('div');
    panel.id = 'lp-panel';
    panel.innerHTML = `
      <div class="lpp-hdr">
        <button id="lpp-back" style="display:none">&#8592;</button>
        <span class="lpp-hdr-title" id="lpp-title">Comentarios</span>
        <div class="lpp-hdr-actions" id="lpp-hdr-actions"></div>
        <button class="lpp-close" id="lpp-close">&#10005;</button>
      </div>
      <div id="lpp-list-view">
        <div id="lpp-pin-list"></div>
        <button id="lpp-new-btn">+ Nuevo comentario</button>
      </div>
      <div id="lpp-thread-view">
        <div class="lpp-threads" id="lpp-threads"></div>
        <div class="lp-resize" id="lp-resize"></div>
        <div class="lpp-actions">
          <input class="lpp-input" id="lpp-input" placeholder="Escribir comentario&#8230;" />
          <button class="lpp-send" id="lp-rsend">Enviar</button>
        </div>
      </div>
    `;
    document.body.appendChild(panel);

    const authOverlay = document.createElement('div');
    authOverlay.id = 'lp-auth-overlay';
    authOverlay.innerHTML = `
      <div class="lp-auth-card">
        <div class="lp-auth-title">Iniciar sesion</div>
        <div class="lp-auth-sub">Para comentar necesitas tu cuenta Google.</div>
        <button class="lp-google-btn" id="lp-google-btn">
          <svg width="18" height="18" viewBox="0 0 48 48" fill="none">
            <path fill="#fff" d="M44.5 20H24v8.5h11.8C34.7 33.9 29.1 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 5.1 29.6 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21c10.5 0 20-7.6 20-21 0-1.4-.1-2.7-.5-4z"/>
          </svg>
          Continuar con Google
        </button>
        <div class="lp-auth-cancel" id="lp-auth-cancel">Cancelar</div>
      </div>
    `;
    document.body.appendChild(authOverlay);
  }

  /* ── NAVEGACIÓN ── */
  function getTitle(slide) {
    const el = slide.querySelector('h1, h2, [class*="title"]');
    return el ? el.textContent.trim().replace(/\s+/g, ' ').substring(0, 45) : '';
  }

  function goTo(idx) {
    current = Math.max(0, Math.min(N - 1, idx));
    if (!SINGLE_PAGE) {
      SLIDES[current].scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('lp-counter').textContent = `${current + 1} / ${N}`;
      document.getElementById('lp-title').textContent = getTitle(SLIDES[current]);
      document.getElementById('lp-prev').disabled = current === 0;
      document.getElementById('lp-next').disabled = current === N - 1;
    }
    if (HAS_COMMENTS) renderPins();
  }

  if (!SINGLE_PAGE) {
    document.getElementById('lp-prev').onclick = () => goTo(current - 1);
    document.getElementById('lp-next').onclick = () => goTo(current + 1);
  }

  document.addEventListener('keydown', e => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (!SINGLE_PAGE) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); goTo(current + 1); }
      if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   { e.preventDefault(); goTo(current - 1); }
      if (e.key === 'Home') { e.preventDefault(); goTo(0); }
      if (e.key === 'End')  { e.preventDefault(); goTo(N - 1); }
    }
    if (e.key === 'Escape' && HAS_COMMENTS) {
      if (commentMode) exitCommentMode();
      else if (panel && panel.classList.contains('open')) closePanel();
    }
  });

  /* Drag barra */
  let dragging = false, recentlyDragged = false, ox = 0, oy = 0;
  bar.addEventListener('mousedown', e => {
    if (e.target.tagName === 'BUTTON') return;
    dragging = true;
    const r = bar.getBoundingClientRect();
    ox = e.clientX - r.left; oy = e.clientY - r.top;
    bar.style.cursor = 'grabbing';
  });
  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    bar.style.left = e.clientX - ox + 'px'; bar.style.top = e.clientY - oy + 'px';
    bar.style.bottom = 'auto'; bar.style.transform = 'none';
  });
  document.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false; bar.style.cursor = 'default';
    recentlyDragged = true; setTimeout(() => recentlyDragged = false, 300);
    document.addEventListener('click', e => e.stopPropagation(), { capture: true, once: true });
  });

  if (!SINGLE_PAGE) {
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.intersectionRatio > 0.5) {
          const idx = SLIDES.indexOf(e.target);
          if (idx !== -1 && idx !== current) goTo(idx);
        }
      });
    }, { threshold: 0.5 });
    SLIDES.forEach(s => obs.observe(s));
  }

  goTo(0);
  if (!HAS_COMMENTS) return;

  /* ════════════════════════════════════════
     COMENTARIOS
  ════════════════════════════════════════ */

  /* Drag panel */
  let panelDragging = false, panelOx = 0, panelOy = 0;
  panel.querySelector('.lpp-hdr').addEventListener('mousedown', e => {
    if (e.target.closest('button')) return;
    panelDragging = true;
    const r = panel.getBoundingClientRect();
    panelOx = e.clientX - r.left; panelOy = e.clientY - r.top;
    e.preventDefault();
  });

  /* Resize panel */
  let panelResizing = false, resizeStartY = 0, resizeStartH = 0;
  document.getElementById('lp-resize').addEventListener('mousedown', e => {
    panelResizing = true; resizeStartY = e.clientY;
    resizeStartH = panel.getBoundingClientRect().height;
    e.preventDefault(); e.stopPropagation();
  });

  /* Drag pin */
  let draggingPin = null, pinDragMoved = false, pinDragOx = 0, pinDragOy = 0;

  document.addEventListener('mousemove', e => {
    if (panelResizing) {
      panel.style.height = Math.min(window.innerHeight * .95, Math.max(200, resizeStartH + (e.clientY - resizeStartY))) + 'px';
      return;
    }
    if (panelDragging) {
      panel.style.left  = Math.max(0, e.clientX - panelOx) + 'px';
      panel.style.top   = Math.max(0, e.clientY - panelOy) + 'px';
      panel.style.right = 'auto'; return;
    }
    if (draggingPin) {
      const rect = draggingPin.slide.getBoundingClientRect();
      draggingPin.el.style.left = ((e.clientX - rect.left) / rect.width  * 100) + '%';
      draggingPin.el.style.top  = ((e.clientY - rect.top)  / rect.height * 100) + '%';
      if (Math.abs(e.clientX - pinDragOx) > 3 || Math.abs(e.clientY - pinDragOy) > 3) pinDragMoved = true;
    }
  });

  document.addEventListener('mouseup', e => {
    panelResizing = false; panelDragging = false;
    if (draggingPin) {
      draggingPin.el.classList.remove('dragging-pin');
      if (pinDragMoved && db) {
        const rect = draggingPin.slide.getBoundingClientRect();
        const nx = Math.min(97, Math.max(3, (e.clientX - rect.left) / rect.width  * 100));
        const ny = Math.min(97, Math.max(3, (e.clientY - rect.top)  / rect.height * 100));
        db.collection('projects').doc(PROJECT_ID).collection('pins').doc(draggingPin.id).update({ x: nx, y: ny });
        e.stopPropagation();
      }
      draggingPin = null;
      setTimeout(() => { pinDragMoved = false; }, 80);
    }
  });

  /* ── Helpers ── */
  function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  function showToast(msg, color) {
    const t = document.createElement('div');
    t.style.cssText = `position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:${color};color:#fff;padding:10px 20px;border-radius:8px;font-size:12px;z-index:10003;font-family:inherit`;
    t.textContent = msg; document.body.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  function updateCbtn() {
    const btn = document.getElementById('lp-cbtn'); if (!btn) return;
    const all      = Object.values(pinsData).length;
    const resolved = Object.values(pinsData).filter(p => p.resolved).length;
    btn.innerHTML = all > 0
      ? `&#128172; ${resolved}<span style="opacity:.4;font-size:10px"> / ${all}</span>`
      : '&#128172;';
    const addBtn = document.getElementById('lp-add'); if (!addBtn) return;
    addBtn.innerHTML = commentMode ? '&#10005;' : '+';
    addBtn.style.fontSize = commentMode ? '15px' : '17px';
    addBtn.classList.toggle('on', commentMode);
  }

  function exitCommentMode() {
    commentMode = false;
    document.body.classList.remove('comment-mode');
    updateCbtn();
  }

  function closePanel() {
    panel.classList.remove('open');
    exitCommentMode();
    document.querySelectorAll('.lp-pin.active-pin').forEach(el => el.classList.remove('active-pin'));
    openPinId = null;
  }

  function requireAuth(cb) {
    if (currentUser) { cb(); return; }
    document.getElementById('lp-auth-overlay').classList.add('open');
    document.getElementById('lp-google-btn').onclick = () => {
      auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
        .then(() => { document.getElementById('lp-auth-overlay').classList.remove('open'); cb(); })
        .catch(err => console.warn('Loopin auth:', err));
    };
    document.getElementById('lp-auth-cancel').onclick = () => {
      document.getElementById('lp-auth-overlay').classList.remove('open');
    };
  }

  /* ── Posicionar panel junto al pin ── */
  function positionPanelNearPin(anchorEl) {
    const pinRect = anchorEl.getBoundingClientRect();
    const panelW = 320, margin = 12;
    const panelH = parseInt(panel.style.height) || 460;
    let left = pinRect.right + margin;
    if (left + panelW > window.innerWidth - margin) left = pinRect.left - panelW - margin;
    if (left < margin) left = window.innerWidth - panelW - margin;
    let top = Math.max(margin, Math.min(window.innerHeight - panelH - margin, pinRect.top - 16));
    panel.style.left = left + 'px'; panel.style.top = top + 'px'; panel.style.right = 'auto';
  }

  /* ── Renderizar pins ── */
  function renderPins() {
    pinElements = {};
    document.querySelectorAll('.lp-pin').forEach(el => el.remove());
    Object.entries(pinsData).forEach(([id, pin]) => {
      if (pin.slideIndex !== current) return;
      renderPin(id, pin);
    });
  }

  function renderPin(id, pin) {
    const slide = SLIDES[pin.slideIndex]; if (!slide) return;
    const el = document.createElement('div');
    el.className = 'lp-pin' + (pin.resolved ? ' resolved' : '') + (id === openPinId ? ' active-pin' : '');
    el.style.left = pin.x + '%'; el.style.top = pin.y + '%';
    el.innerHTML = `<span class="lp-pnum">${pin.num}</span>`;

    el.addEventListener('mousedown', e => {
      if (!commentMode) return;
      e.stopPropagation(); e.preventDefault();
      draggingPin = { id, el, slide };
      pinDragOx = e.clientX; pinDragOy = e.clientY; pinDragMoved = false;
      el.classList.add('dragging-pin');
    });
    el.addEventListener('click', e => {
      e.stopPropagation();
      if (pinDragMoved) return;
      openThreadPanel(id, el);
    });

    slide.style.position = slide.style.position || 'relative';
    slide.appendChild(el);
    pinElements[id] = el;
    return el;
  }

  /* ── Vista lista ── */
  function switchView(view) {
    panelView = view;
    document.getElementById('lpp-list-view').style.display   = view === 'list'   ? 'flex' : 'none';
    document.getElementById('lpp-thread-view').style.display = view === 'thread' ? 'flex' : 'none';
    document.getElementById('lpp-back').style.display        = view === 'thread' ? 'inline' : 'none';
  }

  function openListPanel(anchorEl) {
    openPinId = null;
    document.querySelectorAll('.lp-pin.active-pin').forEach(el => el.classList.remove('active-pin'));
    document.getElementById('lpp-title').textContent = 'Comentarios';
    document.getElementById('lpp-hdr-actions').innerHTML = '';
    switchView('list');
    renderPinList();
    panel.classList.add('open');
    if (anchorEl) positionPanelNearPin(anchorEl);
  }

  function renderPinList() {
    const list = document.getElementById('lpp-pin-list');
    const pins = Object.entries(pinsData)
      .filter(([, p]) => p.slideIndex === current)
      .sort(([, a], [, b]) => a.num - b.num);

    if (!pins.length) {
      list.innerHTML = '<div class="lpp-empty-list">Sin comentarios aún.<br>Hacé clic en "+ Nuevo comentario".</div>';
      return;
    }

    list.innerHTML = '';
    pins.forEach(([id, pin]) => {
      const item = document.createElement('div');
      item.className = 'lpp-pin-item';
      item.innerHTML = `
        <div class="lpp-pin-badge ${pin.resolved ? 'resolved' : ''}"><span>${pin.num}</span></div>
        <div class="lpp-pin-info">
          <div class="lpp-pin-author">${esc(pin.createdBy || '?')}</div>
          <div class="lpp-pin-preview" id="lpp-preview-${id}">...</div>
          <div class="lpp-pin-status">${pin.resolved ? '✓ Resuelto' : 'Abierto'}</div>
        </div>`;
      item.onclick = () => {
        const pinEl = pinElements[id];
        if (pinEl) pinEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => openThreadPanel(id, pinEl || null), pinEl ? 400 : 0);
      };
      list.appendChild(item);
      // cargar preview del primer thread
      if (db) {
        db.collection('projects').doc(PROJECT_ID).collection('pins').doc(id)
          .collection('threads').orderBy('timestamp').limit(1).get()
          .then(snap => {
            const el = document.getElementById(`lpp-preview-${id}`);
            if (!el) return;
            el.textContent = snap && !snap.empty ? snap.docs[0].data().text : 'Sin comentarios';
          });
      }
    });
  }

  /* ── Vista hilo ── */
  function openThreadPanel(pinId, anchorEl) {
    openPinId = pinId;
    const pin = pinsData[pinId]; if (!pin) return;

    // Resaltar pin activo
    document.querySelectorAll('.lp-pin.active-pin').forEach(el => el.classList.remove('active-pin'));
    const activePinEl = anchorEl || SLIDES[pin.slideIndex].querySelector(`.lp-pin:nth-child(${pin.num})`);
    if (anchorEl) anchorEl.classList.add('active-pin');

    document.getElementById('lpp-title').textContent = `Pin #${pin.num}`;

    const actEl = document.getElementById('lpp-hdr-actions');
    actEl.innerHTML = '';
    const resolveBtn = document.createElement('button');
    resolveBtn.className = 'lpp-action-btn lpp-resolve';
    resolveBtn.textContent = pin.resolved ? 'Reabrir' : 'Resolver';
    resolveBtn.onclick = () => requireAuth(() => toggleResolve(pinId));
    actEl.appendChild(resolveBtn);
    if (currentUser && currentUser.email === pin.createdBy) {
      const delBtn = document.createElement('button');
      delBtn.className = 'lpp-action-btn lpp-del';
      delBtn.textContent = 'Eliminar';
      delBtn.onclick = () => requireAuth(() => deletePin(pinId));
      actEl.appendChild(delBtn);
    }

    switchView('thread');
    loadThreads(pinId);
    panel.classList.add('open');
    if (anchorEl) positionPanelNearPin(anchorEl);
  }

  function loadThreads(pinId) {
    if (!db) return;
    db.collection('projects').doc(PROJECT_ID).collection('pins').doc(pinId)
      .collection('threads').orderBy('timestamp').get()
      .then(snap => {
        const container = document.getElementById('lpp-threads');
        if (!snap || snap.empty) {
          container.innerHTML = '<p style="color:#ccc;font-size:13px;text-align:center;margin:auto">Sin comentarios. Escribí el primero.</p>';
          return;
        }
        container.innerHTML = '';
        snap.docs.forEach(doc => {
          const d = doc.data();
          const ts = d.timestamp ? new Date(d.timestamp.toDate()).toLocaleString('es-AR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '';
          const div = document.createElement('div');
          div.className = 'lpp-thread';
          div.innerHTML = `
            ${d.authorPhoto ? `<img class="lpp-avatar" src="${d.authorPhoto}" referrerpolicy="no-referrer">` : '<div class="lpp-avatar"></div>'}
            <div class="lpp-bubble">
              <div class="lpp-author">${esc(d.authorName || d.authorEmail || '?')}</div>
              <div class="lpp-text">${esc(d.text || '')}</div>
              <div class="lpp-time">${ts}</div>
            </div>`;
          container.appendChild(div);
        });
        container.scrollTop = container.scrollHeight;
      });
  }

  async function toggleResolve(pinId) {
    const pin = pinsData[pinId]; if (!pin || !db) return;
    await db.collection('projects').doc(PROJECT_ID).collection('pins').doc(pinId).update({ resolved: !pin.resolved });
  }

  async function deletePin(pinId) {
    if (!db) return;
    const pinRef = db.collection('projects').doc(PROJECT_ID).collection('pins').doc(pinId);
    try {
      const threads = await pinRef.collection('threads').get();
      if (threads && threads.docs.length) await Promise.all(threads.docs.map(d => d.ref.delete()));
    } catch(e) { console.warn('Loopin: threads delete:', e); }
    try {
      await pinRef.delete();
      openListPanel();
    } catch(e) { showToast('No se pudo eliminar el pin: ' + e.message, '#ef4444'); }
  }

  async function createPin(slideIdx, x, y) {
    if (!db) return;
    const num = Object.values(pinsData).length + 1;
    const tempEl = document.createElement('div');
    tempEl.className = 'lp-pin';
    tempEl.style.cssText = `left:${x}%;top:${y}%;background:#CBCBD4;opacity:.6`;
    tempEl.innerHTML = `<span class="lp-pnum" style="color:#fff">${num}</span>`;
    SLIDES[slideIdx].appendChild(tempEl);

    const ref = db.collection('projects').doc(PROJECT_ID).collection('pins').doc();
    await ref.set({
      slideIndex: slideIdx, x, y, resolved: false, num,
      createdBy: currentUser.email,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    tempEl.remove();
    exitCommentMode();
    const pinEl = Array.from(SLIDES[slideIdx].querySelectorAll('.lp-pin'))
      .find(el => Math.abs(parseFloat(el.style.left) - x) < 2 && Math.abs(parseFloat(el.style.top) - y) < 2);
    openThreadPanel(ref.id, pinEl || null);
  }

  /* ── Eventos panel ── */
  document.getElementById('lpp-close').onclick = () => closePanel();
  document.getElementById('lpp-back').onclick  = () => { openListPanel(); };
  document.getElementById('lpp-new-btn').onclick = () => requireAuth(() => {
    commentMode = true;
    document.getElementById('lp-cbtn').classList.add('on');
    document.body.classList.add('comment-mode');
    updateCbtn();
    panel.classList.remove('open');
  });

  document.getElementById('lp-rsend').onclick = async () => {
    const input = document.getElementById('lpp-input');
    const text  = input.value.trim();
    if (!text || !openPinId) return;
    requireAuth(async () => {
      if (!db) return;
      input.value = '';
      await db.collection('projects').doc(PROJECT_ID).collection('pins').doc(openPinId)
        .collection('threads').add({
          text,
          authorName:  currentUser.displayName || '',
          authorEmail: currentUser.email,
          authorPhoto: currentUser.photoURL || '',
          timestamp:   firebase.firestore.FieldValue.serverTimestamp(),
        });
      loadThreads(openPinId);
    });
  };

  document.getElementById('lpp-input').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('lp-rsend').click(); }
  });

  /* 💬 → abre/cierra lista de pins */
  document.getElementById('lp-cbtn').addEventListener('click', () => {
    if (panel.classList.contains('open') && panelView === 'list') { closePanel(); return; }
    requireAuth(() => { exitCommentMode(); openListPanel(); });
  });

  /* + → entra/sale del modo comentario */
  document.getElementById('lp-add').addEventListener('click', () => {
    if (commentMode) { exitCommentMode(); return; }
    requireAuth(() => {
      commentMode = true;
      document.body.classList.add('comment-mode');
      panel.classList.remove('open');
      updateCbtn();
    });
  });

  /* Clic en slide para crear pin (solo en comment mode) */
  SLIDES.forEach((slide, si) => {
    slide.addEventListener('click', e => {
      if (!commentMode || recentlyDragged || pinDragMoved) return;
      if (e.target.closest('.lp-pin') || e.target.closest('#lp-bar') || e.target.closest('#lp-panel')) return;
      const rect = slide.getBoundingClientRect();
      const x = Math.min(97, Math.max(3, (e.clientX - rect.left) / rect.width  * 100));
      const y = Math.min(97, Math.max(3, (e.clientY - rect.top)  / rect.height * 100));
      createPin(si, x, y);
    });
  });

  /* ── Firebase init ── */
  function loadScript(src, cb) {
    const s = document.createElement('script'); s.src = src; s.onload = cb;
    document.head.appendChild(s);
  }
  const FB_SDKS = [
    'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js',
    'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js',
  ];
  let loaded = 0;
  FB_SDKS.forEach(src => loadScript(src, () => {
    if (++loaded < FB_SDKS.length) return;
    firebase.initializeApp(FB_CONFIG);
    auth = firebase.auth();
    db   = firebase.firestore();
    auth.onAuthStateChanged(user => { currentUser = user; updateCbtn(); });
    db.collection('projects').doc(PROJECT_ID).collection('pins').orderBy('num')
      .onSnapshot(snap => {
        pinsData = {};
        snap.forEach(doc => { pinsData[doc.id] = doc.data(); });
        renderPins();
        updateCbtn();
        if (panelView === 'list' && panel.classList.contains('open')) renderPinList();
        if (panelView === 'thread' && openPinId) {
          if (pinsData[openPinId]) openThreadPanel(openPinId);
          else { openListPanel(); }
        }
      });
  }));

})();

// <mone-bouquet> — сквозной букет в правом нижнем углу.
// API: el.show(), el.hide(), el.addFlower(sourceEl, src, opts) → Promise<id>,
//      el.removeFlower(id, targetEl, opts) → Promise. Клик/Enter → событие 'bouquet-open'.
// opts: { id, angle, lift, fromAngle, fromFilter } — fromAngle/fromFilter описывают вид цветка на экране.
(function () {
  if (customElements.get('mone-bouquet')) return;
  const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const ANGLES = [-8, 12, -20, 22, -2, 6, -15, 17, -24, 24];
  const LIFTS = [0, 6, -4, 10, 2, 8, -2, 5, 3, -6];
  // Геометрия в долях высоты букета: обёртка занимает низ от WT, воротник — 45% её высоты.
  const WT = 0.32, PIV = 0.76, EXT = 0.06, ASPECT = 0.75, COLLAR = 0.45;
  // Место каждого цветка в шапке: угол, верх головки (доля высоты), слой.
  const SLOTS = {
    peony: [0, 0.04, 7], rose: [-11, 0.09, 6], ranunculus: [12, 0.1, 6], tulip: [5, 0.26, 8],
    dianthus: [17, 0.18, 5], eustoma: [-16, 0.18, 5], sprayrose: [-5, 0.0, 3],
    gypsophila: [-21, 0.04, 2], astilbe: [20, 0.0, 2], eucalyptus: [-27, 0.22, 1], matthiola: [26, 0.12, 1]
  };

  class MoneBouquet extends HTMLElement {
    constructor() {
      super();
      this.flowers = new Map();
      this.count = 0;
      this.shown = false;
    }

    connectedCallback() {
      if (this._init) return;
      this._init = true;
      this.reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.setAttribute('data-trigger', '');
      this.innerHTML = `
        <div data-b-shadow style="position:absolute;left:20%;right:20%;bottom:-4px;height:12px;border-radius:50%;background:rgba(0,0,0,0.18);filter:blur(10px);opacity:0;transition:opacity 600ms ease;pointer-events:none;"></div>
        <div data-b-body role="button" tabindex="-1" aria-label="Соберём такой для вас" style="position:absolute;inset:0;opacity:0;transform:translateY(48px);cursor:pointer;outline:none;pointer-events:none;-webkit-tap-highlight-color:transparent;">
          <div data-b-lift style="position:absolute;inset:0;transition:transform 300ms ${EASE};">
            <div data-b-sway style="position:absolute;inset:0;transform-origin:50% ${PIV * 100}%;">
              <div data-b-wrap style="position:absolute;left:0;right:0;top:${WT * 100}%;bottom:0;"></div>
              <div data-b-mask style="position:absolute;left:0;right:0;top:0;bottom:0;pointer-events:none;"><div data-b-flowers style="position:absolute;left:0;right:0;top:0;bottom:0;"></div></div>
              <div data-b-front style="position:absolute;left:0;right:0;top:${WT * 100}%;bottom:0;"></div>
            </div>
          </div>
        </div>
        <div data-b-tip aria-hidden="true" style="position:absolute;right:calc(100% + 10px);top:50%;transform:translate(6px,-50%);opacity:0;white-space:nowrap;padding:8px 12px;border-radius:12px;background:#3B4636;color:#F3ECE0;font:400 13px/1.3 'Manrope',system-ui,sans-serif;pointer-events:none;transition:opacity 200ms ease,transform 300ms ${EASE};">Соберём такой для вас</div>`;
      this.body = this.querySelector('[data-b-body]');
      this.liftEl = this.querySelector('[data-b-lift]');
      this.swayEl = this.querySelector('[data-b-sway]');
      this.layer = this.querySelector('[data-b-flowers]');
      this.maskEl = this.querySelector('[data-b-mask]');
      this.wrapBox = this.querySelector('[data-b-wrap]');
      this.frontBox = this.querySelector('[data-b-front]');
      this.shadow = this.querySelector('[data-b-shadow]');
      this.tip = this.querySelector('[data-b-tip]');
      this.renderWrap();
      this.size();
      this.onResize = () => this.size();
      window.addEventListener('resize', this.onResize);
      this.style.opacity = '1';
      this.flying = 0;
      const hover = on => {
        this.hovering = on;
        this.liftEl.style.transform = on ? 'translateY(-4px)' : 'translateY(0px)';
        this.tip.style.opacity = on && !this.mob ? '1' : '0';
        this.tip.style.transform = on ? 'translate(0px,-50%)' : 'translate(6px,-50%)';
      };
      this.body.addEventListener('mouseenter', () => hover(true));
      this.body.addEventListener('mouseleave', () => hover(false));
      this.body.addEventListener('focus', () => hover(true));
      this.body.addEventListener('blur', () => hover(false));
      const open = () => this.dispatchEvent(new CustomEvent('bouquet-open', { bubbles: true }));
      this.body.addEventListener('click', open);
      this.body.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    }

    disconnectedCallback() { window.removeEventListener('resize', this.onResize); }

    static get observedAttributes() { return ['wrap-src']; }
    attributeChangedCallback() { if (this._init) this.renderWrap(); }

    renderWrap() {
      const src = this.getAttribute('wrap-src') || ((window.__resources || {}).bwrap) || 'assets/bouquet-wrap.webp';
      this.wrapBox.innerHTML = ''; this.frontBox.innerHTML = '';
      this.maskSrc = src;
      if (src) {
        [this.wrapBox, this.frontBox].forEach((box, k) => {
          const img = document.createElement('img');
          img.src = src; img.alt = '';
          img.style.cssText = 'width:100%;height:100%;object-fit:contain;object-position:50% 100%;display:block;user-select:none;' + (k ? 'clip-path:inset(45% 0 0 0);' : '');
          box.appendChild(img);
          if (!k) { this.wrapImg = img; this.ready(img).then(() => this.updateMask()); }
        });
      } else {
        this.wrapImg = null;
        const slot = document.createElement('image-slot');
        slot.id = 'bouquet-wrap';
        slot.setAttribute('fit', 'contain');
        slot.setAttribute('placeholder', 'Обёртка');
        slot.style.cssText = 'width:100%;height:62%;position:absolute;left:0;bottom:0;';
        this.wrapBox.appendChild(slot);
      }
    }

    size() {
      if (this.docked) { this.applyDock(); return; }
      const m = this.mob = window.innerWidth <= 640;
      this.h = m ? 96 : 150; this.w = Math.round(this.h * ASPECT);
      // телефон: стоит на правом краю нижней панели (место 76px), низ обёртки на 6px выше низа панели
      Object.assign(this.style, { position: 'fixed', left: 'auto', top: 'auto', right: m ? (12 + (76 - this.w) / 2) + 'px' : '28px', bottom: m ? 'calc(var(--mp-b, 12px) + 6px + env(safe-area-inset-bottom))' : '28px', width: this.w + 'px', height: this.h + 'px', zIndex: m ? '27' : '25', pointerEvents: 'none', display: 'block', transition: m ? 'transform 400ms ' + EASE : '' });
      if (!m) this.style.transform = '';
      this.tip.style.display = m ? 'none' : '';
      this.flowers.forEach(f => this.placeFlower(f));
      this.updateMask();
    }

    applyDock() {
      const t = this.docked;
      if (!t) return;
      this.style.position = 'absolute';
      const r = t.getBoundingClientRect(), op = this.offsetParent;
      const p = op && op !== document.body && op !== document.documentElement ? op.getBoundingClientRect() : { left: -window.scrollX, top: -window.scrollY };
      this.w = r.width; this.h = r.height;
      Object.assign(this.style, { transform: '', transition: '', left: (r.left - p.left) + 'px', top: (r.top - p.top) + 'px', right: 'auto', bottom: 'auto', width: r.width + 'px', height: r.height + 'px', zIndex: '5' });
      this.flowers.forEach(f => this.placeFlower(f));
      this.updateMask();
    }

    // Маска слоя цветов: выше воротника — всё, ниже — только внутри силуэта обёртки.
    updateMask() {
      const m = this.maskEl;
      if (!m || !this.w || !this.h) return;
      // запас маски — половина ширины букета, чтобы ничего не выходило далеко за его края
      const MP = Math.round(this.w * 0.5);
      // справа запас не заходит за край экрана (иначе страница становится шире)
      let MR = MP;
      if (this.docked) { const r = this.getBoundingClientRect(); MR = Math.max(0, Math.min(MP, Math.floor(document.documentElement.clientWidth - r.right) - 1)); }
      Object.assign(m.style, { left: -MP + 'px', right: -MR + 'px', top: -MP + 'px' });
      Object.assign(this.layer.style, { left: MP + 'px', right: MR + 'px', top: MP + 'px' });
      const W = this.w, H = this.h, bh = (1 - WT) * H, collar = MP + (WT + COLLAR * (1 - WT)) * H;
      const layers = ['linear-gradient(#000, #000)'], sizes = ['100% ' + collar + 'px'], pos = ['0px 0px'];
      const im = this.wrapImg;
      if (im && im.naturalWidth && this.maskSrc) {
        const r = im.naturalWidth / im.naturalHeight;
        let dw = W, dh = W / r;
        if (dh > bh) { dh = bh; dw = bh * r; }
        layers.push('url("' + this.maskSrc + '")'); sizes.push(dw + 'px ' + dh + 'px'); pos.push((MP + (W - dw) / 2) + 'px ' + (MP + WT * H + bh - dh) + 'px');
      }
      const set = (k, v) => { m.style.setProperty(k, v); m.style.setProperty('-webkit-' + k, v); };
      set('mask-image', layers.join(', '));
      set('mask-size', sizes.join(', '));
      set('mask-position', pos.join(', '));
      set('mask-repeat', 'no-repeat');
      m.style.setProperty('mask-composite', 'add');
      m.style.setProperty('-webkit-mask-composite', 'source-over');
    }

    flip(from, to, instant) {
      if (instant || this.reduce) return Promise.resolve();
      const s = from.width / Math.max(1, to.width), dx = from.left - to.left, dy = from.top - to.top;
      const arc = -Math.min(180, Math.abs(dx) * 0.2 + 60);
      if (this.flipAnim) this.flipAnim.cancel();
      this.style.transformOrigin = '0 0';
      this.flipAnim = this.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.45 + arc}px) scale(${(s + 1) / 2})`, offset: 0.5 },
        { transform: 'translate(0px, 0px) scale(1)' }
      ], { duration: 1400, easing: EASE });
      return this.flipAnim.finished.catch(() => {});
    }

    dock(target, opts = {}) {
      if (this.docked === target) return;
      this.style.opacity = '1';
      this.show();
      const from = this.getBoundingClientRect();
      this.docked = target;
      this.applyDock();
      this.shadow.style.opacity = '0';
      this.tip.style.display = 'none';
      return this.flip(from, this.getBoundingClientRect(), opts.instant).then(() => {
        if (this.docked !== target || this.reduce || opts.still) return;
        if (this.floatAnim) this.floatAnim.cancel();
        this.floatAnim = this.liftEl.parentElement.animate([{ transform: 'translateY(0px)' }, { transform: 'translateY(-5px)' }, { transform: 'translateY(0px)' }, { transform: 'translateY(5px)' }, { transform: 'translateY(0px)' }], { duration: 8000, iterations: Infinity, easing: 'ease-in-out', composite: 'add' });
      });
      if (!this.ro) { this.ro = new ResizeObserver(() => { if (this.docked) this.applyDock(); }); this.ro.observe(document.body); }
    }

    undock(opts = {}) {
      if (!this.docked) return;
      const from = this.getBoundingClientRect();
      this.docked = null;
      if (this.floatAnim) { this.floatAnim.cancel(); this.floatAnim = null; }
      this.size();
      this.shadow.style.opacity = this.shown ? '1' : '0';
      this.flip(from, this.getBoundingClientRect(), opts.instant);
    }

    show() {
      if (this.shown) return;
      this.shown = true;
      this.body.style.pointerEvents = 'auto';
      this.body.tabIndex = 0;
      this.shadow.style.opacity = '1';
      if (this.bodyAnim) this.bodyAnim.cancel();
      this.bodyAnim = this.body.animate([{ opacity: 0, transform: 'translateY(48px)' }, { opacity: 1, transform: 'translateY(0px)' }], { duration: this.reduce ? 300 : 900, easing: EASE, fill: 'forwards' });
    }

    hide() {
      if (!this.shown || this.flowers.size || this.docked) return;
      this.shown = false;
      this.body.style.pointerEvents = 'none';
      this.body.tabIndex = -1;
      this.shadow.style.opacity = '0';
      if (this.bodyAnim) this.bodyAnim.cancel();
      this.bodyAnim = this.body.animate([{ opacity: 1, transform: 'translateY(0px)' }, { opacity: 0, transform: 'translateY(48px)' }], { duration: this.reduce ? 200 : 500, easing: 'ease-in', fill: 'forwards' });
    }

    makeFlower(src, angle, lift, top, z) {
      const el = document.createElement('div');
      el.style.cssText = `position:absolute;left:0;top:0;width:0;height:0;z-index:${z};transform:rotate(${angle}deg);`;
      const img = document.createElement('img');
      img.src = src; img.alt = '';
      img.style.cssText = 'position:absolute;display:block;max-width:none;user-select:none;';
      el.appendChild(img);
      return { el, img, angle, lift, top };
    }

    // Стебель проходит через точку схода (PIV) под воротником, верх головки — на высоте top.
    placeFlower(f) {
      const H = this.h, a = f.angle * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a);
      const px = this.w / 2, py = PIV * H, s = (PIV - f.top) * H / Math.cos(a), L = s + EXT * H;
      const ratio = f.img.naturalWidth && f.img.naturalHeight ? f.img.naturalWidth / f.img.naturalHeight : 0.4;
      const bx = px - ux * EXT * H, by = py - uy * EXT * H, w = L * ratio;
      Object.assign(f.el.style, { left: bx + 'px', top: by + 'px' });
      Object.assign(f.img.style, { height: L + 'px', width: w + 'px', left: (-w / 2) + 'px', top: (-L) + 'px' });
    }

    swing() {
      if (this.reduce) return;
      this.swayEl.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 400, easing: 'ease-out', composite: 'add' });
      this.swayEl.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(-2deg)' }, { transform: 'rotate(1deg)' }, { transform: 'rotate(0deg)' }], { duration: 600, easing: 'ease-out' });
    }

    ready(img) {
      return img.complete && img.naturalWidth ? Promise.resolve() : new Promise(r => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); });
    }

    // Летящая копия: из прямоугольника a (с углом/фильтром) в прямоугольник b.
    flight(src, a, b, onLand) {
      this.flying++;
      this.style.opacity = '1';
      const img = document.createElement('img');
      img.src = src; img.alt = '';
      img.style.cssText = `position:fixed;left:${a.cx - a.w / 2}px;top:${a.cy - a.h / 2}px;width:${a.w}px;height:${a.h}px;max-width:none;z-index:40;pointer-events:none;will-change:transform,filter;`;
      document.body.appendChild(img);
      const dx = b.cx - a.cx, dy = b.cy - a.cy, s = b.h / a.h, mob = window.innerWidth <= 640;
      // телефон: отрыв на 14px, затем заметная дуга вверх (до 30% окна) и вниз к букету
      const arc = mob ? -Math.min(window.innerHeight * 0.3, Math.abs(dy) * 0.35 + 90) : -Math.min(160, Math.abs(dx) * 0.25 + 60);
      const mid = `translate(${dx * 0.5}px, ${dy * 0.5 + arc}px) rotate(${(a.angle + b.angle) / 2}deg) scale(${(1 + s) / 2})`;
      const kf = [{ transform: `translate(0px,0px) rotate(${a.angle}deg) scale(1)`, filter: a.filter }];
      if (mob) kf.push({ transform: `translate(0px,-14px) rotate(${a.angle + 6}deg) scale(1)`, filter: a.filter, offset: 0.12 });
      kf.push({ transform: mid, filter: 'blur(0px) brightness(1)', offset: mob ? 0.5 : 0.45 }, { transform: `translate(${dx}px, ${dy}px) rotate(${b.angle}deg) scale(${s})`, filter: b.filter });
      const dur = mob ? 1300 : 1100;
      const anim = img.animate(kf, { duration: dur, easing: EASE, fill: 'forwards' });
      if (onLand) setTimeout(() => { onLand(); img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }); }, dur - 150);
      return anim.finished.catch(() => {}).then(() => { img.remove(); this.flying--; });
    }

    rectOf(el, angle) {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: el.offsetWidth, h: el.offsetHeight, angle };
    }

    addFlower(source, src, opts = {}) {
      const id = opts.id || ('f' + (++this.count));
      if (this.flowers.has(id)) return Promise.resolve(id);
      const i = this.flowers.size;
      const sl = SLOTS[id] || [ANGLES[i % ANGLES.length], 0.1, 4];
      const f = this.makeFlower(src, sl[0], 0, sl[1], sl[2]);
      this.flowers.set(id, f);
      f.el.style.visibility = 'hidden';
      this.layer.appendChild(f.el);
      return this.ready(f.img).then(() => {
        this.placeFlower(f);
        if (this.reduce || !source) {
          f.el.style.visibility = '';
          if (opts.pop && !this.reduce) f.img.animate([{ opacity: 0, transform: 'translateY(16px) scale(0.6)' }, { opacity: 1, transform: 'translateY(0px) scale(1)' }], { duration: 600, easing: EASE });
          return id;
        }
        const a = this.rectOf(source, opts.fromAngle || 0); a.filter = opts.fromFilter || 'blur(0px) brightness(1)';
        const b = this.rectOf(f.img, f.angle); b.filter = 'blur(0px) brightness(1)';
        // центр цветка в букете: rect уже учитывает поворот вокруг точки перевязки
        return this.flight(src, a, b, () => { if (this.flowers.get(id) === f) f.el.style.visibility = ''; }).then(() => { if (this.flowers.get(id) === f) { f.el.style.visibility = ''; this.swing(); } return id; });
      });
    }

    removeFlower(id, target, opts = {}) {
      const f = this.flowers.get(id);
      if (!f) return Promise.resolve();
      this.flowers.delete(id);
      if (this.reduce || !target) { f.el.remove(); return Promise.resolve(); }
      const a = this.rectOf(f.img, f.angle); a.filter = 'blur(0px) brightness(1)';
      const b = this.rectOf(target, opts.toAngle || 0); b.filter = opts.toFilter || 'blur(0px) brightness(1)';
      f.el.style.visibility = 'hidden';
      this.swing();
      return this.flight(f.img.src, a, b).then(() => f.el.remove());
    }
  }
  customElements.define('mone-bouquet', MoneBouquet);
})();

/*
 * Hứng Sao (Star Catcher): game HTML5 cho YouTube Playables.
 * Không dùng thư viện, không tải file ảnh/âm thanh: mọi hình được vẽ bằng Canvas
 * (vẽ sẵn vào canvas phụ để chạy nhanh), âm thanh tổng hợp bằng Web Audio.
 *
 * SDK: firstFrameReady/gameReady, cloud save (loadData → saveData), onPause/onResume
 * (dừng vòng lặp, âm thanh, nhận input), isAudioEnabled/onAudioEnabledChange,
 * getLanguage, sendScore, health.
 */
(() => {
  'use strict';

  // ================= SDK =================
  // Trong Playables dùng SDK thật. Ở máy (SDK không làm gì hoặc không tải được)
  // dùng bản giả: lưu localStorage, ngôn ngữ lấy từ ?lang=vi|en.
  // Không ghi đè biến toàn cục `ytgame`.
  // Lưu ý: SDK báo IN_PLAYABLES_ENV = true với MỌI trang nằm trong iframe (vd. itch.io),
  // nên khi khởi động còn kiểm tra thêm: SDK không trả lời thì chuyển sang bản giả.
  const realSdk = typeof ytgame !== 'undefined' ? ytgame : null;
  let sdk = realSdk && realSdk.IN_PLAYABLES_ENV ? realSdk : createStubSdk();

  function createStubSdk() {
    const KEY = 'hung-sao-save';
    const noop = () => {};
    const subscribe = () => noop;
    let lang = 'vi-VN';
    try { lang = new URLSearchParams(location.search).get('lang') || lang; } catch { /* bỏ qua */ }
    return {
      IN_PLAYABLES_ENV: false,
      game: {
        firstFrameReady: noop,
        gameReady: noop,
        loadData: () => {
          try { return Promise.resolve(localStorage.getItem(KEY) || ''); }
          catch { return Promise.resolve(''); }
        },
        saveData: (data) => {
          try { localStorage.setItem(KEY, data); } catch { /* bỏ qua */ }
          return Promise.resolve();
        },
      },
      system: {
        onPause: subscribe,
        onResume: subscribe,
        isAudioEnabled: () => true,
        onAudioEnabledChange: subscribe,
        getLanguage: () => Promise.resolve(lang),
      },
      engagement: { sendScore: () => Promise.resolve() },
      health: { logError: noop, logWarning: noop },
    };
  }

  window.addEventListener('error', () => sdk.health.logError());
  window.addEventListener('unhandledrejection', () => sdk.health.logError());

  // ================= Ngôn ngữ =================
  const TEXT = {
    vi: {
      title: 'Hứng Sao',
      hint: 'Kéo ngón tay hoặc dùng ← → để di chuyển lọ',
      play: 'Chơi',
      again: 'Chơi lại',
      best: 'Kỷ lục',
      score: 'Điểm',
      over: 'Hết lượt!',
      newBest: 'Kỷ lục mới!',
      caught: 'Sao đã hứng',
      combo: 'Chuỗi',
      life: 'mạng',
      tapAny: 'hoặc chạm vào bất kỳ đâu',
      boom: 'Bùm!',
      go: 'Tiếp tục!',
    },
    en: {
      title: 'Star Catcher',
      hint: 'Drag or use ← → to move the jar',
      play: 'Play',
      again: 'Play again',
      best: 'Best',
      score: 'Score',
      over: 'Game over!',
      newBest: 'New best!',
      caught: 'Stars caught',
      combo: 'Combo',
      life: 'life',
      tapAny: 'or tap anywhere',
      boom: 'Boom!',
      go: 'Go!',
    },
  };
  let t = TEXT.en;
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const fz = (px) => Math.max(13, Math.round(px));

  // ================= Kích thước =================
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  // W,H: màn hình. FX,FW: vùng chơi (giữa màn hình, không quá rộng). S: đơn vị đo.
  let W = 1, H = 1, dpr = 1, FX = 0, FW = 1, S = 1;
  let itemR = 10, jw = 10, jh = 10, groundY = 0;
  let bg = null;
  const SPR = {};

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    FW = Math.min(W, H * 1.2);
    FX = (W - FW) / 2;
    S = Math.min(FW, H);
    itemR = S * 0.045;
    jw = S * 0.2;
    jh = jw * 1.1;
    groundY = H - S * 0.05;
    buildBackground();
    buildSprites();
  }
  window.addEventListener('resize', resize);

  // ================= Tiện ích vẽ =================
  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;

  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  function starPath(g, cx, cy, r, inner) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * inner;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      g.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    g.closePath();
  }
  function heartPath(g, cx, cy, s) {
    g.beginPath();
    g.moveTo(cx, cy + s * 0.62);
    g.bezierCurveTo(cx - s * 1.15, cy - s * 0.05, cx - s * 0.6, cy - s * 0.95, cx, cy - s * 0.38);
    g.bezierCurveTo(cx + s * 0.6, cy - s * 0.95, cx + s * 1.15, cy - s * 0.05, cx, cy + s * 0.62);
    g.closePath();
  }
  function glow(g, c, rgb, a, r0 = 0) {
    const gr = g.createRadialGradient(c, c, r0, c, c, c);
    gr.addColorStop(0, `rgba(${rgb},${a})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, c * 2, c * 2);
  }

  // Sprite: vẽ một lần vào canvas phụ theo dpr, sau đó chỉ drawImage
  function makeSprite(size, fn) {
    const c = document.createElement('canvas');
    const px = Math.max(2, Math.ceil(size * dpr));
    c.width = c.height = px;
    const g = c.getContext('2d');
    g.scale(px / size, px / size);
    fn(g, size / 2);
    c.size = size;
    return c;
  }
  function blit(spr, x, y, scale = 1, rot = 0, alpha = 1) {
    const s = spr.size * scale;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(spr, -s / 2, -s / 2, s, s);
    ctx.restore();
  }

  // ================= Nền (vẽ sẵn) =================
  function buildBackground() {
    bg = bg || document.createElement('canvas');
    bg.width = canvas.width;
    bg.height = canvas.height;
    const g = bg.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = rng(7);

    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#070b24');
    sky.addColorStop(0.45, '#1d1752');
    sky.addColorStop(0.75, '#4a2470');
    sky.addColorStop(1, '#a8457a');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    const big = Math.max(W, H) * 0.5;
    for (const [rgb, x, y] of [['106,92,255', 0.2, 0.25], ['255,106,213', 0.8, 0.4], ['63,208,255', 0.45, 0.6]]) {
      const gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, big);
      gr.addColorStop(0, `rgba(${rgb},0.16)`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }

    const n = Math.min(450, Math.round((W * H) / 2200));
    g.fillStyle = '#ffffff';
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.25 + R() * 0.6;
      const s = R() * 1.4 + 0.4;
      g.fillRect(R() * W, R() * H * 0.8, s, s);
    }
    g.globalAlpha = 1;

    // Trăng
    const mx = W * 0.84, my = Math.max(H * 0.2, S * 0.3), mr = S * 0.07;
    const mg = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 4);
    mg.addColorStop(0, 'rgba(255,236,190,0.3)');
    mg.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = mg;
    g.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    const mb = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    mb.addColorStop(0, '#fffdf0');
    mb.addColorStop(1, '#f2d692');
    g.fillStyle = mb;
    circle(g, mx, my, mr);
    g.fillStyle = 'rgba(190,150,90,0.28)';
    circle(g, mx + mr * 0.3, my - mr * 0.2, mr * 0.2);
    circle(g, mx - mr * 0.3, my + mr * 0.3, mr * 0.14);
    circle(g, mx + mr * 0.1, my + mr * 0.45, mr * 0.09);

    // Đồi phía sau + cây thông
    const back = hill(g, H - S * 0.2, S * 0.05, '#2b1950', R);
    g.fillStyle = '#2b1950';
    for (let x = R() * S * 0.1; x < W; x += S * (0.06 + R() * 0.12)) {
      if (R() < 0.35) continue;
      const y = back(x), h = S * (0.04 + R() * 0.05);
      g.beginPath();
      g.moveTo(x - h * 0.35, y + 2);
      g.lineTo(x, y - h);
      g.lineTo(x + h * 0.35, y + 2);
      g.fill();
    }

    // Đồi phía trước + nhà sáng đèn
    const front = hill(g, H - S * 0.085, S * 0.03, '#150c2b', R);
    for (let x = R() * S * 0.3; x < W; x += S * (0.25 + R() * 0.35)) {
      const y = front(x) + S * 0.01, hw = S * 0.035, hh = S * 0.03;
      g.fillStyle = '#150c2b';
      g.fillRect(x - hw, y - hh, hw * 2, hh + 4);
      g.beginPath();
      g.moveTo(x - hw * 1.2, y - hh);
      g.lineTo(x, y - hh * 2);
      g.lineTo(x + hw * 1.2, y - hh);
      g.fill();
      const wg = g.createRadialGradient(x, y - hh * 0.5, 0, x, y - hh * 0.5, hw * 2.2);
      wg.addColorStop(0, 'rgba(255,200,100,0.35)');
      wg.addColorStop(1, 'rgba(255,200,100,0)');
      g.fillStyle = wg;
      g.fillRect(x - hw * 2.2, y - hh * 2.7, hw * 4.4, hw * 4.4);
      g.fillStyle = '#ffcf6b';
      g.fillRect(x - hw * 0.55, y - hh * 0.75, hw * 0.4, hh * 0.4);
      g.fillRect(x + hw * 0.15, y - hh * 0.75, hw * 0.4, hh * 0.4);
    }
  }

  function hill(g, baseY, amp, color, R) {
    const ph = R() * 6, f = TAU / (S * 1.6);
    const yAt = (x) => baseY + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.3 + ph * 2) * amp * 0.4;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, yAt(x));
    g.lineTo(W, H);
    g.closePath();
    g.fill();
    return yAt;
  }

  // ================= Sprite nhân vật =================
  const SPARK_COLORS = {
    blue: '120,200,255', gold: '255,205,80', pink: '255,110,160',
    red: '255,85,85', white: '255,255,255', green: '120,255,170',
  };

  function buildSprites() {
    const R = itemR;
    SPR.star = makeSprite(R * 4, (g, c) => cuteStar(g, c, R, ['#ffffff', '#c4e8ff', '#3f9ff0'], '150,215,255'));
    SPR.gold = makeSprite(R * 5.2, (g, c) => {
      glow(g, c, '255,200,60', 0.45, R * 0.4);
      g.save();
      g.translate(c, c);
      g.fillStyle = 'rgba(255,225,130,0.45)';
      for (let i = 0; i < 8; i++) {
        g.rotate(Math.PI / 4);
        g.beginPath();
        g.moveTo(-R * 0.12, 0);
        g.lineTo(0, -c * 0.92);
        g.lineTo(R * 0.12, 0);
        g.fill();
      }
      g.restore();
      cuteStar(g, c, R * 1.2, ['#ffffff', '#ffe27a', '#f59a00'], null);
    });
    SPR.heart = makeSprite(R * 4, (g, c) => {
      glow(g, c, '255,110,160', 0.45, R * 0.3);
      heartPath(g, c, c, R);
      const f = g.createRadialGradient(c - R * 0.3, c - R * 0.4, R * 0.05, c, c, R * 1.1);
      f.addColorStop(0, '#ffe0ea');
      f.addColorStop(0.5, '#ff7aa8');
      f.addColorStop(1, '#e02d6c');
      g.fillStyle = f;
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.ellipse(c - R * 0.38, c - R * 0.3, R * 0.16, R * 0.09, -0.7, 0, TAU);
      g.fill();
    });
    SPR.bomb = makeSprite(R * 3.2, (g, c) => {
      const r = R * 0.95;
      glow(g, c, '255,70,70', 0.3, r * 0.6);
      const b = g.createRadialGradient(c - r * 0.35, c - r * 0.35, r * 0.05, c, c, r);
      b.addColorStop(0, '#767b9c');
      b.addColorStop(0.55, '#262838');
      b.addColorStop(1, '#0c0d15');
      g.fillStyle = b;
      circle(g, c, c, r);
      g.strokeStyle = 'rgba(255,90,90,0.6)';
      g.lineWidth = r * 0.08;
      g.beginPath();
      g.arc(c, c, r * 0.96, 0, TAU);
      g.stroke();
      g.fillStyle = '#8a8fa8';
      rr(g, c - r * 0.28, c - r * 1.12, r * 0.56, r * 0.3, r * 0.08);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.ellipse(c - r * 0.4, c - r * 0.42, r * 0.22, r * 0.11, -0.7, 0, TAU);
      g.fill();
      // Mặt cau có
      g.strokeStyle = '#ff6b6b';
      g.lineCap = 'round';
      g.lineWidth = r * 0.1;
      g.beginPath();
      g.moveTo(c - r * 0.5, c - r * 0.1); g.lineTo(c - r * 0.14, c + r * 0.04);
      g.moveTo(c + r * 0.5, c - r * 0.1); g.lineTo(c + r * 0.14, c + r * 0.04);
      g.stroke();
      g.fillStyle = '#ff6b6b';
      circle(g, c - r * 0.27, c + r * 0.2, r * 0.08);
      circle(g, c + r * 0.27, c + r * 0.2, r * 0.08);
      g.lineWidth = r * 0.07;
      g.beginPath();
      g.arc(c, c + r * 0.6, r * 0.18, 1.15 * Math.PI, 1.85 * Math.PI);
      g.stroke();
    });
    SPR.spark = {};
    for (const [k, rgb] of Object.entries(SPARK_COLORS)) {
      SPR.spark[k] = makeSprite(S * 0.06, (g, c) => {
        glow(g, c, rgb, 0.8);
        g.fillStyle = 'rgba(255,255,255,0.95)';
        g.beginPath();
        g.moveTo(c, c * 0.2);
        g.quadraticCurveTo(c, c, c * 1.8, c);
        g.quadraticCurveTo(c, c, c, c * 1.8);
        g.quadraticCurveTo(c, c, c * 0.2, c);
        g.quadraticCurveTo(c, c, c, c * 0.2);
        g.fill();
      });
    }
  }

  function cuteStar(g, c, R, cols, glowRgb) {
    if (glowRgb) glow(g, c, glowRgb, 0.5, R * 0.3);
    starPath(g, c, c, R, 0.52);
    const f = g.createRadialGradient(c - R * 0.25, c - R * 0.35, R * 0.05, c, c, R * 1.1);
    f.addColorStop(0, cols[0]);
    f.addColorStop(0.45, cols[1]);
    f.addColorStop(1, cols[2]);
    g.lineJoin = 'round';
    g.lineWidth = R * 0.22;
    g.strokeStyle = cols[2];
    g.stroke();
    g.fillStyle = f;
    g.fill();
    g.fillStyle = '#22284f';
    circle(g, c - R * 0.2, c + R * 0.02, R * 0.085);
    circle(g, c + R * 0.2, c + R * 0.02, R * 0.085);
    g.fillStyle = '#ffffff';
    circle(g, c - R * 0.17, c - R * 0.01, R * 0.03);
    circle(g, c + R * 0.23, c - R * 0.01, R * 0.03);
    g.fillStyle = 'rgba(255,110,150,0.55)';
    g.beginPath(); g.ellipse(c - R * 0.36, c + R * 0.18, R * 0.08, R * 0.05, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(c + R * 0.36, c + R * 0.18, R * 0.08, R * 0.05, 0, 0, TAU); g.fill();
    g.strokeStyle = '#22284f';
    g.lineWidth = R * 0.06;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(c, c + R * 0.12, R * 0.1, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  }

  // Sao lấp lánh ở nền + sao trong lọ (toạ độ chuẩn hoá, cố định)
  const R0 = rng(42);
  const twinkles = Array.from({ length: 22 }, () => ({ x: R0(), y: R0() * 0.6, p: R0() * TAU, s: 0.4 + R0() * 0.6 }));
  const jarSlots = Array.from({ length: 16 }, () => ({ x: (R0() - 0.5) * 0.6, y: 0.2 + R0() * 0.6, p: R0() * TAU }));

  // ================= Trạng thái =================
  let state = 'loading'; // loading | menu | playing | gameover
  let paused = false;
  let score = 0, lives = 3, elapsed = 0, spawnT = 0, overT = 0, clock = 0;
  let combo = 0, roundCaught = 0, newBest = false;
  let flash = 0, shake = 0, menuSpawnT = 0, shootT = 3, musicT = 0, beat = 0;
  let items = [], particles = [], texts = [];
  // Trúng bom: nổ, mọi thứ văng ra (debris), sóng xung kích (rings), dừng STUN giây
  const STUN = 1.2;
  let stunT = 0, debris = [], rings = [];
  let shooting = null;
  const jar = { nx: 0.5, target: 0.5, tilt: 0, squash: 0, happy: 0, hurt: 0, blink: 3, lastX: 0 };
  const keys = { left: false, right: false };
  const mult = () => 1 + Math.min(4, Math.floor(combo / 8));

  // ================= Cloud save =================
  let save = { v: 2, best: 0, plays: 0 };
  let saveLoaded = false; // saveData chỉ được gọi sau khi loadData thành công

  function parseSave(raw) {
    const fallback = { v: 2, best: 0, plays: 0 };
    if (!raw) return fallback;
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return fallback;
      // Đọc được cả save của bản cũ (v1): trường thiếu/sai dùng mặc định
      return {
        v: 2,
        best: Number.isFinite(o.best) ? Math.max(0, Math.floor(o.best)) : 0,
        plays: Number.isFinite(o.plays) ? Math.max(0, Math.floor(o.plays)) : 0,
      };
    } catch {
      sdk.health.logWarning();
      return fallback;
    }
  }

  function persist() {
    if (!saveLoaded) return;
    sdk.game.saveData(JSON.stringify(save)).catch(() => sdk.health.logWarning());
  }

  // ================= Âm thanh =================
  let audioOn = sdk.system.isAudioEnabled();
  let actx = null;

  function ensureAudio() {
    if (actx || !audioOn) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) actx = new AC();
  }

  function tone(freq, dur, type = 'sine', vol = 0.1, slide = 0, delay = 0) {
    if (!audioOn || paused || !actx) return;
    if (actx.state === 'suspended') actx.resume();
    const now = actx.currentTime + delay;
    const osc = actx.createOscillator();
    const gain = actx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(actx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  // Tiếng nổ: nhiễu trắng qua bộ lọc thông thấp + tiếng trầm
  let noiseBuf = null;
  function boomSound() {
    if (!audioOn || paused || !actx) return;
    if (actx.state === 'suspended') actx.resume();
    if (!noiseBuf) {
      const len = Math.floor(actx.sampleRate * 0.8);
      noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    }
    const now = actx.currentTime;
    const src = actx.createBufferSource();
    src.buffer = noiseBuf;
    const lp = actx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2000, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + 0.7);
    const g = actx.createGain();
    g.gain.value = 0.35;
    src.connect(lp).connect(g).connect(actx.destination);
    src.start(now);
    tone(80, 0.6, 'sine', 0.16, -40);
    tone(160, 0.3, 'square', 0.05, -100);
  }

  // Nhạc nền nhẹ (ngũ cung), chỉ khi đang chơi
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const MELODY = [0, 2, 4, 2, 3, 1, 4, 5, 4, 2, 3, 1, 0, 2, 1, 0];
  function musicStep(dt) {
    musicT += dt;
    if (musicT < 0.3) return;
    musicT -= 0.3;
    tone(SCALE[MELODY[beat % MELODY.length]], 0.28, 'triangle', 0.03);
    if (beat % 4 === 0) tone(SCALE[MELODY[beat % MELODY.length]] / 4, 0.6, 'sine', 0.05);
    beat++;
  }

  sdk.system.onAudioEnabledChange((enabled) => {
    audioOn = enabled;
    if (!actx) return;
    if (enabled && !paused) actx.resume(); else actx.suspend();
  });

  // ================= Tạm dừng / tiếp tục =================
  sdk.system.onPause(() => {
    paused = true;
    keys.left = keys.right = false;
    stopLoop();
    if (actx) actx.suspend();
    persist();
  });
  sdk.system.onResume(() => {
    paused = false;
    if (actx && audioOn) actx.resume();
    startLoop();
  });

  // ================= Điều khiển =================
  function aimAt(clientX) {
    const half = jw / 2 / FW;
    jar.target = clamp((clientX - FX) / FW, half, 1 - half);
  }

  function onPress(clientX) {
    if (paused) return;
    ensureAudio();
    if (state === 'menu' || (state === 'gameover' && overT > 0.5)) startGame();
    else if (state === 'playing' && clientX !== undefined) aimAt(clientX);
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
    onPress(e.clientX);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (paused || state !== 'playing') return;
    if (e.pointerType === 'mouse' || e.buttons) aimAt(e.clientX);
  });
  const LEFT = ['ArrowLeft', 'a', 'A'], RIGHT = ['ArrowRight', 'd', 'D'];
  window.addEventListener('keydown', (e) => {
    if (paused) return;
    if (LEFT.includes(e.key)) keys.left = true;
    else if (RIGHT.includes(e.key)) keys.right = true;
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onPress(); }
    // Không chặn phím Esc (yêu cầu của Playables)
  });
  window.addEventListener('keyup', (e) => {
    if (LEFT.includes(e.key)) keys.left = false;
    else if (RIGHT.includes(e.key)) keys.right = false;
  });

  // ================= Luật chơi =================
  function startGame() {
    state = 'playing';
    score = 0;
    lives = 3;
    combo = 0;
    roundCaught = 0;
    elapsed = 0;
    spawnT = 0.6;
    musicT = 0;
    beat = 0;
    items = [];
    texts = [];
    debris = [];
    rings = [];
    stunT = 0;
    newBest = false;
    tone(523, 0.12, 'triangle', 0.1);
    tone(784, 0.18, 'triangle', 0.1, 0, 0.1);
  }

  function endGame() {
    state = 'gameover';
    overT = 0;
    save.plays += 1;
    if (score > save.best) {
      save.best = score;
      newBest = true;
      // Điểm gửi lên phải khớp kỷ lục trong cloud save
      sdk.engagement.sendScore({ value: save.best }).catch(() => sdk.health.logWarning());
      confetti();
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, 0, i * 0.12));
    } else {
      tone(392, 0.3, 'triangle', 0.09, 0, 0);
      tone(311, 0.5, 'triangle', 0.09, -60, 0.25);
    }
    persist();
  }

  function spawn(decorOnly) {
    let type = 'star';
    if (!decorOnly) {
      const bombChance = Math.min(0.38, 0.16 + elapsed * 0.004);
      const r = Math.random();
      if (r < bombChance) type = 'bomb';
      else if (r < bombChance + 0.08) type = 'gold';
      else if (lives < 3 && r < bombChance + 0.11) type = 'heart';
    } else if (Math.random() < 0.2) {
      type = 'gold';
    }
    const speedUp = decorOnly ? 0.55 : 1 + Math.min(1.6, elapsed * 0.022);
    const margin = (itemR * 1.3) / FW;
    items.push({
      type,
      nx: margin + Math.random() * (1 - margin * 2),
      ny: -itemR / H,
      vy: (0.3 + Math.random() * 0.12) * speedUp, // phần chiều cao màn hình / giây
      p: Math.random() * TAU,
      decor: !!decorOnly,
    });
  }

  function burst(x, y, color, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = S * (0.15 + Math.random() * 0.45) * power;
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - S * 0.2 * power,
        life: 0.5 + Math.random() * 0.4, max: 0.9, s: 0.35 + Math.random() * 0.5, c: color, g: 1,
      });
    }
  }

  function confetti() {
    const cols = Object.keys(SPARK_COLORS);
    for (let i = 0; i < 60; i++) {
      particles.push({
        x: FX + Math.random() * FW, y: -10,
        vx: (Math.random() - 0.5) * S * 0.3, vy: S * (0.2 + Math.random() * 0.4),
        life: 1.6 + Math.random(), max: 2.6, s: 0.4 + Math.random() * 0.5,
        c: cols[i % cols.length], g: 0.15,
      });
    }
  }

  function floatText(x, y, str, color, size = 1) {
    texts.push({ x, y, str, color, size, life: 0.9 });
  }

  // ================= Cập nhật =================
  function update(dt) {
    clock += dt;
    flash = Math.max(0, flash - dt * 2);
    shake = Math.max(0, shake - dt);
    jar.squash *= Math.pow(0.001, dt);
    jar.happy = Math.max(0, jar.happy - dt);
    jar.hurt = Math.max(0, jar.hurt - dt);
    jar.blink -= dt;
    if (jar.blink < -0.12) jar.blink = 2 + Math.random() * 3;
    if (state === 'gameover') overT += dt;

    // Sao băng
    shootT -= dt;
    if (shootT <= 0) {
      shootT = 4 + Math.random() * 5;
      shooting = { x: Math.random() * W * 0.7, y: Math.random() * H * 0.3, life: 0.9 };
    }
    if (shooting) {
      shooting.life -= dt;
      shooting.x += S * 1.4 * dt;
      shooting.y += S * 0.6 * dt;
      if (shooting.life <= 0) shooting = null;
    }

    // Lọ
    const prevX = jar.nx;
    if (state === 'playing') {
      if (stunT <= 0) { // đang choáng thì lọ đứng yên
        const half = jw / 2 / FW;
        if (keys.left) jar.target -= 1.1 * dt;
        if (keys.right) jar.target += 1.1 * dt;
        jar.target = clamp(jar.target, half, 1 - half);
        jar.nx += (jar.target - jar.nx) * Math.min(1, dt * 16);
      }
    } else {
      jar.nx += (0.5 - jar.nx) * Math.min(1, dt * 4);
    }
    const vel = dt > 0 ? ((jar.nx - prevX) * FW) / dt : 0;
    jar.tilt += (clamp(vel / (S * 8), -0.22, 0.22) - jar.tilt) * Math.min(1, dt * 10);

    // Đồ rơi
    if (state === 'playing' && stunT > 0) {
      stunT -= dt;
      if (stunT <= 0) {
        stunT = 0;
        if (lives <= 0) {
          endGame();
        } else {
          spawnT = 0.4;
          floatText(jxNow(), groundY - jh * 1.5, t.go, '#7dffb0', 1.3);
          tone(784, 0.12, 'triangle', 0.08);
          tone(1047, 0.18, 'triangle', 0.08, 0, 0.1);
        }
      }
    } else if (state === 'playing') {
      elapsed += dt;
      musicStep(dt);
      spawnT -= dt;
      if (spawnT <= 0) {
        spawn(false);
        spawnT = Math.max(0.28, 0.85 - elapsed * 0.012);
      }
    } else if (state === 'menu') {
      menuSpawnT -= dt;
      if (menuSpawnT <= 0) { spawn(true); menuSpawnT = 0.9; }
    }

    const jx = FX + jar.nx * FW;
    const mouthY = groundY - jh * 0.95;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.ny += it.vy * dt;
      const x = FX + it.nx * FW, y = it.ny * H;
      const caught = state === 'playing' && !it.decor &&
        y + itemR >= mouthY && y - itemR <= groundY - jh * 0.35 &&
        Math.abs(x - jx) < jw * 0.5 + itemR * 0.2;
      if (caught) {
        items.splice(i, 1);
        collect(it, x, y);
        if (state !== 'playing' || stunT > 0) break; // trúng bom: items đã bị xoá
      } else if (y - itemR > groundY) {
        items.splice(i, 1);
        if (it.decor || state !== 'playing') continue;
        if (it.type === 'bomb') {
          burst(x, groundY, 'red', 8, 0.6);
          tone(90, 0.2, 'sine', 0.05, -30);
        } else if (it.type === 'star' || it.type === 'gold') {
          if (combo >= 8) floatText(x, groundY - S * 0.05, '×1', '#c9c3ff', 0.8);
          combo = 0;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += S * 1.4 * p.g * dt;
      p.vx *= Math.pow(0.4, dt);
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.life -= dt;
      if (d.life <= 0) { debris.splice(i, 1); continue; }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += S * 2.2 * dt;
      d.vx *= Math.pow(0.5, dt);
      d.rot += d.vr * dt;
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].life -= dt;
      if (rings[i].life <= 0) rings.splice(i, 1);
    }
    for (let i = texts.length - 1; i >= 0; i--) {
      const tx = texts[i];
      tx.life -= dt;
      tx.y -= S * 0.18 * dt;
      if (tx.life <= 0) texts.splice(i, 1);
    }
  }

  function collect(it, x, y) {
    if (it.type === 'bomb') {
      lives -= 1;
      combo = 0;
      explode(x, y);
      stunT = STUN; // hết thời gian choáng mới chơi tiếp (hoặc hết lượt)
      return;
    }
    jar.squash = 0.14;
    jar.happy = 0.35;
    if (it.type === 'heart') {
      lives = Math.min(3, lives + 1);
      burst(x, y, 'pink', 16);
      floatText(x, y, `+1 ${t.life}`, '#ff9cc0');
      tone(660, 0.12, 'sine', 0.1);
      tone(990, 0.2, 'sine', 0.1, 0, 0.1);
      return;
    }
    combo += 1;
    roundCaught += 1;
    const m = mult();
    const gain = (it.type === 'gold' ? 5 : 1) * m;
    score += gain;
    const gold = it.type === 'gold';
    burst(x, y, gold ? 'gold' : 'blue', gold ? 18 : 9, gold ? 1.1 : 0.8);
    floatText(x, y, `+${gain}`, gold ? '#ffd65c' : '#bfe6ff', gold ? 1.3 : 1);
    const f = (gold ? 880 : 660) * Math.pow(2, Math.min(combo, 12) / 12);
    tone(f, gold ? 0.22 : 0.1, 'sine', 0.1, f * 0.25);
    if (combo > 0 && combo % 8 === 0 && m <= 5) {
      floatText(jxNow(), groundY - jh * 1.4, `${t.combo} ×${m}!`, '#7dffb0', 1.2);
      tone(1047, 0.25, 'triangle', 0.08, 0, 0.05);
    }
  }
  const jxNow = () => FX + jar.nx * FW;

  function explode(x, y) {
    shake = 0.6;
    flash = 1;
    jar.hurt = STUN + 0.2;
    jar.squash = -0.2;
    burst(x, y, 'red', 30, 1.7);
    burst(x, y, 'gold', 22, 1.4);
    burst(x, y, 'white', 12, 1.0);
    rings.push({ x, y, life: 0.55, max: 0.55, reach: S * 0.55 });
    rings.push({ x, y, life: 0.8, max: 0.8, reach: S * 0.9 });

    // Mọi vật đang rơi bị thổi văng ra xa vụ nổ
    for (const it of items) {
      const ix = FX + it.nx * FW, iy = it.ny * H;
      const dx = ix - x, dy = iy - y;
      const dist = Math.hypot(dx, dy) || 1;
      const sp = S * (1.3 + Math.random() * 0.9);
      debris.push({
        spr: SPR[it.type], x: ix, y: iy,
        vx: (dx / dist) * sp, vy: (dy / dist) * sp - S * 0.7,
        rot: 0, vr: (Math.random() - 0.5) * 16, life: STUN, scale: 1,
      });
    }
    items = [];

    // Sao trong lọ bắn tung toé ra ngoài
    const jx = jxNow();
    const n = Math.min(14, 4 + Math.ceil(roundCaught / 3));
    for (let i = 0; i < n; i++) {
      debris.push({
        spr: i % 3 === 0 ? SPR.gold : SPR.star,
        x: jx + (Math.random() - 0.5) * jw * 0.5, y: groundY - jh * 0.7,
        vx: (Math.random() - 0.5) * S * 1.8, vy: -S * (1.1 + Math.random() * 0.9),
        rot: 0, vr: (Math.random() - 0.5) * 14, life: STUN, scale: 0.55 + Math.random() * 0.3,
      });
    }
    floatText(x, y - S * 0.08, t.boom, '#ff9a5c', 1.7);
    boomSound();
  }

  // ================= Vẽ =================
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (shake > 0) {
      const m = S * 0.025 * (shake / 0.35);
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    ctx.drawImage(bg, -20, -20, W + 40, H + 40);

    // Sao lấp lánh
    for (const s of twinkles) {
      const a = 0.5 + 0.5 * Math.sin(clock * 2 + s.p);
      blit(SPR.spark.white, s.x * W, s.y * H, s.s * (0.5 + 0.5 * a), 0, a);
    }
    if (shooting) {
      const { x, y, life } = shooting;
      const len = S * 0.3;
      const gr = ctx.createLinearGradient(x, y, x - len, y - len * 0.43);
      gr.addColorStop(0, `rgba(255,255,255,${0.9 * Math.min(1, life * 2)})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = gr;
      ctx.lineWidth = Math.max(1.5, S * 0.006);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len, y - len * 0.43);
      ctx.stroke();
    }

    if (state === 'loading') {
      blit(SPR.gold, W / 2, H * 0.45, 1.2, Math.sin(clock * 3) * 0.2);
      ctx.strokeStyle = 'rgba(255,214,92,0.9)';
      ctx.lineWidth = Math.max(3, S * 0.012);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.45 + S * 0.16, S * 0.035, clock * 6, clock * 6 + 4.2);
      ctx.stroke();
      return;
    }

    drawItems();
    drawJar();

    for (const d of debris) {
      blit(d.spr, d.x, d.y, d.scale, d.rot, clamp(d.life / 0.4, 0, 1));
    }

    // Vòng đếm ngược trên đầu lọ khi đang choáng (còn mạng)
    if (state === 'playing' && stunT > 0 && lives > 0) {
      const cx = jxNow(), cy = groundY - jh * 1.35, r = Math.max(10, S * 0.032);
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(3, S * 0.01);
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#ffd65c';
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * (stunT / STUN));
      ctx.stroke();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const rg of rings) {
      const k = 1 - rg.life / rg.max;
      ctx.strokeStyle = `rgba(255,190,110,${(1 - k) * 0.8})`;
      ctx.lineWidth = Math.max(2, S * 0.025 * (1 - k));
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, itemR + rg.reach * (1 - Math.pow(1 - k, 3)), 0, TAU);
      ctx.stroke();
    }
    for (const p of particles) {
      blit(SPR.spark[p.c], p.x, p.y, p.s, 0, clamp(p.life / (p.max * 0.6), 0, 1));
    }
    ctx.restore();

    for (const tx of texts) {
      ctx.globalAlpha = clamp(tx.life / 0.4, 0, 1);
      const size = fz(S * 0.055 * tx.size);
      ctx.font = `900 ${size}px ${FONT}`;
      const half = ctx.measureText(tx.str).width / 2 + size * 0.3;
      const x = half * 2 < FW ? clamp(tx.x, FX + half, FX + FW - half) : W / 2; // không để chữ tràn mép
      outlined(tx.str, x, tx.y, size, tx.color, '900');
    }
    ctx.globalAlpha = 1;

    if (flash > 0) {
      const vg = ctx.createRadialGradient(W / 2, H / 2, S * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(255,40,60,0)');
      vg.addColorStop(1, `rgba(255,40,60,${0.45 * flash})`);
      ctx.fillStyle = vg;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    if (state === 'playing') drawHud();
    else if (state === 'menu') drawMenu();
    else if (state === 'gameover') drawGameOver();
  }

  function drawItems() {
    for (const it of items) {
      const x = FX + it.nx * FW, y = it.ny * H;
      const wob = Math.sin(clock * 4 + it.p) * 0.25;
      if (it.type !== 'bomb') {
        // vệt sáng phía sau
        const tl = itemR * 3 * Math.min(1.6, it.vy * 2.5);
        const col = it.type === 'gold' ? '255,210,90' : it.type === 'heart' ? '255,120,170' : '150,210,255';
        const gr = ctx.createLinearGradient(x, y, x, y - tl);
        gr.addColorStop(0, `rgba(${col},0.45)`);
        gr.addColorStop(1, `rgba(${col},0)`);
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(x - itemR * 0.45, y);
        ctx.lineTo(x, y - tl);
        ctx.lineTo(x + itemR * 0.45, y);
        ctx.fill();
      }
      const a = it.decor ? 0.55 : 1;
      if (it.type === 'star') blit(SPR.star, x, y, 1, wob, a);
      else if (it.type === 'gold') blit(SPR.gold, x, y, 1, wob * 0.6, a);
      else if (it.type === 'heart') blit(SPR.heart, x, y, 1 + Math.sin(clock * 8) * 0.06, 0, a);
      else {
        const sw = Math.sin(clock * 5 + it.p) * 0.15;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(sw);
        // ngòi nổ
        const r = itemR * 0.95;
        ctx.strokeStyle = '#d9a066';
        ctx.lineWidth = Math.max(1.5, r * 0.12);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.1);
        ctx.quadraticCurveTo(r * 0.5, -r * 1.6, r * 0.55, -r * 1.75);
        ctx.stroke();
        ctx.drawImage(SPR.bomb, -SPR.bomb.size / 2, -SPR.bomb.size / 2, SPR.bomb.size, SPR.bomb.size);
        ctx.globalCompositeOperation = 'lighter';
        const fl = 0.7 + Math.random() * 0.5;
        const ss = SPR.spark.gold.size * fl * 0.8;
        ctx.drawImage(SPR.spark.gold, r * 0.55 - ss / 2, -r * 1.75 - ss / 2, ss, ss);
        ctx.restore();
      }
    }
  }

  function drawJar() {
    const x = jxNow();
    const w = jw, h = jh;
    const level = clamp(roundCaught / 40, 0, 1);
    const lit = state === 'playing' || state === 'gameover' ? level : 0.35;

    // Ánh sáng hắt xuống đất
    const gg = ctx.createRadialGradient(x, groundY, 0, x, groundY, w * (1.1 + lit));
    gg.addColorStop(0, `rgba(255,214,120,${0.18 + 0.35 * lit})`);
    gg.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(x - w * 2.2, groundY - w * 2.2, w * 4.4, w * 4.4);

    ctx.save();
    ctx.translate(x, groundY);
    const bob = state === 'menu' ? Math.sin(clock * 2.5) * S * 0.008 : 0;
    ctx.translate(0, bob);
    ctx.rotate(jar.tilt + (jar.hurt > 0 ? Math.sin(clock * 40) * 0.06 : 0));
    ctx.scale(1 + jar.squash, 1 - jar.squash);

    // bóng
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.48, w * 0.07, 0, 0, TAU);
    ctx.fill();

    const bodyTop = -h * 0.82;
    // ánh sáng trong lọ
    ctx.save();
    rr(ctx, -w / 2, bodyTop, w, -bodyTop, w * 0.26);
    ctx.clip();
    const ig = ctx.createRadialGradient(0, bodyTop * 0.4, 0, 0, bodyTop * 0.45, w * 0.75);
    ig.addColorStop(0, `rgba(255,226,140,${0.25 + 0.55 * lit})`);
    ig.addColorStop(1, `rgba(255,170,90,${0.08 + 0.25 * lit})`);
    ctx.fillStyle = ig;
    ctx.fillRect(-w, bodyTop, w * 2, -bodyTop);
    ctx.globalCompositeOperation = 'lighter';
    const shown = state === 'menu' ? 5 : Math.min(jarSlots.length, Math.ceil(roundCaught / 3));
    for (let i = 0; i < shown; i++) {
      const s = jarSlots[i];
      const sy = bodyTop + (-bodyTop) * s.y + Math.sin(clock * 2 + s.p) * h * 0.03;
      blit(i % 3 === 0 ? SPR.spark.gold : SPR.spark.blue, s.x * w, sy, 0.55, 0, 0.9);
    }
    ctx.restore();

    // thân thuỷ tinh
    rr(ctx, -w / 2, bodyTop, w, -bodyTop, w * 0.26);
    ctx.fillStyle = 'rgba(190,225,255,0.12)';
    ctx.fill();
    ctx.lineWidth = Math.max(2, w * 0.035);
    ctx.strokeStyle = 'rgba(225,240,255,0.85)';
    ctx.stroke();
    // cổ lọ
    rr(ctx, -w * 0.33, -h * 0.94, w * 0.66, h * 0.15, w * 0.06);
    ctx.fillStyle = 'rgba(190,225,255,0.2)';
    ctx.fill();
    ctx.stroke();
    // vành
    rr(ctx, -w * 0.4, -h * 0.97, w * 0.8, h * 0.07, w * 0.04);
    ctx.fillStyle = '#ffb35c';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-w * 0.36, -h * 0.965, w * 0.72, h * 0.018);
    // vệt bóng
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, w * 0.05);
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, bodyTop + h * 0.14);
    ctx.lineTo(-w * 0.34, -h * 0.3);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.5, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.22);
    ctx.lineTo(-w * 0.34, -h * 0.17);
    ctx.stroke();

    // mặt
    const ey = -h * 0.45, ex = w * 0.17, ink = '#1d2550';
    ctx.fillStyle = 'rgba(255,120,160,0.5)';
    ctx.beginPath(); ctx.ellipse(-w * 0.27, ey + h * 0.11, w * 0.06, w * 0.035, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(w * 0.27, ey + h * 0.11, w * 0.06, w * 0.035, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = Math.max(1.5, w * 0.035);
    ctx.lineCap = 'round';
    if (jar.hurt > 0 || (state === 'gameover' && !newBest)) {
      const k = w * 0.045;
      for (const sx of [-ex, ex]) {
        ctx.beginPath();
        ctx.moveTo(sx - k, ey - k); ctx.lineTo(sx + k, ey + k);
        ctx.moveTo(sx + k, ey - k); ctx.lineTo(sx - k, ey + k);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, ey + h * 0.15, w * 0.05, w * 0.06, 0, 0, TAU);
      ctx.stroke();
    } else if (jar.happy > 0 || (state === 'gameover' && newBest)) {
      for (const sx of [-ex, ex]) {
        ctx.beginPath();
        ctx.arc(sx, ey + w * 0.02, w * 0.05, 1.1 * Math.PI, 1.9 * Math.PI);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, ey + h * 0.07, w * 0.09, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.fill();
    } else {
      if (jar.blink < 0) {
        for (const sx of [-ex, ex]) {
          ctx.beginPath();
          ctx.moveTo(sx - w * 0.04, ey); ctx.lineTo(sx + w * 0.04, ey);
          ctx.stroke();
        }
      } else {
        for (const sx of [-ex, ex]) {
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.ellipse(sx, ey, w * 0.045, w * 0.06, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          circle(ctx, sx + w * 0.015, ey - w * 0.02, w * 0.017);
        }
      }
      ctx.beginPath();
      ctx.arc(0, ey + h * 0.08, w * 0.06, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- Giao diện ----------
  function outlined(str, x, y, size, color, weight = '800', align = 'center') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.16);
    ctx.strokeStyle = 'rgba(20,10,45,0.85)';
    ctx.strokeText(str, x, y, FW * 0.92);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, FW * 0.92);
  }

  function label(str, x, y, size, color, weight = '600', align = 'center') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, FW * 0.9);
  }

  function pill(x, y, w, h, fill, stroke) {
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function button(str, cx, cy, hh) {
    const h = hh || Math.max(48, S * 0.12);
    const w = Math.min(FW * 0.7, Math.max(h * 3.2, S * 0.5));
    const s = 1 + Math.sin(clock * 4) * 0.03;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    pill(-w / 2, -h / 2 + h * 0.08, w, h, '#b45a00');
    const gr = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, '#ffe58a');
    gr.addColorStop(1, '#ffa928');
    pill(-w / 2, -h / 2, w, h, gr);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    rr(ctx, -w / 2 + h * 0.3, -h / 2 + h * 0.1, w - h * 0.6, h * 0.18, h * 0.09);
    ctx.fill();
    label(str, 0, h * 0.02, fz(h * 0.42), '#4a2300', '900');
    ctx.restore();
  }

  function panel(cx, cy, w, h) {
    rr(ctx, cx - w / 2, cy - h / 2, w, h, Math.min(28, S * 0.05));
    const gr = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
    gr.addColorStop(0, 'rgba(48,30,110,0.92)');
    gr.addColorStop(1, 'rgba(26,16,64,0.92)');
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(190,170,255,0.45)';
    ctx.stroke();
  }

  function drawHud() {
    const pad = Math.max(10, S * 0.035);
    const ph = Math.max(36, S * 0.085);
    const left = FX + pad, right = FX + FW - pad;

    // Điểm
    ctx.font = `900 ${fz(ph * 0.55)}px ${FONT}`;
    const sw = ctx.measureText(String(score)).width;
    const pw = ph * 1.1 + sw + ph * 0.4;
    pill(left, pad, pw, ph, 'rgba(12,8,40,0.55)', 'rgba(190,170,255,0.35)');
    ctx.drawImage(SPR.gold, left + ph * 0.55 - ph * 0.55, pad + ph / 2 - ph * 0.55, ph * 1.1, ph * 1.1);
    label(String(score), left + ph * 1.1, pad + ph / 2 + 1, fz(ph * 0.55), '#ffffff', '900', 'left');

    // Mạng
    const hs = ph * 0.82, gap = ph * 0.08;
    const hwid = hs * 3 + gap * 2 + ph * 0.4;
    pill(right - hwid, pad, hwid, ph, 'rgba(12,8,40,0.55)', 'rgba(190,170,255,0.35)');
    for (let i = 0; i < 3; i++) {
      const hx = right - hwid + ph * 0.2 + i * (hs + gap) + hs / 2;
      blit(SPR.heart, hx, pad + ph / 2, hs / (itemR * 2.3), 0, i < lives ? 1 : 0.2);
    }

    // Chuỗi
    const m = mult();
    if (combo >= 3) {
      const cy = pad + ph + ph * 0.45;
      const str = `${t.combo} ${combo}${m > 1 ? `  ×${m}` : ''}`;
      label(str, left + ph * 0.2, cy, fz(ph * 0.38), m > 1 ? '#7dffb0' : '#d6d0ff', '800', 'left');
      const bw = ph * 2.4, prog = (combo % 8) / 8;
      if (m < 5) {
        pill(left + ph * 0.2, cy + ph * 0.3, bw, ph * 0.12, 'rgba(255,255,255,0.15)');
        if (prog > 0) pill(left + ph * 0.2, cy + ph * 0.3, bw * prog, ph * 0.12, '#7dffb0');
      }
    }
  }

  function drawMenu() {
    ctx.fillStyle = 'rgba(8,5,30,0.25)';
    ctx.fillRect(-20, -20, W + 40, H + 40);
    const cx = W / 2;
    const pad = Math.max(10, S * 0.035);
    let topY = pad;

    if (save.best > 0) {
      const ph = Math.max(32, S * 0.07);
      ctx.font = `800 ${fz(ph * 0.45)}px ${FONT}`;
      const str = `${t.best}: ${save.best}`;
      const pw = ctx.measureText(str).width + ph * 1.4;
      pill(cx - pw / 2, pad, pw, ph, 'rgba(12,8,40,0.55)', 'rgba(255,214,92,0.5)');
      blit(SPR.gold, cx - pw / 2 + ph * 0.5, pad + ph / 2, ph / SPR.gold.size * 1.3);
      label(str, cx + ph * 0.2, pad + ph / 2 + 1, fz(ph * 0.45), '#ffe27a', '800');
      topY = pad + ph + pad * 0.5;
    }

    // Bố cục dọc tự co theo khoảng trống giữa đỉnh màn hình và cái lọ
    const bottomY = groundY - jh * 1.1;
    const gap = S * 0.04;
    const tsN = S * 0.14, hsN = S * 0.04, phN = Math.max(80, S * 0.18), bhN = Math.max(48, S * 0.12), ssN = S * 0.032;
    const total = tsN + gap * 0.6 + hsN + gap + phN + gap * 1.2 + bhN + gap * 0.5 + ssN;
    const avail = bottomY - topY;
    const k = clamp(avail / total, 0.55, 1);
    let y = topY + Math.max(0, avail - total * k) * 0.4;

    // Tiêu đề
    const ts = fz(tsN * k);
    const ty = y + ts / 2;
    ctx.font = `900 ${ts}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = ts * 0.2;
    ctx.strokeStyle = '#2a124f';
    const bobY = ty + Math.sin(clock * 2) * 2;
    ctx.strokeText(t.title, cx, bobY, FW * 0.92);
    const tg = ctx.createLinearGradient(0, ty - ts / 2, 0, ty + ts / 2);
    tg.addColorStop(0, '#fff7c2');
    tg.addColorStop(0.55, '#ffd34d');
    tg.addColorStop(1, '#ff9a1f');
    ctx.fillStyle = tg;
    ctx.fillText(t.title, cx, bobY, FW * 0.92);
    // Sao trang trí hai bên, chỉ khi còn chỗ
    const half = Math.min(ctx.measureText(t.title).width, FW * 0.92) / 2;
    const off = half + ts * 0.55;
    if (off + ts * 0.4 < FW / 2) {
      blit(SPR.gold, cx - off, ty - ts * 0.2, (ts * 1.1) / SPR.gold.size * 2, Math.sin(clock * 3) * 0.3);
      blit(SPR.star, cx + off, ty - ts * 0.1, (ts * 0.9) / SPR.star.size * 2, Math.sin(clock * 3 + 1) * 0.3);
    }
    y += tsN * k + gap * 0.6 * k;

    const hs = fz(hsN * k);
    label(t.hint, cx, y + hs / 2, hs, '#d6d0ff', '600');
    y += hsN * k + gap * k;

    // Chú thích các vật phẩm
    const pw = Math.min(FW * 0.92, S * 0.95);
    const ph = phN * k;
    const py = y + ph / 2;
    y += ph + gap * 1.2 * k;
    panel(cx, py, pw, ph);
    const entries = [
      [SPR.star, '+1', '#bfe6ff'],
      [SPR.gold, '+5', '#ffd65c'],
      [SPR.heart, `+1 ${t.life}`, '#ff9cc0'],
      [SPR.bomb, `−1 ${t.life}`, '#ff8a8a'],
    ];
    entries.forEach(([spr, str, col], i) => {
      const ex = cx - pw / 2 + (pw / 4) * (i + 0.5);
      blit(spr, ex, py - ph * 0.14, (ph * 0.5) / (itemR * 2.4) * (itemR * 4 / spr.size) * (spr === SPR.bomb ? 1.25 : 1), Math.sin(clock * 3 + i) * 0.15);
      label(str, ex, py + ph * 0.3, fz(ph * 0.2), col, '800');
    });

    const bh = Math.max(44, bhN * k);
    button(t.play, cx, y + bh / 2, bh);
    y += bh + gap * 0.5 * k;
    const ss = fz(ssN * k);
    label(t.tapAny, cx, y + ss / 2, ss, 'rgba(214,208,255,0.75)', '500');
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(8,5,30,0.45)';
    ctx.fillRect(-20, -20, W + 40, H + 40);
    const cx = W / 2;
    const appear = 1 - Math.pow(1 - clamp(overT / 0.35, 0, 1), 3);
    const pw = Math.min(FW * 0.88, S * 0.8);
    const ph = Math.min(H * 0.6, S * 0.62);
    const py = H * 0.38 + (1 - appear) * S * 0.1;
    ctx.globalAlpha = appear;
    panel(cx, py, pw, ph);
    const top = py - ph / 2;
    outlined(t.over, cx, top + ph * 0.13, fz(S * 0.075), '#ffffff', '900');
    label(t.score, cx, top + ph * 0.25, fz(S * 0.035), '#c9c3ff', '700');
    const pulse = newBest ? 1 + Math.sin(clock * 6) * 0.04 : 1;
    ctx.save();
    ctx.translate(cx, top + ph * 0.435);
    ctx.scale(pulse, pulse);
    outlined(String(score), 0, 0, fz(S * 0.14), '#ffd65c', '900');
    ctx.restore();
    if (newBest) {
      const bh = Math.max(30, S * 0.065);
      ctx.font = `900 ${fz(bh * 0.5)}px ${FONT}`;
      const bw = ctx.measureText(t.newBest).width + bh * 1.2;
      pill(cx - bw / 2, top + ph * 0.58 - bh / 2, bw, bh, '#2fd27a');
      label(t.newBest, cx, top + ph * 0.58 + 1, fz(bh * 0.5), '#06301a', '900');
    } else {
      label(`${t.best}: ${save.best}`, cx, top + ph * 0.58, fz(S * 0.045), '#ffe27a', '800');
    }
    label(`${t.caught}: ${roundCaught}`, cx, top + ph * 0.7, fz(S * 0.035), '#c9c3ff', '600');
    if (overT > 0.5) button(t.again, cx, top + ph * 0.86);
    ctx.globalAlpha = 1;
  }

  // ================= Vòng lặp =================
  let rafId = null;
  let last = 0;

  function frame(now) {
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    draw();
  }
  function startLoop() {
    if (rafId !== null || paused) return;
    last = performance.now();
    rafId = requestAnimationFrame(frame);
  }
  function stopLoop() {
    if (rafId === null) return;
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  // ================= Khởi động =================
  resize();
  draw();
  sdk.game.firstFrameReady(); // màn hình tải (sao + vòng xoay) đã hiện
  startLoop();

  const TIMEOUT = 'timeout';
  const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(TIMEOUT), ms))]);
  const safe = (fn) => { try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); } };

  // Save có thể về muộn (sau khi đã chơi vài ván): gộp, giữ số lớn hơn
  function applySave(raw) {
    const loaded = parseSave(raw);
    save = { v: 2, best: Math.max(save.best, loaded.best), plays: Math.max(save.plays, loaded.plays) };
    saveLoaded = true;
    if (save.best !== loaded.best || save.plays !== loaded.plays) persist();
  }

  // Trang chứa iframe có phải YouTube/Google không (không biết thì coi như không phải)
  function embeddedOutsideYouTube() {
    try {
      const ao = location.ancestorOrigins;
      if (ao && ao.length) {
        return !Array.from(ao).some((o) =>
          /(^|\.)(youtube\.com|youtube-nocookie\.com|google\.com|googleusercontent\.com|usercontent\.goog|ytimg\.com)$/
            .test(new URL(o).hostname));
      }
    } catch { /* bỏ qua */ }
    return true;
  }

  async function boot() {
    const saveP = safe(() => sdk.game.loadData())
      .then(applySave, () => { sdk.health.logWarning(); }); // lỗi: vẫn chơi, không lưu
    const r = await within(saveP, 3000);
    if (r === TIMEOUT && sdk === realSdk && embeddedOutsideYouTube()) {
      // Bị nhúng ở trang khác (itch.io…): SDK thật sẽ không bao giờ trả lời
      sdk = createStubSdk();
      audioOn = sdk.system.isAudioEnabled();
      await safe(() => sdk.game.loadData()).then(applySave, () => {});
    }
    const lang = await within(safe(() => sdk.system.getLanguage()), 1500).catch(() => TIMEOUT);
    if (lang !== TIMEOUT) t = String(lang).toLowerCase().startsWith('vi') ? TEXT.vi : TEXT.en;
    document.title = t.title;
    state = 'menu';
    sdk.game.gameReady(); // chỉ gọi khi người chơi đã tương tác được
  }
  boot();
})();

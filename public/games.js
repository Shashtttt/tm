(function (global) {
  class ConsoleGameEngine {
    constructor(canvas, getState, vibrateFn) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.getState = getState;
      this.vibrate = vibrateFn;
      this.mode = 'none'; // 'racer' | 'shooter' | 'lab' | 'pure'
      this.raf = null;
      this.lastTime = 0;

      this.racer = null;
      this.shooter = null;
      this.particles = [];
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    resize() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = parent.clientWidth || window.innerWidth;
      this.h = parent.clientHeight || window.innerHeight;
      this.canvas.width = this.w * dpr;
      this.canvas.height = this.h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.mode === 'pure' || this.mode === 'lab') this.render();
    }

    start(mode) {
      this.stop();
      this.mode = mode;
      this.resize();
      if (mode === 'racer') this.initRacer();
      else if (mode === 'shooter') this.initShooter();
      else {
        this.render();
        return;
      }

      if (!this.raf) {
        this.lastTime = performance.now();
        const loop = (now) => {
          const dt = Math.min(0.05, (now - this.lastTime) / 1000);
          this.lastTime = now;
          this.update(dt);
          this.render();
          this.raf = requestAnimationFrame(loop);
        };
        this.raf = requestAnimationFrame(loop);
      }
    }

    stop() {
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = null;
      }
      this.mode = 'none';
    }

    // ---------------- CYBER DRIFT ----------------
    initRacer() {
      this.racer = {
        x: 0, // -1..1 road lateral position
        speed: 0,
        maxSpeed: 290,
        nitro: 100,
        score: 0,
        dist: 0,
        curve: 0,
        targetCurve: 0,
        curveTimer: 2,
        cars: [],
        spawnTimer: 1.0,
        camIdx: 0,
        prevYBtn: false,
        prevHorn: false,
        flash: 0,
        crashed: 0,
      };
    }

    updateRacer(dt, state) {
      const r = this.racer;
      const b = state.buttons;
      const ax = state.axes;

      const steer = Math.abs(ax.lx) > 0.1 ? ax.lx : (b.right ? 1 : 0) - (b.left ? 1 : 0);
      const gas = Math.max(ax.rt || 0, b.rt || b.up ? 1 : 0);
      const brake = Math.max(ax.lt || 0, b.lt || b.down ? 1 : 0);
      const nitroActive = (b.south || b.l3) && r.nitro > 4;
      const handbrake = b.east;

      if (b.north && !r.prevYBtn) r.camIdx = (r.camIdx + 1) % 2;
      r.prevYBtn = b.north;

      if ((b.west || b.rb) && !r.prevHorn) {
        r.flash = 0.25;
        this.vibrate(25);
      }
      r.prevHorn = b.west || b.rb;

      if (r.crashed > 0) r.crashed -= dt;
      if (r.flash > 0) r.flash -= dt;

      const topSpd = nitroActive ? 380 : r.maxSpeed;
      if (nitroActive) {
        r.speed += 320 * dt;
        r.nitro = Math.max(0, r.nitro - 28 * dt);
      } else {
        r.nitro = Math.min(100, r.nitro + 9 * dt);
      }

      if (gas > 0.05) r.speed += (160 * gas) * dt;
      else r.speed -= 55 * dt;

      if (brake > 0.05) r.speed -= (240 * brake) * dt;
      if (handbrake) r.speed -= 120 * dt;

      r.speed = Math.max(0, Math.min(topSpd, r.speed));

      // Road curving
      r.curveTimer -= dt;
      if (r.curveTimer <= 0) {
        r.targetCurve = (Math.random() - 0.5) * 1.4;
        r.curveTimer = 2.5 + Math.random() * 2.5;
      }
      r.curve += (r.targetCurve - r.curve) * dt * 1.4;

      const steerPower = handbrake ? 2.2 : 1.5;
      const speedFactor = Math.min(1, r.speed / 90);
      r.x += steer * steerPower * speedFactor * dt;
      r.x -= r.curve * speedFactor * 0.48 * dt;
      r.x = Math.max(-1.15, Math.min(1.15, r.x));

      if (Math.abs(r.x) > 0.94 && r.speed > 90) {
        r.speed -= 140 * dt; // off-road rumble drag
      }

      r.dist += r.speed * dt;
      r.score += Math.floor((r.speed * dt) * (nitroActive ? 2 : 1));

      // Traffic cars
      r.spawnTimer -= dt * (0.6 + r.speed / 220);
      if (r.spawnTimer <= 0) {
        r.spawnTimer = 0.75 + Math.random() * 0.85;
        r.cars.push({
          lane: (Math.random() - 0.5) * 1.45,
          z: 1.0,
          spd: 85 + Math.random() * 80,
          color: ['#f43f5e', '#facc15', '#38bdf8', '#a855f7'][Math.floor(Math.random() * 4)],
        });
      }

      for (let i = r.cars.length - 1; i >= 0; i--) {
        const c = r.cars[i];
        const relSpd = (r.speed - c.spd) / 300;
        c.z -= relSpd * dt * 0.9;
        if (c.z < 0.14 && c.z > 0.02 && Math.abs(c.lane - r.x) < 0.24 && r.crashed <= 0) {
          r.speed *= 0.35;
          r.crashed = 0.65;
          this.vibrate(60);
        }
        if (c.z < -0.1 || c.z > 1.4) r.cars.splice(i, 1);
      }
    }

    renderRacer() {
      const ctx = this.ctx;
      const { w, h } = this;
      const r = this.racer;

      // Sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.45);
      sky.addColorStop(0, '#090418');
      sky.addColorStop(1, '#3b0764');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h * 0.45);

      // Synthwave sun
      const hor = h * 0.44;
      ctx.save();
      ctx.fillStyle = 'rgba(244, 63, 94, 0.75)';
      ctx.beginPath();
      ctx.arc(w / 2 - r.curve * 60, hor - 24, 54, Math.PI, 0);
      ctx.fill();
      ctx.restore();

      // Ground
      ctx.fillStyle = '#070a17';
      ctx.fillRect(0, hor, w, h - hor);

      // Road strips (pseudo-3D)
      const strips = 48;
      for (let i = 0; i < strips; i++) {
        const p0 = i / strips;
        const p1 = (i + 1) / strips;
        const y0 = hor + p0 * p0 * (h - hor);
        const y1 = hor + p1 * p1 * (h - hor);
        const roadW0 = 24 + p0 * w * 0.68;
        const roadW1 = 24 + p1 * w * 0.68;
        const cx0 = w / 2 + r.curve * (1 - p0) * (1 - p0) * 180 - r.x * p0 * 110;
        const cx1 = w / 2 + r.curve * (1 - p1) * (1 - p1) * 180 - r.x * p1 * 110;

        const stripe = Math.floor((1 - p0) * 14 + r.dist * 0.045) % 2 === 0;
        ctx.fillStyle = stripe ? '#111827' : '#182235';
        ctx.beginPath();
        ctx.moveTo(cx0 - roadW0 / 2, y0);
        ctx.lineTo(cx0 + roadW0 / 2, y0);
        ctx.lineTo(cx1 + roadW1 / 2, y1);
        ctx.lineTo(cx1 - roadW1 / 2, y1);
        ctx.closePath();
        ctx.fill();

        // Neon road edges
        ctx.strokeStyle = stripe ? '#ec4899' : '#38bdf8';
        ctx.lineWidth = Math.max(1.5, p1 * 5);
        ctx.beginPath();
        ctx.moveTo(cx0 - roadW0 / 2, y0);
        ctx.lineTo(cx1 - roadW1 / 2, y1);
        ctx.moveTo(cx0 + roadW0 / 2, y0);
        ctx.lineTo(cx1 + roadW1 / 2, y1);
        ctx.stroke();

        // Center dashed line
        if (stripe) {
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
          ctx.lineWidth = Math.max(1, p1 * 3);
          ctx.beginPath();
          ctx.moveTo(cx0, y0);
          ctx.lineTo(cx1, y1);
          ctx.stroke();
        }
      }

      // Traffic cars
      const sorted = [...r.cars].sort((a, b) => b.z - a.z);
      for (const c of sorted) {
        const p = Math.max(0.02, 1 - c.z);
        const y = hor + p * p * (h - hor);
        const roadW = 24 + p * w * 0.68;
        const cx = w / 2 + r.curve * (1 - p) * (1 - p) * 180 - r.x * p * 110;
        const carX = cx + c.lane * (roadW * 0.42);
        const cw = 18 + p * 54;
        const ch = 10 + p * 28;
        ctx.fillStyle = c.color;
        ctx.fillRect(carX - cw / 2, y - ch, cw, ch);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(carX - cw * 0.35, y - ch * 0.8, cw * 0.7, ch * 0.35);
      }

      // Player car
      if (r.camIdx === 0) {
        const py = h * 0.84;
        const px = w / 2;
        ctx.save();
        if (r.crashed > 0 && Math.floor(r.crashed * 20) % 2 === 0) ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.roundRect(px - 32, py - 24, 64, 30, 8);
        ctx.fill();
        ctx.fillStyle = '#020617';
        ctx.fillRect(px - 22, py - 20, 44, 12);
        // Tail lights
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(px - 28, py - 4, 14, 5);
        ctx.fillRect(px + 14, py - 4, 14, 5);
        ctx.restore();
      }

      if (r.flash > 0) {
        ctx.fillStyle = `rgba(56, 189, 248, ${r.flash * 0.5})`;
        ctx.fillRect(0, 0, w, h);
      }

      // HUD
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 145, 10, 290, 56, 12);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 15px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(`CYBER DRIFT  •  ${Math.round(r.speed)} KM/H`, w / 2, 32);
      ctx.font = '12px system-ui';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(`SCORE ${r.score}   |   NITRO ${Math.round(r.nitro)}%`, w / 2, 52);
    }

    // ---------------- STARBREAKER DX ----------------
    initShooter() {
      this.shooter = {
        px: this.w / 2,
        py: this.h * 0.62,
        aimAngle: -Math.PI / 2,
        bullets: [],
        enemies: [],
        stars: Array.from({ length: 70 }, () => ({
          x: Math.random() * this.w,
          y: Math.random() * this.h,
          s: 0.6 + Math.random() * 2,
        })),
        fireCd: 0,
        dashCd: 0,
        bombCd: 0,
        shield: false,
        weapon: 0,
        prevXBtn: false,
        score: 0,
        hp: 100,
        spawnTimer: 0.6,
      };
    }

    updateShooter(dt, state) {
      const s = this.shooter;
      const b = state.buttons;
      const ax = state.axes;

      const mx = Math.abs(ax.lx) > 0.1 ? ax.lx : (b.right ? 1 : 0) - (b.left ? 1 : 0);
      const my = Math.abs(ax.ly) > 0.1 ? ax.ly : (b.down ? 1 : 0) - (b.up ? 1 : 0);

      let spd = 250;
      if ((b.lb || b.l3) && s.dashCd <= 0) {
        spd = 780;
        s.dashCd = 0.7;
        this.vibrate(20);
      }
      if (s.dashCd > 0) s.dashCd -= dt;
      if (s.fireCd > 0) s.fireCd -= dt;
      if (s.bombCd > 0) s.bombCd -= dt;

      s.px = Math.max(24, Math.min(this.w - 24, s.px + mx * spd * dt));
      s.py = Math.max(60, Math.min(this.h - 24, s.py + my * spd * dt));

      const aimMag = Math.hypot(ax.rx, ax.ry);
      if (aimMag > 0.2) s.aimAngle = Math.atan2(ax.ry, ax.rx);

      if (b.west && !s.prevXBtn) s.weapon = (s.weapon + 1) % 2;
      s.prevXBtn = b.west;

      s.shield = Boolean(b.lt || (ax.lt || 0) > 0.35);
      const firing = Boolean(b.rt || (ax.rt || 0) > 0.25 || b.south || aimMag > 0.35);

      if (firing && s.fireCd <= 0) {
        if (s.weapon === 0) {
          s.bullets.push({
            x: s.px,
            y: s.py,
            vx: Math.cos(s.aimAngle) * 620,
            vy: Math.sin(s.aimAngle) * 620,
            color: '#38bdf8',
          });
          s.fireCd = 0.11;
        } else {
          for (const off of [-0.16, 0, 0.16]) {
            s.bullets.push({
              x: s.px,
              y: s.py,
              vx: Math.cos(s.aimAngle + off) * 520,
              vy: Math.sin(s.aimAngle + off) * 520,
              color: '#a855f7',
            });
          }
          s.fireCd = 0.22;
        }
      }

      // Nova Bomb (B / Circle or RB / R1)
      if ((b.east || b.rb) && s.bombCd <= 0) {
        s.bombCd = 2.5;
        this.vibrate(45);
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          s.bullets.push({
            x: s.px,
            y: s.py,
            vx: Math.cos(ang) * 440,
            vy: Math.sin(ang) * 440,
            color: '#facc15',
          });
        }
      }

      // Stars
      for (const st of s.stars) {
        st.y += st.s * 45 * dt;
        if (st.y > this.h) {
          st.y = 0;
          st.x = Math.random() * this.w;
        }
      }

      // Spawn enemies
      s.spawnTimer -= dt;
      if (s.spawnTimer <= 0) {
        s.spawnTimer = Math.max(0.28, 0.9 - s.score * 0.002);
        const edge = Math.floor(Math.random() * 4);
        let ex = Math.random() * this.w;
        let ey = -20;
        if (edge === 1) { ex = this.w + 20; ey = Math.random() * this.h; }
        else if (edge === 2) { ex = Math.random() * this.w; ey = this.h + 20; }
        else if (edge === 3) { ex = -20; ey = Math.random() * this.h; }
        s.enemies.push({ x: ex, y: ey, r: 14, spd: 80 + Math.random() * 70 });
      }

      // Bullets
      for (let i = s.bullets.length - 1; i >= 0; i--) {
        const bl = s.bullets[i];
        bl.x += bl.vx * dt;
        bl.y += bl.vy * dt;
        if (bl.x < -20 || bl.x > this.w + 20 || bl.y < -20 || bl.y > this.h + 20) {
          s.bullets.splice(i, 1);
        }
      }

      // Enemies
      for (let i = s.enemies.length - 1; i >= 0; i--) {
        const en = s.enemies[i];
        const ang = Math.atan2(s.py - en.y, s.px - en.x);
        en.x += Math.cos(ang) * en.spd * dt;
        en.y += Math.sin(ang) * en.spd * dt;

        // Hit by bullet
        let dead = false;
        for (let j = s.bullets.length - 1; j >= 0; j--) {
          const bl = s.bullets[j];
          if (Math.hypot(en.x - bl.x, en.y - bl.y) < en.r + 6) {
            s.bullets.splice(j, 1);
            s.score += 10;
            dead = true;
            break;
          }
        }
        if (dead) {
          s.enemies.splice(i, 1);
          continue;
        }

        // Hit player
        if (Math.hypot(en.x - s.px, en.y - s.py) < en.r + (s.shield ? 28 : 14)) {
          s.enemies.splice(i, 1);
          if (!s.shield) {
            s.hp = Math.max(0, s.hp - 12);
            this.vibrate(40);
            if (s.hp <= 0) {
              s.hp = 100;
              s.score = 0;
              s.enemies = [];
            }
          }
        }
      }
    }

    renderShooter() {
      const ctx = this.ctx;
      const { w, h } = this;
      const s = this.shooter;

      ctx.fillStyle = '#030712';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      for (const st of s.stars) ctx.fillRect(st.x, st.y, st.s, st.s);

      // Bullets
      for (const bl of s.bullets) {
        ctx.fillStyle = bl.color;
        ctx.beginPath();
        ctx.arc(bl.x, bl.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Enemies
      for (const en of s.enemies) {
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(en.x, en.y, en.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Player ship
      ctx.save();
      ctx.translate(s.px, s.py);
      ctx.rotate(s.aimAngle + Math.PI / 2);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(14, 14);
      ctx.lineTo(0, 8);
      ctx.lineTo(-14, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (s.shield) {
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(s.px, s.py, 28, 0, Math.PI * 2);
        ctx.stroke();
      }

      // HUD
      ctx.fillStyle = 'rgba(2, 6, 23, 0.75)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 150, 10, 300, 54, 12);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 14px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(`STARBREAKER DX  •  SCORE ${s.score}`, w / 2, 31);
      ctx.font = '12px system-ui';
      ctx.fillStyle = s.hp > 35 ? '#4ade80' : '#f43f5e';
      ctx.fillText(`HULL ${s.hp}%   |   WPN: ${s.weapon === 0 ? 'LASER' : 'TRI-SPREAD'}`, w / 2, 50);
    }

    update(dt) {
      const state = this.getState();
      if (this.mode === 'racer' && this.racer) this.updateRacer(dt, state);
      else if (this.mode === 'shooter' && this.shooter) this.updateShooter(dt, state);
    }

    render() {
      if (this.mode === 'racer' && this.racer) {
        this.renderRacer();
      } else if (this.mode === 'shooter' && this.shooter) {
        this.renderShooter();
      } else {
        // Subtle ambient grid for Pure Controller / Lab
        const ctx = this.ctx;
        ctx.fillStyle = '#050814';
        ctx.fillRect(0, 0, this.w, this.h);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
        ctx.lineWidth = 1;
        for (let x = 0; x < this.w; x += 36) {
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.h); ctx.stroke();
        }
        for (let y = 0; y < this.h; y += 36) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.w, y); ctx.stroke();
        }
      }
    }
  }

  global.ConsoleGameEngine = ConsoleGameEngine;
})(window);

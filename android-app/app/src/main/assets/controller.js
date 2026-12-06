(function (global) {
  const ALL_BUTTON_KEYS = [
    'south', 'east', 'west', 'north',
    'lb', 'rb', 'lt', 'rt',
    'up', 'down', 'left', 'right',
    'l3', 'r3',
    'view', 'menu', 'guide', 'share', 'touchpad', 'mic',
  ];

  class VirtualController {
    constructor(onChange) {
      this.onChange = onChange;
      this.skin = 'ps5';
      this.haptics = true;
      this.gyroEnabled = false;
      this.micMuted = false;

      this.state = {
        skin: 'ps5',
        buttons: Object.fromEntries(ALL_BUTTON_KEYS.map((k) => [k, false])),
        axes: { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 },
        touchpadDelta: { dx: 0, dy: 0 },
        gyroDelta: { dx: 0, dy: 0 },
      };

      this.btnPointers = new Map(); // btnName -> Set<pointerId>
      this.stickPointers = new Map(); // pointerId -> { side, el, cap, lastTap }
      this.lastStickTap = { left: 0, right: 0 };
      this.triggerPointers = new Map(); // pointerId -> { side, startY, moved }
      this.dpadPointer = null;
      this.touchpadPointer = null;
      this.lastGyro = null;

      this.bindDOM();
      this.bindGyro();
    }

    setSkin(skin) {
      this.skin = ['xbox', 'xbox-s'].includes(skin) ? skin : 'ps5';
      this.state.skin = this.skin;
      document.body.setAttribute('data-skin', this.skin);
      this.emit(true);
    }

    vibrate(ms = 14) {
      if (this.haptics && navigator.vibrate) {
        try {
          navigator.vibrate(ms);
        } catch {
          // ignore on unsupported browsers
        }
      }
    }

    setButton(name, pressed) {
      if (!(name in this.state.buttons)) return;
      if (this.state.buttons[name] === pressed) return;
      this.state.buttons[name] = pressed;

      const el = document.querySelector(`[data-btn="${name}"]`);
      if (el) el.classList.toggle('pressed', pressed);
      if (pressed) this.vibrate(name === 'guide' ? 25 : 12);
      this.emit(true);
    }

    setTrigger(side, value, pressed) {
      const clamped = Math.max(0, Math.min(1, value));
      this.state.axes[side] = Number(clamped.toFixed(3));
      this.state.buttons[side] = Boolean(pressed);

      const box = document.getElementById(`ctrl-${side}`);
      const fill = document.getElementById(`fill-${side}`);
      const pct = document.getElementById(`pct-${side}`);
      if (box) box.classList.toggle('pressed', clamped > 0.05);
      if (fill) fill.style.width = `${Math.round(clamped * 100)}%`;
      if (pct) pct.textContent = `${Math.round(clamped * 100)}%`;
      this.emit();
    }

    bindDOM() {
      // Standard buttons (exclude D-Pad directional buttons handled by dpad zone & touchpad)
      document.querySelectorAll('[data-btn]').forEach((el) => {
        const name = el.getAttribute('data-btn');
        if (['up', 'down', 'left', 'right', 'touchpad'].includes(name)) return;

        if (!this.btnPointers.has(name)) this.btnPointers.set(name, new Set());

        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { el.setPointerCapture(e.pointerId); } catch {}
          if (name === 'mic') {
            this.micMuted = !this.micMuted;
            el.classList.toggle('muted', this.micMuted);
          }
          this.btnPointers.get(name).add(e.pointerId);
          this.setButton(name, true);
        });

        const release = (e) => {
          const set = this.btnPointers.get(name);
          if (!set.has(e.pointerId)) return;
          set.delete(e.pointerId);
          if (set.size === 0) this.setButton(name, false);
        };

        el.addEventListener('pointerup', release);
        el.addEventListener('pointercancel', release);
        el.addEventListener('lostpointercapture', release);
      });

      // D-Pad 8-way slide touch
      const dpad = document.getElementById('ctrl-dpad');
      if (dpad) {
        const updateDpad = (clientX, clientY) => {
          const rect = dpad.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = clientX - cx;
          const dy = clientY - cy;
          const dead = rect.width * 0.12;
          if (Math.hypot(dx, dy) < dead) {
            this.setDpad(false, false, false, false);
            return;
          }
          const angle = Math.atan2(dy, dx) * (180 / Math.PI); // -180..180
          const up = angle > -157.5 && angle < -22.5;
          const down = angle > 22.5 && angle < 157.5;
          const right = angle > -67.5 && angle < 67.5;
          const left = angle > 112.5 || angle < -112.5;
          this.setDpad(up, down, left, right);
        };

        dpad.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.dpadPointer = e.pointerId;
          try { dpad.setPointerCapture(e.pointerId); } catch {}
          updateDpad(e.clientX, e.clientY);
        });
        dpad.addEventListener('pointermove', (e) => {
          if (e.pointerId !== this.dpadPointer) return;
          updateDpad(e.clientX, e.clientY);
        });
        const stopDpad = (e) => {
          if (e.pointerId !== this.dpadPointer) return;
          this.dpadPointer = null;
          this.setDpad(false, false, false, false);
        };
        dpad.addEventListener('pointerup', stopDpad);
        dpad.addEventListener('pointercancel', stopDpad);
      }

      // Analog Triggers (LT/L2 & RT/R2)
      ['lt', 'rt'].forEach((side) => {
        const el = document.getElementById(`ctrl-${side}`);
        if (!el) return;
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { el.setPointerCapture(e.pointerId); } catch {}
          this.triggerPointers.set(e.pointerId, { side, startY: e.clientY, analogDrag: false });
          this.vibrate(14);
          this.setTrigger(side, 1.0, true);
        });
        el.addEventListener('pointermove', (e) => {
          const info = this.triggerPointers.get(e.pointerId);
          if (!info) return;
          const dy = e.clientY - info.startY;
          if (Math.abs(dy) > 8) info.analogDrag = true;
          if (info.analogDrag) {
            const rect = el.getBoundingClientRect();
            const ratio = Math.max(0.08, Math.min(1, (e.clientX - rect.left) / rect.width));
            const val = side === 'lt' ? 1 - ratio + 0.1 : ratio;
            this.setTrigger(side, Math.max(0.1, Math.min(1, val)), true);
          }
        });
        const stopTrig = (e) => {
          if (!this.triggerPointers.has(e.pointerId)) return;
          this.triggerPointers.delete(e.pointerId);
          this.setTrigger(side, 0, false);
        };
        el.addEventListener('pointerup', stopTrig);
        el.addEventListener('pointercancel', stopTrig);
      });

      // Analog Sticks (Left & Right + double-tap L3/R3)
      ['left', 'right'].forEach((side) => {
        const base = document.getElementById(`stick-${side}`);
        const cap = document.getElementById(`cap-${side}`);
        if (!base || !cap) return;

        const updateStick = (clientX, clientY) => {
          const rect = base.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const maxR = rect.width * 0.36;
          let dx = clientX - cx;
          let dy = clientY - cy;
          const dist = Math.hypot(dx, dy);
          if (dist > maxR) {
            dx = (dx / dist) * maxR;
            dy = (dy / dist) * maxR;
          }
          const nx = Number((dx / maxR).toFixed(3));
          const ny = Number((dy / maxR).toFixed(3));
          cap.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

          if (side === 'left') {
            this.state.axes.lx = nx;
            this.state.axes.ly = ny;
          } else {
            this.state.axes.rx = nx;
            this.state.axes.ry = ny;
          }
          this.emit();
        };

        base.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { base.setPointerCapture(e.pointerId); } catch {}
          base.classList.add('active');
          this.stickPointers.set(e.pointerId, side);

          const now = performance.now();
          if (now - this.lastStickTap[side] < 240) {
            this.setButton(side === 'left' ? 'l3' : 'r3', true);
          }
          this.lastStickTap[side] = now;
          updateStick(e.clientX, e.clientY);
        });

        base.addEventListener('pointermove', (e) => {
          if (this.stickPointers.get(e.pointerId) !== side) return;
          updateStick(e.clientX, e.clientY);
        });

        const stopStick = (e) => {
          if (this.stickPointers.get(e.pointerId) !== side) return;
          this.stickPointers.delete(e.pointerId);
          base.classList.remove('active');
          cap.style.transform = 'translate(-50%, -50%)';
          if (side === 'left') {
            this.state.axes.lx = 0;
            this.state.axes.ly = 0;
            this.setButton('l3', false);
          } else {
            this.state.axes.rx = 0;
            this.state.axes.ry = 0;
            this.setButton('r3', false);
          }
          this.emit();
        };

        base.addEventListener('pointerup', stopStick);
        base.addEventListener('pointercancel', stopStick);
      });

      // PS5 DualSense Touchpad (2D Swipe -> Mouse + Tap/Hold -> Click)
      const tp = document.getElementById('ctrl-touchpad');
      const tpDot = document.getElementById('touchpad-cursor');
      if (tp && tpDot) {
        tp.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { tp.setPointerCapture(e.pointerId); } catch {}
          this.touchpadPointer = {
            id: e.pointerId,
            lastX: e.clientX,
            lastY: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            moved: false,
            downAt: performance.now(),
          };
          tp.classList.add('pressed');
          const r = tp.getBoundingClientRect();
          tpDot.style.left = `${e.clientX - r.left}px`;
          tpDot.style.top = `${e.clientY - r.top}px`;
          tpDot.style.opacity = '1';
        });

        tp.addEventListener('pointermove', (e) => {
          if (!this.touchpadPointer || this.touchpadPointer.id !== e.pointerId) return;
          const dx = e.clientX - this.touchpadPointer.lastX;
          const dy = e.clientY - this.touchpadPointer.lastY;
          this.touchpadPointer.lastX = e.clientX;
          this.touchpadPointer.lastY = e.clientY;
          if (Math.hypot(e.clientX - this.touchpadPointer.startX, e.clientY - this.touchpadPointer.startY) > 6) {
            this.touchpadPointer.moved = true;
          }
          const r = tp.getBoundingClientRect();
          tpDot.style.left = `${Math.max(0, Math.min(r.width, e.clientX - r.left))}px`;
          tpDot.style.top = `${Math.max(0, Math.min(r.height, e.clientY - r.top))}px`;

          this.state.touchpadDelta = { dx, dy };
          this.emit();
          this.state.touchpadDelta = { dx: 0, dy: 0 };
        });

        const stopTp = (e) => {
          if (!this.touchpadPointer || this.touchpadPointer.id !== e.pointerId) return;
          const info = this.touchpadPointer;
          this.touchpadPointer = null;
          tp.classList.remove('pressed');
          tpDot.style.opacity = '0';
          if (!info.moved && performance.now() - info.downAt < 260) {
            this.setButton('touchpad', true);
            setTimeout(() => this.setButton('touchpad', false), 65);
          }
        };

        tp.addEventListener('pointerup', stopTp);
        tp.addEventListener('pointercancel', stopTp);
      }
    }

    setDpad(up, down, left, right) {
      const map = { up, down, left, right };
      let changed = false;
      for (const [dir, val] of Object.entries(map)) {
        if (this.state.buttons[dir] !== val) {
          this.state.buttons[dir] = val;
          changed = true;
          const el = document.querySelector(`[data-btn="${dir}"]`);
          if (el) el.classList.toggle('pressed', val);
          if (val) this.vibrate(10);
        }
      }
      if (changed) this.emit(true);
    }

    async toggleGyro() {
      if (!this.gyroEnabled) {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
          try {
            const res = await DeviceOrientationEvent.requestPermission();
            if (res !== 'granted') return false;
          } catch {
            return false;
          }
        }
        this.gyroEnabled = true;
        this.lastGyro = null;
      } else {
        this.gyroEnabled = false;
      }
      return this.gyroEnabled;
    }

    bindGyro() {
      window.addEventListener('deviceorientation', (e) => {
        if (!this.gyroEnabled || e.alpha == null || e.beta == null) return;
        if (!this.lastGyro) {
          this.lastGyro = { alpha: e.alpha, beta: e.beta };
          return;
        }
        let dAlpha = e.alpha - this.lastGyro.alpha;
        if (dAlpha > 180) dAlpha -= 360;
        if (dAlpha < -180) dAlpha += 360;
        const dBeta = e.beta - this.lastGyro.beta;
        this.lastGyro = { alpha: e.alpha, beta: e.beta };

        const dx = -dAlpha * 2.2;
        const dy = -dBeta * 2.2;
        if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
          this.state.gyroDelta = { dx, dy };
          this.emit();
          this.state.gyroDelta = { dx: 0, dy: 0 };
        }
      });
    }

    getActiveButtonLabels() {
      const ps5Names = {
        south: '✕ Cross', east: '○ Circle', west: '□ Square', north: '△ Triangle',
        lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2',
        up: 'D-Up', down: 'D-Down', left: 'D-Left', right: 'D-Right',
        l3: 'L3', r3: 'R3', view: 'Create', menu: 'Options', guide: 'PS',
        share: 'Share', touchpad: 'Touchpad', mic: 'Mic Mute',
      };
      const xboxNames = {
        south: 'A', east: 'B', west: 'X', north: 'Y',
        lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT',
        up: 'D-Up', down: 'D-Down', left: 'D-Left', right: 'D-Right',
        l3: 'L3', r3: 'R3', view: 'View', menu: 'Menu', guide: 'Xbox',
        share: 'Share', touchpad: 'Touchpad', mic: 'Mic',
      };
      const map = this.skin.startsWith('xbox') ? xboxNames : ps5Names;
      return Object.entries(this.state.buttons)
        .filter(([, v]) => v)
        .map(([k]) => map[k] || k);
    }

    emit(force = false) {
      if (this.onChange) this.onChange(this.state, force);
    }
  }

  global.VirtualController = VirtualController;
  global.ALL_BUTTON_KEYS = ALL_BUTTON_KEYS;
})(window);

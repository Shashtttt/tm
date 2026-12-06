const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Windows Virtual-Key codes for PC Port mapping
const VK = {
  BACK: 0x08, TAB: 0x09, ENTER: 0x0d, SHIFT: 0x10, CTRL: 0x11, ALT: 0x12,
  ESC: 0x1b, SPACE: 0x20, PGUP: 0x21, PGDN: 0x22, END: 0x23, HOME: 0x24,
  LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28,
  0: 0x30, 1: 0x31, 2: 0x32, 3: 0x33, 4: 0x34, 5: 0x35, 6: 0x36, 7: 0x37, 8: 0x38, 9: 0x39,
  A: 0x41, B: 0x42, C: 0x43, D: 0x44, E: 0x45, F: 0x46, G: 0x47, H: 0x48, I: 0x49,
  J: 0x4a, K: 0x4b, L: 0x4c, M: 0x4d, N: 0x4e, O: 0x4f, P: 0x50, Q: 0x51, R: 0x52,
  S: 0x53, T: 0x54, U: 0x55, V: 0x56, W: 0x57, X: 0x58, Y: 0x59, Z: 0x5a,
  F1: 0x70, F2: 0x71, F3: 0x72, F4: 0x73, F5: 0x74, F11: 0x7a, F12: 0x7b,
  VOL_MUTE: 0xad, VOL_DOWN: 0xae, VOL_UP: 0xaf, MEDIA_PLAY_PAUSE: 0xb3,
};

const DEFAULT_PROFILES = {
  fps: {
    name: 'FPS / Action Shooter',
    leftStickMode: 'wasd',
    rightStickMode: 'mouse',
    mouseSensitivity: 34,
    buttons: {
      south: { type: 'key', code: VK.SPACE, label: 'Space (Jump)' },
      east: { type: 'key', code: VK.C, label: 'C (Crouch)' },
      west: { type: 'key', code: VK.R, label: 'R (Reload)' },
      north: { type: 'key', code: VK.F, label: 'F (Interact)' },
      lb: { type: 'key', code: VK.Q, label: 'Q (Ability)' },
      rb: { type: 'key', code: VK.E, label: 'E (Gadget)' },
      lt: { type: 'mouse', code: 'right', label: 'Right Click (Aim)' },
      rt: { type: 'mouse', code: 'left', label: 'Left Click (Fire)' },
      l3: { type: 'key', code: VK.SHIFT, label: 'Shift (Sprint)' },
      r3: { type: 'key', code: VK.V, label: 'V (Melee)' },
      up: { type: 'key', code: VK[1], label: '1 (Weapon 1)' },
      right: { type: 'key', code: VK[2], label: '2 (Weapon 2)' },
      down: { type: 'key', code: VK[3], label: '3 (Heal)' },
      left: { type: 'key', code: VK[4], label: '4 (Utility)' },
      view: { type: 'key', code: VK.TAB, label: 'Tab (Map/Score)' },
      menu: { type: 'key', code: VK.ESC, label: 'Esc (Pause)' },
      share: { type: 'key', code: VK.F12, label: 'F12 (Screenshot)' },
      guide: { type: 'key', code: VK.ESC, label: 'Esc (Menu)' },
      touchpad: { type: 'mouse', code: 'left', label: 'Left Click' },
    },
  },
  racing: {
    name: 'Racing / Arcade Drift',
    leftStickMode: 'ad',
    rightStickMode: 'arrows_lr',
    mouseSensitivity: 12,
    buttons: {
      south: { type: 'key', code: VK.SPACE, label: 'Space (Handbrake)' },
      east: { type: 'key', code: VK.SHIFT, label: 'Shift (Nitro)' },
      west: { type: 'key', code: VK.R, label: 'R (Reset Car)' },
      north: { type: 'key', code: VK.C, label: 'C (Camera)' },
      lb: { type: 'key', code: VK.Q, label: 'Q (Shift Down)' },
      rb: { type: 'key', code: VK.E, label: 'E (Shift Up)' },
      lt: { type: 'key', code: VK.S, label: 'S (Brake/Reverse)' },
      rt: { type: 'key', code: VK.W, label: 'W (Accelerate)' },
      l3: { type: 'key', code: VK.H, label: 'H (Horn)' },
      r3: { type: 'key', code: VK.B, label: 'B (Look Back)' },
      up: { type: 'key', code: VK.UP, label: 'Up Arrow' },
      down: { type: 'key', code: VK.DOWN, label: 'Down Arrow' },
      left: { type: 'key', code: VK.LEFT, label: 'Left Arrow' },
      right: { type: 'key', code: VK.RIGHT, label: 'Right Arrow' },
      view: { type: 'key', code: VK.M, label: 'M (Map)' },
      menu: { type: 'key', code: VK.ESC, label: 'Esc (Pause)' },
      share: { type: 'key', code: VK.F12, label: 'F12 (Photo)' },
      guide: { type: 'key', code: VK.ESC, label: 'Esc' },
      touchpad: { type: 'key', code: VK.M, label: 'M (Map)' },
    },
  },
  platformer: {
    name: 'Fighting / Retro / 2D',
    leftStickMode: 'arrows',
    rightStickMode: 'none',
    mouseSensitivity: 10,
    buttons: {
      south: { type: 'key', code: VK.Z, label: 'Z (Action/Jump)' },
      east: { type: 'key', code: VK.X, label: 'X (Back/Kick)' },
      west: { type: 'key', code: VK.A, label: 'A (Light Attack)' },
      north: { type: 'key', code: VK.S, label: 'S (Heavy Attack)' },
      lb: { type: 'key', code: VK.Q, label: 'Q (L-Special)' },
      rb: { type: 'key', code: VK.W, label: 'W (R-Special)' },
      lt: { type: 'key', code: VK.SHIFT, label: 'Shift (Block)' },
      rt: { type: 'key', code: VK.SPACE, label: 'Space (Dash/Super)' },
      l3: { type: 'key', code: VK.CTRL, label: 'Ctrl' },
      r3: { type: 'key', code: VK.ALT, label: 'Alt' },
      up: { type: 'key', code: VK.UP, label: 'Up Arrow' },
      down: { type: 'key', code: VK.DOWN, label: 'Down Arrow' },
      left: { type: 'key', code: VK.LEFT, label: 'Left Arrow' },
      right: { type: 'key', code: VK.RIGHT, label: 'Right Arrow' },
      view: { type: 'key', code: VK.BACK, label: 'Backspace (Select)' },
      menu: { type: 'key', code: VK.ENTER, label: 'Enter (Start)' },
      share: { type: 'key', code: VK.F12, label: 'F12' },
      guide: { type: 'key', code: VK.ESC, label: 'Esc' },
      touchpad: { type: 'key', code: VK.ENTER, label: 'Enter' },
    },
  },
  desktop: {
    name: 'PC Media & Mouse Remote',
    leftStickMode: 'scroll',
    rightStickMode: 'mouse',
    mouseSensitivity: 30,
    buttons: {
      south: { type: 'mouse', code: 'left', label: 'Left Click' },
      east: { type: 'mouse', code: 'right', label: 'Right Click' },
      west: { type: 'key', code: VK.SPACE, label: 'Space (Play/Pause)' },
      north: { type: 'key', code: VK.F, label: 'F (Fullscreen)' },
      lb: { type: 'key', code: VK.VOL_DOWN, label: 'Volume Down' },
      rb: { type: 'key', code: VK.VOL_UP, label: 'Volume Up' },
      lt: { type: 'key', code: VK.VOL_MUTE, label: 'Mute' },
      rt: { type: 'key', code: VK.MEDIA_PLAY_PAUSE, label: 'Media Play/Pause' },
      l3: { type: 'mouse', code: 'middle', label: 'Middle Click' },
      r3: { type: 'mouse', code: 'left', label: 'Left Click' },
      up: { type: 'key', code: VK.UP, label: 'Up Arrow' },
      down: { type: 'key', code: VK.DOWN, label: 'Down Arrow' },
      left: { type: 'key', code: VK.LEFT, label: 'Left Arrow' },
      right: { type: 'key', code: VK.RIGHT, label: 'Right Arrow' },
      view: { type: 'key', code: VK.ESC, label: 'Esc' },
      menu: { type: 'key', code: VK.ENTER, label: 'Enter' },
      share: { type: 'key', code: VK.F11, label: 'F11 (Fullscreen)' },
      guide: { type: 'key', code: VK.TAB, label: 'Tab' },
      touchpad: { type: 'mouse', code: 'left', label: 'Left Click' },
    },
  },
};

// Persistent Windows Input Bridge via PowerShell SendInput + Optional ViGEmBus XInput
class WinInputController {
  constructor() {
    this.proc = null;
    this.ready = false;
    this.vigemReady = false;
    this.vigemError = '';
    this.inputMode = 'auto'; // 'auto' | 'gamepad' | 'keyboard'
    this.heldKeys = new Set();
    this.heldMouse = new Set();
    this.activeProfile = 'fps';
    this.pcControlEnabled = true;
    this.customSensitivity = null;
    this.lastState = null;
    this.mouseAccumX = 0;
    this.mouseAccumY = 0;
    this.tickTimer = null;
    this.start();
  }

  effectiveInputMode() {
    if (this.inputMode === 'gamepad' && this.vigemReady) return 'gamepad';
    if (this.inputMode === 'keyboard') return 'keyboard';
    return this.vigemReady ? 'gamepad' : 'keyboard';
  }

  start() {
    if (process.platform !== 'win32') return;
    const exePath = path.join(__dirname, 'pc-input-bridge.exe');
    const scriptPath = path.join(__dirname, 'input-bridge.ps1');

    if (fs.existsSync(exePath)) {
      this.proc = spawn(exePath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    } else if (fs.existsSync(scriptPath)) {
      this.proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        { stdio: ['pipe', 'pipe', 'pipe'] }
      );
    } else {
      return;
    }

    this.proc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (text.includes('VIGEM_READY')) {
        this.vigemReady = true;
        this.vigemError = '';
        console.log('[PC Bridge] ViGEmBus Virtual Xbox 360 Controller ACTIVE.');
        broadcastStatus();
      }
      if (text.includes('VIGEM_FAIL:')) {
        this.vigemError = text.split('VIGEM_FAIL:')[1].split(/\r?\n/)[0].trim();
        console.log('[PC Bridge] ViGEmBus unavailable (' + this.vigemError + ') -> Using Keyboard/Mouse ScanCode mode.');
        broadcastStatus();
      }
      if (text.includes('READY')) {
        this.ready = true;
        console.log('[PC Bridge] Windows SendInput bridge ready.');
        broadcastStatus();
      }
    });

    this.proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString().trim();
      if (msg) console.error('[PC Bridge stderr]', msg);
    });

    this.proc.on('exit', () => {
      this.ready = false;
      this.proc = null;
    });

    process.on('exit', () => {
      if (this.proc) {
        try { this.proc.kill(); } catch {}
      }
    });

    // 120Hz loop for ultra-smooth analog stick -> mouse & scroll translation
    this.tickTimer = setInterval(() => this.tickAnalog(), 8);
  }

  sendRaw(line) {
    if (!this.ready || !this.proc || !this.proc.stdin.writable) return;
    this.proc.stdin.write(line + '\n');
  }

  setKey(vkCode, down) {
    if (!vkCode) return;
    const wasDown = this.heldKeys.has(vkCode);
    if (down && !wasDown) {
      this.heldKeys.add(vkCode);
      this.sendRaw(`KD ${vkCode}`);
    } else if (!down && wasDown) {
      this.heldKeys.delete(vkCode);
      this.sendRaw(`KU ${vkCode}`);
    }
  }

  setMouseBtn(btn, down) {
    if (!btn) return;
    const wasDown = this.heldMouse.has(btn);
    if (down && !wasDown) {
      this.heldMouse.add(btn);
      this.sendRaw(`MD ${btn}`);
    } else if (!down && wasDown) {
      this.heldMouse.delete(btn);
      this.sendRaw(`MU ${btn}`);
    }
  }

  releaseAll() {
    for (const vk of Array.from(this.heldKeys)) {
      this.sendRaw(`KU ${vk}`);
    }
    this.heldKeys.clear();
    for (const btn of Array.from(this.heldMouse)) {
      this.sendRaw(`MU ${btn}`);
    }
    this.heldMouse.clear();
    if (this.vigemReady) {
      this.sendRaw('XG 0 0 0 0 0 0 0');
    }
    this.mouseAccumX = 0;
    this.mouseAccumY = 0;
  }

  sendViGEmReport(state) {
    const b = state.buttons || {};
    const ax = state.axes || {};
    let mask = 0;
    if (b.south) mask |= 1;
    if (b.east) mask |= 2;
    if (b.west) mask |= 4;
    if (b.north) mask |= 8;
    if (b.lb) mask |= 16;
    if (b.rb) mask |= 32;
    if (b.view) mask |= 64;
    if (b.menu) mask |= 128;
    if (b.guide) mask |= 256;
    if (b.l3) mask |= 512;
    if (b.r3) mask |= 1024;
    if (b.up) mask |= 2048;
    if (b.down) mask |= 4096;
    if (b.left) mask |= 8192;
    if (b.right) mask |= 16384;

    const toAxis = (v, invert = false) => {
      const n = Math.max(-1, Math.min(1, invert ? -v : v));
      return Math.round(n * 32767);
    };
    const lx = toAxis(ax.lx || 0, false);
    const ly = toAxis(ax.ly || 0, true); // XInput Y+ is UP
    const rx = toAxis(ax.rx || 0, false);
    const ry = toAxis(ax.ry || 0, true);
    const lt = Math.round(Math.max(0, Math.min(1, ax.lt || (b.lt ? 1 : 0))) * 255);
    const rt = Math.round(Math.max(0, Math.min(1, ax.rt || (b.rt ? 1 : 0))) * 255);

    this.sendRaw(`XG ${mask} ${lx} ${ly} ${rx} ${ry} ${lt} ${rt}`);
  }

  applyControllerState(state) {
    this.lastState = state;
    if (!this.pcControlEnabled || !this.ready) return;

    if (this.effectiveInputMode() === 'gamepad') {
      this.sendViGEmReport(state);
      // Also allow PS5 Touchpad swipe / gyro mouse assist
      if (state.touchpadDelta && (state.touchpadDelta.dx || state.touchpadDelta.dy)) {
        const dx = Math.round(state.touchpadDelta.dx * 1.4);
        const dy = Math.round(state.touchpadDelta.dy * 1.4);
        if (dx !== 0 || dy !== 0) this.sendRaw(`MM ${dx} ${dy}`);
      }
      return;
    }

    const profile = DEFAULT_PROFILES[this.activeProfile] || DEFAULT_PROFILES.fps;
    const btns = state.buttons || {};
    const axes = state.axes || {};

    // Digital buttons + analog triggers treated as digital press above 0.35
    const effectiveBtns = {
      ...btns,
      lt: Boolean(btns.lt || (axes.lt || 0) > 0.35),
      rt: Boolean(btns.rt || (axes.rt || 0) > 0.35),
    };

    const desiredKeys = new Set();
    const desiredMouse = new Set();

    for (const [btnName, mapping] of Object.entries(profile.buttons)) {
      if (!effectiveBtns[btnName]) continue;
      if (mapping.type === 'key') desiredKeys.add(mapping.code);
      else if (mapping.type === 'mouse') desiredMouse.add(mapping.code);
    }

    // Left stick digital mapping (WASD / A-D / Arrows)
    const lx = axes.lx || 0;
    const ly = axes.ly || 0;
    const dz = 0.28;
    if (profile.leftStickMode === 'wasd') {
      if (ly < -dz) desiredKeys.add(VK.W);
      if (ly > dz) desiredKeys.add(VK.S);
      if (lx < -dz) desiredKeys.add(VK.A);
      if (lx > dz) desiredKeys.add(VK.D);
    } else if (profile.leftStickMode === 'ad') {
      if (lx < -dz) desiredKeys.add(VK.A);
      if (lx > dz) desiredKeys.add(VK.D);
    } else if (profile.leftStickMode === 'arrows') {
      if (ly < -dz) desiredKeys.add(VK.UP);
      if (ly > dz) desiredKeys.add(VK.DOWN);
      if (lx < -dz) desiredKeys.add(VK.LEFT);
      if (lx > dz) desiredKeys.add(VK.RIGHT);
    }

    // Right stick optional digital LR
    const rx = axes.rx || 0;
    if (profile.rightStickMode === 'arrows_lr') {
      if (rx < -dz) desiredKeys.add(VK.LEFT);
      if (rx > dz) desiredKeys.add(VK.RIGHT);
    }

    // Sync held keys
    for (const vk of Array.from(this.heldKeys)) {
      if (!desiredKeys.has(vk)) this.setKey(vk, false);
    }
    for (const vk of desiredKeys) {
      if (!this.heldKeys.has(vk)) this.setKey(vk, true);
    }

    // Sync held mouse buttons
    for (const mb of Array.from(this.heldMouse)) {
      if (!desiredMouse.has(mb)) this.setMouseBtn(mb, false);
    }
    for (const mb of desiredMouse) {
      if (!this.heldMouse.has(mb)) this.setMouseBtn(mb, true);
    }

    // Handle PS5 Touchpad relative mouse movement or Gyro delta
    if (state.touchpadDelta && (state.touchpadDelta.dx || state.touchpadDelta.dy)) {
      const dx = Math.round(state.touchpadDelta.dx * 1.4);
      const dy = Math.round(state.touchpadDelta.dy * 1.4);
      if (dx !== 0 || dy !== 0) this.sendRaw(`MM ${dx} ${dy}`);
    }
    if (state.gyroDelta && (state.gyroDelta.dx || state.gyroDelta.dy)) {
      const dx = Math.round(state.gyroDelta.dx);
      const dy = Math.round(state.gyroDelta.dy);
      if (dx !== 0 || dy !== 0) this.sendRaw(`MM ${dx} ${dy}`);
    }
  }

  tickAnalog() {
    if (!this.pcControlEnabled || !this.ready || !this.lastState) return;
    if (this.effectiveInputMode() === 'gamepad') return;
    const profile = DEFAULT_PROFILES[this.activeProfile] || DEFAULT_PROFILES.fps;
    const axes = this.lastState.axes || {};

    if (profile.rightStickMode === 'mouse') {
      const rx = axes.rx || 0;
      const ry = axes.ry || 0;
      const mag = Math.hypot(rx, ry);
      if (mag > 0.11) {
        const sens = this.customSensitivity || profile.mouseSensitivity || 34;
        // Responsive blend of linear + quadratic curve at 120Hz (8ms step)
        const norm = (mag - 0.11) / 0.89;
        const speed = (norm * 0.45 + norm * norm * 0.55) * (sens * 0.55);
        this.mouseAccumX += (rx / mag) * speed;
        this.mouseAccumY += (ry / mag) * speed;
        const dx = Math.trunc(this.mouseAccumX);
        const dy = Math.trunc(this.mouseAccumY);
        if (dx !== 0 || dy !== 0) {
          this.mouseAccumX -= dx;
          this.mouseAccumY -= dy;
          this.sendRaw(`MM ${dx} ${dy}`);
        }
      }
    }

    if (profile.leftStickMode === 'scroll') {
      const ly = axes.ly || 0;
      if (Math.abs(ly) > 0.25) {
        const wheel = Math.round(-ly * 45);
        if (wheel !== 0) this.sendRaw(`MW ${wheel}`);
      }
    }
  }
}

const pcBridge = new WinInputController();

// Collect LAN IPv4 addresses for phone pairing, prioritizing real Wi-Fi / physical Ethernet over virtual adapters
function getLanAddresses() {
  const nets = os.networkInterfaces();
  const list = [];
  for (const [name, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        const lowerName = name.toLowerCase();
        const mac = (info.mac || '').toLowerCase();
        const isVirtual =
          lowerName.includes('vmware') ||
          lowerName.includes('vmnet') ||
          lowerName.includes('virtualbox') ||
          lowerName.includes('vbox') ||
          lowerName.includes('vethernet') ||
          lowerName.includes('wsl') ||
          lowerName.includes('hyper-v') ||
          lowerName.includes('loopback') ||
          mac.startsWith('0a:00:27') || // VirtualBox Host-Only MAC
          mac.startsWith('00:50:56') || // VMware MAC
          mac.startsWith('00:05:69') ||
          info.address.startsWith('169.254.');

        const isUsb =
          lowerName.includes('rndis') ||
          lowerName.includes('usb') ||
          lowerName.includes('android') ||
          lowerName.includes('apple') ||
          lowerName.includes('iphone') ||
          lowerName.includes('tether') ||
          info.address.startsWith('192.168.42.') ||
          info.address.startsWith('172.20.10.');

        const isBluetooth = lowerName.includes('bluetooth') || lowerName.includes('bnep');
        const isWifi = lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan');
        const connectionType = isVirtual
          ? 'virtual'
          : isUsb
          ? 'usb'
          : isBluetooth
          ? 'bluetooth'
          : isWifi
          ? 'wifi'
          : 'ethernet';
        const priority = isVirtual ? 4 : isUsb ? 0 : isWifi ? 1 : isBluetooth ? 2 : 3;

        list.push({
          interface: name,
          address: info.address,
          connectionType,
          isVirtual,
          isWifi,
          isUsb,
          isBluetooth,
          priority,
        });
      }
    }
  }
  list.sort((a, b) => a.priority - b.priority);
  return list;
}

// Minimal RFC 6455 WebSocket implementation (no npm deps)
const wsClients = new Set();

function encodeWsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function sendWs(client, obj) {
  if (client.socket.destroyed) return;
  try {
    client.socket.write(encodeWsFrame(JSON.stringify(obj)));
  } catch {
    // ignore broken pipe
  }
}

function broadcastStatus() {
  let mobileCount = 0;
  let dashboardCount = 0;
  for (const c of wsClients) {
    if (c.role === 'mobile') mobileCount++;
    else if (c.role === 'dashboard') dashboardCount++;
  }
  const msg = {
    type: 'status',
    mobileCount,
    dashboardCount,
    pcControlEnabled: pcBridge.pcControlEnabled,
    activeProfile: pcBridge.activeProfile,
    bridgeReady: pcBridge.ready,
    vigemReady: pcBridge.vigemReady,
    vigemError: pcBridge.vigemError,
    inputMode: pcBridge.effectiveInputMode(),
  };
  for (const c of wsClients) sendWs(c, msg);
}

function handleUpgrade(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  socket.setNoDelay(true);
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const client = { socket, role: 'unknown', buffer: Buffer.alloc(0) };
  wsClients.add(client);

  sendWs(client, {
    type: 'welcome',
    pcControlEnabled: pcBridge.pcControlEnabled,
    activeProfile: pcBridge.activeProfile,
    bridgeReady: pcBridge.ready,
    vigemReady: pcBridge.vigemReady,
    vigemError: pcBridge.vigemError,
    inputMode: pcBridge.effectiveInputMode(),
    profiles: Object.fromEntries(
      Object.entries(DEFAULT_PROFILES).map(([id, p]) => [id, { name: p.name, buttons: p.buttons }])
    ),
  });

  socket.on('data', (chunk) => {
    client.buffer = Buffer.concat([client.buffer, chunk]);
    while (client.buffer.length >= 2) {
      const b0 = client.buffer[0];
      const b1 = client.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (client.buffer.length < 4) break;
        payloadLen = client.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (client.buffer.length < 10) break;
        payloadLen = Number(client.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskBytes = masked ? 4 : 0;
      if (client.buffer.length < offset + maskBytes + payloadLen) break;

      let maskKey = null;
      if (masked) {
        maskKey = client.buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(client.buffer.subarray(offset, offset + payloadLen));
      client.buffer = client.buffer.subarray(offset + payloadLen);

      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i % 4];
        }
      }

      if (opcode === 0x8) {
        socket.end();
        break;
      } else if (opcode === 0x9) {
        // Ping -> Pong
        const pong = Buffer.alloc(2 + payload.length);
        pong[0] = 0x8a;
        pong[1] = payload.length;
        payload.copy(pong, 2);
        socket.write(pong);
      } else if (opcode === 0x1) {
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          onWsMessage(client, msg);
        } catch {
          // ignore invalid JSON
        }
      }
    }
  });

  const cleanup = () => {
    const wasMobile = client.role === 'mobile';
    wsClients.delete(client);
    if (wasMobile) {
      let remainingMobile = 0;
      for (const c of wsClients) if (c.role === 'mobile') remainingMobile++;
      if (remainingMobile === 0) pcBridge.releaseAll();
    }
    broadcastStatus();
  };

  socket.on('close', cleanup);
  socket.on('error', cleanup);
}

const COMPACT_BTN_ORDER = [
  'south', 'east', 'west', 'north',
  'lb', 'rb', 'lt', 'rt',
  'up', 'down', 'left', 'right',
  'l3', 'r3', 'view', 'menu', 'guide', 'share', 'touchpad', 'mic',
];

function unpackCompactState(msg) {
  const m = msg.m || 0;
  const buttons = {};
  for (let i = 0; i < COMPACT_BTN_ORDER.length; i++) {
    buttons[COMPACT_BTN_ORDER[i]] = (m & (1 << i)) !== 0;
  }
  const a = msg.a || [0, 0, 0, 0, 0, 0];
  return {
    type: 'controller_state',
    skin: msg.s || 'ps5',
    buttons,
    axes: { lx: a[0] || 0, ly: a[1] || 0, rx: a[2] || 0, ry: a[3] || 0, lt: a[4] || 0, rt: a[5] || 0 },
    touchpadDelta: msg.td ? { dx: msg.td[0], dy: msg.td[1] } : null,
    gyroDelta: msg.gd ? { dx: msg.gd[0], dy: msg.gd[1] } : null,
  };
}

let lastDashForward = 0;

function onWsMessage(client, msg) {
  if (msg.type === 'register') {
    client.role = msg.role === 'mobile' ? 'mobile' : 'dashboard';
    console.log(`[WS] Client registered as ${client.role}`);
    broadcastStatus();
    return;
  }

  if (msg.type === 'ping') {
    sendWs(client, { type: 'pong', t: msg.t });
    return;
  }

  if (msg.type === 'config') {
    let changed = false;
    if (typeof msg.pcControlEnabled === 'boolean' && pcBridge.pcControlEnabled !== msg.pcControlEnabled) {
      pcBridge.pcControlEnabled = msg.pcControlEnabled;
      if (!pcBridge.pcControlEnabled) pcBridge.releaseAll();
      changed = true;
    }
    if (
      typeof msg.activeProfile === 'string' &&
      DEFAULT_PROFILES[msg.activeProfile] &&
      pcBridge.activeProfile !== msg.activeProfile
    ) {
      pcBridge.releaseAll();
      pcBridge.activeProfile = msg.activeProfile;
      changed = true;
    }
    if (
      typeof msg.inputMode === 'string' &&
      ['auto', 'gamepad', 'keyboard'].includes(msg.inputMode) &&
      pcBridge.inputMode !== msg.inputMode
    ) {
      pcBridge.releaseAll();
      pcBridge.inputMode = msg.inputMode;
      changed = true;
    }
    if (typeof msg.sensitivity === 'number' && msg.sensitivity >= 5 && msg.sensitivity <= 80) {
      pcBridge.customSensitivity = msg.sensitivity;
    }
    if (changed) broadcastStatus();
    return;
  }

  if (msg.type === 'c' || msg.type === 'controller_state') {
    const state = msg.type === 'c' ? unpackCompactState(msg) : msg;
    pcBridge.applyControllerState(state);
    // Forward live telemetry to desktop dashboards at ~30Hz max so dashboard rendering never lags games
    const now = Date.now();
    if (now - lastDashForward >= 33 || msg.f) {
      lastDashForward = now;
      for (const c of wsClients) {
        if (c.role === 'dashboard') {
          sendWs(c, state);
        }
      }
    }
  }
}

// HTTP Server
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/info') {
    const lans = getLanAddresses();
    const urls = lans.map((l) => `http://${l.address}:${PORT}`);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        port: PORT,
        hostname: os.hostname(),
        platform: process.platform,
        lans,
        urls,
        pcControlEnabled: pcBridge.pcControlEnabled,
        activeProfile: pcBridge.activeProfile,
        bridgeReady: pcBridge.ready,
        vigemReady: pcBridge.vigemReady,
        vigemError: pcBridge.vigemError,
        inputMode: pcBridge.effectiveInputMode(),
        profiles: Object.fromEntries(
          Object.entries(DEFAULT_PROFILES).map(([id, p]) => [id, { name: p.name, buttons: p.buttons }])
        ),
      })
    );
    return;
  }

  // Static file server
  const safePath = urlPath === '/' ? '/index.html' : urlPath;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.on('upgrade', (req, socket) => {
  if ((req.url || '').startsWith('/ws')) {
    handleUpgrade(req, socket);
  } else {
    socket.destroy();
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`\n[ERROR] Port ${PORT} is already in use! Close the previous PC PORT window first.\n`);
    process.exit(1);
  }
  console.error('[Server Error]', err);
});

server.listen(PORT, '0.0.0.0', () => {
  const lans = getLanAddresses();
  console.log('\n==================================================');
  console.log('  PC PORT :: MOBILE CONSOLE & XBOX/PS5 CONTROLLER');
  console.log('==================================================');
  console.log(`  PC Dashboard : http://localhost:${PORT}/?mode=pc`);
  if (lans.length > 0) {
    for (const l of lans) {
      console.log(`  Mobile URL   : http://${l.address}:${PORT}/  (${l.interface})`);
    }
  } else {
    console.log(`  Local URL    : http://localhost:${PORT}/`);
  }
  console.log('==================================================\n');

  if (process.argv.includes('--open') && process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '', `http://localhost:${PORT}/?mode=pc`], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  }
});

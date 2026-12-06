(function () {
  const views = {
    home: document.getElementById('view-home'),
    pc: document.getElementById('view-pc'),
    play: document.getElementById('view-play'),
  };

  const wsBadge = document.getElementById('ws-badge');
  const wsLabel = document.getElementById('ws-label');
  const latencyBadge = document.getElementById('latency-badge');
  const pcToggleBtn = document.getElementById('btn-pc-toggle');
  const pcToggleState = document.getElementById('pc-toggle-state');
  const clockDisplay = document.getElementById('clock-display');

  let ws = null;
  let profilesMeta = {};
  let activeProfile = 'fps';
  let pcControlEnabled = true;
  let vigemReady = false;
  let activeTransport = 'wifi';
  let lastInfo = null;
  let currentView = 'home';
  let currentPlayMode = 'pure';
  let ctrlOpacityIdx = 0;
  const OPACITY_STEPS = [1, 0.78, 0.56];

  const isMobileLike =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    ('ontouchstart' in window && window.innerWidth <= 900);

  const isFileOrigin = location.protocol === 'file:' || location.origin === 'null';
  let pcHostBase = localStorage.getItem('pc_port_host') || (isFileOrigin ? '192.168.1.106:3000' : location.host);

  function getHttpBase() {
    return isFileOrigin ? `http://${pcHostBase}` : location.origin;
  }

  function getWsUrl() {
    if (isFileOrigin) return `ws://${pcHostBase}/ws`;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws`;
  }

  // Clock
  function updateClock() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    clockDisplay.textContent = `${hh}:${mm}`;
  }
  updateClock();
  setInterval(updateClock, 15000);

  // Controller + Game Engine
  const controller = new window.VirtualController((state, force) => {
    updateLocalDisplays(state);
    sendControllerState(state, force);
  });

  const gameEngine = new window.ConsoleGameEngine(
    document.getElementById('game-canvas'),
    () => controller.state,
    (ms) => controller.vibrate(ms)
  );

  // Build All-Button Matrix in Lab
  const labMatrix = document.getElementById('lab-all-buttons');
  if (labMatrix && window.ALL_BUTTON_KEYS) {
    labMatrix.innerHTML = window.ALL_BUTTON_KEYS.map(
      (k) => `<span class="lab-pill" data-lab-btn="${k}">${k.toUpperCase()}</span>`
    ).join('');
  }

  function updateLocalDisplays(state) {
    const labels = controller.getActiveButtonLabels();
    const readout = document.getElementById('pure-button-readout');
    if (readout) {
      readout.textContent = labels.length
        ? `Active: ${labels.join(' + ')}`
        : 'Press any button, stick, trigger or touchpad';
    }

    if (currentPlayMode === 'lab') {
      document.getElementById('lab-ls').textContent =
        `${state.axes.lx.toFixed(2)}, ${state.axes.ly.toFixed(2)}${state.buttons.l3 ? ' [L3]' : ''}`;
      document.getElementById('lab-rs').textContent =
        `${state.axes.rx.toFixed(2)}, ${state.axes.ry.toFixed(2)}${state.buttons.r3 ? ' [R3]' : ''}`;
      const ltPct = Math.round((state.axes.lt || (state.buttons.lt ? 1 : 0)) * 100);
      const rtPct = Math.round((state.axes.rt || (state.buttons.rt ? 1 : 0)) * 100);
      document.getElementById('lab-lt-bar').style.width = `${ltPct}%`;
      document.getElementById('lab-rt-bar').style.width = `${rtPct}%`;
      document.getElementById('lab-lt-val').textContent = `${ltPct}%`;
      document.getElementById('lab-rt-val').textContent = `${rtPct}%`;

      document.querySelectorAll('[data-lab-btn]').forEach((el) => {
        const key = el.getAttribute('data-lab-btn');
        el.classList.toggle('on', Boolean(state.buttons[key]));
      });
    }
  }

  let lastSendTs = 0;
  let pendingRaf = false;
  const BTN_ORDER = window.ALL_BUTTON_KEYS || [];

  function transmitCompact(state, force) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    let mask = 0;
    for (let i = 0; i < BTN_ORDER.length; i++) {
      if (state.buttons[BTN_ORDER[i]]) mask |= 1 << i;
    }
    const ax = state.axes;
    const msg = {
      type: 'c',
      s: state.skin,
      m: mask,
      a: [
        Math.round((ax.lx || 0) * 1000) / 1000,
        Math.round((ax.ly || 0) * 1000) / 1000,
        Math.round((ax.rx || 0) * 1000) / 1000,
        Math.round((ax.ry || 0) * 1000) / 1000,
        Math.round((ax.lt || 0) * 100) / 100,
        Math.round((ax.rt || 0) * 100) / 100,
      ],
    };
    if (force) msg.f = 1;
    if (state.touchpadDelta && (state.touchpadDelta.dx || state.touchpadDelta.dy)) {
      msg.td = [Math.round(state.touchpadDelta.dx * 10) / 10, Math.round(state.touchpadDelta.dy * 10) / 10];
    }
    if (state.gyroDelta && (state.gyroDelta.dx || state.gyroDelta.dy)) {
      msg.gd = [Math.round(state.gyroDelta.dx * 10) / 10, Math.round(state.gyroDelta.dy * 10) / 10];
    }
    ws.send(JSON.stringify(msg));
  }

  function sendControllerState(state, force) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const hasDelta =
      (state.touchpadDelta && (state.touchpadDelta.dx || state.touchpadDelta.dy)) ||
      (state.gyroDelta && (state.gyroDelta.dx || state.gyroDelta.dy));
    if (force || hasDelta) {
      lastSendTs = performance.now();
      transmitCompact(state, force);
      return;
    }
    const now = performance.now();
    if (now - lastSendTs >= 8) {
      lastSendTs = now;
      transmitCompact(state, false);
    } else if (!pendingRaf) {
      pendingRaf = true;
      requestAnimationFrame(() => {
        pendingRaf = false;
        lastSendTs = performance.now();
        transmitCompact(controller.state, false);
      });
    }
  }

  // View Switching
  function showView(name) {
    currentView = name;
    for (const [k, el] of Object.entries(views)) {
      el.classList.toggle('active', k === name);
    }
    if (name !== 'play') {
      gameEngine.stop();
    }
    if (name === 'pc') {
      loadServerInfo();
    }
  }

  function launchPlay(mode) {
    currentPlayMode = mode;
    showView('play');

    const pureHud = document.getElementById('pure-controller-hud');
    const labOverlay = document.getElementById('lab-overlay');

    pureHud.classList.toggle('hidden', mode !== 'pure');
    labOverlay.classList.toggle('hidden', mode !== 'lab');

    // Auto-opacity: translucent during games, opaque in pure controller
    if (mode === 'racer' || mode === 'shooter') {
      ctrlOpacityIdx = 1;
    } else {
      ctrlOpacityIdx = 0;
    }
    applyOpacity();

    if (mode === 'pure') {
      if (!pcControlEnabled) {
        setPcControl(true);
      }
      gameEngine.start('pure');
    } else {
      gameEngine.start(mode);
    }

    updateOrientationBanner();
  }

  function applyOpacity() {
    const val = OPACITY_STEPS[ctrlOpacityIdx];
    document.documentElement.style.setProperty('--ctrl-opacity', String(val));
    const btn = document.getElementById('btn-opacity');
    if (btn) btn.textContent = `Opacity: ${Math.round(val * 100)}%`;
  }

  function updateOrientationBanner() {
    const banner = document.getElementById('rotate-banner');
    if (!banner) return;
    const isPortraitPhone = window.innerWidth < 680 && window.innerHeight > window.innerWidth;
    banner.classList.toggle('hidden', !(currentView === 'play' && isPortraitPhone));
  }
  window.addEventListener('resize', updateOrientationBanner);

  // PC Control & Profile Sync
  function setPcControl(enabled) {
    pcControlEnabled = enabled;
    pcToggleBtn.classList.toggle('on', enabled);
    pcToggleBtn.classList.toggle('off', !enabled);
    pcToggleState.textContent = enabled ? 'ON' : 'OFF';
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'config', pcControlEnabled: enabled }));
    }
  }

  function setProfile(profileId, notifyServer = true) {
    activeProfile = profileId;
    ['home-profile-select', 'pc-profile-select', 'play-profile-select'].forEach((id) => {
      const sel = document.getElementById(id);
      if (sel) sel.value = profileId;
    });
    const hudName = document.getElementById('hud-profile-name');
    if (hudName && profilesMeta[profileId]) {
      hudName.textContent = `Profile: ${profilesMeta[profileId].name}`;
    }
    renderMappingTable();
    if (notifyServer && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'config', activeProfile: profileId }));
    }
  }

  function renderMappingTable() {
    const table = document.getElementById('mapping-table');
    if (!table || !profilesMeta[activeProfile]) return;
    const btns = profilesMeta[activeProfile].buttons || {};
    table.innerHTML = Object.entries(btns)
      .map(
        ([btn, cfg]) =>
          `<div class="map-item"><strong>${btn}</strong><span>${cfg.label}</span></div>`
      )
      .join('');
  }

  function renderTransportPanel() {
    if (!lastInfo) return;
    const qrBox = document.getElementById('qr-container');
    const urlList = document.getElementById('lan-urls');
    const helpEl = document.getElementById('transport-help');
    const lans = lastInfo.lans || [];

    const renderQr = (targetUrl) => {
      if (qrBox && window.createQRSvg) {
        qrBox.innerHTML = window.createQRSvg(targetUrl, 188);
      }
    };

    let filtered = lans;
    if (activeTransport === 'usb') {
      filtered = lans.filter((l) => l.isUsb || (!l.isVirtual && l.connectionType === 'ethernet'));
      if (helpEl) {
        helpEl.innerHTML =
          '<strong>USB Mode:</strong> Plug phone via USB cable and enable <b>USB Tethering</b> (shown below even if Windows names it Ethernet), OR double-click <code>usb-connect.bat</code> and open <code>http://localhost:3000</code> on your phone.';
      }
    } else if (activeTransport === 'bluetooth') {
      filtered = lans.filter((l) => l.isBluetooth);
      if (helpEl) {
        helpEl.innerHTML =
          '<strong>Bluetooth Mode:</strong> Pair phone &amp; PC over Bluetooth, turn on <b>Bluetooth Tethering</b> on your phone, and in Windows <i>Devices &amp; Printers</i> right-click phone &rarr; <i>Connect using &rarr; Access point</i>.';
      }
    } else {
      filtered = lans.filter((l) => !l.isVirtual);
      if (!filtered.length) filtered = lans;
      if (helpEl) {
        helpEl.textContent =
          'Connect your phone to the same Wi-Fi (or USB Tethering) as this PC, then scan the QR code or open the address below.';
      }
    }

    const fallbackUrl =
      activeTransport === 'usb'
        ? `http://localhost:${lastInfo.port}`
        : `http://${(lans.find((l) => !l.isVirtual) || lans[0] || { address: '127.0.0.1' }).address}:${lastInfo.port}`;

    const items = filtered.length
      ? filtered.map((l, idx) => ({
          url: `http://${l.address}:${lastInfo.port}`,
          label: `${l.interface} (${l.connectionType.toUpperCase()})`,
          isPrimary: idx === 0,
        }))
      : [
          {
            url: fallbackUrl,
            label:
              activeTransport === 'usb'
                ? 'ADB USB Reverse (run usb-connect.bat)'
                : activeTransport === 'bluetooth'
                ? 'No Bluetooth PAN detected yet — enable Bluetooth Tethering'
                : 'Localhost',
            isPrimary: true,
          },
        ];

    renderQr(items[0].url);

    if (urlList) {
      urlList.innerHTML = items
        .map(
          (item) =>
            `<div class="url-pill" style="${item.isPrimary ? 'border-color: var(--accent);' : 'opacity:0.78;'}">
              <div style="display:flex;flex-direction:column;gap:2px;cursor:pointer;" data-qr="${item.url}">
                <span>${item.url}</span>
                <small style="color:var(--text-dim);font-size:10px;">${item.label}</small>
              </div>
              <button class="pill-btn" data-copy="${item.url}">Copy</button>
            </div>`
        )
        .join('');
      urlList.querySelectorAll('[data-qr]').forEach((el) => {
        el.addEventListener('click', () => renderQr(el.getAttribute('data-qr')));
      });
      urlList.querySelectorAll('[data-copy]').forEach((b) => {
        b.addEventListener('click', () => {
          navigator.clipboard?.writeText(b.getAttribute('data-copy'));
          b.textContent = 'Copied!';
          setTimeout(() => (b.textContent = 'Copy'), 1200);
        });
      });
    }
  }

  // Server Info & QR Rendering
  async function loadServerInfo() {
    try {
      const res = await fetch(`${getHttpBase()}/api/info`);
      const info = await res.json();
      lastInfo = info;
      profilesMeta = info.profiles || profilesMeta;
      activeProfile = info.activeProfile || activeProfile;
      vigemReady = Boolean(info.vigemReady);
      renderMappingTable();

      const bridgeEl = document.getElementById('pc-bridge-status');
      const diagEl = document.getElementById('pc-diag-note');
      if (bridgeEl) {
        bridgeEl.textContent = info.vigemReady
          ? 'Xbox 360 (ViGEm XInput)'
          : info.bridgeReady
          ? 'Key/Mouse (ScanCode)'
          : 'Starting...';
      }
      if (diagEl) {
        if (info.vigemReady) {
          diagEl.textContent = 'Real Xbox 360 Virtual Controller is ACTIVE for games & launchers.';
        } else if (info.vigemError) {
          diagEl.textContent = `ViGEmBus note: ${info.vigemError} — using Keyboard/Mouse ScanCode mode. (If games ignore keys, right-click start.bat -> Run as administrator or reinstall ViGEmBus 1.22+ & reboot.)`;
        } else {
          diagEl.textContent = 'Using Keyboard/Mouse ScanCode mode. Run enable-real-gamepad.bat for native Xbox 360 XInput.';
        }
      }

      renderTransportPanel();
    } catch {
      // ignore offline
    }
  }

  // Dashboard telemetry update when receiving mobile state on PC
  function updateDashboardTelemetry(msg) {
    const lsDot = document.getElementById('tele-ls-dot');
    const rsDot = document.getElementById('tele-rs-dot');
    const lsVal = document.getElementById('tele-ls-val');
    const rsVal = document.getElementById('tele-rs-val');
    if (!lsDot) return;

    const ax = msg.axes || {};
    lsDot.style.transform = `translate(calc(-50% + ${(ax.lx || 0) * 20}px), calc(-50% + ${(ax.ly || 0) * 20}px))`;
    rsDot.style.transform = `translate(calc(-50% + ${(ax.rx || 0) * 20}px), calc(-50% + ${(ax.ry || 0) * 20}px))`;
    lsVal.textContent = `${(ax.lx || 0).toFixed(2)}, ${(ax.ly || 0).toFixed(2)}`;
    rsVal.textContent = `${(ax.rx || 0).toFixed(2)}, ${(ax.ry || 0).toFixed(2)}`;

    const lt = Math.round(((ax.lt || 0) || (msg.buttons?.lt ? 1 : 0)) * 100);
    const rt = Math.round(((ax.rt || 0) || (msg.buttons?.rt ? 1 : 0)) * 100);
    document.getElementById('tele-lt-bar').style.width = `${lt}%`;
    document.getElementById('tele-rt-bar').style.width = `${rt}%`;
    document.getElementById('tele-skin-name').textContent = (msg.skin || 'ps5').toUpperCase();

    const active = Object.entries(msg.buttons || {})
      .filter(([, v]) => v)
      .map(([k]) => k.toUpperCase());
    document.getElementById('tele-active-buttons').textContent = active.length
      ? `Pressed: ${active.join(' • ')}`
      : 'Idle — move sticks or press buttons on phone';
  }

  // WebSocket Connection
  let wsReconnectTimer = null;
  function connectWS() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (ws) {
      try { ws.close(); } catch {}
    }
    ws = new WebSocket(getWsUrl());

    ws.addEventListener('open', () => {
      wsBadge.classList.remove('offline');
      wsBadge.classList.add('online');
      wsLabel.textContent = 'Connected';

      const role = currentView === 'pc' && !isMobileLike ? 'dashboard' : 'mobile';
      ws.send(JSON.stringify({ type: 'register', role }));
      if (currentView === 'play' && currentPlayMode === 'pure' && isMobileLike) {
        setPcControl(true);
      }
      ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
    });

    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }

      if (msg.type === 'pong') {
        const rtt = Math.max(1, Math.round(performance.now() - msg.t));
        latencyBadge.textContent = `${rtt} ms`;
      } else if (msg.type === 'welcome' || msg.type === 'status') {
        if (msg.profiles) profilesMeta = msg.profiles;
        if (typeof msg.pcControlEnabled === 'boolean') {
          pcControlEnabled = msg.pcControlEnabled;
          pcToggleBtn.classList.toggle('on', pcControlEnabled);
          pcToggleBtn.classList.toggle('off', !pcControlEnabled);
          pcToggleState.textContent = pcControlEnabled ? 'ON' : 'OFF';
        }
        if (msg.activeProfile) setProfile(msg.activeProfile, false);
        const mobEl = document.getElementById('pc-mobile-count');
        if (mobEl && typeof msg.mobileCount === 'number') {
          mobEl.textContent = String(msg.mobileCount);
        }
        const brEl = document.getElementById('pc-bridge-status');
        if (brEl && typeof msg.bridgeReady === 'boolean') {
          vigemReady = Boolean(msg.vigemReady);
          brEl.textContent = msg.vigemReady
            ? 'Xbox 360 (ViGEm XInput)'
            : msg.bridgeReady
            ? 'Key/Mouse (ScanCode)'
            : 'Starting...';
        }
      } else if (msg.type === 'controller_state') {
        updateDashboardTelemetry(msg);
      }
    });

    ws.addEventListener('close', () => {
      wsBadge.classList.add('offline');
      wsBadge.classList.remove('online');
      wsLabel.textContent = 'Reconnecting...';
      latencyBadge.textContent = '-- ms';
      wsReconnectTimer = setTimeout(connectWS, 1500);
    });
  }

  setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
    }
  }, 3000);

  // UI Event Bindings
  const setHostBtn = document.getElementById('btn-set-host');
  if (setHostBtn) {
    if (isFileOrigin) setHostBtn.textContent = `PC: ${pcHostBase}`;
    setHostBtn.addEventListener('click', () => {
      const entered = prompt('Enter PC IP:Port (shown on PC Host Dashboard, e.g. 192.168.1.106:3000 or 10.19.62.93:3000):', pcHostBase);
      if (entered && entered.trim()) {
        let clean = entered.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        if (!clean.includes(':')) clean += ':3000';
        pcHostBase = clean;
        localStorage.setItem('pc_port_host', pcHostBase);
        setHostBtn.textContent = `PC: ${pcHostBase}`;
        loadServerInfo();
        connectWS();
      }
    });
  }

  document.getElementById('btn-home').addEventListener('click', () => {
    showView('home');
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'register', role: 'mobile' }));
    }
  });

  document.querySelectorAll('.skin-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const skin = btn.getAttribute('data-skin');
      document.querySelectorAll('.skin-btn').forEach((b) => b.classList.toggle('active', b === btn));
      controller.setSkin(skin);
      const hudTitle = document.getElementById('hud-skin-title');
      if (hudTitle) {
        hudTitle.textContent =
          skin === 'xbox-s'
            ? 'Xbox Series S Wireless'
            : skin === 'xbox'
            ? 'Xbox Series X Wireless'
            : 'PS5 DualSense Wireless';
      }
    });
  });

  pcToggleBtn.addEventListener('click', () => setPcControl(!pcControlEnabled));

  document.getElementById('btn-haptics').addEventListener('click', (e) => {
    controller.haptics = !controller.haptics;
    e.currentTarget.classList.toggle('active', controller.haptics);
    e.currentTarget.textContent = `Haptics: ${controller.haptics ? 'ON' : 'OFF'}`;
    if (controller.haptics) controller.vibrate(25);
  });

  document.getElementById('btn-gyro').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const on = await controller.toggleGyro();
    btn.classList.toggle('active', on);
    btn.textContent = `Gyro: ${on ? 'ON' : 'OFF'}`;
  });

  document.getElementById('btn-fullscreen').addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        if (screen.orientation && screen.orientation.lock) {
          await screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore on browsers blocking fullscreen
    }
  });

  document.getElementById('btn-opacity').addEventListener('click', () => {
    ctrlOpacityIdx = (ctrlOpacityIdx + 1) % OPACITY_STEPS.length;
    applyOpacity();
  });

  document.getElementById('btn-test-rumble').addEventListener('click', () => {
    if (navigator.vibrate) navigator.vibrate([80, 40, 120]);
  });

  document.getElementById('dismiss-rotate').addEventListener('click', () => {
    document.getElementById('rotate-banner').classList.add('hidden');
  });

  // Home tile launches
  document.getElementById('launch-pc-controller').addEventListener('click', () => launchPlay('pure'));
  document.getElementById('launch-pc-dashboard').addEventListener('click', () => {
    showView('pc');
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'register', role: 'dashboard' }));
    }
  });

  document.querySelectorAll('.game-tile').forEach((tile) => {
    tile.addEventListener('click', () => {
      const action = tile.getAttribute('data-action');
      if (action === 'controller') launchPlay('pure');
      else if (action === 'game-racer') launchPlay('racer');
      else if (action === 'game-shooter') launchPlay('shooter');
      else if (action === 'lab') launchPlay('lab');
    });
  });

  document.querySelectorAll('#transport-tabs [data-transport]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTransport = btn.getAttribute('data-transport');
      document.querySelectorAll('#transport-tabs [data-transport]').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      loadServerInfo();
    });
  });

  const inputModeSel = document.getElementById('pc-input-mode');
  if (inputModeSel) {
    inputModeSel.addEventListener('change', (e) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'config', inputMode: e.target.value }));
      }
    });
  }

  const sensSlider = document.getElementById('aim-sens-slider');
  if (sensSlider) {
    sensSlider.addEventListener('input', (e) => {
      const val = Number(e.target.value);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'config', sensitivity: val }));
      }
    });
  }

  ['home-profile-select', 'pc-profile-select', 'play-profile-select'].forEach((id) => {
    const sel = document.getElementById(id);
    if (sel) sel.addEventListener('change', (e) => setProfile(e.target.value));
  });

  // Guide / PS / Xbox button opens Console Home on long-press or double-tap? Keep quick tap as Guide input, plus keyboard shortcut Escape on desktop
  // Desktop keyboard convenience for testing built-in games
  const keyMap = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
    Space: 'south', KeyZ: 'south', KeyX: 'east', KeyC: 'west', KeyV: 'north',
    KeyQ: 'lb', KeyE: 'rb', ShiftLeft: 'lt', KeyF: 'rt',
  };
  window.addEventListener('keydown', (e) => {
    if (currentView !== 'play' || currentPlayMode === 'pure') return;
    const btn = keyMap[e.code];
    if (btn) controller.setButton(btn, true);
  });
  window.addEventListener('keyup', (e) => {
    if (currentView !== 'play' || currentPlayMode === 'pure') return;
    const btn = keyMap[e.code];
    if (btn) controller.setButton(btn, false);
  });

  // Initial route
  const params = new URLSearchParams(location.search);
  loadServerInfo();
  if (params.get('mode') === 'pc') {
    showView('pc');
  } else if (params.get('mode') === 'controller') {
    launchPlay('pure');
  } else {
    showView('home');
  }
  connectWS();
})();

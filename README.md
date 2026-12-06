# PC PORT — Mobile Gaming Console & PS5 / Xbox Controller

Turn any smartphone into a portable gaming console and full-featured **PS5 DualSense**, **Xbox Series X**, or **Xbox Series S** wireless/USB controller for your Windows PC.

## Standalone Executables (PC `.exe` + Android `.apk`)

### 1. Windows PC Executable (`dist/PC-PORT-Host.exe`)
- Double-click **`dist\PC-PORT-Host.exe`** (already compiled — no Node.js required!).
- Runs the HTTP/WebSocket host, embeds the full console UI, injects hardware scan-code keyboard/mouse inputs (and optional ViGEmBus Xbox 360 XInput if `lib\Nefarius.ViGEm.Client.dll` is alongside it), and opens the PC Host Dashboard.
- Rebuild anytime with **`build-pc-exe.bat`**.

### 2. Android Phone App (`android-app/` -> `PC-PORT-Mobile.apk`)
- Native immersive landscape Android app (`MainActivity.java`) with screen stay-awake, hardware acceleration, and built-in offline console & games (`Cyber Drift`, `Starbreaker DX`, `All-Button Lab`).
- Tap **`PC IP`** in the top bar of the app and enter your PC's IP (`192.168.x.x:3000` over Wi-Fi, or `localhost:3000` over USB ADB).

### 3. Build & Download Both on GitHub
1. Push this repository to GitHub (`git init`, `git add .`, `git commit -m "Initial release"`, `git push`).
2. Tag a release (`git tag v1.0.0 && git push --tags`) or run **Actions → Build PC EXE & Android APK Releases → Run workflow**.
3. Download **`PC-PORT-Host.exe`** on your PC and **`PC-PORT-Mobile.apk`** directly on your phone from **GitHub Releases**!

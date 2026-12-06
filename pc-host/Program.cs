using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace PcPortHost
{
    public class Program
    {
        // Win32 SendInput
        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT { public uint type; public INPUTUNION u; }

        [StructLayout(LayoutKind.Explicit)]
        public struct INPUTUNION
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT
        {
            public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT
        {
            public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HARDWAREINPUT
        {
            public uint uMsg; public ushort wParamL; public ushort wParamR;
        }

        [DllImport("user32.dll", SetLastError = true)]
        static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        static extern uint MapVirtualKey(uint uCode, uint uMapType);

        static readonly int InputSize = Marshal.SizeOf(typeof(INPUT));
        const uint INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
        const uint KEYEVENTF_EXTENDEDKEY = 0x0001, KEYEVENTF_KEYUP = 0x0002, KEYEVENTF_SCANCODE = 0x0008;
        const uint MOUSEEVENTF_MOVE = 0x0001, MOUSEEVENTF_LEFTDOWN = 0x0002, MOUSEEVENTF_LEFTUP = 0x0004;
        const uint MOUSEEVENTF_RIGHTDOWN = 0x0008, MOUSEEVENTF_RIGHTUP = 0x0010;
        const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020, MOUSEEVENTF_MIDDLEUP = 0x0040, MOUSEEVENTF_WHEEL = 0x0800;

        static bool IsExtended(ushort vk)
        {
            return vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 ||
                   vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
                   vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C ||
                   vk == 0xA3 || vk == 0xA5 || vk == 0x6F;
        }

        static bool IsMediaKey(ushort vk) { return vk >= 0xA6 && vk <= 0xB7; }

        static void SendKey(ushort vk, bool down)
        {
            uint scan = MapVirtualKey(vk, 0);
            uint flags = down ? 0u : KEYEVENTF_KEYUP;
            if (IsExtended(vk)) flags |= KEYEVENTF_EXTENDEDKEY;
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_KEYBOARD;
            inputs[0].u.ki.wVk = vk;
            inputs[0].u.ki.wScan = (ushort)scan;
            inputs[0].u.ki.dwFlags = flags;
            SendInput(1, inputs, InputSize);
        }

        static void MouseMove(int dx, int dy)
        {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dx = dx;
            inputs[0].u.mi.dy = dy;
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_MOVE;
            SendInput(1, inputs, InputSize);
        }

        static void MouseButton(string btn, bool down)
        {
            uint flags = 0;
            if (btn == "left") flags = down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
            else if (btn == "right") flags = down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
            else if (btn == "middle") flags = down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
            if (flags == 0) return;
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.dwFlags = flags;
            SendInput(1, inputs, InputSize);
        }

        static void MouseWheel(int delta)
        {
            INPUT[] inputs = new INPUT[1];
            inputs[0].type = INPUT_MOUSE;
            inputs[0].u.mi.mouseData = unchecked((uint)delta);
            inputs[0].u.mi.dwFlags = MOUSEEVENTF_WHEEL;
            SendInput(1, inputs, InputSize);
        }

        // Profiles & Key Mapping
        class BtnMap
        {
            public string type;
            public object code;
            public string label;
            public BtnMap(string t, object c, string l) { type = t; code = c; label = l; }
        }

        class ProfileDef
        {
            public string name;
            public string leftStickMode;
            public string rightStickMode;
            public int mouseSensitivity;
            public Dictionary<string, BtnMap> buttons;
        }

        static readonly Dictionary<string, ProfileDef> Profiles = new Dictionary<string, ProfileDef>
        {
            {
                "fps", new ProfileDef {
                    name = "FPS / Action Shooter", leftStickMode = "wasd", rightStickMode = "mouse", mouseSensitivity = 34,
                    buttons = new Dictionary<string, BtnMap> {
                        { "south", new BtnMap("key", (ushort)0x20, "Space (Jump)") },
                        { "east", new BtnMap("key", (ushort)0x43, "C (Crouch)") },
                        { "west", new BtnMap("key", (ushort)0x52, "R (Reload)") },
                        { "north", new BtnMap("key", (ushort)0x46, "F (Interact)") },
                        { "lb", new BtnMap("key", (ushort)0x51, "Q (Ability)") },
                        { "rb", new BtnMap("key", (ushort)0x45, "E (Gadget)") },
                        { "lt", new BtnMap("mouse", "right", "Right Click (Aim)") },
                        { "rt", new BtnMap("mouse", "left", "Left Click (Fire)") },
                        { "l3", new BtnMap("key", (ushort)0x10, "Shift (Sprint)") },
                        { "r3", new BtnMap("key", (ushort)0x56, "V (Melee)") },
                        { "up", new BtnMap("key", (ushort)0x31, "1 (Weapon 1)") },
                        { "right", new BtnMap("key", (ushort)0x32, "2 (Weapon 2)") },
                        { "down", new BtnMap("key", (ushort)0x33, "3 (Heal)") },
                        { "left", new BtnMap("key", (ushort)0x34, "4 (Utility)") },
                        { "view", new BtnMap("key", (ushort)0x09, "Tab (Map/Score)") },
                        { "menu", new BtnMap("key", (ushort)0x1B, "Esc (Pause)") },
                        { "share", new BtnMap("key", (ushort)0x7B, "F12 (Screenshot)") },
                        { "guide", new BtnMap("key", (ushort)0x1B, "Esc (Menu)") },
                        { "touchpad", new BtnMap("mouse", "left", "Left Click") },
                    }
                }
            },
            {
                "racing", new ProfileDef {
                    name = "Racing / Arcade Drift", leftStickMode = "ad", rightStickMode = "arrows_lr", mouseSensitivity = 16,
                    buttons = new Dictionary<string, BtnMap> {
                        { "south", new BtnMap("key", (ushort)0x20, "Space (Handbrake)") },
                        { "east", new BtnMap("key", (ushort)0x10, "Shift (Nitro)") },
                        { "west", new BtnMap("key", (ushort)0x52, "R (Reset Car)") },
                        { "north", new BtnMap("key", (ushort)0x43, "C (Camera)") },
                        { "lb", new BtnMap("key", (ushort)0x51, "Q (Shift Down)") },
                        { "rb", new BtnMap("key", (ushort)0x45, "E (Shift Up)") },
                        { "lt", new BtnMap("key", (ushort)0x53, "S (Brake/Reverse)") },
                        { "rt", new BtnMap("key", (ushort)0x57, "W (Accelerate)") },
                        { "l3", new BtnMap("key", (ushort)0x48, "H (Horn)") },
                        { "r3", new BtnMap("key", (ushort)0x42, "B (Look Back)") },
                        { "up", new BtnMap("key", (ushort)0x26, "Up Arrow") },
                        { "down", new BtnMap("key", (ushort)0x28, "Down Arrow") },
                        { "left", new BtnMap("key", (ushort)0x25, "Left Arrow") },
                        { "right", new BtnMap("key", (ushort)0x27, "Right Arrow") },
                        { "view", new BtnMap("key", (ushort)0x4D, "M (Map)") },
                        { "menu", new BtnMap("key", (ushort)0x1B, "Esc (Pause)") },
                        { "share", new BtnMap("key", (ushort)0x7B, "F12 (Photo)") },
                        { "guide", new BtnMap("key", (ushort)0x1B, "Esc") },
                        { "touchpad", new BtnMap("key", (ushort)0x4D, "M (Map)") },
                    }
                }
            },
            {
                "platformer", new ProfileDef {
                    name = "Fighting / Retro / 2D", leftStickMode = "arrows", rightStickMode = "none", mouseSensitivity = 12,
                    buttons = new Dictionary<string, BtnMap> {
                        { "south", new BtnMap("key", (ushort)0x5A, "Z (Action/Jump)") },
                        { "east", new BtnMap("key", (ushort)0x58, "X (Back/Kick)") },
                        { "west", new BtnMap("key", (ushort)0x41, "A (Light Attack)") },
                        { "north", new BtnMap("key", (ushort)0x53, "S (Heavy Attack)") },
                        { "lb", new BtnMap("key", (ushort)0x51, "Q (L-Special)") },
                        { "rb", new BtnMap("key", (ushort)0x57, "W (R-Special)") },
                        { "lt", new BtnMap("key", (ushort)0x10, "Shift (Block)") },
                        { "rt", new BtnMap("key", (ushort)0x20, "Space (Dash/Super)") },
                        { "l3", new BtnMap("key", (ushort)0x11, "Ctrl") },
                        { "r3", new BtnMap("key", (ushort)0x12, "Alt") },
                        { "up", new BtnMap("key", (ushort)0x26, "Up Arrow") },
                        { "down", new BtnMap("key", (ushort)0x28, "Down Arrow") },
                        { "left", new BtnMap("key", (ushort)0x25, "Left Arrow") },
                        { "right", new BtnMap("key", (ushort)0x27, "Right Arrow") },
                        { "view", new BtnMap("key", (ushort)0x08, "Backspace (Select)") },
                        { "menu", new BtnMap("key", (ushort)0x0D, "Enter (Start)") },
                        { "share", new BtnMap("key", (ushort)0x7B, "F12") },
                        { "guide", new BtnMap("key", (ushort)0x1B, "Esc") },
                        { "touchpad", new BtnMap("key", (ushort)0x0D, "Enter") },
                    }
                }
            },
            {
                "desktop", new ProfileDef {
                    name = "PC Media & Mouse Remote", leftStickMode = "scroll", rightStickMode = "mouse", mouseSensitivity = 30,
                    buttons = new Dictionary<string, BtnMap> {
                        { "south", new BtnMap("mouse", "left", "Left Click") },
                        { "east", new BtnMap("mouse", "right", "Right Click") },
                        { "west", new BtnMap("key", (ushort)0x20, "Space (Play/Pause)") },
                        { "north", new BtnMap("key", (ushort)0x46, "F (Fullscreen)") },
                        { "lb", new BtnMap("key", (ushort)0xAE, "Volume Down") },
                        { "rb", new BtnMap("key", (ushort)0xAF, "Volume Up") },
                        { "lt", new BtnMap("key", (ushort)0xAD, "Mute") },
                        { "rt", new BtnMap("key", (ushort)0xB3, "Media Play/Pause") },
                        { "l3", new BtnMap("mouse", "middle", "Middle Click") },
                        { "r3", new BtnMap("mouse", "left", "Left Click") },
                        { "up", new BtnMap("key", (ushort)0x26, "Up Arrow") },
                        { "down", new BtnMap("key", (ushort)0x28, "Down Arrow") },
                        { "left", new BtnMap("key", (ushort)0x25, "Left Arrow") },
                        { "right", new BtnMap("key", (ushort)0x27, "Right Arrow") },
                        { "view", new BtnMap("key", (ushort)0x1B, "Esc") },
                        { "menu", new BtnMap("key", (ushort)0x0D, "Enter") },
                        { "share", new BtnMap("key", (ushort)0x7A, "F11 (Fullscreen)") },
                        { "guide", new BtnMap("key", (ushort)0x09, "Tab") },
                        { "touchpad", new BtnMap("mouse", "left", "Left Click") },
                    }
                }
            }
        };

        static readonly string[] BtnOrder = {
            "south", "east", "west", "north", "lb", "rb", "lt", "rt",
            "up", "down", "left", "right", "l3", "r3", "view", "menu", "guide", "share", "touchpad", "mic"
        };

        static readonly object InputLock = new object();
        static readonly HashSet<ushort> HeldKeys = new HashSet<ushort>();
        static readonly HashSet<string> HeldMouse = new HashSet<string>();
        static volatile bool PcControlEnabled = true;
        static volatile bool LoggedFirstInput = false;
        static volatile string ActiveProfile = "fps";
        static volatile string InputMode = "auto";
        static volatile int CustomSensitivity = 0;
        static double LastLx, LastLy, LastRx, LastRy;
        static double MouseAccumX, MouseAccumY;

        // Optional ViGEmBus X360
        static object vigemClient = null, x360 = null;
        static MethodInfo mSetBtn, mSetAxis, mSetSlider, mSubmit;
        static object[] btnEnums;
        static object axisLX, axisLY, axisRX, axisRY, sliderLT, sliderRT;
        static bool VigemReady = false;
        static string VigemError = "";

        static object GetStaticMember(Type t, string name)
        {
            FieldInfo fi = t.GetField(name, BindingFlags.Public | BindingFlags.Static);
            if (fi != null) return fi.GetValue(null);
            PropertyInfo pi = t.GetProperty(name, BindingFlags.Public | BindingFlags.Static);
            return pi != null ? pi.GetValue(null, null) : null;
        }

        static void InitViGEm()
        {
            try
            {
                Assembly asm = null;
                string baseDir = AppDomain.CurrentDomain.BaseDirectory;
                string dllPath = Path.Combine(baseDir, "lib", "Nefarius.ViGEm.Client.dll");
                if (!File.Exists(dllPath)) dllPath = Path.Combine(baseDir, "..", "lib", "Nefarius.ViGEm.Client.dll");
                if (File.Exists(dllPath))
                {
                    asm = Assembly.LoadFrom(dllPath);
                }
                else
                {
                    byte[] embedded = ReadEmbeddedOrFile("Nefarius.ViGEm.Client.dll");
                    if (embedded == null) return;
                    asm = Assembly.Load(embedded);
                }
                Type clientType = asm.GetType("Nefarius.ViGEm.Client.ViGEmClient");
                vigemClient = Activator.CreateInstance(clientType);
                x360 = clientType.GetMethod("CreateXbox360Controller", Type.EmptyTypes).Invoke(vigemClient, null);
                Type xType = x360.GetType();
                PropertyInfo autoProp = xType.GetProperty("AutoSubmitReport");
                if (autoProp != null) autoProp.SetValue(x360, false, null);
                xType.GetMethod("Connect").Invoke(x360, null);

                Type btnType = asm.GetType("Nefarius.ViGEm.Client.Targets.Xbox360.Xbox360Button");
                Type axisType = asm.GetType("Nefarius.ViGEm.Client.Targets.Xbox360.Xbox360Axis");
                Type sliderType = asm.GetType("Nefarius.ViGEm.Client.Targets.Xbox360.Xbox360Slider");

                mSetBtn = xType.GetMethod("SetButtonState", new Type[] { btnType, typeof(bool) });
                mSetAxis = xType.GetMethod("SetAxisValue", new Type[] { axisType, typeof(short) });
                mSetSlider = xType.GetMethod("SetSliderValue", new Type[] { sliderType, typeof(byte) });
                mSubmit = xType.GetMethod("SubmitReport", Type.EmptyTypes);

                string[] names = { "A", "B", "X", "Y", "LeftShoulder", "RightShoulder", "Back", "Start", "Guide", "LeftThumb", "RightThumb", "Up", "Down", "Left", "Right" };
                btnEnums = new object[names.Length];
                for (int i = 0; i < names.Length; i++)
                    btnEnums[i] = GetStaticMember(btnType, names[i]);

                axisLX = GetStaticMember(axisType, "LeftThumbX");
                axisLY = GetStaticMember(axisType, "LeftThumbY");
                axisRX = GetStaticMember(axisType, "RightThumbX");
                axisRY = GetStaticMember(axisType, "RightThumbY");
                sliderLT = GetStaticMember(sliderType, "LeftTrigger");
                sliderRT = GetStaticMember(sliderType, "RightTrigger");
                VigemReady = true;
                Console.WriteLine("[PC Bridge] ViGEmBus Virtual Xbox 360 Controller ACTIVE.");
            }
            catch (Exception ex)
            {
                VigemError = ex.InnerException != null ? ex.InnerException.Message : ex.Message;
                VigemReady = false;
                x360 = null;
                Console.WriteLine("[PC Bridge] ViGEmBus unavailable (" + VigemError + ") -> Using Keyboard/Mouse ScanCode mode.");
            }
        }

        static string EffectiveInputMode()
        {
            if (InputMode == "gamepad" && VigemReady) return "gamepad";
            if (InputMode == "keyboard") return "keyboard";
            return VigemReady ? "gamepad" : "keyboard";
        }

        static void ReleaseAll()
        {
            lock (InputLock)
            {
                foreach (ushort vk in HeldKeys) SendKey(vk, false);
                HeldKeys.Clear();
                foreach (string mb in HeldMouse) MouseButton(mb, false);
                HeldMouse.Clear();
                LastLx = LastLy = LastRx = LastRy = 0;
                MouseAccumX = MouseAccumY = 0;
                if (VigemReady && x360 != null)
                {
                    try
                    {
                        for (int i = 0; i < btnEnums.Length; i++) mSetBtn.Invoke(x360, new object[] { btnEnums[i], false });
                        mSetAxis.Invoke(x360, new object[] { axisLX, (short)0 });
                        mSetAxis.Invoke(x360, new object[] { axisLY, (short)0 });
                        mSetAxis.Invoke(x360, new object[] { axisRX, (short)0 });
                        mSetAxis.Invoke(x360, new object[] { axisRY, (short)0 });
                        mSetSlider.Invoke(x360, new object[] { sliderLT, (byte)0 });
                        mSetSlider.Invoke(x360, new object[] { sliderRT, (byte)0 });
                        mSubmit.Invoke(x360, null);
                    }
                    catch (Exception ex) {
                if (!(ex is IOException)) Console.Error.WriteLine("[WS/HTTP Err] " + ex.Message);
            }
                }
            }
        }

        static void ApplyControllerState(int mask, double lx, double ly, double rx, double ry, double lt, double rt, double tdx, double tdy, double gdx, double gdy)
        {
            lock (InputLock)
            {
                LastLx = lx; LastLy = ly; LastRx = rx; LastRy = ry;
                if (!PcControlEnabled) return;

                if (EffectiveInputMode() == "gamepad" && x360 != null)
                {
                    try
                    {
                        // Map our BtnOrder bit indices to X360 buttons
                        bool[] b = new bool[15];
                        b[0] = (mask & (1 << 0)) != 0; // south -> A
                        b[1] = (mask & (1 << 1)) != 0; // east -> B
                        b[2] = (mask & (1 << 2)) != 0; // west -> X
                        b[3] = (mask & (1 << 3)) != 0; // north -> Y
                        b[4] = (mask & (1 << 4)) != 0; // lb
                        b[5] = (mask & (1 << 5)) != 0; // rb
                        b[6] = (mask & (1 << 14)) != 0; // view -> Back
                        b[7] = (mask & (1 << 15)) != 0; // menu -> Start
                        b[8] = (mask & (1 << 16)) != 0; // guide -> Guide
                        b[9] = (mask & (1 << 12)) != 0; // l3 -> LeftThumb
                        b[10] = (mask & (1 << 13)) != 0; // r3 -> RightThumb
                        b[11] = (mask & (1 << 8)) != 0; // up
                        b[12] = (mask & (1 << 9)) != 0; // down
                        b[13] = (mask & (1 << 10)) != 0; // left
                        b[14] = (mask & (1 << 11)) != 0; // right

                        for (int i = 0; i < 15; i++) mSetBtn.Invoke(x360, new object[] { btnEnums[i], b[i] });
                        mSetAxis.Invoke(x360, new object[] { axisLX, (short)Math.Round(Math.Max(-1, Math.Min(1, lx)) * 32767) });
                        mSetAxis.Invoke(x360, new object[] { axisLY, (short)Math.Round(Math.Max(-1, Math.Min(1, -ly)) * 32767) });
                        mSetAxis.Invoke(x360, new object[] { axisRX, (short)Math.Round(Math.Max(-1, Math.Min(1, rx)) * 32767) });
                        mSetAxis.Invoke(x360, new object[] { axisRY, (short)Math.Round(Math.Max(-1, Math.Min(1, -ry)) * 32767) });
                        mSetSlider.Invoke(x360, new object[] { sliderLT, (byte)Math.Round(Math.Max(0, Math.Min(1, (mask & (1 << 6)) != 0 ? Math.Max(lt, 1.0) : lt)) * 255) });
                        mSetSlider.Invoke(x360, new object[] { sliderRT, (byte)Math.Round(Math.Max(0, Math.Min(1, (mask & (1 << 7)) != 0 ? Math.Max(rt, 1.0) : rt)) * 255) });
                        mSubmit.Invoke(x360, null);
                    }
                    catch (Exception ex) {
                if (!(ex is IOException)) Console.Error.WriteLine("[WS/HTTP Err] " + ex.Message);
            }
                    if (tdx != 0 || tdy != 0) MouseMove((int)Math.Round(tdx * 1.4), (int)Math.Round(tdy * 1.4));
                    return;
                }

                ProfileDef prof = Profiles.ContainsKey(ActiveProfile) ? Profiles[ActiveProfile] : Profiles["fps"];
                HashSet<ushort> desiredKeys = new HashSet<ushort>();
                HashSet<string> desiredMouse = new HashSet<string>();

                for (int i = 0; i < BtnOrder.Length; i++)
                {
                    string btnName = BtnOrder[i];
                    bool pressed = (mask & (1 << i)) != 0;
                    if (btnName == "lt" && lt > 0.35) pressed = true;
                    if (btnName == "rt" && rt > 0.35) pressed = true;
                    if (!pressed) continue;
                    BtnMap map;
                    if (prof.buttons.TryGetValue(btnName, out map))
                    {
                        if (map.type == "key") desiredKeys.Add((ushort)map.code);
                        else if (map.type == "mouse") desiredMouse.Add((string)map.code);
                    }
                }

                double dz = 0.28;
                if (prof.leftStickMode == "wasd")
                {
                    if (ly < -dz) desiredKeys.Add(0x57);
                    if (ly > dz) desiredKeys.Add(0x53);
                    if (lx < -dz) desiredKeys.Add(0x41);
                    if (lx > dz) desiredKeys.Add(0x44);
                }
                else if (prof.leftStickMode == "ad")
                {
                    if (lx < -dz) desiredKeys.Add(0x41);
                    if (lx > dz) desiredKeys.Add(0x44);
                }
                else if (prof.leftStickMode == "arrows")
                {
                    if (ly < -dz) desiredKeys.Add(0x26);
                    if (ly > dz) desiredKeys.Add(0x28);
                    if (lx < -dz) desiredKeys.Add(0x25);
                    if (lx > dz) desiredKeys.Add(0x27);
                }
                if (prof.rightStickMode == "arrows_lr")
                {
                    if (rx < -dz) desiredKeys.Add(0x25);
                    if (rx > dz) desiredKeys.Add(0x27);
                }

                List<ushort> toReleaseKeys = new List<ushort>();
                foreach (ushort k in HeldKeys) if (!desiredKeys.Contains(k)) toReleaseKeys.Add(k);
                foreach (ushort k in toReleaseKeys) { HeldKeys.Remove(k); SendKey(k, false); }
                foreach (ushort k in desiredKeys) if (!HeldKeys.Contains(k)) { HeldKeys.Add(k); SendKey(k, true); }

                List<string> toReleaseMouse = new List<string>();
                foreach (string m in HeldMouse) if (!desiredMouse.Contains(m)) toReleaseMouse.Add(m);
                foreach (string m in toReleaseMouse) { HeldMouse.Remove(m); MouseButton(m, false); }
                foreach (string m in desiredMouse) if (!HeldMouse.Contains(m)) { HeldMouse.Add(m); MouseButton(m, true); }

                if (tdx != 0 || tdy != 0) MouseMove((int)Math.Round(tdx * 1.4), (int)Math.Round(tdy * 1.4));
                if (gdx != 0 || gdy != 0) MouseMove((int)Math.Round(gdx), (int)Math.Round(gdy));
            }
        }

        static void AnalogLoop()
        {
            while (true)
            {
                Thread.Sleep(8);
                if (!PcControlEnabled || EffectiveInputMode() == "gamepad") continue;
                lock (InputLock)
                {
                    ProfileDef prof = Profiles.ContainsKey(ActiveProfile) ? Profiles[ActiveProfile] : Profiles["fps"];
                    if (prof.rightStickMode == "mouse")
                    {
                        double mag = Math.Sqrt(LastRx * LastRx + LastRy * LastRy);
                        if (mag > 0.11)
                        {
                            double sens = CustomSensitivity > 0 ? CustomSensitivity : prof.mouseSensitivity;
                            double norm = (mag - 0.11) / 0.89;
                            double speed = (norm * 0.45 + norm * norm * 0.55) * (sens * 0.55);
                            MouseAccumX += (LastRx / mag) * speed;
                            MouseAccumY += (LastRy / mag) * speed;
                            int dx = (int)Math.Truncate(MouseAccumX);
                            int dy = (int)Math.Truncate(MouseAccumY);
                            if (dx != 0 || dy != 0)
                            {
                                MouseAccumX -= dx;
                                MouseAccumY -= dy;
                                MouseMove(dx, dy);
                            }
                        }
                    }
                    if (prof.leftStickMode == "scroll" && Math.Abs(LastLy) > 0.25)
                    {
                        int wheel = (int)Math.Round(-LastLy * 32);
                        if (wheel != 0) MouseWheel(wheel);
                    }
                }
            }
        }

        // Network Helpers & WebSocket Clients
        class WsClient
        {
            public TcpClient Tcp;
            public NetworkStream Stream;
            public string Role = "unknown";
            public readonly object WriteLock = new object();
        }

        static readonly ConcurrentDictionary<WsClient, byte> Clients = new ConcurrentDictionary<WsClient, byte>();
        static int Port = 3000;
        static long LastDashMs = 0;

        static List<Dictionary<string, object>> GetLanAddresses()
        {
            var list = new List<Dictionary<string, object>>();
            foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                string name = ni.Name ?? "";
                string lower = name.ToLowerInvariant();
                string mac = BitConverter.ToString(ni.GetPhysicalAddress().GetAddressBytes()).Replace("-", ":").ToLowerInvariant();
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;

                foreach (UnicastIPAddressInformation ip in ni.GetIPProperties().UnicastAddresses)
                {
                    if (ip.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                    string addr = ip.Address.ToString();
                    if (addr == "127.0.0.1") continue;

                    bool isVirtual = lower.Contains("vmware") || lower.Contains("vmnet") || lower.Contains("virtualbox") ||
                                     lower.Contains("vbox") || lower.Contains("vethernet") || lower.Contains("wsl") ||
                                     lower.Contains("hyper-v") || mac.StartsWith("0a:00:27") || mac.StartsWith("00:50:56") ||
                                     mac.StartsWith("00:05:69") || addr.StartsWith("169.254.");
                    bool isUsb = lower.Contains("rndis") || lower.Contains("usb") || lower.Contains("android") ||
                                 lower.Contains("apple") || lower.Contains("iphone") || lower.Contains("tether") ||
                                 addr.StartsWith("192.168.42.") || addr.StartsWith("172.20.10.");
                    bool isBt = lower.Contains("bluetooth") || lower.Contains("bnep");
                    bool isWifi = lower.Contains("wi-fi") || lower.Contains("wifi") || lower.Contains("wlan");
                    string ctype = isVirtual ? "virtual" : isUsb ? "usb" : isBt ? "bluetooth" : isWifi ? "wifi" : "ethernet";
                    int prio = isVirtual ? 4 : isUsb ? 0 : isWifi ? 1 : isBt ? 2 : 3;

                    list.Add(new Dictionary<string, object> {
                        { "interface", name }, { "address", addr }, { "connectionType", ctype },
                        { "isVirtual", isVirtual }, { "isWifi", isWifi }, { "isUsb", isUsb }, { "isBluetooth", isBt }, { "priority", prio }
                    });
                }
            }
            list.Sort((a, b) => ((int)a["priority"]).CompareTo((int)b["priority"]));
            return list;
        }

        static Dictionary<string, object> BuildProfilesPayload()
        {
            var res = new Dictionary<string, object>();
            foreach (var kv in Profiles)
            {
                var btns = new Dictionary<string, object>();
                foreach (var bk in kv.Value.buttons)
                    btns[bk.Key] = new Dictionary<string, object> { { "label", bk.Value.label } };
                res[kv.Key] = new Dictionary<string, object> { { "name", kv.Value.name }, { "buttons", btns } };
            }
            return res;
        }

        static byte[] EncodeWsFrame(string text)
        {
            byte[] payload = Encoding.UTF8.GetBytes(text);
            int len = payload.Length;
            byte[] header;
            if (len < 126)
            {
                header = new byte[] { 0x81, (byte)len };
            }
            else if (len < 65536)
            {
                header = new byte[] { 0x81, 126, (byte)(len >> 8), (byte)(len & 0xff) };
            }
            else
            {
                header = new byte[10];
                header[0] = 0x81; header[1] = 127;
                byte[] bl = BitConverter.GetBytes((ulong)len);
                Array.Reverse(bl);
                Array.Copy(bl, 0, header, 2, 8);
            }
            byte[] frame = new byte[header.Length + payload.Length];
            Buffer.BlockCopy(header, 0, frame, 0, header.Length);
            Buffer.BlockCopy(payload, 0, frame, header.Length, payload.Length);
            return frame;
        }

        static void SendWs(WsClient c, object obj)
        {
            try
            {
                string json = new JavaScriptSerializer().Serialize(obj);
                byte[] frame = EncodeWsFrame(json);
                lock (c.WriteLock)
                {
                    c.Stream.Write(frame, 0, frame.Length);
                }
            }
            catch (Exception ex) {
                if (!(ex is IOException)) Console.Error.WriteLine("[WS/HTTP Err] " + ex.Message);
            }
        }

        static void BroadcastStatus()
        {
            int mob = 0, dash = 0;
            foreach (var c in Clients.Keys)
            {
                if (c.Role == "mobile") mob++;
                else if (c.Role == "dashboard") dash++;
            }
            var msg = new Dictionary<string, object> {
                { "type", "status" }, { "mobileCount", mob }, { "dashboardCount", dash },
                { "pcControlEnabled", PcControlEnabled }, { "activeProfile", ActiveProfile },
                { "bridgeReady", true }, { "vigemReady", VigemReady }, { "vigemError", VigemError },
                { "inputMode", EffectiveInputMode() }
            };
            foreach (var c in Clients.Keys) SendWs(c, msg);
        }

        static string GetMime(string path)
        {
            if (path.EndsWith(".html")) return "text/html; charset=utf-8";
            if (path.EndsWith(".css")) return "text/css; charset=utf-8";
            if (path.EndsWith(".js")) return "application/javascript; charset=utf-8";
            if (path.EndsWith(".json")) return "application/json; charset=utf-8";
            if (path.EndsWith(".svg")) return "image/svg+xml";
            return "application/octet-stream";
        }

        static byte[] ReadEmbeddedOrFile(string name)
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream(name))
            {
                if (s != null)
                {
                    byte[] buf = new byte[s.Length];
                    int read = 0;
                    while (read < buf.Length) read += s.Read(buf, read, buf.Length - read);
                    return buf;
                }
            }
            string diskPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "public", name);
            return File.Exists(diskPath) ? File.ReadAllBytes(diskPath) : null;
        }

        static int ReadExact(NetworkStream s, byte[] buf, int count)
        {
            int off = 0;
            while (off < count)
            {
                int n = s.Read(buf, off, count - off);
                if (n <= 0) return 0;
                off += n;
            }
            return off;
        }

        static double ToDouble(object o) { return o == null ? 0 : Convert.ToDouble(o); }

        static void HandleClient(TcpClient tcp)
        {
            tcp.NoDelay = true;
            NetworkStream stream = tcp.GetStream();
            WsClient wsClient = null;
            try
            {
                var reqBuf = new List<byte>();
                byte[] one = new byte[1];
                while (reqBuf.Count < 16384)
                {
                    int r = stream.Read(one, 0, 1);
                    if (r <= 0) return;
                    reqBuf.Add(one[0]);
                    int n = reqBuf.Count;
                    if (n >= 4 && reqBuf[n - 4] == 13 && reqBuf[n - 3] == 10 && reqBuf[n - 2] == 13 && reqBuf[n - 1] == 10)
                        break;
                }

                string headerText = Encoding.ASCII.GetString(reqBuf.ToArray());
                string[] lines = headerText.Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
                if (lines.Length == 0) return;
                string[] first = lines[0].Split(' ');
                string urlPath = first.Length >= 2 ? first[1].Split('?')[0] : "/";

                string wsKey = null;
                foreach (string ln in lines)
                {
                    if (ln.StartsWith("Sec-WebSocket-Key:", StringComparison.OrdinalIgnoreCase))
                        wsKey = ln.Substring(18).Trim();
                }

                if (wsKey != null && urlPath.StartsWith("/ws"))
                {
                    string accept = Convert.ToBase64String(SHA1.Create().ComputeHash(Encoding.UTF8.GetBytes(wsKey + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                    string resp = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n";
                    byte[] rb = Encoding.ASCII.GetBytes(resp);
                    stream.Write(rb, 0, rb.Length);

                    wsClient = new WsClient { Tcp = tcp, Stream = stream };
                    Clients[wsClient] = 1;
                    SendWs(wsClient, new Dictionary<string, object> {
                        { "type", "welcome" }, { "pcControlEnabled", PcControlEnabled }, { "activeProfile", ActiveProfile },
                        { "bridgeReady", true }, { "vigemReady", VigemReady }, { "vigemError", VigemError },
                        { "inputMode", EffectiveInputMode() }, { "profiles", BuildProfilesPayload() }
                    });

                    var ser = new JavaScriptSerializer();
                    byte[] h2 = new byte[2];
                    while (ReadExact(stream, h2, 2) == 2)
                    {
                        int opcode = h2[0] & 0x0F;
                        bool masked = (h2[1] & 0x80) != 0;
                        long len = h2[1] & 0x7F;
                        if (len == 126)
                        {
                            byte[] ex = new byte[2];
                            if (ReadExact(stream, ex, 2) != 2) break;
                            len = (ex[0] << 8) | ex[1];
                        }
                        else if (len == 127)
                        {
                            byte[] ex = new byte[8];
                            if (ReadExact(stream, ex, 8) != 8) break;
                            Array.Reverse(ex);
                            len = (long)BitConverter.ToUInt64(ex, 0);
                        }
                        byte[] maskKey = new byte[4];
                        if (masked && ReadExact(stream, maskKey, 4) != 4) break;
                        byte[] payload = new byte[len];
                        if (len > 0 && ReadExact(stream, payload, (int)len) != len) break;
                        if (masked) for (int i = 0; i < payload.Length; i++) payload[i] ^= maskKey[i % 4];

                        if (opcode == 8) break;
                        if (opcode == 9)
                        {
                            byte[] pong = new byte[2 + payload.Length];
                            pong[0] = 0x8A; pong[1] = (byte)payload.Length;
                            Buffer.BlockCopy(payload, 0, pong, 2, payload.Length);
                            lock (wsClient.WriteLock) stream.Write(pong, 0, pong.Length);
                            continue;
                        }
                        if (opcode != 1) continue;

                        var msg = ser.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(payload));
                        if (msg == null || !msg.ContainsKey("type")) continue;
                        string type = msg["type"].ToString();

                        if (type == "register")
                        {
                            wsClient.Role = msg.ContainsKey("role") && msg["role"].ToString() == "mobile" ? "mobile" : "dashboard";
                            Console.WriteLine("[WS] Client registered as " + wsClient.Role);
                            BroadcastStatus();
                        }
                        else if (type == "ping")
                        {
                            SendWs(wsClient, new Dictionary<string, object> { { "type", "pong" }, { "t", msg.ContainsKey("t") ? msg["t"] : 0 } });
                        }
                        else if (type == "config")
                        {
                            bool changed = false;
                            if (msg.ContainsKey("pcControlEnabled"))
                            {
                                bool en = Convert.ToBoolean(msg["pcControlEnabled"]);
                                if (PcControlEnabled != en) { PcControlEnabled = en; if (!en) ReleaseAll(); changed = true; }
                            }
                            if (msg.ContainsKey("activeProfile"))
                            {
                                string p = msg["activeProfile"].ToString();
                                if (Profiles.ContainsKey(p) && ActiveProfile != p) { ReleaseAll(); ActiveProfile = p; changed = true; }
                            }
                            if (msg.ContainsKey("inputMode"))
                            {
                                string im = msg["inputMode"].ToString();
                                if ((im == "auto" || im == "gamepad" || im == "keyboard") && InputMode != im) { ReleaseAll(); InputMode = im; changed = true; }
                            }
                            if (msg.ContainsKey("sensitivity"))
                            {
                                int s = Convert.ToInt32(msg["sensitivity"]);
                                if (s >= 5 && s <= 80) CustomSensitivity = s;
                            }
                            if (changed) BroadcastStatus();
                        }
                        else if (type == "c")
                        {
                            int m = msg.ContainsKey("m") ? Convert.ToInt32(msg["m"]) : 0;
                            if (!LoggedFirstInput && m != 0)
                            {
                                LoggedFirstInput = true;
                                Console.WriteLine("[Input] Receiving controller packets! Mode=" + EffectiveInputMode() + ", PcControl=" + PcControlEnabled);
                            }
                            IList ax = msg.ContainsKey("a") ? msg["a"] as IList : null;
                            double lx = ax != null && ax.Count > 0 ? ToDouble(ax[0]) : 0;
                            double ly = ax != null && ax.Count > 1 ? ToDouble(ax[1]) : 0;
                            double rx = ax != null && ax.Count > 2 ? ToDouble(ax[2]) : 0;
                            double ry = ax != null && ax.Count > 3 ? ToDouble(ax[3]) : 0;
                            double lt = ax != null && ax.Count > 4 ? ToDouble(ax[4]) : 0;
                            double rt = ax != null && ax.Count > 5 ? ToDouble(ax[5]) : 0;
                            double tdx = 0, tdy = 0, gdx = 0, gdy = 0;
                            IList td = msg.ContainsKey("td") ? msg["td"] as IList : null;
                            if (td != null && td.Count >= 2) { tdx = ToDouble(td[0]); tdy = ToDouble(td[1]); }
                            IList gd = msg.ContainsKey("gd") ? msg["gd"] as IList : null;
                            if (gd != null && gd.Count >= 2) { gdx = ToDouble(gd[0]); gdy = ToDouble(gd[1]); }

                            ApplyControllerState(m, lx, ly, rx, ry, lt, rt, tdx, tdy, gdx, gdy);

                            long nowMs = Environment.TickCount;
                            if (nowMs - LastDashMs >= 33 || msg.ContainsKey("f"))
                            {
                                LastDashMs = nowMs;
                                var btnDict = new Dictionary<string, bool>();
                                for (int i = 0; i < BtnOrder.Length; i++) btnDict[BtnOrder[i]] = (m & (1 << i)) != 0;
                                var fwd = new Dictionary<string, object> {
                                    { "type", "controller_state" },
                                    { "skin", msg.ContainsKey("s") ? msg["s"] : "ps5" },
                                    { "buttons", btnDict },
                                    { "axes", new Dictionary<string, double> { { "lx", lx }, { "ly", ly }, { "rx", rx }, { "ry", ry }, { "lt", lt }, { "rt", rt } } }
                                };
                                foreach (var c in Clients.Keys) if (c.Role == "dashboard") SendWs(c, fwd);
                            }
                        }
                    }
                    return;
                }

                // HTTP GET
                if (urlPath == "/api/info")
                {
                    var lans = GetLanAddresses();
                    var urls = new List<string>();
                    foreach (var l in lans) urls.Add("http://" + l["address"] + ":" + Port);
                    var info = new Dictionary<string, object> {
                        { "port", Port }, { "hostname", Environment.MachineName }, { "platform", "win32" },
                        { "lans", lans }, { "urls", urls },
                        { "pcControlEnabled", PcControlEnabled }, { "activeProfile", ActiveProfile },
                        { "bridgeReady", true }, { "vigemReady", VigemReady }, { "vigemError", VigemError },
                        { "inputMode", EffectiveInputMode() }, { "profiles", BuildProfilesPayload() }
                    };
                    byte[] body = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(info));
                    string hdr = "HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: " + body.Length + "\r\nConnection: close\r\n\r\n";
                    byte[] hb = Encoding.ASCII.GetBytes(hdr);
                    stream.Write(hb, 0, hb.Length);
                    stream.Write(body, 0, body.Length);
                    return;
                }

                string file = urlPath == "/" ? "index.html" : urlPath.TrimStart('/');
                byte[] content = ReadEmbeddedOrFile(file);
                if (content == null)
                {
                    byte[] nf = Encoding.UTF8.GetBytes("Not Found");
                    byte[] nh = Encoding.ASCII.GetBytes("HTTP/1.1 404 Not Found\r\nContent-Length: " + nf.Length + "\r\nConnection: close\r\n\r\n");
                    stream.Write(nh, 0, nh.Length);
                    stream.Write(nf, 0, nf.Length);
                    return;
                }
                string fhdr = "HTTP/1.1 200 OK\r\nContent-Type: " + GetMime(file) + "\r\nContent-Length: " + content.Length + "\r\nConnection: close\r\n\r\n";
                byte[] fhb = Encoding.ASCII.GetBytes(fhdr);
                stream.Write(fhb, 0, fhb.Length);
                stream.Write(content, 0, content.Length);
            }
            catch (Exception ex) {
                if (!(ex is IOException)) Console.Error.WriteLine("[WS/HTTP Err] " + ex.Message);
            }
            finally
            {
                if (wsClient != null)
                {
                    byte dummy;
                    bool wasMob = wsClient.Role == "mobile";
                    Clients.TryRemove(wsClient, out dummy);
                    if (wasMob)
                    {
                        bool anyMob = false;
                        foreach (var c in Clients.Keys) if (c.Role == "mobile") { anyMob = true; break; }
                        if (!anyMob) ReleaseAll();
                    }
                    BroadcastStatus();
                }
                try { tcp.Close(); } catch { }
            }
        }

        public static void Main(string[] args)
        {
            foreach (string a in args)
            {
                int p;
                if (a.StartsWith("--port=") && int.TryParse(a.Substring(7), out p)) Port = p;
            }
            string envPort = Environment.GetEnvironmentVariable("PORT");
            int ep;
            if (!string.IsNullOrEmpty(envPort) && int.TryParse(envPort, out ep)) Port = ep;

            InitViGEm();
            Thread analogThread = new Thread(AnalogLoop) { IsBackground = true };
            analogThread.Start();

            TcpListener listener = new TcpListener(IPAddress.Any, Port);
            try
            {
                listener.Start();
            }
            catch (SocketException ex)
            {
                Console.WriteLine("\n[ERROR] Could not listen on port " + Port + ": " + ex.Message);
                Console.WriteLine("Close any previous PC PORT server and try again.\n");
                Console.ReadKey();
                return;
            }

            var lans = GetLanAddresses();
            Console.WriteLine("\n==================================================");
            Console.WriteLine("  PC PORT :: STANDALONE PC HOST EXECUTABLE");
            Console.WriteLine("==================================================");
            Console.WriteLine("  PC Dashboard : http://localhost:" + Port + "/?mode=pc");
            foreach (var l in lans)
                Console.WriteLine("  Mobile IP    : " + l["address"] + ":" + Port + "  (" + l["interface"] + ")");
            Console.WriteLine("==================================================\n");

            bool noOpen = Array.IndexOf(args, "--no-open") >= 0;
            if (!noOpen)
            {
                try { Process.Start(new ProcessStartInfo("http://localhost:" + Port + "/?mode=pc") { UseShellExecute = true }); } catch { }
            }

            while (true)
            {
                TcpClient tcp = listener.AcceptTcpClient();
                Thread t = new Thread(() => HandleClient(tcp)) { IsBackground = true };
                t.Start();
            }
        }
    }
}

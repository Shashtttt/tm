using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

public static class PcInputBridge {
    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public INPUTUNION u;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct INPUTUNION {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct HARDWAREINPUT {
        public uint uMsg;
        public ushort wParamL;
        public ushort wParamR;
    }

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    [DllImport("user32.dll")]
    public static extern uint MapVirtualKey(uint uCode, uint uMapType);

    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;
    private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_SCANCODE = 0x0008;

    private const uint MOUSEEVENTF_MOVE = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;

    private static readonly int InputSize = Marshal.SizeOf(typeof(INPUT));

    private static bool IsExtended(ushort vk) {
        return vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 ||
               vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
               vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C ||
               vk == 0xA3 || vk == 0xA5 || vk == 0x6F;
    }

    private static bool IsMediaKey(ushort vk) {
        return vk >= 0xA6 && vk <= 0xB7;
    }

    private static void SendKey(ushort vk, bool down) {
        uint scan = MapVirtualKey(vk, 0);
        uint flags = down ? 0u : KEYEVENTF_KEYUP;
        if (IsExtended(vk)) flags |= KEYEVENTF_EXTENDEDKEY;

        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_KEYBOARD;

        if (scan != 0 && !IsMediaKey(vk)) {
            flags |= KEYEVENTF_SCANCODE;
            inputs[0].u.ki.wVk = 0;
            inputs[0].u.ki.wScan = (ushort)scan;
        } else {
            inputs[0].u.ki.wVk = vk;
            inputs[0].u.ki.wScan = (ushort)scan;
        }

        inputs[0].u.ki.dwFlags = flags;
        SendInput(1, inputs, InputSize);
    }

    private static void MouseMove(int dx, int dy) {
        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.dx = dx;
        inputs[0].u.mi.dy = dy;
        inputs[0].u.mi.dwFlags = MOUSEEVENTF_MOVE;
        SendInput(1, inputs, InputSize);
    }

    private static void MouseButton(string btn, bool down) {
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

    private static void MouseWheel(int delta) {
        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.mouseData = unchecked((uint)delta);
        inputs[0].u.mi.dwFlags = MOUSEEVENTF_WHEEL;
        SendInput(1, inputs, InputSize);
    }

    // Optional ViGEmBus X360 dynamic wrapper
    private static object vigemClient = null;
    private static object x360 = null;
    private static MethodInfo mSetBtn = null;
    private static MethodInfo mSetAxis = null;
    private static MethodInfo mSetSlider = null;
    private static MethodInfo mSubmit = null;
    private static object[] btnEnums = null;
    private static object axisLX, axisLY, axisRX, axisRY;
    private static object sliderLT, sliderRT;

    private static object GetStaticMember(Type t, string name) {
        FieldInfo fi = t.GetField(name, BindingFlags.Public | BindingFlags.Static);
        if (fi != null) return fi.GetValue(null);
        PropertyInfo pi = t.GetProperty(name, BindingFlags.Public | BindingFlags.Static);
        return pi != null ? pi.GetValue(null, null) : null;
    }

    private static void InitViGEm() {
        try {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string dllPath = Path.Combine(baseDir, "lib", "Nefarius.ViGEm.Client.dll");
            if (!File.Exists(dllPath)) dllPath = Path.Combine(baseDir, "..", "lib", "Nefarius.ViGEm.Client.dll");
            if (!File.Exists(dllPath)) return;

            Assembly asm = Assembly.LoadFrom(dllPath);
            Type clientType = asm.GetType("Nefarius.ViGEm.Client.ViGEmClient");
            vigemClient = Activator.CreateInstance(clientType);
            MethodInfo createMethod = clientType.GetMethod("CreateXbox360Controller", Type.EmptyTypes);
            x360 = createMethod.Invoke(vigemClient, null);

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

            string[] names = {
                "A", "B", "X", "Y", "LeftShoulder", "RightShoulder",
                "Back", "Start", "Guide", "LeftThumb", "RightThumb",
                "Up", "Down", "Left", "Right"
            };
            btnEnums = new object[names.Length];
            for (int i = 0; i < names.Length; i++) {
                btnEnums[i] = GetStaticMember(btnType, names[i]);
            }
            axisLX = GetStaticMember(axisType, "LeftThumbX");
            axisLY = GetStaticMember(axisType, "LeftThumbY");
            axisRX = GetStaticMember(axisType, "RightThumbX");
            axisRY = GetStaticMember(axisType, "RightThumbY");
            sliderLT = GetStaticMember(sliderType, "LeftTrigger");
            sliderRT = GetStaticMember(sliderType, "RightTrigger");

            Console.Out.WriteLine("VIGEM_READY");
        } catch (Exception ex) {
            string msg = ex.InnerException != null ? ex.InnerException.Message : ex.Message;
            Console.Out.WriteLine("VIGEM_FAIL:" + msg);
            x360 = null;
        }
    }

    public static void Main(string[] args) {
        InitViGEm();
        Console.Out.WriteLine("READY:INPUT_SIZE=" + InputSize);
        Console.Out.Flush();

        string line;
        char[] sep = new char[] { ' ' };
        while ((line = Console.In.ReadLine()) != null) {
            if (line.Length == 0) continue;
            string[] parts = line.Split(sep, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) continue;
            string cmd = parts[0];
            try {
                if (cmd == "KD" && parts.Length >= 2) {
                    SendKey(ushort.Parse(parts[1]), true);
                } else if (cmd == "KU" && parts.Length >= 2) {
                    SendKey(ushort.Parse(parts[1]), false);
                } else if (cmd == "MM" && parts.Length >= 3) {
                    MouseMove(int.Parse(parts[1]), int.Parse(parts[2]));
                } else if (cmd == "MD" && parts.Length >= 2) {
                    MouseButton(parts[1], true);
                } else if (cmd == "MU" && parts.Length >= 2) {
                    MouseButton(parts[1], false);
                } else if (cmd == "MW" && parts.Length >= 2) {
                    MouseWheel(int.Parse(parts[1]));
                } else if (cmd == "XG" && x360 != null && parts.Length >= 8) {
                    int mask = int.Parse(parts[1]);
                    for (int i = 0; i < btnEnums.Length; i++) {
                        mSetBtn.Invoke(x360, new object[] { btnEnums[i], (mask & (1 << i)) != 0 });
                    }
                    mSetAxis.Invoke(x360, new object[] { axisLX, short.Parse(parts[2]) });
                    mSetAxis.Invoke(x360, new object[] { axisLY, short.Parse(parts[3]) });
                    mSetAxis.Invoke(x360, new object[] { axisRX, short.Parse(parts[4]) });
                    mSetAxis.Invoke(x360, new object[] { axisRY, short.Parse(parts[5]) });
                    mSetSlider.Invoke(x360, new object[] { sliderLT, byte.Parse(parts[6]) });
                    mSetSlider.Invoke(x360, new object[] { sliderRT, byte.Parse(parts[7]) });
                    mSubmit.Invoke(x360, null);
                } else if (cmd == "PING") {
                    Console.Out.WriteLine("PONG");
                    Console.Out.Flush();
                }
            } catch (Exception ex) {
                Console.Error.WriteLine("ERR: " + ex.Message);
            }
        }
    }
}

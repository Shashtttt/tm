$ErrorActionPreference = 'Stop'

$code = @'
using System;
using System.Runtime.InteropServices;

public static class WinInputBridge {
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

    private static bool IsExtended(ushort vk) {
        return vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 ||
               vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
               vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C ||
               vk == 0xA3 || vk == 0xA5 || vk == 0x6F;
    }

    private static bool IsMediaKey(ushort vk) {
        return vk >= 0xA6 && vk <= 0xB7;
    }

    public static int InputStructSize() {
        return Marshal.SizeOf(typeof(INPUT));
    }

    public static uint SendKey(ushort vk, bool down) {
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
        inputs[0].u.ki.time = 0;
        inputs[0].u.ki.dwExtraInfo = IntPtr.Zero;
        return SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static uint MouseMove(int dx, int dy) {
        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.dx = dx;
        inputs[0].u.mi.dy = dy;
        inputs[0].u.mi.mouseData = 0;
        inputs[0].u.mi.dwFlags = MOUSEEVENTF_MOVE;
        inputs[0].u.mi.time = 0;
        inputs[0].u.mi.dwExtraInfo = IntPtr.Zero;
        return SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static uint MouseButton(string btn, bool down) {
        uint flags = 0;
        if (btn == "left") flags = down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
        else if (btn == "right") flags = down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
        else if (btn == "middle") flags = down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
        if (flags == 0) return 0;

        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.dwFlags = flags;
        return SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static uint MouseWheel(int delta) {
        INPUT[] inputs = new INPUT[1];
        inputs[0].type = INPUT_MOUSE;
        inputs[0].u.mi.mouseData = unchecked((uint)delta);
        inputs[0].u.mi.dwFlags = MOUSEEVENTF_WHEEL;
        return SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }
}
'@

Add-Type -TypeDefinition $code -Language CSharp

# Optional Real Xbox 360 Virtual Controller (XInput via ViGEmBus + Nefarius.ViGEm.Client.dll)
$vigemClient = $null
$x360 = $null
$vigemDll = Join-Path $PSScriptRoot "lib\Nefarius.ViGEm.Client.dll"

if (Test-Path $vigemDll) {
    try {
        Add-Type -Path $vigemDll
        $vigemClient = New-Object Nefarius.ViGEm.Client.ViGEmClient
        $x360 = $vigemClient.CreateXbox360Controller()
        $x360.AutoSubmitReport = $false
        $x360.Connect()
        [Console]::Out.WriteLine("VIGEM_READY")
    } catch {
        [Console]::Out.WriteLine("VIGEM_FAIL:" + $_.Exception.Message)
        $x360 = $null
    }
}

$structSize = [WinInputBridge]::InputStructSize()
[Console]::Out.WriteLine("READY:INPUT_SIZE=$structSize")
[Console]::Out.Flush()

$X360Button = $null
$X360Axis = $null
$X360Slider = $null
if ($null -ne $x360) {
    $X360Button = [Nefarius.ViGEm.Client.Targets.Xbox360.Xbox360Button]
    $X360Axis = [Nefarius.ViGEm.Client.Targets.Xbox360.Xbox360Axis]
    $X360Slider = [Nefarius.ViGEm.Client.Targets.Xbox360.Xbox360Slider]
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
    $line = $line.Trim()
    if ($line.Length -eq 0) { continue }
    $parts = $line.Split(' ')
    $cmd = $parts[0]
    try {
        switch ($cmd) {
            'KD' {
                $sent = [WinInputBridge]::SendKey([Convert]::ToUInt16($parts[1]), $true)
                if ($sent -eq 0) { [Console]::Error.WriteLine("SENDINPUT_BLOCKED") }
            }
            'KU' { [void][WinInputBridge]::SendKey([Convert]::ToUInt16($parts[1]), $false) }
            'MM' { [void][WinInputBridge]::MouseMove([int]$parts[1], [int]$parts[2]) }
            'MD' { [void][WinInputBridge]::MouseButton($parts[1], $true) }
            'MU' { [void][WinInputBridge]::MouseButton($parts[1], $false) }
            'MW' { [void][WinInputBridge]::MouseWheel([int]$parts[1]) }
            'XG' {
                if ($null -ne $x360 -and $parts.Length -ge 8) {
                    $mask = [int]$parts[1]
                    $lx = [int16]$parts[2]
                    $ly = [int16]$parts[3]
                    $rx = [int16]$parts[4]
                    $ry = [int16]$parts[5]
                    $lt = [byte]$parts[6]
                    $rt = [byte]$parts[7]

                    $x360.SetButtonState($X360Button::A, ($mask -band 1) -ne 0)
                    $x360.SetButtonState($X360Button::B, ($mask -band 2) -ne 0)
                    $x360.SetButtonState($X360Button::X, ($mask -band 4) -ne 0)
                    $x360.SetButtonState($X360Button::Y, ($mask -band 8) -ne 0)
                    $x360.SetButtonState($X360Button::LeftShoulder, ($mask -band 16) -ne 0)
                    $x360.SetButtonState($X360Button::RightShoulder, ($mask -band 32) -ne 0)
                    $x360.SetButtonState($X360Button::Back, ($mask -band 64) -ne 0)
                    $x360.SetButtonState($X360Button::Start, ($mask -band 128) -ne 0)
                    $x360.SetButtonState($X360Button::Guide, ($mask -band 256) -ne 0)
                    $x360.SetButtonState($X360Button::LeftThumb, ($mask -band 512) -ne 0)
                    $x360.SetButtonState($X360Button::RightThumb, ($mask -band 1024) -ne 0)
                    $x360.SetButtonState($X360Button::Up, ($mask -band 2048) -ne 0)
                    $x360.SetButtonState($X360Button::Down, ($mask -band 4096) -ne 0)
                    $x360.SetButtonState($X360Button::Left, ($mask -band 8192) -ne 0)
                    $x360.SetButtonState($X360Button::Right, ($mask -band 16384) -ne 0)

                    $x360.SetAxisValue($X360Axis::LeftThumbX, $lx)
                    $x360.SetAxisValue($X360Axis::LeftThumbY, $ly)
                    $x360.SetAxisValue($X360Axis::RightThumbX, $rx)
                    $x360.SetAxisValue($X360Axis::RightThumbY, $ry)
                    $x360.SetSliderValue($X360Slider::LeftTrigger, $lt)
                    $x360.SetSliderValue($X360Slider::RightTrigger, $rt)
                    $x360.SubmitReport()
                }
            }
            'PING' {
                [Console]::Out.WriteLine("PONG")
                [Console]::Out.Flush()
            }
        }
    } catch {
        [Console]::Error.WriteLine("ERR: " + $_.Exception.Message)
    }
}

if ($null -ne $x360) {
    try { $x360.Disconnect() } catch {}
}
if ($null -ne $vigemClient) {
    try { $vigemClient.Dispose() } catch {}
}

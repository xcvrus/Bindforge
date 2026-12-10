using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Bindforge
{
    internal static class Native
    {
        internal const uint Foreground=3, DesktopSwitch=0x20, Marker=0x0101;
        internal const int Input=0xFF, DeviceChange=0xFE;
        internal delegate void WinEvent(IntPtr hook,uint evt,IntPtr window,int obj,int child,uint thread,uint time);
        [DllImport("user32")] internal static extern IntPtr SetWinEventHook(uint first,uint last,IntPtr module,WinEvent callback,uint pid,uint tid,uint flags);
        [DllImport("user32")] internal static extern bool UnhookWinEvent(IntPtr hook);
        [DllImport("user32")] internal static extern void NotifyWinEvent(uint evt,IntPtr window,int obj,int child);
        [DllImport("user32")] internal static extern IntPtr GetForegroundWindow();
        [DllImport("user32")] internal static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
        [DllImport("user32")] internal static extern uint GetMessageTime();
        [DllImport("kernel32")] internal static extern uint GetCurrentThreadId();
        [DllImport("kernel32")] internal static extern SafeWaitHandle OpenProcess(uint access,bool inherit,uint pid);
        [DllImport("kernel32",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(SafeWaitHandle process,uint flags,StringBuilder name,ref int length);
        [DllImport("kernel32")] internal static extern uint WaitForSingleObject(SafeWaitHandle process,uint timeout);
        [DllImport("user32")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32")] static extern IntPtr OpenInputDesktop(uint flags,bool inherit,uint access);
        [DllImport("user32")] static extern IntPtr GetThreadDesktop(uint thread);
        [DllImport("user32",CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr handle,int info,StringBuilder data,int len,out int needed);
        [DllImport("user32")] static extern bool CloseDesktop(IntPtr desktop);
        [DllImport("wtsapi32")] internal static extern bool WTSRegisterSessionNotification(IntPtr window,uint flags);
        [DllImport("wtsapi32")] internal static extern bool WTSUnRegisterSessionNotification(IntPtr window);
        [StructLayout(LayoutKind.Sequential)] struct Device { public ushort page,usage; public uint flags; public IntPtr target; }
        [DllImport("user32")] static extern bool RegisterRawInputDevices(Device[] devices,uint count,uint size);
        [DllImport("user32")] static extern uint GetRawInputData(IntPtr raw,uint command,IntPtr data,ref uint size,uint headerSize);
        internal static bool Register(IntPtr target)
        {
            uint flags=target==IntPtr.Zero ? 1u : 0x2100u; // REMOVE or INPUTSINK | DEVNOTIFY
            var devices=new[]{ new Device{page=1,usage=6,flags=flags,target=target},
                new Device{page=1,usage=2,flags=flags,target=target} };
            return RegisterRawInputDevices(devices,2,(uint)Marshal.SizeOf(typeof(Device)));
        }
        internal static bool ArmSignal() { return GetAsyncKeyState(0xA0)<0; } // left Shift
        internal static bool Neutral()
        {
            for (int vk=1;vk<255;vk++) if (GetAsyncKeyState(vk)<0) return false;
            return true;
        }
        static string DesktopName(IntPtr handle)
        {
            var name=new StringBuilder(256);
            int needed;
            return handle!=IntPtr.Zero && GetUserObjectInformation(handle,2,name,512,out needed) ? name.ToString() : null;
        }
        internal static bool OnInputDesktop()
        {
            IntPtr d=OpenInputDesktop(0,false,1);
            if (d==IntPtr.Zero) return false;
            try
            {
                string own=DesktopName(GetThreadDesktop(GetCurrentThreadId()));
                return own!=null && own==DesktopName(d);
            }
            finally { CloseDesktop(d); }
        }
        internal static bool MatchesPath(SafeWaitHandle process,string expected)
        {
            var name=new StringBuilder(32768);
            int length=name.Capacity;
            return !process.IsInvalid && QueryFullProcessImageName(process,0,name,ref length)
                && String.Equals(name.ToString(),expected,StringComparison.OrdinalIgnoreCase);
        }
        internal static uint Now { get { return unchecked((uint)Environment.TickCount); } }
        internal static bool Fresh(uint stamp,uint opened,uint now)
        {
            return unchecked((int)(stamp-opened))>0 && unchecked(now-stamp)<=80;
        }
        internal static bool Read(IntPtr lparam,IntPtr data,out uint size)
        {
            size=64;
            uint read=GetRawInputData(lparam,0x10000003,data,ref size,24);
            size=read;
            return read>=24 && read<=64 && Marshal.ReadInt32(data,4)==read;
        }
        internal static bool Decode(IntPtr data,uint size,Session s,long ms)
        {
            // x64 RAWINPUTHEADER = 24. Ignore movement, absolute coordinates, device names and VKey text.
            IntPtr device=Marshal.ReadIntPtr(data,8);
            int type=Marshal.ReadInt32(data);
            if (device==IntPtr.Zero) return false;
            if (type==1 && size>=40)
            {
                ushort code=(ushort)Marshal.ReadInt16(data,24), flags=(ushort)Marshal.ReadInt16(data,26);
                if (code==0xff) { s.Quality.overrun++; return false; }
                if (code==0 || code>0x7f || (flags & ~7)!=0 || (flags & 6)==6)
                { s.Quality.unknownCode++; return false; }
                if ((ushort)Marshal.ReadInt16(data,30)==255) return true; // Windows fake key
                string prefix=(flags&2)!=0 ? "E0." : ((flags&4)!=0 ? "E1." : "");
                s.Button(device,"key."+prefix+code.ToString("X2"),(flags&1)==0,ms);
                return true;
            }
            if (type!=0 || size<48) return false;
            ushort buttons=(ushort)Marshal.ReadInt16(data,28);
            if ((buttons & ~0xfff)!=0) return false;
            for (int i=0;i<5;i++)
            {
                int pair=(buttons>>(2*i))&3;
                if ((pair&1)!=0) s.Button(device,"mouse.button"+(i+1),true,ms);
                if ((pair&2)!=0) s.Button(device,"mouse.button"+(i+1),false,ms);
            }
            short delta=Marshal.ReadInt16(data,30);
            if ((buttons&0x400)!=0) s.Wheel(false,delta);
            if ((buttons&0x800)!=0) s.Wheel(true,delta);
            return true;
        }
    }
}

using System;
using Microsoft.Win32.SafeHandles;

namespace Bindforge
{
    // Keep an open handle to the verified process instance. A recycled PID is insufficient.
    internal sealed class GameWindow
    {
        SafeWaitHandle process;
        uint pid;
        internal IntPtr Handle {get; private set;}
        internal bool Pin(IntPtr foreground,string path)
        {
            uint owner;
            if (Native.GetWindowThreadProcessId(foreground,out owner)==0 || owner==0) return false;
            var candidate=Native.OpenProcess(0x101000,false,owner);
            if (!Native.MatchesPath(candidate,path)) { candidate.Dispose(); return false; }
            process=candidate;
            pid=owner;
            Handle=foreground;
            return Current();
        }
        internal bool Current()
        {
            uint owner;
            return Handle!=IntPtr.Zero && Native.GetForegroundWindow()==Handle &&
                Native.GetWindowThreadProcessId(Handle,out owner)!=0 && owner==pid &&
                Native.WaitForSingleObject(process,0)==258;
        }
        internal void Release()
        {
            Handle=IntPtr.Zero;
            if (process!=null) { process.Dispose(); process=null; }
        }
    }
}

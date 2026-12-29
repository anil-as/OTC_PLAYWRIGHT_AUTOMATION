// File role: Checks packaged or release behavior in desktop_close_test.cs.

using System;
using System.Reflection;
using System.Windows.Forms;

internal static class DesktopCloseTest
{
    [STAThread]
    private static void Main(string[] args)
    {
        var assembly = Assembly.LoadFrom(args[0]);
        var type = assembly.GetType("DesktopWindow", true);
        const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
        using (var window = (Form)Activator.CreateInstance(type, new object[] { null, null })) {
            // Create the native handle without showing the form or starting its runtime.
            var handle = window.Handle;
            type.GetField("update_busy", flags).SetValue(window, true);
            window.Close();
            if (window.IsDisposed || !(bool)type.GetField("close_after_update", flags).GetValue(window))
                throw new Exception("Close must be deferred while an update is active.");
            type.GetMethod("finish_update", flags).Invoke(window, null);
            Application.DoEvents();
            if (!window.IsDisposed) throw new Exception("Deferred close was lost after the update finished.");
        }
        Console.WriteLine("Deferred desktop close passed.");
    }
}

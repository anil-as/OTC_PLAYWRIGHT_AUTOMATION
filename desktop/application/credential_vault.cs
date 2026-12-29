// File role: Implements the Windows credential vault helper launched by the desktop app.

using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;

// This helper's private pipes carry credentials; argv contains only the operation and local vault path.
internal static class CredentialVault
{
    private static int Main(string[] args)
    {
        Console.InputEncoding = new UTF8Encoding(false);
        Console.OutputEncoding = new UTF8Encoding(false);
        try {
            if (args.Length != 2) return 1;
            string file = Path.GetFullPath(args[1]);
            byte[] entropy = Encoding.UTF8.GetBytes("otc_automation.jde_credentials.v1");
            if (args[0] == "save") {
                string value = Console.In.ReadToEnd();
                if (value.Length > 4096) return 1;
                byte[] clear = Encoding.UTF8.GetBytes(value);
                byte[] encrypted;
                try { encrypted = ProtectedData.Protect(clear, entropy, DataProtectionScope.CurrentUser); }
                catch (CryptographicException) {
                    Console.Error.Write("Current-user Windows DPAPI is unavailable in this process context.");
                    return 2;
                }
                finally { Array.Clear(clear, 0, clear.Length); }
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                string temporary = file + "." + Guid.NewGuid().ToString("N");
                File.WriteAllBytes(temporary, encrypted);
                if (File.Exists(file)) File.Replace(temporary, file, null);
                else File.Move(temporary, file);
            } else if (args[0] == "load") {
                if (!File.Exists(file)) { Console.Write("null"); return 0; }
                byte[] clear;
                try { clear = ProtectedData.Unprotect(File.ReadAllBytes(file), entropy, DataProtectionScope.CurrentUser); }
                catch (CryptographicException) {
                    Console.Error.Write("Saved credentials could not be decrypted for this Windows user.");
                    return 3;
                }
                try { Console.Write(Encoding.UTF8.GetString(clear)); }
                finally { Array.Clear(clear, 0, clear.Length); }
            } else if (args[0] == "clear") { if (File.Exists(file)) File.Delete(file); }
            else return 1;
            return 0;
        } catch { Console.Error.Write("Windows credential storage could not be accessed."); return 1; }
    }
}

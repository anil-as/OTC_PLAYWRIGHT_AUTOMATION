// File role: Checks packaged or release behavior in update_verify_test.cs.

using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

internal static class UpdateVerifyTest
{
    private static byte[] envelope(RSACryptoServiceProvider key, string url, string hash)
    {
        byte[] payload = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(new {
            version = "99.0.0", url = url, sha256 = hash, length = 1234, notes = "Fixture update" }));
        return Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(new {
            payload = Convert.ToBase64String(payload), signature = Convert.ToBase64String(key.SignData(payload, CryptoConfig.MapNameToOID("SHA256"))) }));
    }
    private static void rejects(Action action)
    {
        try { action(); } catch { return; }
        throw new Exception("Invalid update was accepted");
    }
    public static void Main(string[] args)
    {
        using (var key = new RSACryptoServiceProvider(2048)) using (var wrong = new RSACryptoServiceProvider(2048)) {
            key.PersistKeyInCsp = false; wrong.PersistKeyInCsp = false;
            string url = DesktopUpdates.release_root + "releases/99.0.0/otc_setup.exe";
            byte[] valid = envelope(key, url, new string('a', 64));
            if (DesktopUpdates.verify(valid, key.ToXmlString(false)).version != "99.0.0") throw new Exception("Valid manifest rejected");
            rejects(() => DesktopUpdates.verify(valid, wrong.ToXmlString(false)));
            rejects(() => DesktopUpdates.verify(envelope(key, "http://evil.invalid/app.exe", new string('a',64)), key.ToXmlString(false)));
            rejects(() => DesktopUpdates.verify(envelope(key, url, "bad"), key.ToXmlString(false)));
            rejects(() => DesktopUpdates.verify(new byte[32769], key.ToXmlString(false)));
        }
        if (args.Length == 1 && args[0] == "--aws") {
            var update = DesktopUpdates.check().GetAwaiter().GetResult();
            if (update.version != DesktopUpdates.current_version) throw new Exception("Published version mismatch");
            string directory = Path.Combine("test_results", "update_download");
            string installer = DesktopUpdates.download(update, directory).GetAwaiter().GetResult();
            if (new FileInfo(installer).Length != update.length) throw new Exception("Published installer incomplete");
            Console.WriteLine("AWS manifest signature and downloaded installer checksum verified.");
        }
        Console.WriteLine("Update signature, host restriction, metadata and size checks passed.");
    }
}

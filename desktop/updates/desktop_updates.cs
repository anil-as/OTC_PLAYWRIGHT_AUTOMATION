// File role: Implements desktop update discovery, verification and installation handoff.

using System;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class DesktopUpdate
{
    public string version { get; set; }
    public string url { get; set; }
    public string sha256 { get; set; }
    public long length { get; set; }
    public string notes { get; set; }
}

// The signing key is embedded, not supplied by the server. Only this HTTPS release prefix is trusted.
internal static class DesktopUpdates
{
    // Framework-compiler defaults can negotiate obsolete TLS even on a modern Windows runtime.
    static DesktopUpdates() { System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12; }
    internal const string current_version = "0.4.27";
    internal const string release_root = "https://otc-server-releases-anil-2026.s3.ap-southeast-2.amazonaws.com/updates/";

    internal static DesktopUpdate verify(byte[] envelope, string public_key)
    {
        if (envelope.Length > 32768) throw new IOException("Update information is too large.");
        var json = new JavaScriptSerializer();
        var fields = json.Deserialize<System.Collections.Generic.Dictionary<string, string>>(Encoding.UTF8.GetString(envelope));
        byte[] payload = Convert.FromBase64String(fields["payload"]);
        byte[] signature = Convert.FromBase64String(fields["signature"]);
        using (var rsa = new RSACryptoServiceProvider()) {
            rsa.PersistKeyInCsp = false; rsa.FromXmlString(public_key);
            if (!rsa.VerifyData(payload, CryptoConfig.MapNameToOID("SHA256"), signature)) throw new IOException("Update signature is invalid.");
        }
        var update = json.Deserialize<DesktopUpdate>(Encoding.UTF8.GetString(payload));
        Version version;
        if (!Version.TryParse(update.version, out version) || update.url != release_root + "releases/" + update.version + "/otc_setup.exe" ||
            update.length < 1 || update.length > 20 * 1024 * 1024 || !System.Text.RegularExpressions.Regex.IsMatch(update.sha256 ?? "", "^[a-f0-9]{64}$"))
            throw new IOException("Update information is invalid.");
        return update;
    }

    internal static async Task<DesktopUpdate> check()
    {
        string key;
        using (var reader = new StreamReader(typeof(DesktopUpdates).Assembly.GetManifestResourceStream("update_public_key"))) key = reader.ReadToEnd();
        using (var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 32768 }) {
            client.DefaultRequestHeaders.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };
            return verify(await client.GetByteArrayAsync(release_root + "latest.json"), key);
        }
    }

    /** Download to a generated temporary file, verify the signed size/hash, then expose the installer path. */
    internal static async Task<string> download(DesktopUpdate update, string directory)
    {
        Directory.CreateDirectory(directory);
        string path = Path.Combine(directory, "otc_update_" + Guid.NewGuid().ToString("N") + ".exe");
        try {
            using (var handler = new HttpClientHandler { AllowAutoRedirect = false })
            using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromMinutes(3) })
            using (var response = await client.GetAsync(update.url, HttpCompletionOption.ResponseHeadersRead)) {
                response.EnsureSuccessStatusCode();
                using (var input = await response.Content.ReadAsStreamAsync())
                using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    byte[] buffer = new byte[65536]; long total = 0; int count;
                    while ((count = await input.ReadAsync(buffer, 0, buffer.Length)) > 0) {
                        total += count;
                        if (total > update.length) throw new IOException("Update download exceeds its signed size.");
                        await output.WriteAsync(buffer, 0, count);
                    }
                    if (total != update.length) throw new IOException("Update download is incomplete.");
                }
            }
            using (var hash = SHA256.Create()) using (var file = File.OpenRead(path)) {
                if (BitConverter.ToString(hash.ComputeHash(file)).Replace("-", "").ToLowerInvariant() != update.sha256) throw new IOException("Update checksum is invalid.");
            }
            return path;
        } catch { if (File.Exists(path)) File.Delete(path); throw; }
    }
}

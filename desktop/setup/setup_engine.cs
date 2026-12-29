// File role: Implements installer extraction, validation and application installation.

using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

internal sealed class SetupComponent
{
    public string name { get; set; }
    public string url { get; set; }
    public string sha256 { get; set; }
    public long length { get; set; }
    public string target { get; set; }
    public string kind { get; set; }
}
internal sealed class SetupManifest
{
    public string version { get; set; }
    public string payload_sha256 { get; set; }
    public string web_view_sha256 { get; set; }
    public SetupComponent[] components { get; set; }
}
internal sealed class SetupProgress
{
    public string message;
    public int percent;
    public SetupProgress(string message, int percent) { this.message = message; this.percent = percent; }
}

// Downloads are pinned by the manifest embedded at build time, never by remotely supplied executable instructions.
internal sealed class SetupEngine
{
    private readonly SetupManifest manifest;
    private readonly Func<Stream> payload;
    public SetupEngine(SetupManifest manifest, Func<Stream> payload) {
        AppContext.SetSwitch("Switch.System.IO.UseLegacyPathHandling", false);
        AppContext.SetSwitch("Switch.System.IO.BlockLongPaths", false);
        this.manifest = manifest; this.payload = payload;
    }

    internal static string hash_file(string path)
    {
        using (var stream = File.OpenRead(path)) using (var hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    // Reject traversal, rooted paths and Windows alternate data streams before writing any ZIP entry.
    internal static string child_path(string root, string relative)
    {
        if (String.IsNullOrEmpty(relative) || relative.Contains(":")) throw new InvalidDataException("Invalid package path.");
        string full = Path.GetFullPath(Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar)));
        if (!full.StartsWith(Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Package path leaves its installation directory.");
        return full;
    }

    internal static string extended_path(string value) {
        string full = Path.GetFullPath(value);
        if (full.StartsWith(@"\\?\")) return full;
        return full.StartsWith(@"\\") ? @"\\?\UNC\" + full.Substring(2) : @"\\?\" + full;
    }

    internal static void extract_zip(string archive_path, string destination, CancellationToken cancellation)
    {
        Directory.CreateDirectory(destination);
        using (var archive = ZipFile.OpenRead(archive_path)) {
            long total = 0;
            if (archive.Entries.Count > 10000) throw new InvalidDataException("Package has too many files.");
            foreach (var entry in archive.Entries) {
                cancellation.ThrowIfCancellationRequested();
                string target = child_path(destination, entry.FullName);
                if ((entry.ExternalAttributes >> 16 & 0xF000) == 0xA000) throw new InvalidDataException("Package links are not allowed.");
                total += entry.Length;
                if (total > 2L * 1024 * 1024 * 1024) throw new InvalidDataException("Package exceeds its extraction limit.");
                if (entry.FullName.EndsWith("/") || entry.FullName.EndsWith("\\")) { Directory.CreateDirectory(extended_path(target)); continue; }
                Directory.CreateDirectory(extended_path(Path.GetDirectoryName(target)));
                using (var input = entry.Open()) using (var output = new FileStream(extended_path(target), FileMode.CreateNew, FileAccess.Write)) input.CopyTo(output);
            }
        }
    }

    private async Task download(SetupComponent component, string destination, IProgress<SetupProgress> progress, CancellationToken cancellation)
    {
        Uri uri = new Uri(component.url);
        using (var handler = new HttpClientHandler { AllowAutoRedirect = false })
        using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromMinutes(30) }) {
            for (int redirects = 0; redirects <= 5; redirects++) {
                if (uri.Scheme != "https") throw new InvalidDataException("Setup requires HTTPS downloads.");
                using (var response = await client.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, cancellation).ConfigureAwait(false)) {
                    int status = (int)response.StatusCode;
                    if (status >= 300 && status < 400 && response.Headers.Location != null) { uri = new Uri(uri, response.Headers.Location); continue; }
                    response.EnsureSuccessStatusCode();
                    if (response.Content.Headers.ContentLength.HasValue && response.Content.Headers.ContentLength.Value != component.length)
                        throw new InvalidDataException("Download size does not match this setup version.");
                    using (var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                    using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true)) {
                        byte[] buffer = new byte[81920]; long received = 0; int count;
                        while ((count = await input.ReadAsync(buffer, 0, buffer.Length, cancellation).ConfigureAwait(false)) != 0) {
                            received += count;
                            if (received > component.length) throw new InvalidDataException("Download exceeds the expected size.");
                            await output.WriteAsync(buffer, 0, count, cancellation).ConfigureAwait(false);
                            progress.Report(new SetupProgress("Downloading " + component.name + " (" + (received / 1048576) + " / " + (component.length / 1048576) + " MB)", (int)(received * 100 / component.length)));
                        }
                        if (received != component.length) throw new InvalidDataException("Download ended before completion.");
                    }
                    return;
                }
            }
        }
        throw new InvalidDataException("Too many download redirects.");
    }

    /** Stage and verify all components before activating a version. Cancellation leaves the previous version intact. */
    internal async Task<string> install(string root, string cache, IProgress<SetupProgress> progress, CancellationToken cancellation)
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        if (manifest.payload_sha256 == null || !System.Text.RegularExpressions.Regex.IsMatch(manifest.payload_sha256, "^[a-f0-9]{64}$")) throw new InvalidDataException("Invalid setup manifest.");
        Directory.CreateDirectory(root); Directory.CreateDirectory(cache);
        string versions = child_path(root, "versions"); Directory.CreateDirectory(versions);
        string identity;
        using (var hash = SHA256.Create()) {
            string inputs = manifest.payload_sha256 + "|" + manifest.web_view_sha256;
            foreach (var component in manifest.components) inputs += "|" + component.sha256 + "|" + component.target;
            identity = BitConverter.ToString(hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(inputs))).Replace("-", "").ToLowerInvariant();
        }
        string target = child_path(versions, identity.Substring(0, 16));
        if (File.Exists(Path.Combine(target, "install_complete")) && File.ReadAllText(Path.Combine(target, "install_complete")) == identity &&
            File.Exists(Path.Combine(target, "otc_automation.exe")) && File.Exists(Path.Combine(target, "runtime", "node.exe"))) return target;
        if (Directory.Exists(target)) throw new IOException("An incomplete installation exists. Close the application and remove only that incomplete version before retrying.");
        string staging = child_path(versions, ".install_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try {
            string payload_path = Path.Combine(staging, "application.zip");
            using (var input = payload()) using (var output = File.Create(payload_path)) input.CopyTo(output);
            if (hash_file(payload_path) != manifest.payload_sha256) throw new InvalidDataException("Application checksum mismatch.");
            progress.Report(new SetupProgress("Installing application files...", 0));
            extract_zip(payload_path, staging, cancellation); File.Delete(payload_path);
            foreach (var component in manifest.components) {
                cancellation.ThrowIfCancellationRequested();
                if (!System.Text.RegularExpressions.Regex.IsMatch(component.sha256, "^[a-f0-9]{64}$") || component.length <= 0) throw new InvalidDataException("Invalid component manifest.");
                string cached = child_path(cache, component.sha256);
                if (File.Exists(cached) && hash_file(cached) != component.sha256) File.Delete(cached);
                if (!File.Exists(cached)) {
                    string partial = cached + "." + Guid.NewGuid().ToString("N") + ".part";
                    try {
                        await download(component, partial, progress, cancellation).ConfigureAwait(false);
                        if (hash_file(partial) != component.sha256) throw new InvalidDataException(component.name + " checksum mismatch. Nothing was installed.");
                        File.Move(partial, cached);
                    } finally { if (File.Exists(partial)) File.Delete(partial); }
                }
                progress.Report(new SetupProgress("Installing " + component.name + "...", 100));
                string component_target = child_path(staging, component.target);
                if (component.kind == "file") { Directory.CreateDirectory(Path.GetDirectoryName(component_target)); File.Copy(cached, component_target); }
                else if (component.kind == "zip") { extract_zip(cached, component_target, cancellation); File.WriteAllText(Path.Combine(component_target, "INSTALLATION_COMPLETE"), ""); }
                else throw new InvalidDataException("Unsupported setup component.");
            }
            cancellation.ThrowIfCancellationRequested();
            File.WriteAllText(Path.Combine(staging, "install_complete"), identity);
            Directory.Move(staging, target);
            return target;
        } finally {
            // Only the unique directory created by this attempt is eligible for recursive cleanup.
            if (Directory.Exists(staging) && Path.GetFileName(staging).StartsWith(".install_") && Path.GetDirectoryName(staging) == versions) Directory.Delete(extended_path(staging), true);
        }
    }
}

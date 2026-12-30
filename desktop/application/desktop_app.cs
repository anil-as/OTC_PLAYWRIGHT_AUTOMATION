// File role: Implements the Windows desktop UI and local runtime lifecycle.

using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("OTC Automation")]
[assembly: System.Reflection.AssemblyVersion("0.4.27.0")]

internal static class DesktopApp
{
    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string smoke_path = args.Length == 4 && args[0] == "--smoke_test" && args[2] == "--server_url" ? Path.GetFullPath(args[1]) : null;
        Application.Run(new DesktopWindow(smoke_path, smoke_path == null ? null : args[3]));
    }
}

internal sealed class DesktopWindow : Form
{
    private readonly WebView2 web_view = new WebView2();
    private readonly Panel connection_panel = new Panel();
    private readonly Label message = new Label();
    private readonly Button retry_button = new Button();
    private readonly TextBox server_field = new TextBox();
    private readonly string smoke_path;
    private readonly string profile_directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "otc_automation", "desktop_demo");
    private Uri server_uri;
    private Process local_runtime;
    private bool closing_approved;
    private bool close_pending;
    private readonly string runtime_token = Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N");
    private Task<string> runtime_ready;
    private bool connecting;
    private bool smoke_finished;
    private DesktopUpdate available_update;
    private string update_installer;
    private bool update_busy;
    private bool close_after_update;

    public DesktopWindow(string smoke_path, string smoke_server)
    {
        this.smoke_path = smoke_path;
        if (smoke_path != null) profile_directory = Path.Combine(Path.GetDirectoryName(smoke_path), "desktop_profile");
        Text = "OTC Automation";
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1120, 860);
        MinimumSize = new Size(780, 650);
        Font = new Font("Segoe UI", 10);
        BackColor = Color.FromArgb(245, 247, 248);
        web_view.Dock = DockStyle.Fill;
        web_view.Visible = false;
        Controls.Add(web_view);
        connection_panel.Dock = DockStyle.Fill;
        connection_panel.Padding = new Padding(48);
        var layout = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false };
        layout.Controls.Add(new Label { Text = "OTC Automation", Font = new Font("Segoe UI", 24, FontStyle.Bold), AutoSize = true, Margin = new Padding(0, 0, 0, 22) });
        message.Text = "Starting OTC Automation...";
        message.Size = new Size(650, 90);
        layout.Controls.Add(message);
        if (smoke_server != null) layout.Controls.Add(new Label { Text = "Service address", AutoSize = true });
        server_field.Width = 600;
        server_field.Text = smoke_server ?? "Starting local runtime...";
        server_field.Visible = smoke_server != null;
        layout.Controls.Add(server_field);
        retry_button.Text = "Connect";
        retry_button.AutoSize = true;
        retry_button.Margin = new Padding(0, 18, 0, 0);
        retry_button.Click += async (sender, args) => await connect();
        layout.Controls.Add(retry_button);
        layout.Controls.Add(new Label { Text = "Connect your VPN before signing in. Automation runs on this computer.", AutoSize = true, Margin = new Padding(0, 28, 0, 0) });
        connection_panel.Controls.Add(layout);
        Controls.Add(connection_panel);
        connection_panel.Visible = false;
        Shown += async (sender, args) => await connect();
        FormClosing += check_close;
        FormClosed += (sender, args) => {
            web_view.Dispose(); stop_runtime();
            if (update_installer != null) Process.Start(new ProcessStartInfo(update_installer, "--update") { UseShellExecute = true });
        };
        if (smoke_path != null) { Opacity = 0; ShowInTaskbar = false; }
    }

    // Each window owns its child and private stdin pipe; never attach to an unrelated listener.
    private async Task<string> start_runtime()
    {
        if (local_runtime != null && !local_runtime.HasExited) return await runtime_ready;
        if (local_runtime != null) { local_runtime.Dispose(); local_runtime = null; }
        var ready = new TaskCompletionSource<string>();
        runtime_ready = ready.Task;
        string root = AppDomain.CurrentDomain.BaseDirectory;
        var start = new ProcessStartInfo(Path.Combine(root, "runtime", "node.exe"), "dist/server/src/server.js") {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        start.EnvironmentVariables["OTC48_API_DATA_DIRECTORY"] = Path.Combine(profile_directory, "local_data");
        start.EnvironmentVariables["OTC48_API_PORT"] = "0";
        start.EnvironmentVariables["OTC48_SERVICE_MODE"] = "1";
        start.EnvironmentVariables["OTC48_API_TOKEN"] = runtime_token;
        start.EnvironmentVariables["OTC48_DESKTOP_MODE"] = "1";
        local_runtime = new Process { StartInfo = start, EnableRaisingEvents = true };
        local_runtime.OutputDataReceived += (sender, args) => {
            const string prefix = "Local simulation API: ";
            if (args.Data != null && args.Data.StartsWith(prefix)) ready.TrySetResult(args.Data.Substring(prefix.Length) + "/");
        };
        // Drain diagnostics without exposing workbook data or secrets in the desktop view.
        local_runtime.ErrorDataReceived += (sender, args) => { };
        local_runtime.Exited += (sender, args) => ready.TrySetException(new InvalidOperationException("Local runtime exited."));
        try { local_runtime.Start(); }
        catch { local_runtime.Dispose(); local_runtime = null; throw; }
        local_runtime.BeginOutputReadLine();
        local_runtime.BeginErrorReadLine();
        if (await Task.WhenAny(runtime_ready, Task.Delay(15000)) != runtime_ready) {
            stop_runtime();
            throw new TimeoutException("Local runtime startup timed out.");
        }
        return await runtime_ready;
    }

    // Reserve shutdown in the runtime before closing the view, so a late Run request cannot race closure.
    private async void check_close(object sender, FormClosingEventArgs args)
    {
        if (update_busy && !closing_approved) { args.Cancel = true; close_after_update = true; return; }
        if (closing_approved || local_runtime == null || local_runtime.HasExited) return;
        args.Cancel = true;
        if (close_pending) return;
        if (server_uri == null) { message.Text = "Wait for local startup before closing."; return; }
        close_pending = true;
        web_view.Enabled = false;
        string close_error = null;
        try {
            using (var client = new HttpClient { Timeout = TimeSpan.FromSeconds(5) }) {
                client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", runtime_token);
                using (var response = await client.PostAsync(new Uri(server_uri, "local/prepare_close"), new StringContent("{}", System.Text.Encoding.UTF8, "application/json"))) {
                    if (!response.IsSuccessStatusCode) close_error = "running";
                }
            }
            if (close_error == null) {
                closing_approved = true;
                Close();
            }
        } catch {
            close_error = "unavailable";
        } finally { close_pending = false; web_view.Enabled = true; }
        if (close_error == "running") await show_notification("Run still active", "A JDE operation is running. Keep VPN connected and wait for it to finish before closing.", "warning");
        else if (close_error == "unavailable") await show_notification("Close is not available yet", "The runtime could not confirm it is safe to close. Wait for the current operation and try again.", "error");
    }

    private async Task show_notification(string title, string message, string type)
    {
        if (web_view.CoreWebView2 == null || web_view.IsDisposed) return;
        var payload = new JavaScriptSerializer().Serialize(new { title = title, message = message, type = type });
        await web_view.CoreWebView2.ExecuteScriptAsync("if (window.otc_notifications) window.otc_notifications.show(" + payload + ");");
    }

    private void stop_runtime()
    {
        if (local_runtime == null) return;
        try {
            if (!local_runtime.HasExited) {
                local_runtime.StandardInput.WriteLine("shutdown");
                local_runtime.StandardInput.Flush();
                if (!local_runtime.WaitForExit(10000)) {
                    local_runtime.Kill();
                    local_runtime.WaitForExit();
                }
            }
        } finally { local_runtime.Dispose(); local_runtime = null; }
    }

    // Only this configured service may own the embedded browser. Remote services require TLS.
    private static Uri validate_server_url(string value)
    {
        Uri uri;
        if (!Uri.TryCreate(value, UriKind.Absolute, out uri) || !String.IsNullOrEmpty(uri.UserInfo) ||
            !String.IsNullOrEmpty(uri.Query) || !String.IsNullOrEmpty(uri.Fragment) || uri.AbsolutePath != "/" ||
            (uri.Scheme != "https" && !(uri.Scheme == "http" && (uri.Host == "127.0.0.1" || uri.Host == "localhost"))))
            throw new InvalidOperationException("Use an HTTPS service address, or http://127.0.0.1:4310/ for the local demo.");
        return uri;
    }

    private bool belongs_to_service(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && server_uri != null &&
            uri.GetLeftPart(UriPartial.Authority) == server_uri.GetLeftPart(UriPartial.Authority);
    }

    private async Task connect()
    {
        if (connecting) return;
        connecting = true;
        retry_button.Enabled = false;
        server_field.Enabled = false;
        message.Text = "Starting OTC Automation...";
        try
        {
            server_uri = validate_server_url((smoke_path == null || server_field.Text == "local") ? await start_runtime() : server_field.Text.Trim());
            using (var handler = new HttpClientHandler { AllowAutoRedirect = false })
            using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) })
            using (var response = await client.GetAsync(new Uri(server_uri, "health")))
            {
                response.EnsureSuccessStatusCode();
                var health = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(await response.Content.ReadAsStringAsync());
                if (!health.ContainsKey("mode") || ((string)health["mode"] != "simulation" && (string)health["mode"] != "local"))
                    throw new InvalidOperationException("The local runtime did not identify itself as OTC Automation.");
            }
            Directory.CreateDirectory(profile_directory);
            if (web_view.CoreWebView2 == null)
            {
                var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile_directory, "web_view"));
                await web_view.EnsureCoreWebView2Async(environment);
                web_view.CoreWebView2.Settings.AreDevToolsEnabled = false;
                web_view.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = false;
                web_view.CoreWebView2.Settings.IsPasswordAutosaveEnabled = false;
                web_view.CoreWebView2.Settings.IsGeneralAutofillEnabled = false;
                web_view.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                web_view.CoreWebView2.Settings.IsStatusBarEnabled = false;
                web_view.CoreWebView2.Settings.IsWebMessageEnabled = local_runtime != null;
                if (local_runtime != null) {
                    await web_view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.otc_desktop = true;");
                    web_view.CoreWebView2.WebMessageReceived += desktop_message;
                }
                web_view.CoreWebView2.NavigationStarting += (sender, args) => { if (!belongs_to_service(args.Uri)) args.Cancel = true; };
                web_view.CoreWebView2.FrameNavigationStarting += (sender, args) => args.Cancel = true;
                web_view.CoreWebView2.NewWindowRequested += (sender, args) => args.Handled = true;
                web_view.CoreWebView2.PermissionRequested += (sender, args) => args.State = CoreWebView2PermissionState.Deny;
                web_view.CoreWebView2.DownloadStarting += choose_download_location;
                web_view.CoreWebView2.NavigationCompleted += navigation_completed;
                web_view.CoreWebView2.ProcessFailed += (sender, args) => show_connection_error("The application view stopped. Select Connect to reload it.");
            }
            web_view.CoreWebView2.Navigate(server_uri.AbsoluteUri);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            show_connection_error("Microsoft Edge WebView2 Runtime is missing. Install the Microsoft Evergreen WebView2 Runtime, then reopen the application.");
        }
        catch (Exception)
        {
            show_connection_error("Cannot connect to the local runtime. Keep the EXE and its packaged files together, close other OTC windows, then select Connect to retry.");
        }
        finally { connecting = false; retry_button.Enabled = true; server_field.Enabled = true; }
    }

    private void show_connection_error(string text)
    {
        web_view.Visible = false;
        connection_panel.Visible = true;
        connection_panel.BringToFront();
        message.Text = text;
        finish_smoke(false, text);
    }

    // Only fixed actions from our owned origin are accepted; open never accepts a path from JavaScript.
    private async void desktop_message(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        if (local_runtime == null || !belongs_to_service(args.Source)) return;
        var serializer = new JavaScriptSerializer();
        string id = null;
        try {
            var message = serializer.Deserialize<System.Collections.Generic.Dictionary<string, string>>(args.WebMessageAsJson);
            id = message["id"];
            if (id.Length > 64) return;
            using (var client = new HttpClient { Timeout = TimeSpan.FromSeconds(30) }) {
                client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", runtime_token);
                object data = null;
                if (message["action"] == "check_update") {
                    if (update_busy) throw new InvalidOperationException("An update operation is already active.");
                    update_busy = true;
                    try {
                        available_update = await DesktopUpdates.check();
                        data = new { current = DesktopUpdates.current_version, version = available_update.version,
                            available = new Version(available_update.version) > new Version(DesktopUpdates.current_version), notes = available_update.notes };
                    } finally { finish_update(); }
                } else if (message["action"] == "install_update") {
                    if (update_busy || available_update == null || new Version(available_update.version) <= new Version(DesktopUpdates.current_version)) throw new InvalidOperationException("Check for a newer update first.");
                    update_busy = true;
                    try {
                        string installer = await DesktopUpdates.download(available_update, Path.Combine(profile_directory, "updates"));
                        using (var response = await client.PostAsync(new Uri(server_uri, "local/prepare_close"), new StringContent("{}", System.Text.Encoding.UTF8, "application/json"))) {
                            if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Wait for the active JDE operation to finish before updating.");
                        }
                        update_installer = installer;
                        closing_approved = true;
                        Close(); return;
                    } finally { finish_update(); }
                } else if (message["action"] == "close_application") {
                    using (var response = await client.PostAsync(new Uri(server_uri, "local/prepare_close"), new StringContent("{}", System.Text.Encoding.UTF8, "application/json"))) {
                        if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Wait for the active JDE operation to finish before closing.");
                    }
                    closing_approved = true;
                    Close(); return;
                } else if (message["action"] == "copy_text") {
                    string text = message["text"];
                    if (text.Length > 10 * 1024 * 1024) throw new InvalidOperationException("Output is too large to copy.");
                    if (text.Length > 0) Clipboard.SetText(text);
                } else if (message["action"] == "choose_excel") {
                    using (var dialog = new OpenFileDialog { Filter = "Excel workbook (*.xlsx)|*.xlsx", CheckFileExists = true, Multiselect = false }) {
                        if (dialog.ShowDialog(this) == DialogResult.OK) {
                            var content = new StringContent(serializer.Serialize(new { file_path = dialog.FileName }), System.Text.Encoding.UTF8, "application/json");
                            using (var response = await client.PostAsync(new Uri(server_uri, "local/workbook_source"), content)) {
                                if (!response.IsSuccessStatusCode) throw new InvalidOperationException("Cannot select this workbook. Check its format and close any active run.");
                                data = serializer.DeserializeObject(await response.Content.ReadAsStringAsync());
                            }
                        }
                    }
                } else if (message["action"] == "open_excel") {
                    using (var response = await client.GetAsync(new Uri(server_uri, "local/session"))) {
                        response.EnsureSuccessStatusCode();
                        var state = serializer.Deserialize<System.Collections.Generic.Dictionary<string, object>>(await response.Content.ReadAsStringAsync());
                        if ((bool)state["busy"]) throw new InvalidOperationException("Wait for the current run to finish.");
                    }
                    using (var response = await client.GetAsync(new Uri(server_uri, "local/workspace"))) {
                        response.EnsureSuccessStatusCode();
                        var workspace = serializer.Deserialize<System.Collections.Generic.Dictionary<string, object>>(await response.Content.ReadAsStringAsync());
                        var path = (string)workspace["file_path"];
                        if (!String.Equals(Path.GetExtension(path), ".xlsx", StringComparison.OrdinalIgnoreCase) || !File.Exists(path)) throw new InvalidOperationException("The selected Excel file no longer exists. Choose it again in Excel setup.");
                        Process.Start(new ProcessStartInfo { FileName = path, UseShellExecute = true });
                    }
                } else if (message["action"] == "open_diagnostics") {
                    string run_id = message.ContainsKey("run_id") ? message["run_id"] : "";
                    using (var response = await client.GetAsync(new Uri(server_uri, "local/runs/" + Uri.EscapeDataString(run_id) + "/diagnostics"))) {
                        response.EnsureSuccessStatusCode();
                        var details = serializer.Deserialize<System.Collections.Generic.Dictionary<string, object>>(await response.Content.ReadAsStringAsync());
                        var directory = details["directory"] as string;
                        if (String.IsNullOrWhiteSpace(directory) || !Directory.Exists(directory)) throw new InvalidOperationException("Diagnostic files are not available yet.");
                        Process.Start(new ProcessStartInfo { FileName = directory, UseShellExecute = true });
                        data = new { opened = true };
                    }
                } else return;
                web_view.CoreWebView2.PostWebMessageAsJson(serializer.Serialize(new { id = id, data = data }));
            }
        } catch (Exception) {
            if (!web_view.IsDisposed) web_view.CoreWebView2.PostWebMessageAsJson(serializer.Serialize(new { id = id, error = "The desktop action could not finish. For updates, check internet access and try again; invalid signatures or downloads are rejected. For Excel, check the file and Excel installation. Wait for any active JDE run." }));
        }
    }

    // Pick the native Save As filter from the actual download type so ZIP diagnostics stay ZIP files.
    private void choose_download_location(object sender, CoreWebView2DownloadStartingEventArgs args)
    {
        if (!belongs_to_service(web_view.Source.AbsoluteUri)) { args.Cancel = true; return; }
        bool is_diagnostics_zip = String.Equals(args.DownloadOperation.MimeType, "application/zip", StringComparison.OrdinalIgnoreCase) ||
            args.DownloadOperation.Uri.EndsWith("/diagnostics.zip", StringComparison.OrdinalIgnoreCase);
        using (var dialog = new SaveFileDialog {
            Filter = is_diagnostics_zip ? "Developer diagnostics (*.zip)|*.zip" : "Excel workbook (*.xlsx)|*.xlsx",
            FileName = is_diagnostics_zip ? "otc_run_diagnostics.zip" : "otc48_sample.xlsx",
            DefaultExt = is_diagnostics_zip ? "zip" : "xlsx", AddExtension = true, OverwritePrompt = true
        })
        {
            args.Handled = true;
            if (dialog.ShowDialog(this) != DialogResult.OK) args.Cancel = true;
            else args.ResultFilePath = dialog.FileName;
        }
    }

    // Replay only the deferred window-close request, including after a failed update check.
    // Close still goes through the runtime's active-operation guard.
    private void finish_update()
    {
        update_busy = false;
        if (!close_after_update) return;
        close_after_update = false;
        if (!IsDisposed && !Disposing) BeginInvoke(new Action(Close));
    }

    private async void navigation_completed(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        if (!args.IsSuccess) { show_connection_error("The service page could not load. Check the connection and select Connect."); return; }
        connection_panel.Visible = false;
        web_view.Visible = true;
        web_view.BringToFront();
        if (smoke_path != null)
        {
            try
            {
                string result = await web_view.CoreWebView2.ExecuteScriptAsync("Boolean(document.querySelector('#download_sample') && document.querySelector('input[type=file]') && document.querySelector('#filter_form'))");
                finish_smoke(result == "true", "Desktop WebView2 loaded the workbook download, native file input and filter form.");
            }
            catch { finish_smoke(false, "Desktop workbook inspection failed."); }
        }
    }

    private void finish_smoke(bool success, string detail)
    {
        if (smoke_path == null || smoke_finished) return;
        smoke_finished = true;
        Directory.CreateDirectory(Path.GetDirectoryName(smoke_path));
        File.WriteAllText(smoke_path, new JavaScriptSerializer().Serialize(new { success = success, detail = detail }));
        Environment.ExitCode = success ? 0 : 1;
        BeginInvoke(new Action(Close));
    }
}

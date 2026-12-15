using System;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("OTC Automation Demo")]
[assembly: System.Reflection.AssemblyVersion("0.1.0.0")]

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
    private bool connecting;
    private bool smoke_finished;

    public DesktopWindow(string smoke_path, string smoke_server)
    {
        this.smoke_path = smoke_path;
        if (smoke_path != null) profile_directory = Path.Combine(Path.GetDirectoryName(smoke_path), "desktop_profile");
        Text = "OTC Automation - Demo";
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
        message.Text = "Connecting to the demo service...";
        message.Size = new Size(650, 90);
        layout.Controls.Add(message);
        layout.Controls.Add(new Label { Text = "Service address", AutoSize = true });
        server_field.Width = 600;
        server_field.Text = smoke_server ?? load_server_url();
        layout.Controls.Add(server_field);
        retry_button.Text = "Connect";
        retry_button.AutoSize = true;
        retry_button.Margin = new Padding(0, 18, 0, 0);
        retry_button.Click += async (sender, args) => await connect();
        layout.Controls.Add(retry_button);
        layout.Controls.Add(new Label { Text = "Demo: Excel setup only. JDE sign-in and live execution are not enabled.", AutoSize = true, Margin = new Padding(0, 28, 0, 0) });
        connection_panel.Controls.Add(layout);
        Controls.Add(connection_panel);
        Shown += async (sender, args) => await connect();
        FormClosed += (sender, args) => web_view.Dispose();
        if (smoke_path != null) { Opacity = 0; ShowInTaskbar = false; }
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

    private string load_server_url()
    {
        string settings_path = Path.Combine(profile_directory, "desktop_settings.json");
        if (!File.Exists(settings_path)) settings_path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "desktop_settings.json");
        try
        {
            var settings = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, string>>(File.ReadAllText(settings_path));
            return validate_server_url(settings["server_url"]).AbsoluteUri;
        }
        catch { return "http://127.0.0.1:4310/"; }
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
        message.Text = "Connecting to the demo service...";
        try
        {
            server_uri = validate_server_url(server_field.Text.Trim());
            using (var handler = new HttpClientHandler { AllowAutoRedirect = false })
            using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) })
            using (var response = await client.GetAsync(new Uri(server_uri, "health")))
            {
                response.EnsureSuccessStatusCode();
                var health = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(await response.Content.ReadAsStringAsync());
                if (!health.ContainsKey("mode") || (string)health["mode"] != "simulation")
                    throw new InvalidOperationException("This demo requires the OTC simulation service.");
            }
            Directory.CreateDirectory(profile_directory);
            if (web_view.CoreWebView2 == null)
            {
                var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile_directory, "web_view"));
                await web_view.EnsureCoreWebView2Async(environment);
                web_view.CoreWebView2.Settings.AreDevToolsEnabled = false;
                web_view.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                web_view.CoreWebView2.Settings.IsStatusBarEnabled = false;
                web_view.CoreWebView2.Settings.IsWebMessageEnabled = false;
                web_view.CoreWebView2.NavigationStarting += (sender, args) => { if (!belongs_to_service(args.Uri)) args.Cancel = true; };
                web_view.CoreWebView2.FrameNavigationStarting += (sender, args) => args.Cancel = true;
                web_view.CoreWebView2.NewWindowRequested += (sender, args) => args.Handled = true;
                web_view.CoreWebView2.PermissionRequested += (sender, args) => args.State = CoreWebView2PermissionState.Deny;
                web_view.CoreWebView2.DownloadStarting += choose_download_location;
                web_view.CoreWebView2.NavigationCompleted += navigation_completed;
                web_view.CoreWebView2.ProcessFailed += (sender, args) => show_connection_error("The application view stopped. Select Connect to reload it.");
            }
            File.WriteAllText(Path.Combine(profile_directory, "desktop_settings.json"), new JavaScriptSerializer().Serialize(new { server_url = server_uri.AbsoluteUri }));
            web_view.CoreWebView2.Navigate(server_uri.AbsoluteUri);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            show_connection_error("Microsoft Edge WebView2 Runtime is missing. Install the Microsoft Evergreen WebView2 Runtime, then reopen the demo.");
        }
        catch (Exception)
        {
            show_connection_error("Cannot connect to the demo service. For this development demo, start npm run api_start in the project and select Connect. Check the service address if it runs elsewhere.");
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

    // The browser owns file uploads; fallback downloads use a native Save As dialog.
    private void choose_download_location(object sender, CoreWebView2DownloadStartingEventArgs args)
    {
        if (!belongs_to_service(web_view.Source.AbsoluteUri)) { args.Cancel = true; return; }
        using (var dialog = new SaveFileDialog { Filter = "Excel workbook (*.xlsx)|*.xlsx", FileName = "otc48_sample.xlsx", DefaultExt = "xlsx", AddExtension = true, OverwritePrompt = true })
        {
            args.Handled = true;
            if (dialog.ShowDialog(this) != DialogResult.OK) args.Cancel = true;
            else args.ResultFilePath = dialog.FileName;
        }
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

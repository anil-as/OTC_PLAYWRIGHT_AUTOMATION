// File role: Implements the Windows installer user interface and setup flow.

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class SetupApp
{
    internal static readonly string install_root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "otc_automation");
    internal static readonly string shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs", "OTC Automation.lnk");
    internal const string uninstall_key = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\otc_automation";

    [STAThread]
    private static void Main(string[] args)
    {
        AppContext.SetSwitch("Switch.System.IO.UseLegacyPathHandling", false);
        AppContext.SetSwitch("Switch.System.IO.BlockLongPaths", false);
        Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        if (!Environment.Is64BitOperatingSystem) { MessageBox.Show("OTC Automation requires 64-bit Windows."); return; }
        if (args.Length == 1 && args[0] == "--uninstall") {
            string helper = Path.Combine(Path.GetTempPath(), "otc_uninstall_" + Guid.NewGuid().ToString("N") + ".exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, helper);
            Process.Start(new ProcessStartInfo(helper, "--remove_installed") { UseShellExecute = false, CreateNoWindow = true }); return;
        }
        if (args.Length == 1 && args[0] == "--remove_installed") { uninstall(); return; }
        bool created;
        using (var mutex = new Mutex(true, "Local\\otc_automation_setup_" + System.Security.Principal.WindowsIdentity.GetCurrent().User.Value, out created)) {
            if (!created) { MessageBox.Show("OTC Automation setup is already running."); return; }
            Application.Run(new SetupWindow(args.Length == 2 && args[0] == "--smoke_test" ? Path.GetFullPath(args[1]) : null,
                args.Length == 1 && args[0] == "--update"));
        }
    }

    internal static bool app_running()
    {
        foreach (var process in Process.GetProcessesByName("otc_automation")) using (process) {
            try { if (process.MainModule.FileName.StartsWith(install_root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return true; }
            catch { return true; }
        }
        // An orphaned local runner may still own live work even after its desktop process stopped.
        string lock_path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "otc_automation", "desktop_demo", "local_data", "service.lock");
        int pid;
        if (File.Exists(lock_path) && Int32.TryParse(File.ReadAllText(lock_path), out pid)) {
            try { using (var process = Process.GetProcessById(pid)) if (!process.HasExited) return true; }
            catch (ArgumentException) { }
        }
        return false;
    }

    private static void uninstall()
    {
        if (app_running()) { MessageBox.Show("Close OTC Automation after its current operation finishes, then uninstall again."); return; }
        if (MessageBox.Show("Remove OTC Automation? Saved credentials and local run history will be retained in your Windows profile.", "Uninstall OTC Automation", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        try {
            // The target is fixed by this program, never supplied by an uninstall argument or registry value.
            string expected = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "otc_automation");
            if (Path.GetFullPath(install_root) != Path.GetFullPath(expected)) throw new IOException("Unexpected installation path.");
            if (Directory.Exists(install_root)) Directory.Delete(SetupEngine.extended_path(install_root), true);
            if (File.Exists(shortcut)) File.Delete(shortcut);
            Registry.CurrentUser.DeleteSubKeyTree(uninstall_key, false);
            MessageBox.Show("OTC Automation was removed. Your local data was retained.");
        } catch (Exception error) { MessageBox.Show("Uninstall could not finish: " + error.Message); }
    }
}

internal sealed class SetupWindow : Form
{
    private readonly Label status = new Label { AutoSize = false, Width = 540, Height = 110 };
    private readonly ProgressBar progress_bar = new ProgressBar { Width = 530, Height = 22 };
    private readonly Button primary = new Button { Text = "Install", AutoSize = true };
    private readonly Button cancel = new Button { Text = "Cancel", AutoSize = true };
    private readonly CancellationTokenSource cancellation = new CancellationTokenSource();
    private bool working;
    private string installed;
    private readonly SetupManifest manifest;

    internal SetupWindow(string smoke_report = null, bool update_mode = false)
    {
        Text = "OTC Automation Setup"; ClientSize = new Size(620, 410); MinimumSize = Size; MaximizeBox = false;
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen; Font = new Font("Segoe UI", 10);
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("setup_manifest"))
        using (var reader = new StreamReader(stream)) manifest = new JavaScriptSerializer().Deserialize<SetupManifest>(reader.ReadToEnd());
        var layout = new FlowLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(30), FlowDirection = FlowDirection.TopDown, WrapContents = false };
        layout.Controls.Add(new Label { Text = "Install OTC Automation", Font = new Font("Segoe UI", 20, FontStyle.Bold), AutoSize = true });
        status.Text = "Step 1: Download and install the required components.\nStep 2: Set up your JDE credentials.\n\nAn internet connection is required. Node and Chromium download during setup; allow about 1 GB of free space during setup.";
        layout.Controls.Add(status); layout.Controls.Add(progress_bar);
        var buttons = new FlowLayoutPanel { Width = 540, Height = 50, Margin = new Padding(0, 18, 0, 0) };
        buttons.Controls.Add(primary); buttons.Controls.Add(cancel); layout.Controls.Add(buttons); Controls.Add(layout);
        if (smoke_report != null) {
            Opacity = 0; ShowInTaskbar = false;
            Shown += (sender, args) => {
                File.WriteAllText(smoke_report, new JavaScriptSerializer().Serialize(new { success = true, components = manifest.components.Length }));
                BeginInvoke(new Action(Close));
            };
        }
        if (update_mode) {
            Text = "Updating OTC Automation";
            Shown += async (sender, args) => {
                // Let the old desktop exit naturally; never kill a process that may own JDE work.
                primary.Enabled = false;
                for (int attempt = 0; attempt < 30 && SetupApp.app_running(); attempt++) await Task.Delay(500);
                await install();
                if (installed != null) {
                    Process.Start(new ProcessStartInfo(Path.Combine(installed, "otc_automation.exe")) { WorkingDirectory = installed, UseShellExecute = true });
                    Close();
                } else primary.Enabled = true;
            };
        }
        primary.Click += async (sender, args) => {
            if (installed != null) {
                Process.Start(new ProcessStartInfo(Path.Combine(installed, "otc_automation.exe")) { WorkingDirectory = installed, UseShellExecute = true }); Close();
            } else await install();
        };
        cancel.Click += (sender, args) => { if (working) { cancellation.Cancel(); status.Text = "Cancelling setup..."; } else Close(); };
        FormClosing += (sender, args) => { if (working) { args.Cancel = true; cancellation.Cancel(); status.Text = "Cancelling setup..."; } };
    }

    private static bool web_view_installed()
    {
        const string path = "Software\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        foreach (var hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
        foreach (var view in new[] { RegistryView.Registry32, RegistryView.Registry64 }) {
            using (var root = RegistryKey.OpenBaseKey(hive, view)) using (var key = root.OpenSubKey(path)) {
                Version version;
                if (key != null && Version.TryParse(Convert.ToString(key.GetValue("pv")), out version) && version > new Version(0, 0, 0, 0)) return true;
            }
        }
        return false;
    }

    private async Task install()
    {
        if (SetupApp.app_running()) { status.Text = "Close OTC Automation after its current operation finishes, then run setup."; return; }
        working = true; primary.Enabled = false;
        try {
            var progress = new Progress<SetupProgress>(value => { status.Text = value.message; progress_bar.Value = Math.Max(0, Math.Min(100, value.percent)); });
            var engine = new SetupEngine(manifest, () => Assembly.GetExecutingAssembly().GetManifestResourceStream("application_payload"));
            installed = await Task.Run(() => engine.install(SetupApp.install_root, Path.Combine(SetupApp.install_root, "download_cache"), progress, cancellation.Token));
            if (!web_view_installed()) {
                cancellation.Token.ThrowIfCancellationRequested(); status.Text = "Installing Microsoft WebView2 Runtime...";
                string bootstrapper = Path.Combine(installed, "web_view_setup.exe");
                if (SetupEngine.hash_file(bootstrapper) != manifest.web_view_sha256) throw new IOException("WebView2 bootstrapper checksum mismatch.");
                using (var process = Process.Start(new ProcessStartInfo(bootstrapper, "/silent /install") { UseShellExecute = false, CreateNoWindow = true })) {
                    bool finished = await Task.Run(() => process.WaitForExit(600000));
                    if (!finished || !web_view_installed()) throw new IOException("WebView2 installation did not complete. Finish Microsoft setup, then run OTC setup again.");
                }
            }
            cancellation.Token.ThrowIfCancellationRequested();
            string setup_copy = Path.Combine(SetupApp.install_root, "otc_setup.exe");
            if (!String.Equals(Assembly.GetExecutingAssembly().Location, setup_copy, StringComparison.OrdinalIgnoreCase)) File.Copy(Assembly.GetExecutingAssembly().Location, setup_copy, true);
            Type shell_type = Type.GetTypeFromProgID("WScript.Shell"); dynamic shell = Activator.CreateInstance(shell_type);
            dynamic shortcut = shell.CreateShortcut(SetupApp.shortcut);
            shortcut.TargetPath = Path.Combine(installed, "otc_automation.exe"); shortcut.WorkingDirectory = installed; shortcut.Save();
            using (var key = Registry.CurrentUser.CreateSubKey(SetupApp.uninstall_key)) {
                key.SetValue("DisplayName", "OTC Automation"); key.SetValue("DisplayVersion", manifest.version);
                key.SetValue("InstallLocation", SetupApp.install_root); key.SetValue("UninstallString", "\"" + setup_copy + "\" --uninstall");
                key.SetValue("NoModify", 1); key.SetValue("NoRepair", 1);
            }
            status.Text = "Components installed.\n\nNext: connect your VPN and verify your JDE credentials. You can save them encrypted and change them later from the application.";
            primary.Text = "Set up JDE credentials"; cancel.Text = "Close"; progress_bar.Value = 100;
        } catch (OperationCanceledException) {
            installed = null; status.Text = "Setup cancelled. Existing application data was not changed. Reopen setup when ready.";
            cancel.Text = "Close";
        } catch (Exception error) {
            installed = null; status.Text = "Setup could not finish: " + error.Message + "\n\nReopen setup to retry. Verified downloads are reused.";
            cancel.Text = "Close";
        } finally { working = false; primary.Enabled = installed != null; }
    }
}

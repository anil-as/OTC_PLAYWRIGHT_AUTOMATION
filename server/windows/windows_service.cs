// File role: Installs or hosts the standalone Windows service in windows_service.cs.

using System;
using System.Diagnostics;
using System.IO;
using System.ServiceProcess;
using System.Threading;

internal sealed class WindowsService : ServiceBase
{
    private Process worker;
    private volatile bool stopping;
    private readonly object log_lock = new object();
    private readonly string data_directory;
    private readonly string port;

    public WindowsService(string data_directory, string port)
    {
        ServiceName = "otc_automation_server";
        CanStop = true;
        CanShutdown = true;
        AutoLog = false;
        this.data_directory = data_directory;
        this.port = port;
    }

    private static void Main(string[] args)
    {
        bool console_mode = args.Length == 3 && args[0] == "--console";
        string data_directory = console_mode ? Path.GetFullPath(args[1]) : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "otc_automation", "server_runtime");
        string port = console_mode ? args[2] : "4310";
        using (var service = new WindowsService(data_directory, port))
        {
            if (!console_mode) { Run(service); return; }
            service.OnStart(new string[0]);
            Console.CancelKeyPress += (sender, event_args) => { event_args.Cancel = true; service.OnStop(); };
            Console.ReadLine();
            service.OnStop();
        }
    }

    protected override void OnStart(string[] args)
    {
        Directory.CreateDirectory(data_directory);
        string app_directory = AppDomain.CurrentDomain.BaseDirectory;
        var start_info = new ProcessStartInfo(Path.Combine(app_directory, "runtime", "node.exe"), "dist\\api\\server.js") {
            WorkingDirectory = app_directory, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        start_info.EnvironmentVariables["OTC48_API_DATA_DIRECTORY"] = data_directory;
        start_info.EnvironmentVariables["OTC48_API_PORT"] = port;
        start_info.EnvironmentVariables["OTC48_SERVICE_MODE"] = "1";
        // Service credentials belong to the protected data directory, never the interactive developer environment.
        start_info.EnvironmentVariables.Remove("OTC48_API_TOKEN");
        start_info.EnvironmentVariables.Remove("NODE_OPTIONS");
        start_info.EnvironmentVariables.Remove("NODE_PATH");
        worker = new Process { StartInfo = start_info, EnableRaisingEvents = true };
        worker.OutputDataReceived += (sender, event_args) => log(event_args.Data);
        worker.ErrorDataReceived += (sender, event_args) => log(event_args.Data);
        worker.Exited += (sender, event_args) => {
            if (!stopping) { log("Backend exited unexpectedly; service recovery will restart it."); Environment.Exit(1); }
        };
        if (!worker.Start()) throw new InvalidOperationException("Backend could not start.");
        worker.BeginOutputReadLine();
        worker.BeginErrorReadLine();
    }

    // Graceful shutdown persists interrupted simulations; uncertain work is never replayed.
    protected override void OnStop()
    {
        if (stopping) return;
        stopping = true;
        if (worker == null) return;
        try
        {
            if (!worker.HasExited)
            {
                worker.StandardInput.WriteLine("shutdown");
                worker.StandardInput.Flush();
                worker.StandardInput.Close();
                if (!worker.WaitForExit(20000)) { log("Graceful shutdown timed out; stopping backend. Running work requires review after restart."); worker.Kill(); worker.WaitForExit(5000); }
            }
        }
        finally { worker.Dispose(); worker = null; }
    }

    protected override void OnShutdown() { OnStop(); }

    private void log(string line)
    {
        if (line == null) return;
        lock (log_lock)
        {
            string log_path = Path.Combine(data_directory, "server.log");
            try
            {
                if (File.Exists(log_path) && new FileInfo(log_path).Length > 5 * 1024 * 1024)
                {
                    string previous = Path.Combine(data_directory, "server_previous.log");
                    if (File.Exists(previous)) File.Delete(previous);
                    File.Move(log_path, previous);
                }
                File.AppendAllText(log_path, DateTime.UtcNow.ToString("o") + " " + line + Environment.NewLine);
            }
            catch (IOException) { }
        }
    }
}

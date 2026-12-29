// File role: Checks packaged or release behavior in setup_engine_test.cs.

using System;
using System.IO;
using System.Threading;
using System.Web.Script.Serialization;

// Test harness uses explicit workspace paths and never registers shortcuts or modifies Windows installation state.
internal static class SetupEngineTest
{
    private static int Main(string[] args)
    {
        AppContext.SetSwitch("Switch.System.IO.UseLegacyPathHandling", false);
        AppContext.SetSwitch("Switch.System.IO.BlockLongPaths", false);
        var json = new JavaScriptSerializer();
        try {
            var manifest = json.Deserialize<SetupManifest>(File.ReadAllText(args[0]));
            var cancellation = new CancellationTokenSource();
            if (args.Length > 5 && args[5] == "cancel") cancellation.Cancel();
            var engine = new SetupEngine(manifest, () => File.OpenRead(args[1]));
            string directory = engine.install(args[2], args[3], new Progress<SetupProgress>(), cancellation.Token).GetAwaiter().GetResult();
            File.WriteAllText(args[4], json.Serialize(new { success = true, directory = directory }));
            return 0;
        } catch (Exception error) {
            File.WriteAllText(args[4], json.Serialize(new { success = false, error = error.ToString() })); return 1;
        }
    }
}

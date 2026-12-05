using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace JoaQDA.Shell;

public sealed class ServerHost : IDisposable
{
    private static readonly Regex UrlRe = new(@"http://(?:127\.0\.0\.1|localhost):(?<port>\d+)/\S*", RegexOptions.Compiled);
    private Process? _proc;

    public int Port { get; private set; }

    public async Task<Uri> StartAsync(CancellationToken ct)
    {
        Port = FreePort();
        var tcs = new TaskCompletionSource<Uri>(TaskCreationOptions.RunContinuationsAsynchronously);

        _proc = new Process { StartInfo = BuildStartInfo(Port), EnableRaisingEvents = true };

        _proc.OutputDataReceived += (_, e) =>
        {
            if (e.Data is null) return;
            var m = UrlRe.Match(e.Data);
            if (m.Success && int.Parse(m.Groups["port"].Value) == Port)
            {
                var ub = new UriBuilder(m.Value) { Host = "127.0.0.1" };
                tcs.TrySetResult(ub.Uri);
            }
        };
        _proc.ErrorDataReceived += (_, e) => { if (e.Data is not null) Debug.WriteLine(e.Data); };
        _proc.Exited += (_, _) => tcs.TrySetException(new InvalidOperationException("El servidor de JoaQDA se cerró antes de terminar de iniciar."));

        if (!_proc.Start()) throw new InvalidOperationException("No se pudo iniciar el servidor de JoaQDA.");
        _proc.BeginOutputReadLine();
        _proc.BeginErrorReadLine();

        using var reg = ct.Register(() => tcs.TrySetCanceled(ct));
        var url = await tcs.Task.ConfigureAwait(false);
        await WaitUntilListeningAsync(Port, ct).ConfigureAwait(false);
        return url;
    }

    private static ProcessStartInfo BuildStartInfo(int port)
    {
        var exe = Environment.GetEnvironmentVariable("JOAQDA_SERVER_EXE")
                  ?? Path.Combine(AppContext.BaseDirectory, "server", "joaqda.exe");
        var psi = new ProcessStartInfo
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
            StandardOutputEncoding = System.Text.Encoding.UTF8,
            StandardErrorEncoding = System.Text.Encoding.UTF8,
        };
        if (File.Exists(exe))
        {
            psi.FileName = exe;
        }
        else if (Environment.GetEnvironmentVariable("JOAQDA_REPO") is { Length: > 0 } repo)
        {
            psi.FileName = "python";
            psi.WorkingDirectory = repo;
            psi.ArgumentList.Add("-u");
            psi.ArgumentList.Add("-m");
            psi.ArgumentList.Add("joaqda.main");
            psi.Environment["PYTHONPATH"] = Path.Combine(repo, "src");
        }
        else
        {
            throw new FileNotFoundException("No encuentro el servidor de JoaQDA (server\\joaqda.exe). Define JOAQDA_SERVER_EXE o JOAQDA_REPO.");
        }
        psi.Environment["PYTHONIOENCODING"] = "utf-8";
        psi.ArgumentList.Add("--no-browser");
        psi.ArgumentList.Add("--bind");
        psi.ArgumentList.Add("127.0.0.1");
        psi.ArgumentList.Add("--port");
        psi.ArgumentList.Add(port.ToString());
        return psi;
    }

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        try { return ((IPEndPoint)l.LocalEndpoint).Port; }
        finally { l.Stop(); }
    }

    private static async Task WaitUntilListeningAsync(int port, CancellationToken ct)
    {
        for (var i = 0; i < 100; i++)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                using var c = new TcpClient();
                await c.ConnectAsync(IPAddress.Loopback, port, ct).ConfigureAwait(false);
                return;
            }
            catch (SocketException) { await Task.Delay(100, ct).ConfigureAwait(false); }
        }
        throw new TimeoutException("El servidor de JoaQDA no empezó a escuchar a tiempo.");
    }

    public void Stop()
    {
        try { if (_proc is { HasExited: false }) _proc.Kill(entireProcessTree: true); }
        catch (InvalidOperationException) { }
        catch (System.ComponentModel.Win32Exception) { }
    }

    public void Dispose() { Stop(); _proc?.Dispose(); }
}

using System.Text.Json;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.Web.WebView2.Core;
using Windows.System;

namespace JoaQDA.Shell;

public sealed partial class MainWindow : Window
{
    private const string MinWebView2 = "123.0.2420.47";
    private readonly ServerHost _server = new();
    private readonly OverlappedPresenter? _presenter;
    private bool _active = true;

    public MainWindow()
    {
        InitializeComponent();
        Title = "JoaQDA";
        AppWindow.Resize(new Windows.Graphics.SizeInt32(1280, 800));

        _presenter = AppWindow.Presenter as OverlappedPresenter;

        _presenter?.SetBorderAndTitleBar(true, false);

        Activated += (_, e) =>
        {
            _active = e.WindowActivationState != WindowActivationState.Deactivated;
            PostState();
        };
        AppWindow.Changed += (_, e) => { if (e.DidPresenterChange || e.DidSizeChange) PostState(); };
        Closed += (_, _) => _server.Dispose();

        _ = StartAsync();
    }

    private async Task StartAsync()
    {
        try
        {
            string? version = null;
            try { version = CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (Exception) { }
            if (string.IsNullOrEmpty(version))
            {
                ShowError("JoaQDA necesita el runtime de Microsoft Edge WebView2 y no está instalado.",
                          "Descargar WebView2", "https://developer.microsoft.com/microsoft-edge/webview2/");
                return;
            }
            var oldRuntime = IsOlderThan(version, MinWebView2);

            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            var url = await _server.StartAsync(cts.Token);

            await Web.EnsureCoreWebView2Async();
            var core = Web.CoreWebView2;

            core.Settings.IsNonClientRegionSupportEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
#if !DEBUG
            core.Settings.AreDevToolsEnabled = false;
#endif
            core.WebMessageReceived += OnWebMessage;
            core.NavigationStarting += OnNavigationStarting;
            core.NewWindowRequested += OnNewWindowRequested;
            core.DocumentTitleChanged += (_, _) => Title = string.IsNullOrWhiteSpace(core.DocumentTitle) ? "JoaQDA" : core.DocumentTitle;
            core.NavigationCompleted += (_, _) => { Splash.Visibility = Visibility.Collapsed; PostState(); };

            if (oldRuntime)
                System.Diagnostics.Debug.WriteLine($"WebView2 {version} < {MinWebView2}: la barra de título no se podrá arrastrar.");

            core.Navigate(url.AbsoluteUri);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            ShowError("No se pudo iniciar JoaQDA: " + ex.Message, null, null);
        }
    }

    private static bool IsOlderThan(string installed, string minimum)
    {
        return Version.TryParse(installed.Split(' ')[0], out var a)
            && Version.TryParse(minimum.Split(' ')[0], out var b)
            && a < b;
    }

    private void ShowError(string text, string? linkText, string? link)
    {
        Ring.IsActive = false;
        Status.Text = text;
        if (linkText is not null && link is not null)
        {
            Help.Content = linkText;
            Help.NavigateUri = new Uri(link);
            Help.Visibility = Visibility.Visible;
        }
    }

    private void OnWebMessage(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsAppOrigin(e.Source)) return;
        JsonDocument doc;
        try { doc = JsonDocument.Parse(e.WebMessageAsJson); }
        catch (JsonException) { return; }
        using (doc)
        {
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("type", out var t)) return;
            switch (t.GetString())
            {
                case "jq:ready":
                    PostState();
                    break;
                case "jq:window" when root.TryGetProperty("action", out var a):
                    switch (a.GetString())
                    {
                        case "minimize": _presenter?.Minimize(); break;
                        case "maximize": _presenter?.Maximize(); break;
                        case "restore": _presenter?.Restore(); break;
                        case "close": Close(); break;
                    }
                    break;
            }
        }
    }

    private void PostState()
    {
        var core = Web.CoreWebView2;
        if (core is null) return;
        var json = JsonSerializer.Serialize(new
        {
            type = "jq:state",
            maximized = _presenter?.State == OverlappedPresenterState.Maximized,
            active = _active,
        });
        core.PostWebMessageAsJson(json);
    }

    private bool IsAppOrigin(string? uri) =>
        Uri.TryCreate(uri, UriKind.Absolute, out var u)
        && u.Scheme == Uri.UriSchemeHttp && u.Host == "127.0.0.1" && u.Port == _server.Port;

    private void OnNavigationStarting(CoreWebView2 sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (IsAppOrigin(e.Uri)) return;
        e.Cancel = true;
        OpenExternal(e.Uri);
    }

    private void OnNewWindowRequested(CoreWebView2 sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (IsAppOrigin(e.Uri)) sender.Navigate(e.Uri); else OpenExternal(e.Uri);
    }

    private static void OpenExternal(string uri)
    {
        if (Uri.TryCreate(uri, UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttps || u.Scheme == Uri.UriSchemeHttp))
            _ = Launcher.LaunchUriAsync(u);
    }
}

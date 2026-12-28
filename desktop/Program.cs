using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("TaoTao Tools")]
[assembly: System.Reflection.AssemblyProduct("TaoTao Tools")]
[assembly: System.Reflection.AssemblyVersion("4.15.4.0")]

sealed class Toolbox : Form {
    const string Host = "taotao.invalid";
    const string Home = "https://" + Host + "/index.html";
    readonly WebView2 browser = new WebView2();
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string storage = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TaoTaoTools");
    readonly bool check;
    readonly bool kafka;
    readonly EventWaitHandle focus;
    readonly SemaphoreSlim writer = new SemaphoreSlim(1,1);
    Process service;
    StreamWriter input;
    RegisteredWaitHandle listener;
    bool closing;
    int result = 1;

    [STAThread]
    static int Main(string[] args) {
        bool testing = Array.IndexOf(args, "--check") >= 0;
        bool kafka = Array.IndexOf(args, "--kafka") >= 0;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first, firstVersion;
        string id = @"Local\TaoTaoTools.Desktop" + (testing ? ".QA" : "");
        using (var mutex = new Mutex(true, id, out first))
        using (var version = new EventWaitHandle(false, EventResetMode.AutoReset, id + ".v4154", out firstVersion))
        using (var focus = new EventWaitHandle(false, EventResetMode.AutoReset, id + ".Focus")) {
            if (!first) {
                focus.Set();
                if (firstVersion && !testing) MessageBox.Show("请先退出正在运行的其他版本，再打开 4.15.4。", "TaoTao Tools");
                return testing ? 2 : 0;
            }
            using (var window = new Toolbox(testing, kafka, focus)) {
                Application.Run(window);
                return window.result;
            }
        }
    }
    Toolbox(bool testing, bool openKafka, EventWaitHandle focusEvent) {
        check = testing;
        kafka = openKafka;
        focus = focusEvent;
        Text = "TaoTao Tools";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1450, (int)(area.Width*.94)), Math.Min(960,(int)(area.Height*.94)));
        MinimumSize = new Size(430,510);
        BackColor = Color.FromArgb(245,245,242);
        browser.Dock = DockStyle.Fill;
        Controls.Add(browser);
        if (check) { Opacity=0; ShowInTaskbar=false; }
        Shown += Start;
        FormClosing += Shutdown;
    }
    void Fail(string reason) {
        if(closing) return;
        result=1;
        if(!check) MessageBox.Show(this,reason,"TaoTao Tools",MessageBoxButtons.OK,MessageBoxIcon.Warning);
        else Console.Error.WriteLine(reason);
        Close();
    }
    void BringBack() {
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Show(); Activate(); browser.Focus();
    }
    static bool Trusted(string url) {
        Uri u;
        return Uri.TryCreate(url,UriKind.Absolute,out u) && u.Scheme=="https" && u.IsDefaultPort &&
            u.Host==Host && u.AbsolutePath=="/index.html" && u.UserInfo=="" && u.Query=="";
    }
    async void Start(object sender, EventArgs e) {
        try {
            listener = ThreadPool.RegisterWaitForSingleObject(focus, delegate {
                if(!closing && IsHandleCreated) BeginInvoke(new Action(BringBack));
            }, null, Timeout.Infinite, false);
            string profile = check ? Path.Combine(Path.GetTempPath(), "TaoTaoQA-"+ Guid.NewGuid().ToString("N")) : Path.Combine(storage, "Profile");
            var env = await CoreWebView2Environment.CreateAsync(null,profile);
            if(closing) return;
            await browser.EnsureCoreWebView2Async(env);
            if(closing) return;
            var core = browser.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.IsWebMessageEnabled=true;
            core.SetVirtualHostNameToFolderMapping(Host,Path.Combine(root,"app","web"),CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting += (s,a) => { a.Cancel=!Trusted(a.Uri); };
            core.NewWindowRequested += (s,a) => { a.Handled = true; };
            core.DocumentTitleChanged += (s,a) => { if(!closing) Text=core.DocumentTitle; };
            core.WebMessageReceived += Send;
            core.ProcessFailed += (s,a) => { if(a.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited && !closing) core.Reload(); };
            StartBackend(check ? profile : storage);
            core.Navigate(Home+(!check && Array.IndexOf(Environment.GetCommandLineArgs(),"--mongo")>=0 ? "#mongo" : kafka?"#kafka":!check && Array.IndexOf(Environment.GetCommandLineArgs(),"--all")>=0 ? "#all":"#window"));
            if (check) await Verify(core);
            else {result=0;browser.Focus();}
        } catch (WebView2RuntimeNotFoundException) { Fail("缺少 Microsoft Edge WebView2 运行时，请安装后重试。"); }
        catch (Exception ex) { Fail("启动失败，请完整解压桌面版后重试。\n" + ex.GetType().Name + (check ? " "+ex.Message:"")); }
    }
    void StartBackend(string dataDirectory) {
        var info = new ProcessStartInfo(Path.Combine(root,"app","node.exe"), "desktop/backend.mjs --desktop") {
            WorkingDirectory=Path.Combine(root,"app"),UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=new UTF8Encoding(false)
        };
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        info.EnvironmentVariables.Remove("NODE_PATH");
        info.EnvironmentVariables["TAOTAO_DESKTOP_DATA"] = dataDirectory;
        service = Process.Start(info);
        input = new StreamWriter(service.StandardInput.BaseStream,new UTF8Encoding(false)) { AutoFlush=true };
        service.BeginErrorReadLine();
        Receive();
    }
    // Only wrap 256-bit application keys. Fixed DPAPI entropy isolates this operation from other apps.
    static readonly byte[] purpose = Encoding.UTF8.GetBytes("TaoTaoTools.ConnectionKey.v2");
    static object Vault(string body) {
        var json = new JavaScriptSerializer();
        var q = json.Deserialize<Dictionary<string,string>>(body);
        string op = q["operation"];
        if(op=="available") return new {available=true};
        byte[] key=null;
        try {
            if(op=="create") {
                key=new byte[32];
                using(var random=RandomNumberGenerator.Create()) random.GetBytes(key);
                return new {key=Convert.ToBase64String(key),wrapped=Convert.ToBase64String(
                    ProtectedData.Protect(key,purpose,DataProtectionScope.CurrentUser))};
            }
            if(op!="open" || q["wrapped"].Length>8192) throw new ArgumentException();
            key=ProtectedData.Unprotect(Convert.FromBase64String(q["wrapped"]),purpose,DataProtectionScope.CurrentUser);
            if(key.Length!=32) throw new CryptographicException();
            return new {key=Convert.ToBase64String(key)};
        } finally { if(key!=null)Array.Clear(key,0,key.Length); }
    }
    async void Send(object sender, CoreWebView2WebMessageReceivedEventArgs args) {
        if(closing || !Trusted(args.Source)) return;
        string text;
        try {text=args.TryGetWebMessageAsString();} catch{return;}
        if (text==null || text.Length>1000000 || text.Contains("\n") || text.Contains("\r")) return;
        if(text.Length<16000 && text.Contains("/api/locker")) {
            var json = new JavaScriptSerializer();
            try {
                var msg=json.Deserialize<Dictionary<string,object>>(text);
                string path=msg.ContainsKey("path") ? msg["path"] as string : null;
                if(path=="/api/locker"){
                    string id=(string)msg["id"],body=(string)msg["body"];
                    Guid parsed;
                    if(!Guid.TryParse(id,out parsed))return;
                    int status=200;
                    object reply;
                    try { reply=await Task.Run(()=>Vault(body)); }
                    catch { status=400;reply=new {error="系统密钥不可用"}; }
                    if(!closing && Trusted(browser.CoreWebView2.Source))
                        browser.CoreWebView2.PostWebMessageAsString(json.Serialize(new {id,status,body=json.Serialize(reply)}));
                    return;
                }
            } catch {return;}
        }
        await writer.WaitAsync();
        try { if(!closing) await input.WriteLineAsync(text); }
        catch(Exception) {if(!closing) Fail("桌面服务已断开，请重新启动工具箱。");}
        finally {writer.Release();}
    }
    async void Receive() {
        try {
            while(!closing) {
                var line=await service.StandardOutput.ReadLineAsync();
                if(line==null)break;
                if(!closing && Trusted(browser.CoreWebView2.Source)) browser.CoreWebView2.PostWebMessageAsString(line);
            }
        } catch(Exception) {}
        if(!closing) Fail("桌面服务已停止，请检查应用文件与本机配置后重新启动。");
    }
    async Task Until(CoreWebView2 core,string condition,string step) {
        for(int i=0;i<140;i++) {
            await Task.Delay(120);
            if(await core.ExecuteScriptAsync("Boolean("+condition+")")=="true")return;
        }
        throw new Exception(step);
    }
    async Task Verify(CoreWebView2 core) {
        await Until(core,"document.querySelector('.winNeon .winScene img')?.naturalWidth > 0 && document.querySelector('.radioRead') && !document.querySelector('.winTools')","neon home");
        await core.ExecuteScriptAsync("document.querySelector('.winLaunch').click()");
        await Until(core,"document.querySelector('.winTools button')","training entry");
        await core.ExecuteScriptAsync("Array.from(document.querySelectorAll('.winTools button')).find(b=>b.textContent.trim()==='云化开发手册').click()");
        const string guide = "document.querySelector('.trainingFrame')?.contentDocument";
        await Until(core,guide+"?.querySelectorAll('nav details a').length===1","training guide");
        await core.ExecuteScriptAsync(guide+".querySelector('.primary').click()");
        await Until(core,guide+"?.querySelector('article h1')","training reader");
        await core.ExecuteScriptAsync(guide+".querySelector('#exit').click()");
        await Until(core,"document.querySelector('.winLaunch')","training return");
        await core.ExecuteScriptAsync("document.querySelector('.winTop [aria-label=知识库]').click()");
        await Until(core,"document.querySelector('.winCount')?.textContent.includes('10,000')","knowledge deck");
        await core.ExecuteScriptAsync("document.querySelectorAll('.winTabs button')[2].click()");
        await Until(core,"document.querySelector('.winImport input')","desktop imports");
        await core.ExecuteScriptAsync("document.querySelectorAll('.winTabs button')[3].click()");
        await Until(core,"document.querySelectorAll('.radioSettings fieldset button').length===6 && document.querySelectorAll('.radioTransport button').length===2 && !document.querySelector('.radioCard select,.radioPlay,.radioLine')","display settings");
        await core.ExecuteScriptAsync("document.querySelector('.winTabs button:last-child').click()");
        bool checkWall=Array.IndexOf(Environment.GetCommandLineArgs(),"--check-wall")>=0;
        if(checkWall){
            await core.ExecuteScriptAsync("document.querySelector('.winTop [aria-label=壁纸库]').click()");
            await Until(core,"document.querySelector('.weTile[data-kind=video] .weChoose')","home local library");
            await core.ExecuteScriptAsync("document.querySelector('.weTile[data-kind=video] .weChoose').click()");
            await Until(core,"document.querySelector('.winScene video')?.readyState>=2","native home video");
            await core.ExecuteScriptAsync("window.selectedWall=document.querySelector('.winScene').dataset.theme");
        }
        await core.ExecuteScriptAsync("document.querySelector('.winLaunch').click()");
        await Until(core,"document.querySelectorAll('.winTools button').length===66","tool launcher");
        await core.ExecuteScriptAsync("document.querySelector('.winClassic').click()");
        await Until(core, "document.querySelectorAll('article a').length===66", "tool list");
        await Until(core,checkWall?"document.querySelector('.app').dataset.wall===window.selectedWall && document.querySelector('.wallArt video')?.readyState>=2":"document.querySelector('.app[data-wall=neon] .wallArt img')?.naturalWidth>0 && !document.querySelector('.jump-plugins')","shared wallpaper");
        await core.ExecuteScriptAsync(@"(async()=>{
          const call=(body)=>new Promise((ok,fail)=>{
            const id=crypto.randomUUID(), receive=e=>{const r=JSON.parse(e.data);if(r.id!==id)return;
              chrome.webview.removeEventListener('message',receive);ok(JSON.parse(r.body))};
            chrome.webview.addEventListener('message',receive);
            chrome.webview.postMessage(JSON.stringify({id,path:'/api/locker',body:JSON.stringify(body)}))
          });
          const a=await call({operation:'create'}), b=await call({operation:'open',wrapped:a.wrapped});
          const bad=await call({operation:'open',wrapped:a.wrapped.slice(4)});
          window.vaultOK=!!a.key && a.key===b.key && !bad.key;
        })()");
        await Until(core,"window.vaultOK","DPAPI round trip");
        if(Array.IndexOf(Environment.GetCommandLineArgs(),"--check-wall")>=0){
            await core.ExecuteScriptAsync("document.querySelector('.jump-wall').click()");
            await Until(core,"document.querySelector('.wallThumb.video')","wallpaper library");
            await core.ExecuteScriptAsync("document.querySelector('.wallThumb.video').click();document.querySelector('.wallFoot button').click()");
            await Until(core,"document.querySelector('.wallArt video')?.readyState>=2","video");
            await core.ExecuteScriptAsync("document.querySelector('.jump-wall').click()");
            await Until(core,"document.querySelector('.wallThumb.scene')","scenes");
            await core.ExecuteScriptAsync("document.querySelector('.wallThumb.scene').click();document.querySelector('.wallFoot button').click()");
            await Until(core,"document.querySelector('.wallArt iframe')?.style.opacity==='1'","scene");
            await core.ExecuteScriptAsync("window.selectedWall=document.querySelector('.app').dataset.wall;location.hash='window'");
            await Until(core,"document.querySelector('.winScene')?.dataset.theme===window.selectedWall && document.querySelector('.winScene iframe')?.style.opacity==='1'","scene on home");
            await core.ExecuteScriptAsync("location.hash='all'");
            await Until(core,"document.querySelector('.jump-wall')","back to classic");
            await core.ExecuteScriptAsync("document.querySelector('.jump-wall').click()");
            await Until(core,"document.querySelector('.wallThumb.neon')","default option");
            await core.ExecuteScriptAsync("document.querySelector('.wallThumb.neon').click();document.querySelector('.wallFoot button').click()");
        }
        await core.ExecuteScriptAsync("location.hash='json'");
        await Until(core,"document.querySelector('.monaco-editor') && document.querySelector('.example')","editor");
        await core.ExecuteScriptAsync("document.querySelector('.example').click()");
        await Until(core,"document.querySelector('.outputPanel .foot strong') && !document.querySelector('.problem')","worker");
        await core.ExecuteScriptAsync("location.hash='kafka'");
        await Until(core,"document.querySelector('.ksetup button[value=once]:enabled') && !document.querySelector('.topicList')","private service");
        await core.ExecuteScriptAsync("location.hash='tdengine'");
        await Until(core,"document.querySelector('.tdapp button.tdconnect:enabled')","TDengine form");
        await core.ExecuteScriptAsync("location.hash='mongo'");
        await Until(core,"document.querySelector('.mgForm button[value=test]:enabled')","MongoDB bridge");
        await core.ExecuteScriptAsync("location.hash='all'");
        await Until(core, "document.querySelectorAll('article a').length===66", "navigation");
        result=0;
        Close();
    }
    void Shutdown(object sender,FormClosingEventArgs e) {
        closing=true;
        if(listener!=null) listener.Unregister(null);
        if(service!=null) {
            try { if(input!=null) input.Close(); if(!service.WaitForExit(1500))service.Kill(); } catch {}
            service.Dispose();
        }
        browser.Dispose();
    }
}

using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace Bindforge
{
    internal static class Program
    {
        [STAThread] static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new RecorderForm(Path.Combine(Environment.GetFolderPath(
                Environment.SpecialFolder.LocalApplicationData),"Bindforge","Recorder")));
        }
    }

    internal sealed class RecorderForm : Form
    {
        readonly string folder;
        readonly Label status=new Label {AutoSize=true,MaximumSize=new Size(540,0)};
        readonly CheckBox consent=new CheckBox {AutoSize=true,Text="Контролируемая тренировка. Перед чатом включу паузу."};
        readonly Button pick=new Button {Text="Выбрать dota2.exe",AutoSize=true};
        readonly Button start=new Button {Text="Start"}, pause=new Button {Text="Pause"};
        readonly Button resume=new Button {Text="Resume"}, stop=new Button {Text="Stop"};
        readonly Timer timer=new Timer { Interval=100 };
        Capture capture;
        Store store;
        string target,notice;
        long lastSave;
        bool busy;
        internal RecorderForm(string directory)
        {
            folder=directory;
            Text="Bindforge Recorder · Dota 2";
            ClientSize=new Size(570,182);
            FormBorderStyle=FormBorderStyle.FixedDialog;
            MaximizeBox=false;
            var panel=new FlowLayoutPanel {Dock=DockStyle.Fill,Padding=new Padding(8),FlowDirection=FlowDirection.TopDown,WrapContents=false};
            var buttons=new FlowLayoutPanel {AutoSize=true,WrapContents=false};
            buttons.Controls.AddRange(new Control[]{start,pause,resume,stop});
            panel.Controls.AddRange(new Control[]{pick,consent,buttons,status,new Label {AutoSize=true,Text="Сессии: "+folder}});
            Controls.Add(panel);
            pick.Click+=delegate {
                using(var dialog=new OpenFileDialog { Filter="Dota 2|dota2.exe",CheckFileExists=true })
                    if(dialog.ShowDialog(this)==DialogResult.OK && String.Equals(Path.GetFileName(dialog.FileName),"dota2.exe",StringComparison.OrdinalIgnoreCase))
                    { target=Path.GetFullPath(dialog.FileName); pick.Text="dota2.exe выбран"; }
                UpdateState();
            };
            consent.CheckedChanged+=delegate { UpdateState(); };
            start.Click+=delegate { Begin(); };
            pause.Click+=delegate { capture.Pause("paused"); UpdateState(); };
            resume.Click+=delegate { capture.Arm(); UpdateState(); };
            stop.Click+=delegate { Finish(); };
            Shown+=delegate { if (Directory.Exists(folder)) OpenStore(); timer.Start(); UpdateState(); };
            timer.Tick+=delegate {
                if(capture==null || busy) return;
                capture.Tick();
                if(capture.Fault==null && capture.Ms-lastSave>=30000)
                {
                    try { store.Save(capture.Checkpoint(),false); lastSave=capture.Ms; }
                    catch(Exception) { capture.Fail("CHECKPOINT_WRITE"); }
                }
                UpdateState();
            };
            FormClosing+=delegate(object sender,FormClosingEventArgs e) {
                if (busy || (capture!=null && !Finish())) {e.Cancel=true; return;}
                timer.Stop();
                if(store!=null) store.Dispose();
            };
            UpdateState();
        }
        bool OpenStore()
        {
            if(store!=null) return true;
            try
            {
                store=new Store(folder);
                foreach(string id in store.Unfinished())
                {
                    var recovered=store.Recover(id);
                    if(recovered==null && File.Exists(Path.Combine(folder,id+".json"))) continue;
                    if(recovered==null)
                    {
                        if(MessageBox.Show(this,"Целый снимок отсутствует. Удалить повреждённый остаток "+id+"?",
                            Text,MessageBoxButtons.YesNo)==DialogResult.Yes) store.Discard(id);
                        continue;
                    }
                    var answer=MessageBox.Show(this,"Восстановить "+id+" до "+recovered.elapsedMs+" мс?\nДа — сохранить, Нет — удалить, Отмена — оставить до следующего запуска.",
                        Text,MessageBoxButtons.YesNoCancel);
                    if(answer==DialogResult.Yes) store.KeepRecovered(recovered);
                    if(answer==DialogResult.No) store.Discard(id);
                }
                return true;
            }
            catch(Exception)
            {
                if(store!=null) store.Dispose();
                store=null;
                notice="Каталог недоступен, занят или восстановление не удалось.";
                UpdateState();
                return false;
            }
        }
        void Begin()
        {
            if(!consent.Checked || target==null || !OpenStore()) return;
            capture=new Capture(Handle,target);
            try { store.Save(capture.Checkpoint(),false); capture.Arm(); lastSave=0; }
            catch(Exception) { capture.Fail("START_WRITE"); }
            UpdateState();
        }
        bool Finish()
        {
            busy=true;
            try
            {
                var result=capture.Finish();
                string warning=result.activeMs==0 ? "Подтверждённое время записи — 0 мс ("+result.quality.failureCode+").\n" : "";
                var answer=MessageBox.Show(this,warning+"Сохранить итоговый JSON? «Нет» удалит данные этой сессии.",
                    Text,MessageBoxButtons.YesNoCancel);
                if(answer==DialogResult.Cancel) return false;
                if(answer==DialogResult.Yes) store.Save(result,true);
                else store.Discard(capture.Id);
                notice=answer==DialogResult.Yes ? "Сохранено: "+capture.Id+".json" : "Сессия удалена";
                capture.Dispose();
                capture=null;
                return true;
            }
            catch(Exception) { capture.Fail("FINAL_WRITE"); return false; }
            finally { busy=false; UpdateState(); }
        }
        void UpdateState()
        {
            string state=capture==null ? "Stopped" : capture.State;
            pick.Enabled=consent.Enabled=capture==null;
            start.Enabled=capture==null && target!=null && consent.Checked;
            pause.Enabled=capture!=null && state!="Paused";
            resume.Enabled=capture!=null && state=="Paused" && capture.Fault==null;
            stop.Enabled=capture!=null;
            string detail=capture==null ? notice : capture.Fault;
            if(state=="Armed")
            {
                switch(capture.ArmStep)
                {
                    case "game": detail="Перейдите в выбранную Dota 2."; break;
                    case "releaseShift": detail="Отпустите левый Shift перед новым нажатием."; break;
                    case "pressShift": detail="Нажмите левый Shift примерно на секунду."; break;
                    case "releaseAll": detail="Отпустите все клавиши и кнопки мыши."; break;
                    default: detail="Подготовка. Не нажимайте кнопки ещё "+capture.NeutralRemainingMs+" мс."; break;
                }
                detail+=" Осталось "+((capture.ArmRemainingMs+999)/1000)+" с.";
            }
            if(state=="Paused" && capture.Fault==null)
                detail=PauseDescription(capture.PauseCode)+" Подтверждено "+capture.ConfirmedMs+" мс.";
            if(state=="Recording")
                detail=capture.ConfirmedMs==0 ? "Ожидаю подтверждения первого интервала." :
                    "Подтверждено "+capture.ConfirmedMs+" мс.";
            string message=state+"  "+detail;
            if(status.Text!=message) {status.Text=message; Text="Bindforge Recorder · "+state;}
        }
        static string PauseDescription(string code)
        {
            switch(code)
            {
                case null: return "Для продолжения нажмите Resume.";
                case "NO_GAME_FOREGROUND": return "Dota 2 не получила фокус (NO_GAME_FOREGROUND).";
                case "SHIFT_NOT_SEEN": return "Новое нажатие левого Shift не обнаружено (SHIFT_NOT_SEEN).";
                case "NEUTRAL_TIMEOUT": return "Клавиши и кнопки не оставались отпущенными 750 мс (NEUTRAL_TIMEOUT).";
                case "FOREGROUND_CHANGED": return "Игра потеряла подтверждённый фокус (FOREGROUND_CHANGED).";
                case "GAME_IDENTITY": return "Активное окно не совпало с выбранной Dota 2 (GAME_IDENTITY).";
                default: return "Контекст записи не подтверждён ("+code+").";
            }
        }
        protected override void WndProc(ref Message m)
        {
            if(capture!=null)
            {
                if(m.Msg==Native.Input) capture.Raw(m.LParam,Native.GetMessageTime());
                if(m.Msg==Native.DeviceChange) capture.DeviceChanged(m.WParam.ToInt64()==1);
                if((m.Msg==0x2B1 || m.Msg==0x218) && capture.State!="Paused")
                    capture.Pause("unknown","SESSION_CHANGED");
            }
            base.WndProc(ref m);
        }
    }
}

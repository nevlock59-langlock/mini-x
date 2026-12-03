﻿
using System;
using System.IO;
using Microsoft.Win32;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Diagnostics;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace MiniX
{
    static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main()
        {
            SetProcessDPIAware();

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LauncherForm());
        }
    }

    class SoftButton : Button
    {
        private bool hovered;
        private bool pressed;

        public int CornerRadius = 8;

        public SoftButton()
        {
            SetStyle(
                ControlStyles.UserPaint |
                ControlStyles.AllPaintingInWmPaint |
                ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.ResizeRedraw,
                true
            );

            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            Cursor = Cursors.Hand;

            ForeColor = Color.FromArgb(37, 99, 235);
            BackColor = Color.White;
        }

        protected override void OnMouseEnter(EventArgs e)
        {
            base.OnMouseEnter(e);
            hovered = true;
            Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            hovered = false;
            pressed = false;
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);

            if (e.Button == MouseButtons.Left)
                pressed = true;

            Invalidate();
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            pressed = false;
            Invalidate();
        }

        protected override void OnMouseCaptureChanged(EventArgs e)
        {
            base.OnMouseCaptureChanged(e);
            pressed = false;
            Invalidate();
        }

        protected override void OnGotFocus(EventArgs e)
        {
            base.OnGotFocus(e);
            Invalidate();
        }

        protected override void OnLostFocus(EventArgs e)
        {
            base.OnLostFocus(e);
            pressed = false;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;

            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent != null
                ? Parent.BackColor
                : Color.White);

            Color fill = Color.FromArgb(239, 246, 255);
            Color border = Color.FromArgb(219, 234, 254);

            if (hovered)
            {
                fill = Color.FromArgb(219, 234, 254);
                border = Color.FromArgb(191, 219, 254);
            }

            if (pressed)
            {
                fill = Color.FromArgb(191, 219, 254);
                border = Color.FromArgb(147, 197, 253);
            }

            if (Focused && ShowFocusCues)
                border = Color.FromArgb(59, 130, 246);

            if (!Enabled)
            {
                fill = Color.FromArgb(243, 244, 246);
                border = Color.FromArgb(229, 231, 235);
            }

            RectangleF rect = new RectangleF(
                0.5F,
                0.5F,
                Width - 1F,
                Height - 1F
            );

            using (GraphicsPath path =
                RoundedRectangle(rect, CornerRadius))
            using (SolidBrush brush = new SolidBrush(fill))
            using (Pen pen = new Pen(border, 1F))
            {
                g.FillPath(brush, path);
                g.DrawPath(pen, path);
            }

            TextRenderer.DrawText(
                g,
                Text,
                Font,
                ClientRectangle,
                Enabled ? ForeColor : Color.Gray,
                TextFormatFlags.HorizontalCenter |
                TextFormatFlags.VerticalCenter |
                TextFormatFlags.SingleLine |
                TextFormatFlags.NoPrefix
            );
        }

        private GraphicsPath RoundedRectangle(
            RectangleF rect, float radius)
        {
            GraphicsPath path = new GraphicsPath();

            radius = Math.Min(
                radius,
                Math.Min(rect.Width, rect.Height) / 2F
            );

            float d = radius * 2F;

            path.AddArc(
                rect.X, rect.Y, d, d, 180, 90);

            path.AddArc(
                rect.Right - d, rect.Y,
                d, d, 270, 90);

            path.AddArc(
                rect.Right - d, rect.Bottom - d,
                d, d, 0, 90);

            path.AddArc(
                rect.X, rect.Bottom - d,
                d, d, 90, 90);

            path.CloseFigure();

            return path;
        }
    }

    class LauncherForm : Form
    {
        private float dpiScale = 1F;

        private readonly Color BrandBlue =
            Color.FromArgb(59, 130, 246);

        private readonly Color BrandDark =
            Color.FromArgb(31, 41, 55);

        private const string ReleasesUrl =
            "https://github.com/nevlock59-langlock/mini-x/releases";

        private int S(int value)
        {
            return (int)Math.Round(value * dpiScale);
        }

        private void Place(
            Control control, int x, int y, int w, int h)
        {
            control.SetBounds(
                S(x), S(y), S(w), S(h)
            );
        }

        private bool CopyInstallPath()
        {
            try
            {
                Clipboard.SetText(Updater.InstallDir);
                return true;
            }
            catch (ExternalException)
            {
                return false;
            }
        }

        private string FindBrowser(string browser)
        {
            string exe = browser == "Edge" ? "msedge.exe" : "chrome.exe";
            foreach (RegistryHive hive in new[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
            foreach (RegistryView view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using (RegistryKey root = RegistryKey.OpenBaseKey(hive, view))
                    using (RegistryKey key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                    {
                        string value = key == null ? null : key.GetValue(null) as string;
                        if (!String.IsNullOrWhiteSpace(value))
                        {
                            value = Environment.ExpandEnvironmentVariables(value.Trim().Trim('"'));
                            if (File.Exists(value)) return value;
                        }
                    }
                }
                catch { }
            }
            string relative = browser == "Edge"
                ? @"Microsoft\Edge\Application\msedge.exe"
                : @"Google\Chrome\Application\chrome.exe";
            foreach (string root in new[] {
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetEnvironmentVariable("ProgramW6432") })
            {
                if (String.IsNullOrEmpty(root)) continue;
                string candidate = Path.Combine(root, relative);
                if (File.Exists(candidate)) return candidate;
            }
            return null;
        }

        private void OpenExtensions(string browser, string exe)
        {
            string url = browser == "Edge" ? "edge://extensions" : "chrome://extensions";
            try
            {
                Process.Start(exe, url);
            }
            catch
            {
                MessageBox.Show(this,
                    "Open " + browser + " and enter " + url + " in the address bar.",
                    "mini-x", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        }

        private void ShowBrowserSetup(string version, bool firstInstall)
        {
            bool copied = CopyInstallPath();
            using (Form dialog = new Form())
            {
                dialog.AutoScaleMode = AutoScaleMode.None;
                dialog.Text = "mini-x";
                dialog.ClientSize = new Size(S(400), S(285));
                dialog.StartPosition = FormStartPosition.CenterParent;
                dialog.FormBorderStyle = FormBorderStyle.FixedDialog;
                dialog.MaximizeBox = false;
                dialog.MinimizeBox = false;
                dialog.ShowInTaskbar = false;
                dialog.BackColor = Color.White;
                dialog.Font = Font;
                dialog.Icon = Icon;

                Label heading = new Label();
                heading.Text = firstInstall ? "Installation complete" : "Browser setup";
                heading.Font = new Font(Font.FontFamily, 15F, FontStyle.Bold);
                heading.ForeColor = BrandDark;
                Place(heading, 24, 18, 352, 34);

                Label info = new Label();
                info.Text = firstInstall ? "mini-x v" + version + " installed successfully." : "Set up mini-x v" + version + " in your browser.";
                Place(info, 24, 55, 352, 26);

                TextBox path = new TextBox();
                path.ReadOnly = true;
                path.Text = Updater.InstallDir;
                Place(path, 24, 88, 352, 26);

                Label hint = new Label();
                hint.ForeColor = Color.Gray;
                hint.Text = copied ? "Installation path copied to clipboard." : "Select the path above and press Ctrl+C.";
                Place(hint, 24, 119, 352, 25);

                Label steps = new Label();
                steps.Text = "Enable Developer mode, select Load unpacked,\nthen paste the installation path (Ctrl+V).";
                Place(steps, 24, 150, 352, 48);

                string edgeExe = FindBrowser("Edge");
                string chromeExe = FindBrowser("Chrome");
                bool both = edgeExe != null && chromeExe != null;

                dialog.Controls.AddRange(new Control[] { heading, info, path, hint, steps });

                if (edgeExe != null)
                {
                    SoftButton edge = new SoftButton();
                    edge.Text = "Open Edge";
                    edge.CornerRadius = S(8);
                    Place(edge, 24, 207, both ? 170 : 352, 40);
                    edge.Click += delegate { CopyInstallPath(); OpenExtensions("Edge", edgeExe); };
                    dialog.Controls.Add(edge);
                }
                if (chromeExe != null)
                {
                    SoftButton chrome = new SoftButton();
                    chrome.Text = "Open Chrome";
                    chrome.CornerRadius = S(8);
                    Place(chrome, both ? 206 : 24, 207, both ? 170 : 352, 40);
                    chrome.Click += delegate { CopyInstallPath(); OpenExtensions("Chrome", chromeExe); };
                    dialog.Controls.Add(chrome);
                }
                Action openFolder = delegate
                {
                    try { Process.Start("explorer.exe", "\"" + Updater.InstallDir + "\""); }
                    catch (Exception ex) { MessageBox.Show(dialog, ex.Message); }
                };
                if (edgeExe == null && chromeExe == null)
                {
                    steps.Text = "Edge or Chrome was not detected.\nOpen the folder to set up mini-x manually.";
                    SoftButton folderButton = new SoftButton();
                    folderButton.Text = "Open installation folder";
                    folderButton.CornerRadius = S(8);
                    Place(folderButton, 24, 207, 352, 40);
                    folderButton.Click += delegate { openFolder(); };
                    dialog.Controls.Add(folderButton);
                }
                else
                {
                    LinkLabel folder = new LinkLabel();
                    folder.Text = "Open installation folder";
                    folder.TextAlign = ContentAlignment.MiddleCenter;
                    folder.LinkColor = Color.FromArgb(133, 139, 149);
                    Place(folder, 24, 253, 352, 24);
                    folder.LinkClicked += delegate { openFolder(); };
                    dialog.Controls.Add(folder);
                }
                dialog.ShowDialog(this);
            }
        }

        public LauncherForm()
        {
            AutoScaleMode = AutoScaleMode.None;

            using (Graphics g =
                Graphics.FromHwnd(IntPtr.Zero))
            {
                dpiScale = g.DpiX / 96F;
            }

            SuspendLayout();

            Text = "mini-x launcher";
            ClientSize = new Size(S(360), S(290));

            StartPosition =
                FormStartPosition.CenterScreen;

            FormBorderStyle =
                FormBorderStyle.FixedSingle;

            MaximizeBox = false;
            BackColor = Color.White;

            Font = new Font(
                "Segoe UI Variable Text", 10F
            );

            Icon = Icon.ExtractAssociatedIcon(
                Application.ExecutablePath
            );

            // Logo
            PictureBox logo = new PictureBox();

            using (var stream = typeof(LauncherForm)
                .Assembly.GetManifestResourceStream(
                    "MiniX.Logo"))
            {
                using (var image = Image.FromStream(stream))
                {
                    logo.Image = new Bitmap(image);
                }
            }

            logo.SizeMode = PictureBoxSizeMode.Zoom;
            Place(logo, 148, 22, 64, 64);

            // Brand title
            Panel title = new Panel();

            title.Font = new Font(
                "Segoe UI Variable Display",
                24F,
                FontStyle.Bold
            );

            title.AccessibleName = "mini-x";
            Place(title, 0, 90, 360, 45);

            title.Paint += delegate(
                object sender, PaintEventArgs e)
            {
                TextFormatFlags flags =
                    TextFormatFlags.NoPadding |
                    TextFormatFlags.SingleLine |
                    TextFormatFlags.NoPrefix;

                Size left = TextRenderer.MeasureText(
                    e.Graphics,
                    "mini-",
                    title.Font,
                    Size.Empty,
                    flags
                );

                Size right = TextRenderer.MeasureText(
                    e.Graphics,
                    "x",
                    title.Font,
                    Size.Empty,
                    flags
                );

                int totalWidth =
                    left.Width + right.Width;

                int x =
                    (title.Width - totalWidth) / 2;

                int y =
                    (title.Height - left.Height) / 2;

                TextRenderer.DrawText(
                    e.Graphics,
                    "mini-",
                    title.Font,
                    new Point(x, y),
                    BrandDark,
                    flags
                );

                TextRenderer.DrawText(
                    e.Graphics,
                    "x",
                    title.Font,
                    new Point(x + left.Width, y),
                    BrandBlue,
                    flags
                );
            };

            // Subtitle
            Label subtitle = new Label();

            subtitle.Text = "Personal Edition";
            subtitle.ForeColor = Color.Gray;

            subtitle.TextAlign =
                ContentAlignment.MiddleCenter;

            Place(subtitle, 0, 137, 360, 25);

            string installedVersion = null;

            try
            {
                installedVersion = Updater.GetInstalledVersion();
            }
            catch
            {
                // Invalid local manifest.
            }

            // Release notes
            LinkLabel releases = new LinkLabel();

            releases.Text = installedVersion == null
                ? "Release notes"
                : "v" + installedVersion + " · Release notes";

            releases.LinkArea = new LinkArea(0, releases.Text.Length);

            releases.TextAlign =
                ContentAlignment.MiddleCenter;
            releases.LinkColor =
                Color.FromArgb(133, 139, 149);

            releases.ActiveLinkColor = BrandBlue;

            releases.VisitedLinkColor =
                Color.FromArgb(133, 139, 149);

            releases.LinkBehavior =
                LinkBehavior.HoverUnderline;

            Place(releases, 0, 242, 360, 24);

            releases.LinkClicked += delegate
            {
                Process.Start(ReleasesUrl);
            };


            // Soft blue update button
            SoftButton update = new SoftButton();

            update.Text = installedVersion == null ? "Install" : "Update";
            update.CornerRadius = S(8);

            update.Font = new Font(
                "Segoe UI Variable Text",
                10F,
                FontStyle.Bold
            );

            Place(update, 35, 183, 290, 44);

            LinkLabel setup = new LinkLabel();
            setup.Text = "Browser setup";
            setup.TextAlign = ContentAlignment.MiddleCenter;
            setup.LinkColor = Color.FromArgb(133, 139, 149);
            setup.ActiveLinkColor = BrandBlue;
            setup.VisitedLinkColor = setup.LinkColor;
            setup.LinkBehavior = LinkBehavior.HoverUnderline;
            setup.Visible = installedVersion != null;
            Place(setup, 35, 242, 110, 24);
            if (setup.Visible) Place(releases, 145, 242, 180, 24);
            setup.LinkClicked += delegate
            {
                ShowBrowserSetup(installedVersion, false);
            };

            bool updating = false;

            FormClosing += delegate(object sender, FormClosingEventArgs e)
            {
                if (updating) e.Cancel = true;
            };

            update.Click += async delegate
            {
                updating = true;
                update.Enabled = false;
                setup.Enabled = false;
                update.Text = "Checking for updates...";
                update.Invalidate();

                try
                {
                    IProgress<string> progress = new Progress<string>(message =>
                    {
                        if (updating)
                        {
                            update.Text = message;
                            update.Invalidate();
                        }
                    });

                    Updater.UpdateResult result = await Task.Run(() =>
                        Updater.Run(message => progress.Report(message)));

                    installedVersion = result.Version;
                    setup.Visible = true;
                    Place(releases, 145, 242, 180, 24);
                    releases.Text = "v" + result.Version + " · Release notes";
                    releases.LinkArea = new LinkArea(0, releases.Text.Length);

                    if (result.FirstInstall)
                    {
                        update.Text = "Installed successfully";
                        update.Refresh();
                        ShowBrowserSetup(result.Version, true);
                    }
                    else if (result.Updated)
                    {
                        update.Text = "Updated successfully";
                        update.Refresh();
                        MessageBox.Show(this,
                            "Updated to v" + result.Version + ".\n\nReload mini-x in your browser.",
                            "mini-x", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                    else
                    {
                        update.Text = "You're up to date";
                        update.Refresh();
                        await Task.Delay(1500);
                    }
                }
                catch (Exception ex)
                {
                    MessageBox.Show(this, ex.Message, "Update failed",
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                finally
                {
                    updating = false;
                    update.Text = installedVersion == null ? "Install" : "Update";
                    update.Enabled = true;
                    setup.Enabled = true;
                    update.Invalidate();
                }
            };

            Controls.AddRange(new Control[]
            {
                logo, title, subtitle, update, setup, releases
            });

            ResumeLayout(false);
        }
    }
}


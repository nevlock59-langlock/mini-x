﻿
using System;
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
            Label status = new Label();

            string installedVersion = null;

            try
            {
                installedVersion = Updater.GetInstalledVersion();
            }
            catch
            {
                // Invalid local manifest.
            }

            status.Text = installedVersion == null
                ? ""
                : "v" + installedVersion;

            status.Font = new Font(
                "Segoe UI Variable Text", 9F
            );

            status.ForeColor = Color.FromArgb(133, 139, 149);
            status.TextAlign = ContentAlignment.MiddleCenter;

            Place(status, 0, 160, 360, 20);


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

            bool updating = false;

            FormClosing += delegate(object sender, FormClosingEventArgs e)
            {
                if (updating) e.Cancel = true;
            };

            update.Click += async delegate
            {
                updating = true;
                update.Enabled = false;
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
                    status.Text = "v" + result.Version;

                    if (result.FirstInstall)
                    {
                        update.Text = "Installed successfully";
                        update.Refresh();
                        MessageBox.Show(this,
                            "mini-x v" + result.Version +
                            " installed successfully.\n\n" +
                            "Open your browser's extensions page, enable Developer mode and select Load unpacked.\n\n" +
                            "The installation folder will now open.",
                            "mini-x", MessageBoxButtons.OK, MessageBoxIcon.Information);
                        Process.Start("explorer.exe", "\"" + Updater.InstallDir + "\"");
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
                    update.Invalidate();
                }
            };

            // Release notes
            LinkLabel releases = new LinkLabel();

            releases.Text = "Release notes";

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

            Controls.AddRange(new Control[]
            {
                logo, title, subtitle, status, update, releases
            });

            ResumeLayout(false);
        }
    }
}


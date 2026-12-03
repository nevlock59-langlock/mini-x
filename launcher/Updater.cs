
using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Web.Script.Serialization;

namespace MiniX
{
    static class Updater
    {
        private const string ApiUrl =
            "https://api.github.com/repos/" +
            "nevlock59-langlock/mini-x/releases/latest";

        public static readonly string Root =
            Path.Combine(
                Environment.GetFolderPath(
                    Environment.SpecialFolder.LocalApplicationData),
                "MiniX"
            );

        public static readonly string InstallDir =
            Path.Combine(Root, "extension");

        private static readonly string BackupDir =
            Path.Combine(Root, "backup");

        private static readonly JavaScriptSerializer Json =
            new JavaScriptSerializer();

        public class UpdateResult
        {
            public string Version;
            public bool Updated;
            public bool FirstInstall;
        }

        private static WebClient CreateClient()
        {
            ServicePointManager.SecurityProtocol |=
                SecurityProtocolType.Tls12;

            WebClient client = new WebClient();

            client.Headers[HttpRequestHeader.UserAgent] =
                "mini-x-launcher";

            return client;
        }

        private static string ReadVersion(string directory)
        {
            string manifest =
                Path.Combine(directory, "manifest.json");

            if (!File.Exists(manifest))
                return null;

            var data = Json.Deserialize<
                Dictionary<string, object>>(
                    File.ReadAllText(manifest)
                );

            return Convert.ToString(data["version"]);
        }

        public static string GetInstalledVersion()
        {
            return ReadVersion(InstallDir);
        }

        private static string GetSha256(string file)
        {
            using (SHA256 sha = SHA256.Create())
            using (FileStream stream = File.OpenRead(file))
            {
                return BitConverter.ToString(
                    sha.ComputeHash(stream)
                ).Replace("-", "").ToLowerInvariant();
            }
        }

        private static void ExtractSafe(
            string zipFile, string destination)
        {
            Directory.CreateDirectory(destination);

            string root = Path.GetFullPath(destination)
                .TrimEnd(Path.DirectorySeparatorChar)
                + Path.DirectorySeparatorChar;

            using (ZipArchive archive =
                ZipFile.OpenRead(zipFile))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string target = Path.GetFullPath(
                        Path.Combine(root, entry.FullName)
                    );

                    if (!target.StartsWith(
                        root,
                        StringComparison.OrdinalIgnoreCase))
                    {
                        throw new InvalidDataException(
                            "Unsafe ZIP entry: " + entry.FullName
                        );
                    }

                    if (String.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(target);
                        continue;
                    }

                    Directory.CreateDirectory(
                        Path.GetDirectoryName(target)
                    );

                    entry.ExtractToFile(target, false);
                }
            }
        }

        public static UpdateResult Run(
            Action<string> report)
        {
            Directory.CreateDirectory(Root);

            // Prevent concurrent updates.
            using (FileStream updateLock = new FileStream(
                Path.Combine(Root, "update.lock"),
                FileMode.OpenOrCreate,
                FileAccess.ReadWrite,
                FileShare.None))
            {
                return RunInternal(report);
            }
        }

        private static UpdateResult RunInternal(
            Action<string> report)
        {
            string work = Path.Combine(
                Root,
                "staging-" + Guid.NewGuid().ToString("N")
            );

            string zip = Path.Combine(work, "package.zip");
            string stage = Path.Combine(work, "extension");

            try
            {
                // Recover an interrupted directory swap.
                if (!Directory.Exists(InstallDir) &&
                    Directory.Exists(BackupDir))
                {
                    Directory.Move(BackupDir, InstallDir);
                }

                report("Checking for updates...");

                string installed = GetInstalledVersion();

                Dictionary<string, object> release;

                using (WebClient client = CreateClient())
                {
                    release = Json.Deserialize<
                        Dictionary<string, object>>(
                            client.DownloadString(ApiUrl)
                        );
                }

                string tag =
                    Convert.ToString(release["tag_name"]);

                string latest = tag.TrimStart('v', 'V');

                Version latestVersion = new Version(latest);

                if (installed != null &&
                    new Version(installed) >= latestVersion)
                {
                    return new UpdateResult
                    {
                        Version = installed,
                        Updated = false,
                        FirstInstall = false
                    };
                }

                string expectedName =
                    "mini-x-v" + latest + ".zip";

                Dictionary<string, object> asset = null;

                foreach (object item in
(System.Collections.IEnumerable)release["assets"])
                {
                    var candidate =
                        (Dictionary<string, object>)item;

                    if (Convert.ToString(candidate["name"])
                        == expectedName)
                    {
                        asset = candidate;
                        break;
                    }
                }

                if (asset == null)
                {
                    throw new Exception(
                        "Release ZIP not found: " + expectedName
                    );
                }

                object digestValue;

                if (!asset.TryGetValue(
                    "digest", out digestValue))
                {
                    throw new Exception(
                        "Release checksum is missing."
                    );
                }

                string digest =
                    Convert.ToString(digestValue);

                if (!digest.StartsWith(
                    "sha256:",
                    StringComparison.OrdinalIgnoreCase) ||
                    digest.Length != 71)
                {
                    throw new Exception(
                        "Invalid release checksum."
                    );
                }

                string expectedHash = digest.Substring(7);

                string url = Convert.ToString(
                    asset["browser_download_url"]
                );

                Uri downloadUri = new Uri(url);

                if (downloadUri.Scheme != "https" ||
                    downloadUri.Host != "github.com" ||
                    !downloadUri.AbsolutePath.StartsWith(
                        "/nevlock59-langlock/mini-x/releases/download/",
                        StringComparison.Ordinal))
                {
                    throw new Exception(
                        "Unexpected download URL."
                    );
                }

                Directory.CreateDirectory(work);

                report("Downloading v" + latest + "...");

                using (WebClient client = CreateClient())
                {
                    client.DownloadFile(url, zip);
                }

                report("Verifying package...");

                if (!String.Equals(
                    GetSha256(zip),
                    expectedHash,
                    StringComparison.OrdinalIgnoreCase))
                {
                    throw new Exception(
                        "SHA256 verification failed."
                    );
                }

                report("Extracting package...");

                ExtractSafe(zip, stage);

                string stagedVersion = ReadVersion(stage);

                if (stagedVersion != latest)
                {
                    throw new Exception(
                        "Package version mismatch."
                    );
                }

                if (!File.Exists(
                    Path.Combine(stage, "background.js")))
                {
                    throw new Exception(
                        "Extension package is incomplete."
                    );
                }

                bool firstInstall =
                    !Directory.Exists(InstallDir);

                report("Installing v" + latest + "...");

                // Preserve the existing installation.
                if (Directory.Exists(BackupDir))
                    Directory.Delete(BackupDir, true);

                bool backedUp = false;

                try
                {
                    if (Directory.Exists(InstallDir))
                    {
                        Directory.Move(
                            InstallDir, BackupDir
                        );

                        backedUp = true;
                    }

                    Directory.Move(stage, InstallDir);
                }
                catch
                {
                    if (backedUp &&
                        !Directory.Exists(InstallDir))
                    {
                        Directory.Move(
                            BackupDir, InstallDir
                        );
                    }

                    throw;
                }

                return new UpdateResult
                {
                    Version = latest,
                    Updated = true,
                    FirstInstall = firstInstall
                };
            }
            finally
            {
                try
                {
                    if (Directory.Exists(work))
                        Directory.Delete(work, true);
                }
                catch
                {
                    // Cleanup failure must not invalidate
                    // a successful installation.
                }
            }
        }
    }
}

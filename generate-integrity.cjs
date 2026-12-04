
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = __dirname;

const TARGETS = [
    "manifest.json",
    "bookmarks.js",
    "bookmark-resume.html",
    "bookmark-resume.js",
    "agent.js",
    "background.js",
    "budget.js",
    "context.js",
    "llm.js",
    "overlay.js",
    "retrieval.js",
    "openrouter.js",
    "provider-settings.css",
    "provider-settings.html",
    "provider-settings.js",
    "icons",
    "lib",
    "licenses",
    "THIRD_PARTY_NOTICES.md",
    "integrity.js"
];

const files = {};

function collect(relativePath) {
    const fullPath = path.join(ROOT, relativePath);
    const stat = fs.lstatSync(fullPath);

    if (stat.isSymbolicLink()) {
        throw new Error(`Symlink rejected: ${relativePath}`);
    }

    if (stat.isDirectory()) {
        for (const name of fs.readdirSync(fullPath).sort()) {
            collect(`${relativePath}/${name}`);
        }
        return;
    }

    if (!stat.isFile()) {
        throw new Error(`Invalid file: ${relativePath}`);
    }

    const buffer = fs.readFileSync(fullPath);

    files[relativePath] = {
        sha256: crypto.createHash("sha256")
            .update(buffer)
            .digest("hex"),
        bytes: buffer.length,
        modifiedAt: stat.mtime.toISOString()
    };
}

for (const target of TARGETS) {
    collect(target);
}

const manifest = JSON.parse(
    fs.readFileSync(
        path.join(ROOT, "manifest.json"), "utf8"
    ).replace(/^\uFEFF/, "")
);

const integrity = {
    schemaVersion: 1,
    version: manifest.version,
    algorithm: "SHA-256",
    generatedAt: new Date().toISOString(),
    generatedBy: "Mini-X Publisher",
    files
};

fs.writeFileSync(
    path.join(ROOT, "integrity.json"),
    JSON.stringify(integrity, null, 2) + "\n",
    "utf8"
);

console.log(
    `[Integrity] Generated: ${Object.keys(files).length} files`
);

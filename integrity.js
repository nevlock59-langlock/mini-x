
const MiniXIntegrity = (() => {

    async function sha256(buffer) {
        const digest = await crypto.subtle.digest(
            "SHA-256", buffer
        );

        return Array.from(
            new Uint8Array(digest),
            b => b.toString(16).padStart(2, "0")
        ).join("");
    }

    async function readFile(file) {
        const response = await fetch(
            chrome.runtime.getURL(file),
            { cache: "no-store" }
        );

        if (!response.ok) {
            throw new Error(`Cannot read: ${file}`);
        }

        return response;
    }

    async function verify() {
        const violations = [];
        let checked = 0;

        const response = await readFile("integrity.json");
        const baseline = await response.json();

        if (
            baseline.schemaVersion !== 1 ||
            baseline.algorithm !== "SHA-256" ||
            baseline.version !== chrome.runtime.getManifest().version ||
            !baseline.files ||
            typeof baseline.files !== "object" ||
            Array.isArray(baseline.files) ||
            !Object.keys(baseline.files).length
        ) {
            throw new Error("Invalid integrity baseline");
        }

        for (const [file, expected] of Object.entries(baseline.files)) {
            try {
                if (
                    !/^[a-zA-Z0-9_./-]+$/.test(file) ||
                    file.startsWith("/") ||
                    file.split("/").some(
                        x => !x || x === "." || x === ".."
                    )
                ) {
                    throw new Error("Invalid file path");
                }

                const buffer = await (
                    await readFile(file)
                ).arrayBuffer();

                const actual = await sha256(buffer);

                if (actual !== expected.sha256) {
                    throw new Error("SHA-256 mismatch");
                }

                if (buffer.byteLength !== expected.bytes) {
                    throw new Error("File size mismatch");
                }

                checked++;

            } catch (error) {
                violations.push({
                    file,
                    reason: error.message
                });
            }
        }

        const report = {
            version: baseline.version,
            verifiedAt: new Date().toISOString(),
            verifiedBy: "Mini-X Service Worker",
            result: violations.length ? "FAIL" : "PASS",
            checked,
            violations
        };

        await chrome.storage.local.set({
            "minix:integrity:lastReport": report
        });

        return report;
    }

    return Object.freeze({ verify });

})();


(() => {
    function collectContext() {
        const host = document.getElementById("mini-x-host");

        // Mini-X 자체를 수집 대상에서 제외
        const oldDisplay = host?.style.getPropertyValue("display");
        const priority = host?.style.getPropertyPriority("display");

        if (host) host.style.setProperty("display", "none", "important");

        try {
            const selection = window.getSelection()
                ?.toString().trim() || "";

            const text = document.body.innerText.trim();

            const headings = Array.from(
                document.querySelectorAll("h1, h2, h3")
            )
                .filter(el => el.getClientRects().length)
                .map(el => el.innerText.trim())
                .filter(Boolean);

            const tables = Array.from(
                document.querySelectorAll("table")
            )
                .filter(el => el.getClientRects().length)
                .slice(0, 10)
                .map(table => ({
                    caption: table.caption?.innerText || "",
                    rows: Array.from(table.rows)
                        .slice(0, 100)
                        .map(row =>
                            Array.from(row.cells).map(
                                cell => cell.innerText.trim()
                            )
                        )
                }));

            return {
                title: document.title,
                url: location.origin + location.pathname,
                capturedAt: new Date().toISOString(),
                selection: selection.slice(0, 10000),
                headings: headings.slice(0, 50),
                text: text.slice(0, 30000),
                tables: tables,
                truncated: text.length > 30000
            };

        } finally {
            if (host) host.style.setProperty("display", oldDisplay, priority);
        }
    }

    globalThis.MiniXContext = {
        collect: collectContext
    };
})();

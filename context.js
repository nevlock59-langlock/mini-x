
(() => {
    function collectDocuments() {
        const docs=[], seen=new Set(); let blocked=0;
        function walk(doc,depth){
            if(!doc?.body||seen.has(doc)||docs.length>=64)return;
            seen.add(doc);docs.push(doc);
            if(depth>=8)return;
            for(const frame of doc.querySelectorAll("iframe, frame")){
                if(!frame.getClientRects().length)continue;
                const style=doc.defaultView.getComputedStyle(frame);
                if(style.visibility!=="visible"||style.opacity==="0")continue;
                try{if(frame.contentDocument)walk(frame.contentDocument,depth+1);else blocked++;}catch{blocked++;}
            }
        }
        walk(document,0);return {docs,blocked};
    }
    function collectContext() {
        const host = document.getElementById("mini-x-host");

        // Mini-X 자체를 수집 대상에서 제외
        const oldDisplay = host?.style.getPropertyValue("display");
        const priority = host?.style.getPropertyPriority("display");

        if (host) host.style.setProperty("display", "none", "important");

        try {
            const {docs,blocked}=collectDocuments();
            const ordered=docs.slice(1).concat(document);
            const selection=ordered.map(doc=>doc.defaultView.getSelection()?.toString().trim()||"").find(Boolean)||"";
            const text=ordered.map((doc,i)=> (doc===document?"[Main page]":"[Frame "+(i+1)+"]")+"\n"+doc.body.innerText.trim()).join("\n\n");
            console.info("[Mini-X context]",{accessibleFrames:docs.length-1,blockedFrames:blocked,totalChars:text.length});

            const headings = ordered.flatMap(doc=>Array.from(doc.querySelectorAll("h1, h2, h3")))
                .filter(el => el.getClientRects().length)
                .map(el => el.innerText.trim())
                .filter(Boolean);

            const tables = ordered.flatMap(doc=>Array.from(doc.querySelectorAll("table")))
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

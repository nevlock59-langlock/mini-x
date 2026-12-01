
importScripts(
    "llm.js",
    "retrieval.js",
    "budget.js",
    "agent.js"
);

chrome.action.onClicked.addListener(async (tab) => {
    if (!tab.id) return;

    try {
        await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: [
                "lib/marked.umd.js",
                "lib/purify.min.js",
		"lib/mermaid.min.js",
                "context.js",
                "overlay.js"
            ]
        });
    } catch (error) {
        console.error("Mini-X:", error);
    }
});

chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "MINIX_STREAM") return;

    const controller = new AbortController();

    let connected = true;
    let started = false;

    function emit(message) {
        if (!connected) return;

        try {
            port.postMessage(message);
        } catch {
            connected = false;
            controller.abort();
        }
    }

    port.onDisconnect.addListener(() => {
        connected = false;
        controller.abort();
    });

    port.onMessage.addListener(async (request) => {
        if (request.type === "PING") {
            emit({ type: "PONG" });
            return;
        }

        if (request.type === "STOP") {
            controller.abort();
            return;
        }

        if (request.type !== "CHAT" || started) return;

        started = true;

        try {
            await runAgent(
                request,
                controller.signal,
                (delta) => emit({
                    type: "DELTA",
                    content: delta
                }),
                (contextChars) => emit({type:"CONTEXT", contextChars})
            );

            emit({ type: "DONE" });

        } catch (error) {
            emit({
                type: controller.signal.aborted
                    ? "STOPPED"
                    : "ERROR",
                error: error.message
            });
        }
    });
});

chrome.runtime.onMessage.addListener((request, sender, respond) => {
    if (request.type !== "MINIX_CAPTURE") return;
    (async () => {
        const tab = sender.tab;
        if (!tab?.id || sender.frameId !== 0) throw new Error("Invalid capture source");
        const check = async () => {
            const [active] = await chrome.tabs.query({active:true, windowId:tab.windowId});
            if (active?.id !== tab.id) throw new Error("Active tab changed");
        };
        await check();
        const image = await chrome.tabs.captureVisibleTab(tab.windowId, {format:"jpeg", quality:85});
        await check();
        respond({image});
    })().catch(error => respond({error:error.message}));
    return true;
});

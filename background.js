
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
                })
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

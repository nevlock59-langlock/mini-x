importScripts("llm.js");

const activeRequests = new Map();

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

chrome.runtime.onMessage.addListener(
    (request, sender, sendResponse) => {

        const key = `${sender.tab?.id}:${sender.frameId}:${request.requestId}`;

        // Stop generation
        if (request.type === "MINIX_STOP") {
            const controller = activeRequests.get(key);

            if (controller) {
                controller.abort();
            }

            sendResponse({
                ok: true,
                stopped: Boolean(controller)
            });
            return;
        }

        if (request.type !== "MINIX_CHAT") return;

        const controller = new AbortController();

        activeRequests.set(key, controller);

        chatWithLLM(request.messages, controller.signal)
            .then(content => {
                sendResponse({
                    ok: true,
                    content
                });
            })
            .catch(error => {
                sendResponse({
                    ok: false,
                    aborted: controller.signal.aborted,
                    error: error.message
                });
            })
            .finally(() => {
                activeRequests.delete(key);
            });

        return true;
    }
);

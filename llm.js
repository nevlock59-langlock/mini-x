const LLM_CONFIG = {
    endpoint: "http://localhost:11434/v1/chat/completions",
    model: "qwen3.5:4b",
    temperature: 0.3,
    max_tokens: 4096
};

async function chatWithLLM(messages, signal, onDelta) {
    const response = await fetch(LLM_CONFIG.endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            ...LLM_CONFIG,
            endpoint: undefined,
            messages,
            stream: true
        }),
        signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(600000)
        ])
    });

    if (!response.ok) {
        throw new Error(
            `API ${response.status}: ${await response.text()}`
        );
    }

    if (!response.body) {
        throw new Error("No response stream");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");

    let buffer = "";
    let content = "";
    let completed = false;

    function processLine(line) {
        if (!line.startsWith("data:")) return;

        const data = line.slice(5).trim();

        if (data === "[DONE]") {
            completed = true;
            return;
        }

        if (!data) return;

        const chunk = JSON.parse(data);

        if (chunk.error) {
            throw new Error(
                chunk.error.message || "Stream error"
            );
        }

        const choice = chunk.choices?.[0];
        const delta = choice?.delta?.content;

        if (typeof delta === "string" && delta) {
            content += delta;
            onDelta(delta);
        }

        if (choice?.finish_reason) {
            completed = true;
        }
    }

    try {
        while (!completed) {
            const { done, value } = await reader.read();

            if (done) {
                buffer += decoder.decode();
                if (buffer.trim()) processLine(buffer);
                break;
            }

            buffer += decoder.decode(value, {
                stream: true
            });

            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || "";

            for (const line of lines) {
                processLine(line);
            }
        }

        if (!completed) {
            throw new Error("Stream interrupted");
        }

        if (!content.trim()) {
            throw new Error("Empty model response");
        }

        return content;

    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}
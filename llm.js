
const LLM_CONFIG = {
    endpoint: "http://localhost:11434/v1/chat/completions",
    model: "qwen3.5:4b",
    visionModel: "qwen3-vl:2b-instruct",
    temperature: 0.3,

    thinking_tokens: 256,
    max_tokens: 512,

    timeout_ms: 600000
};

async function streamCompletion(
    messages,
    signal,
    onDelta,
    maxTokens,
    thinking,
    model = LLM_CONFIG.model
) {
    const startedAt = performance.now();

    const response = await fetch(
        LLM_CONFIG.endpoint,
        {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                model,
                temperature: LLM_CONFIG.temperature,
                messages,
                max_tokens: maxTokens,
                reasoning_effort: thinking
                    ? "low"
                    : "none",
                stream: true
            }),

            signal
        }
    );

if (!response.ok) {
    const detail = await response.text();

    console.error("[Mini-X API Error]", response.status, detail);

    throw new Error(`API ${response.status}: ${detail}`);
}

    if (!response.body) {
        throw new Error("No response stream");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");

    let buffer = "";
    let content = "";
    let reasoning = "";
    let completed = false;
    let finishReason = null;

    function processLine(line) {
        if (!line.startsWith("data:")) return;

        const data = line.slice(5).trim();

        if (!data) return;

        if (data === "[DONE]") {
            completed = true;
            return;
        }

        const chunk = JSON.parse(data);

        if (chunk.error) {
            throw new Error("Model stream error");
        }

        const choice = chunk.choices?.[0];

        if (!choice) return;

        const delta = choice.delta || {};

        // Collect reasoning privately.
        const thought =
            delta.reasoning_content ??
            delta.reasoning ??
            "";

        if (typeof thought === "string") {
            reasoning += thought;
        }

        // Display only final answer content.
        if (
            typeof delta.content === "string" &&
            delta.content
        ) {
            content += delta.content;
            onDelta(delta.content);
        }

        if (choice.finish_reason) {
            finishReason = choice.finish_reason;
            completed = true;
        }
    }

    try {
        while (!completed) {
            const { done, value } =
                await reader.read();

            if (done) {
                buffer += decoder.decode();

                if (buffer.trim()) {
                    processLine(buffer);
                }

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

        return {
            content,
            reasoning,
            finishReason
        };

    } finally {
        console.info("[Mini-X Inference]", {
            phase: thinking ? "thinking" : "answer",
            maxTokens,
            reasoningChars: reasoning.length,
            answerChars: content.length,
            finishReason,
            elapsedSeconds: (
                (performance.now() - startedAt) / 1000
            ).toFixed(2)
        });

        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}


async function chatWithLLM(
    messages,
    signal,
    onDelta,
    maxTokens = LLM_CONFIG.max_tokens
) {
    const runtimeSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(
            LLM_CONFIG.timeout_ms
        )
    ]);

    // ========================================
    // PASS 1: Bounded thinking
    // ========================================

    console.info("[Mini-X] Thinking started", {
        budget: LLM_CONFIG.thinking_tokens
    });

    const first = await streamCompletion(
        messages,
        runtimeSignal,
        onDelta,
        LLM_CONFIG.thinking_tokens,
        true
    );

    runtimeSignal.throwIfAborted();

    // A complete answer was already generated.
    if (
        first.content.trim() &&
        first.finishReason === "stop"
    ) {
        return first.content;
    }

    // ========================================
    // PASS 2: Force final answer
    // ========================================

    console.info(
        "[Mini-X] Switching to final answer",
        {
            reasoningChars: first.reasoning.length,
            answerBudget: maxTokens,
            finishReason: first.finishReason
        }
    );

    const answerMessages = [
        ...messages,

        {
            role: "assistant",
            content:
                "Preliminary analysis:\n" +
                (first.reasoning || "(No analysis available)") +
                (
                    first.content
                        ? "\n\nPartial answer:\n" +
                          first.content
                        : ""
                )
        },

        {
            role: "user",
            content: first.content.trim()
                ? (
                    "Continue the partial answer. " +
                    "Do not repeat existing text. " +
                    "Use the preliminary analysis " +
                    "as tentative reference. " +
                    "Do not think further. " +
                    "Output only the continuation."
                )
                : (
                    "Answer my original request now. " +
                    "Use the preliminary analysis " +
                    "as tentative reference, not as " +
                    "verified facts. " +
                    "Do not think further. " +
                    "Do not describe the analysis. " +
                    "Provide only the final answer " +
                    "in the language of my original request."
                )
        }
    ];

    const second = await streamCompletion(
        answerMessages,
        runtimeSignal,
        onDelta,
        maxTokens,
        false
    );

    runtimeSignal.throwIfAborted();

    if (!second.content.trim()) {
        throw new Error(
            "Final answer generation failed"
        );
    }

    if (second.finishReason === "length") {
        console.warn(
            "[Mini-X] Answer token budget exhausted"
        );
    }

    return first.content + second.content;
}

async function chatWithVision(messages, image, signal, onDelta, maxTokens) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image)) throw new Error("Invalid screenshot");
    const last = messages.at(-1);
    const multimodal = [...messages.slice(0,-1), {role:"user", content:[{type:"text",text:last.content},{type:"image_url",image_url:{url:image}}]}];
    const result = await streamCompletion(multimodal, AbortSignal.any([signal, AbortSignal.timeout(LLM_CONFIG.timeout_ms)]), onDelta, maxTokens, false, LLM_CONFIG.visionModel);
    if (!result.content.trim()) throw new Error("Empty vision response");
    return result.content;
}

const LLM_CONFIG = {
    endpoint: "http://localhost:11434/v1/chat/completions",
    model: "qwen3.5:4b",
    temperature: 0.3,
    max_tokens: 4096
};

async function chatWithLLM(messages, signal) {
    const response = await fetch(LLM_CONFIG.endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            model: LLM_CONFIG.model,
            messages: messages,
            temperature: LLM_CONFIG.temperature,
            max_tokens: LLM_CONFIG.max_tokens,
            stream: false
        }),
        signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(120000)
        ])
    });

    if (!response.ok) {
        throw new Error(
            `API ${response.status}: ${await response.text()}`
        );
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim()) {
        throw new Error("모델이 빈 응답을 반환했습니다.");
    }

    return content;
}

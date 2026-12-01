
const AGENT_CONFIG = {
    keywordTokens: 128,
    topK: 5,
    maxKeywords: 8
};

async function generateKeywords(question, context, signal) {
    const messages = [
{
    role: "system",
    content: [
        "You generate lexical search keywords.",
        "Your keywords will be matched literally",
        "against webpage text using substring search.",
        "Generate 5-10 short individual terms.",
        "Prefer nouns, entities and synonyms.",
        "Split compound phrases into separate words.",
        "Include important terms from the question.",
        "Do not generate task descriptions.",
        "Do not generate search instructions.",
        "Use the language of the webpage.",
        "Return only a JSON array of strings."
    ].join("\n")
},
        {
            role: "user",
            content: JSON.stringify({
                question,
                pageTitle: context.title || "",
                headings: (context.headings || []).slice(0, 20)
            })
        }
    ];

    try {
        const result = await streamCompletion(
            messages,
            signal,
            () => {},
            AGENT_CONFIG.keywordTokens,
            false
        );

        const raw = result.content
            .replace(/```(?:json)?/gi, "")
            .trim();

        const start = raw.indexOf("[");
        const end = raw.lastIndexOf("]");

        if (start < 0 || end < start) {
            throw new Error("Invalid keyword response");
        }

        const parsed = JSON.parse(
            raw.slice(start, end + 1)
        );

        if (!Array.isArray(parsed)) {
            throw new Error("Invalid keyword array");
        }

        const keywords = [...new Set(
            parsed
                .filter(x => typeof x === "string")
                .map(x => x.trim())
                .filter(x => x.length >= 2 && x.length <= 60)
        )].slice(0, AGENT_CONFIG.maxKeywords);

        if (!keywords.length) {
            throw new Error("Empty keywords");
        }

        return keywords;

    } catch (error) {
        signal.throwIfAborted();

        console.warn(
            "[Mini-X Agent] Keyword fallback:",
            error.message
        );

        return question
            .split(/[^\p{L}\p{N}]+/u)
            .filter(x => x.length >= 2)
            .slice(0, AGENT_CONFIG.maxKeywords);
    }
}

async function retrieveContext(question, context, signal) {
    if (!context || !context.text) return context;

    signal.throwIfAborted();

    const keywords = await generateKeywords(
        question,
        context,
        signal
    );

    signal.throwIfAborted();

    const results = globalThis.MiniXRetrieval.retrieve(
        context.text,
        keywords,
        AGENT_CONFIG.topK
    );

    console.info("[Mini-X Agent]", {
        keywords,
        originalChars: context.text.length,
        retrievedChunks: results.length,
        scores: results.map(x => ({
            id: x.id,
            score: x.score,
            matched: x.matched
        }))
    });

    if (!results.length) {
        return context;
    }

    return {
        ...context,
        text: results.map(chunk =>
            `[Passage ${chunk.id + 1}]\n${chunk.text}`
        ).join("\n\n")
    };
}

async function runAgent(request, signal, onDelta, onContext = () => {}) {
    const {
        system,
        history,
        question,
        context,
        image
    } = request;

    const retrievedContext = await retrieveContext(
        question,
        context,
        signal
    );

    const payload = globalThis.MiniXBudget.buildMessages({
        system,
        history,
        question,
        context: retrievedContext
    });

    console.info("[Mini-X Agent Budget]", {
        estimatedTokens: payload.estimatedTokens,
        maxTokens: payload.maxTokens
    });

    onContext(payload.contextChars);
    if (image) return chatWithVision(payload.messages, image, signal, onDelta, payload.maxTokens);

    return chatWithLLM(
        payload.messages,
        signal,
        onDelta,
        payload.maxTokens
    );
}

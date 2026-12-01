(() => {
    const CONFIG = {
        maxInputTokens: 4096,
        maxOutputTokens: 1024,
        maxHistoryMessages: 6,
        maxPageChars: 3000
    };

    // Conservative token estimation
    function estimateTokens(text) {
        return Math.ceil(
            new TextEncoder().encode(text).length / 2
        );
    }

    function messageCost(message) {
        return estimateTokens(message.content) + 12;
    }

    function truncate(text, budget) {
        if (budget <= 0) return "";

        if (estimateTokens(text) <= budget) {
            return text;
        }

        const suffix = "\n[Truncated]";
        const limit = budget - estimateTokens(suffix);

        if (limit <= 0) return "";

        const chars = Array.from(text);

        let low = 0;
        let high = chars.length;

        while (low < high) {
            const mid = Math.ceil((low + high) / 2);

            if (
                estimateTokens(
                    chars.slice(0, mid).join("")
                ) <= limit
            ) {
                low = mid;
            } else {
                high = mid - 1;
            }
        }

        return chars.slice(0, low).join("") + suffix;
    }

    function buildMessages({
        system,
        history,
        question,
        context
    }) {
        const systemMessage = {
            role: "system",
            content: system
        };

        const userMessage = {
            role: "user",
            content: question
        };

        let contextChars = 0;
        let remaining =
            CONFIG.maxInputTokens
            - messageCost(systemMessage)
            - messageCost(userMessage)
            - 32;

        if (remaining < 0) {
            throw new Error(
                "Question exceeds input budget"
            );
        }

        // Current page context takes priority
        if (context && remaining > 100) {
            const pageText = [
                `Title: ${context.title || ""}`,
                `URL: ${context.url || ""}`,
                `Selection: ${context.selection || ""}`,
                "",
                (context.text || "").slice(
                    0, CONFIG.maxPageChars
                )
            ].join("\n");

            const prefix = "[Page context]\n";
            const suffix = "\n\n[User question]\n";

            const contextBudget =
                Math.floor(remaining * 0.75)
                - estimateTokens(prefix + suffix);

            const clipped = truncate(
                pageText,
                contextBudget
            );

            if (clipped) {
                contextChars = clipped.length;
                const previousCost =
                    messageCost(userMessage);

                userMessage.content =
                    prefix + clipped + suffix + question;

                remaining -=
                    messageCost(userMessage)
                    - previousCost;
            }
        }

        // Preserve complete conversation pairs
        const selected = [];

        const recent = history.slice(
            -CONFIG.maxHistoryMessages
        );

        for (let i = recent.length - 2; i >= 0; i -= 2) {
            const pair = recent.slice(i, i + 2);

            const cost = pair.reduce(
                (sum, message) =>
                    sum + messageCost(message),
                0
            );

            if (cost > remaining) break;

            selected.unshift(...pair);
            remaining -= cost;
        }

        const messages = [
            systemMessage,
            ...selected,
            userMessage
        ];

        return {
            messages,
            contextChars,
            maxTokens: CONFIG.maxOutputTokens,
            estimatedTokens: messages.reduce(
                (sum, message) =>
                    sum + messageCost(message),
                0
            ) + 32
        };
    }

    globalThis.MiniXBudget = {
        CONFIG,
        estimateTokens,
        buildMessages
    };
})();
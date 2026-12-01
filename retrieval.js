
(() => {
    const CONFIG = {
        chunkSize: 600,
        overlap: 100,
        topK: 5
    };

    function normalize(text) {
        return String(text || "")
            .normalize("NFKC")
            .toLowerCase()
            .trim();
    }

    function createChunks(text) {
        const paragraphs = String(text || "")
            .split(/\n+/)
            .map(p => p.trim())
            .filter(Boolean);

        const chunks = [];
        let buffer = "";

        function flush() {
            if (!buffer.trim()) return;

            chunks.push({
                id: chunks.length,
                text: buffer.trim()
            });

            buffer = "";
        }

        for (const paragraph of paragraphs) {
            if (paragraph.length > CONFIG.chunkSize) {
                flush();

                const step =
                    CONFIG.chunkSize - CONFIG.overlap;

                for (
                    let i = 0;
                    i < paragraph.length;
                    i += step
                ) {
                    chunks.push({
                        id: chunks.length,
                        text: paragraph.slice(
                            i,
                            i + CONFIG.chunkSize
                        )
                    });

                    if (
                        i + CONFIG.chunkSize >=
                        paragraph.length
                    ) break;
                }

                continue;
            }

            if (
                buffer.length + paragraph.length + 1 >
                CONFIG.chunkSize
            ) {
                flush();
            }

            buffer += (buffer ? "\n" : "") + paragraph;
        }

        flush();

        return chunks;
    }

    function search(chunks, keywords, topK = CONFIG.topK) {
        const terms = [...new Set(
            keywords.map(normalize).filter(Boolean)
        )];

        if (!terms.length) return [];

        const documents = chunks.map(chunk => ({
            ...chunk,
            normalized: normalize(chunk.text)
        }));

        const documentFrequency = new Map();

        for (const term of terms) {
            documentFrequency.set(
                term,
                documents.filter(
                    doc => doc.normalized.includes(term)
                ).length
            );
        }

        return documents.map(doc => {
            let score = 0;
            const matched = [];

            for (const term of terms) {
                const frequency =
                    doc.normalized.split(term).length - 1;

                if (!frequency) continue;

                const idf = Math.log(
                    1 + documents.length /
                    (1 + documentFrequency.get(term))
                );

                score += Math.log1p(frequency) * idf;
                matched.push(term);
            }

            score *= 1 + matched.length / terms.length;

            return {
                id: doc.id,
                text: doc.text,
                score,
                matched
            };
        })
        .filter(chunk => chunk.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
    }

    function retrieve(text, keywords, topK) {
        return search(
            createChunks(text),
            keywords,
            topK
        );
    }

    globalThis.MiniXRetrieval = {
        CONFIG,
        createChunks,
        search,
        retrieve
    };
})();

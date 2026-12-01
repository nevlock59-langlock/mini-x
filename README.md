\# 🪶 Mini-X



\*\*Small extension. Smarter workspace.\*\*



A lightweight, context-aware AI assistant for Chromium-based browsers.



Mini-X brings AI directly into your workspace without switching tabs or leaving your current webpage.



\## Features



\- Floating, draggable, and resizable chat overlay

\- Automatic light and dark themes

\- Webpage context collection

\- Attachable page context

\- Multi-turn conversation

\- Markdown rendering

\- OpenAI-compatible API integration

\- Generation cancellation



\## Architecture



| Component | Responsibility |

|---|---|

| `overlay.js` | Chat interface and conversation state |

| `context.js` | Webpage context collection |

| `background.js` | Extension messaging and request lifecycle |

| `llm.js` | LLM API communication |



\## Development



\- Manifest V3

\- Vanilla JavaScript

\- Shadow DOM

\- Marked

\- DOMPurify

\- Ollama-compatible local inference



No build step required.



\## Roadmap



\- \[ ] Streaming responses

\- \[ ] Context budget management

\- \[ ] New conversation

\- \[ ] Configurable API endpoints and models

\- \[ ] Screenshot and vision support

\- \[ ] Site-specific context adapters



\## Status



Early development. Experimental.



\*\*Context-aware, not context-bound.\*\*


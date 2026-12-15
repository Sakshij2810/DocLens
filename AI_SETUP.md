<!-- Documents AI tools used, prompts, development workflow and an AI mistake you identified. -->

# AI Setup – DocLens

## 1. AI tools used

- **ChatGPT:** Architecture planning, coding guidance, debugging, testing, code reviews, and deployment troubleshooting.
- **GitHub:** Version control and tracking implementation progress.

## 2. Main prompts and instructions used

My central instruction to AI was:

> Build DocLens from scratch for the ViralLens take-home assignment using Next.js, Tailwind CSS, Express, and TypeScript. Build a custom RAG application where users can securely upload PDFs and ask questions across their documents.
>
> Prioritize accurate, evidence-based answers with page-level citations, private document access, reliable PDF and table extraction, document versioning, prompt-injection protection, and complete deletion.
>
> Work within the 48-hour deadline. Prioritize a working, deployable product over unnecessary complexity. Explain trade-offs and never assume an implementation works without verification.

Other recurring prompts focused on:

- Designing the backend architecture and breaking development into manageable phases.
- Implementing authentication and user-level document isolation.
- Building PDF extraction, chunking, embeddings, and asynchronous ingestion.
- Improving retrieval accuracy, citations, and abstention when evidence is missing.
- Testing table-heavy PDFs, version replacement, deletion, and prompt injection.
- Debugging deployment issues using actual terminal output and server logs.
- Keeping infrastructure within the free-tier budget.

## 3. One instance where AI was wrong and how I caught it

**Prioritizing perfection over shipping.**

AI repeatedly pushed towards making every component technically complete, suggesting deeper architecture, more edge-case handling, and additional layers of testing.

Although these suggestions were often reasonable, AI was losing sight of the 48-hour deadline.

I caught this when we started spending too much time perfecting individual components before having a complete product to serve.

My realization was:

> Before perfection, there needs to be something to serve. First build a working product. Then improve it through testing and iteration. There is no end to perfection, but there is a deadline to shipping.

I pushed back, prioritized the essential user journey, and made pragmatic trade-offs, such as running the API and ingestion worker together on one Render service instead of spending more time on elaborate infrastructure.

**My takeaway:** AI can help make engineering decisions, but it doesn't automatically prioritize delivery constraints. I had to provide that judgment and keep the project focused on shipping a usable product within the deadline.

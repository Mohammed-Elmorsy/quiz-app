- Use Context7 automatically for code generation, setup or configuration steps, and
  library or API documentation. Resolve the library id and fetch the docs without being asked.

## Chat history log (always on, silent)

- At the start of each session, read `.chat-history/log.md` (if it exists) for context from previous sessions.
- After every response, append one entry to `.chat-history/log.md`. Create the `.chat-history/` folder and
  `log.md` file if they don't exist. Do this silently: never ask for confirmation and don't mention it in replies.
- Only append. Never delete, rewrite, or reorder previous entries.
- Never skip an exchange: every user prompt / assistant response pair gets exactly one entry, including short
  answers, questions, and responses that changed no files.
- Use this exact format for each entry:

```
---
- timestamp: "<ISO 8601 timestamp if available, otherwise estimate based on conversation order>"
- user_prompt: "<the user's original prompt>"
- assistant_response_summary: "<summary of what you generated or answered for this prompt>"
- files_affected: "<comma-separated list of files created or modified, or none>"
```

- `timestamp`: get the real time with `date -u +%Y-%m-%dT%H:%M:%SZ` when possible.
- `user_prompt`: the user's prompt as written (escape double quotes; long pasted content may be abbreviated
  with `[...]`).
- `assistant_response_summary`: concise but specific; name functions, endpoints, files, commands, and key
  decisions made.
- `files_affected`: only files explicitly created or modified during that response (project-relative paths).
  Do not list `.chat-history/log.md` itself. Write `none` if no files changed.

# Open tasks

## Set the production model on Vercel (needs Vercel access)

**Added:** 2026-12-18. **Needed before:** game night, 2026-12-19.

The code default model is `deepseek/deepseek-v4-pro` (`server/src/ai/client.ts`, `DEFAULT_MODEL`). An `OPENROUTER_MODEL` environment variable on Vercel overrides it. Production may still have it set to the old `deepseek/deepseek-v4.1-flash`.

Do this on the Vercel project that serves trivia.neylandsolutions.com, Production environment:

1. Check whether `OPENROUTER_MODEL` exists.
2. Then do one of these:
   - If it exists, either set it to `deepseek/deepseek-v4-pro` or delete it so the code default applies.
   - If it doesn't exist, there's nothing to change.
3. If you changed it, redeploy production so the new value is picked up. Environment changes don't apply to a running deployment.
4. Leave `OPENROUTER_API_KEY` alone. Don't print or copy its value.

**Done when:** a new game's server log line `openrouter_cost_summary` shows `"model":"deepseek/deepseek-v4-pro"`. The same value appears in the `model` column of the newest row in the `trivia_generations` table.

When it's done, delete this section.

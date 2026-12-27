## 2026-12-27 — The game pages are empty because PressPlay has no OpenAI key: switch its AI back to Anthropic, using ANTHROPIC_API_KEY (#84)

No game had ever been drafted on the live site. Since 20 December the drafters needed an OpenAI key that was never in Vercel, so every morning's run failed and every game page stayed empty. Dane could not get an OpenAI key, so he added an Anthropic one instead.

The fact sheets and all seven game drafters now ask Claude Haiku 5.5, Anthropic's cheapest model, with `ANTHROPIC_API_KEY`. Nothing needs `OPENAI_API_KEY` any more, and the admin dashboard's Setup check lists the Anthropic key.

The $10 monthly cap works as before, with Anthropic's prices: $0.10 per million tokens in and $0.50 out, five times that for a request over 100,000 tokens. Each call is still booked at the most it could cost, then settled to the real cost. A refusal, a cut-off answer or one in the wrong shape saves no game and records why.

Full articles we store are still never sent to the AI, only headlines and snippets: the Colorado Sun and Colorado Public Radio block Anthropic's crawler as well as OpenAI's.

## 2026-12-20 — Switch PressPlay's AI from Anthropic to OpenAI, using OPENAI_API_KEY (#74)

Every place PressPlay asks an AI a question now asks OpenAI instead of Claude: the fact sheets and all seven game drafters. They use the `OPENAI_API_KEY` Dane added in Vercel, and nothing needs `ANTHROPIC_API_KEY` any more. The admin dashboard's Setup check now lists the OpenAI key.

The model is `gpt-6-luna`, OpenAI's cheapest current model that can be made to answer in a fixed JSON shape. Its prices ($0.10 per million tokens in, $0.50 out; for very long requests input doubles and output goes up by half) were re-read on OpenAI's pricing page today and are written in the code with the date.

The $10 monthly cap works as before: each call is booked at its worst possible cost first, then settled to the real cost from OpenAI's own counts, including the model's "thinking" tokens. If OpenAI refuses, or the answer is cut off, the call is recorded as a failure with that reason and no game is saved. Games are still saved as drafts only.

After review: OpenAI bills tokens it saves to its cache at a higher rate than plain input, so those are now counted at the highest such rate, and every booking assumes the worst, so the $10 cap can never be under-counted.

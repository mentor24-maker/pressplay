## 2026-11-29 — Share one page cap across feeds from the same outlet (#19)

For outlets that have said yes to it, the news job downloads full article
pages and keeps them privately. To be polite, it limits how many pages it
asks each outlet for per run, and asks for one page at a time.

That limit used to apply per feed, not per outlet. An outlet with two feeds
(its main news and its politics news, say) got two limits, and both feeds
downloaded from its server at the same time, so it saw up to twice the
traffic we meant to send.

Now the job looks at the website each article link points to, and treats
"www.outlet.example" and "outlet.example" as the same place. All of one
outlet's feeds share one limit and take turns, one page at a time. Different
outlets still download side by side, each with its own limit. A new test
puts two feeds on one site and checks they stay inside one limit and never
overlap.

Second round: while this was in review, the one-time-limit change (#18)
landed on the same code. The two are now combined: outlets share one page
limit as above, and every outlet still stops starting new pages when the
run's one overall time limit is nearly used up, saving pages in small
batches as it goes.

Third round: review found that stories whose full text comes inside the
feed itself (no download needed) were counted against the outlet's page
limit. An outlet with a full-text feed and a page feed could use up its
whole limit on the first and never download a page for the second. Now
only downloaded pages count. Odd links with no website in them (an email
address, say) are also no longer lumped together as one "outlet"; each
stays with its own feed.

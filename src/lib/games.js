/**
 * PressPlay Today — the games shown on the home page (PP-39).
 *
 * One list, so the home page cards and (later) the Games page can't disagree.
 * A game with an `href` is playable and its card opens that page; a game with
 * none shows a "Coming soon" card. When a game's page lands (PP-41 and the
 * tickets after it), add its `href` here and nothing else changes.
 */
export const GAMES = Object.freeze([
  {
    slug: "daily-news-quiz",
    kicker: "01 / Daily knowledge",
    title: "Daily News Quiz",
    blurb: "Five questions. Thoughtful explanations. One smarter daily ritual.",
    image: "/home/daily-quiz.jpg",
    color: "#EDF2FF",
    href: null,
  },
  {
    slug: "what-happens-next",
    kicker: "02 / Make your call",
    title: "What Happens Next?",
    blurb: "Lock your pick. Come back for the result. Learn from the evidence.",
    image: "/home/what-happens-next.jpg",
    color: "#FFF4E4",
    href: null,
  },
  {
    slug: "know-your-city",
    kicker: "03 / Local discovery",
    title: "Know Your City",
    blurb: "Explore your place, find its stories, and build your local knowledge.",
    image: "/home/know-your-city.jpg",
    color: "#E8F6F0",
    href: "/know-your-city",
  },
  {
    slug: "fact-fiction-satire",
    kicker: "04 / Spot the difference",
    title: "Fact, Fiction, or Satire",
    blurb: "Real headline, made-up story, or a joke? Make the call, then see why.",
    image: "/home/fact-fiction-satire.png",
    color: "#F3EBFB",
    href: null,
  },
]);

/**
 * PressPlay Today — the games shown on the home page (PP-39) and on the Games page (PP-40).
 *
 * One list, so the home page cards and the Games page can't disagree.
 * A game with an `href` is playable and its card opens that page; a game with
 * none shows a "Coming soon" card. When a game's page lands (PP-41 and the
 * tickets after it), add its `href` here and nothing else changes.
 * `color` is the game's pale colour and `ink` its strong one, for outlines and
 * buttons (PP-93; publicLook.test.mjs keeps `ink` dark enough).
 */
export const GAMES = Object.freeze([
  {
    slug: "daily-news-quiz",
    how: "Answer five questions about today’s news, then read why each answer is right.",
    kicker: "01 / Daily knowledge",
    title: "Daily News Quiz",
    blurb: "Five questions. Thoughtful explanations. One smarter daily ritual.",
    image: "/home/daily-quiz.jpg",
    color: "#EDF2FF",
    ink: "#3557CC",
    href: "/daily-news-quiz",
  },
  {
    slug: "what-happens-next",
    how: "Pick what you think happens next, lock it in, and come back for the result.",
    kicker: "02 / Make your call",
    title: "What Happens Next?",
    blurb: "Lock your pick. Come back for the result. Learn from the evidence.",
    image: "/home/what-happens-next.jpg",
    color: "#FFF0DA",
    ink: "#A84B08",
    href: "/what-happens-next",
  },
  {
    slug: "know-your-city",
    how: "Take a short quiz on today’s Denver news; every answer links to its story.",
    kicker: "03 / Local discovery",
    title: "Know Your City",
    blurb: "Explore your place, find its stories, and build your local knowledge.",
    image: "/home/know-your-city.jpg",
    color: "#E0F5EC",
    ink: "#0B7356",
    href: "/know-your-city",
  },
  {
    slug: "fact-fiction-satire",
    how: "Read a headline, call it fact, fiction or satire, then see the explanation.",
    kicker: "04 / Spot the difference",
    title: "Fact, Fiction, or Satire",
    blurb: "Real headline, made-up story, or a joke? Make the call, then see why.",
    image: "/home/fact-fiction-satire.png",
    color: "#F1E6FC",
    ink: "#7436C4",
    href: "/fact-fiction-satire",
  },
]);

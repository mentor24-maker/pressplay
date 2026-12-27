/**
 * PressPlay Today — the sample newspaper's story and its quiz (PP-89).
 *
 * The Prairie Junction Courier, its town and this story are made up, so the
 * demo never borrows a real newspaper's name or reporting. Each question's
 * `url` is the id of the paragraph that states its answer (checked by
 * newspaperDemo.test.mjs), so every explanation leads back into the story.
 */
export const PAPER = "The Prairie Junction Courier";
export const GAME_NAME = "Courier Quiz";
/** Its name in the reader counts (TRACKED_GAMES in gameEvents.js). */
export const GAME_KEY = "courier-quiz";

export const STORY = Object.freeze({
  section: "Community",
  headline: "Prairie Junction library will lend telescopes, banjos and snowshoes this spring",
  deck: "A council vote clears the way for a “library of things” in the old Alder Street fire station.",
  byline: "Sample story by the PressPlay team",
  paragraphs: [
    { id: "p-vote", text: "Library cards in Prairie Junction are about to get you a lot more than books. The city council voted 6–1 on Tuesday to open a “library of things,” where residents can borrow items they need for a weekend but may not want to own." },
    { id: "p-place", text: "The collection will fill the ground floor of the former Alder Street fire station, which has stood empty for nine years. Crews will keep the brass pole and the tall red doors. The hose tower will become a drying room for tents." },
    { id: "p-items", text: "Doors open Saturday, March 6, with 140 items on the shelves: snowshoes, sewing machines, a cider press, cake pans in the shape of every number, and four banjos donated by a retired music teacher." },
    { id: "p-survey", text: "Librarians chose the list by asking. More than 1,200 residents answered a survey last fall, and the most requested item was a telescope. The library bought three." },
    { id: "p-quote", text: "“People told us they wanted to look at Saturn with their kids once, not store a telescope for ten years,” library director Marisol Venn said." },
    { id: "p-rules", text: "Anyone with a library card can borrow up to two items at a time for 14 days, free of charge. Late returns will not be fined. Instead, borrowers will be asked to spend an hour helping at the monthly repair night." },
    { id: "p-cost", text: "The project will cost $48,000 in its first year, paid for with a state grant and the sale of the station’s old ladder truck. Council member Dale Orrick cast the only vote against it, saying he wanted a plan for the second year before spending on the first." },
  ],
});

export const QUESTIONS = Object.freeze([
  { question: "What is the new “library of things” moving into?", options: ["A closed grocery store", "A former fire station", "The old train depot", "A school gym"], answer: 1, explanation: "It will fill the ground floor of the former Alder Street fire station, brass pole included.", url: "#p-place", proof: "former Alder Street fire station" },
  { question: "Which item did residents ask for most?", options: ["A cider press", "Snowshoes", "A banjo", "A telescope"], answer: 3, explanation: "The telescope came out on top of a survey of more than 1,200 residents. The library bought three.", url: "#p-survey", proof: "the most requested item was a telescope" },
  { question: "How long can you keep what you borrow?", options: ["14 days", "3 days", "A month", "One weekend"], answer: 0, explanation: "Cardholders can borrow up to two items at a time for 14 days, free of charge.", url: "#p-rules", proof: "for 14 days" },
  { question: "What happens if you bring something back late?", options: ["You pay $5 a day", "You lose your card", "You are asked to help at repair night", "You buy the item"], answer: 2, explanation: "There are no fines. Late borrowers are asked to spend an hour helping at the monthly repair night.", url: "#p-rules", proof: "helping at the monthly repair night" },
  { question: "What helped pay for it, along with a state grant?", options: ["A bake sale", "Selling an old ladder truck", "A new parking fee", "Higher book fines"], answer: 1, explanation: "The $48,000 first-year cost comes from a state grant and the sale of the station’s old ladder truck.", url: "#p-cost", proof: "the sale of the station’s old ladder truck" },
]);

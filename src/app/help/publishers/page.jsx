/**
 * PressPlay Today — Publisher Manual (PP-149). For newspaper staff (editors) who already sign in to the admin.
 *
 * One page of plain-language, step-by-step help for the screens an editor can open. It is reached from the "Newspaper staff who use the admin?"
 * link at the top of the player help page (/help), which the "?" icon in the header opens. It types no dollar cap, award value
 * or other number that changes in the admin, and it describes only the screens an editor may open (see src/lib/staffRole.js);
 * Users, Players and Subscribers are admin-only and are named once, as "ask an admin". The admin manual is PP-150.
 */
import Link from "next/link";

export const metadata = { title: "Publisher Manual — PressPlay Today", robots: { index: false, follow: false } };

const TOPICS = [
  { id: "signing-in", label: "Signing in" },
  { id: "daily-routine", label: "A day's work, start to finish" },
  { id: "dashboard", label: "Dashboard" },
  { id: "todays-five", label: "Today's Five and Newsletter Draft" },
  { id: "stories", label: "Stories, Sources, Missed Stories and Reader Clicks" },
  { id: "games", label: "Games: checking and publishing" },
  { id: "train", label: "Train the AI" },
  { id: "pages", label: "Pages" },
  { id: "readers", label: "Community Events and Reader Questions" },
  { id: "questions", label: "Common questions" },
];

export default function PublisherManual() {
  return (
    <main className="wrap dash help">
      <h1>Publisher Manual</h1>
      <p className="sub">A step-by-step guide for newspaper staff who use the PressPlay admin. Pick a topic.</p>
      <p>Looking for help playing the games? Open <Link href="/help">Player Help</Link>.</p>

      <nav aria-label="Manual topics">
        <ol className="help-topics">
          {TOPICS.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.label}</a></li>)}
        </ol>
      </nav>

      <section className="dash-section" id="signing-in" aria-labelledby="help-signing-in">
        <h2 id="help-signing-in">Signing in</h2>
        <p>Staff accounts are made by invitation only. There is no sign-up form for staff.</p>
        <ul>
          <li><strong>Your first time.</strong> An admin invites your email address as an editor. Open the email, choose its button, type a password twice and send it. You land in the admin.</li>
          <li><strong>After that.</strong> Go to <Link href="/admin/login">the staff sign-in page</Link>, type your email and password, and sign in.</li>
          <li><strong>Lost password.</strong> Use <Link href="/reset-password">the password reset page</Link>. Type your email, follow the link in the email we send, and choose a new password. You then land on the public Games page, so open <Link href="/admin/login">the staff sign-in page</Link> to get back to the admin. Your staff role is not changed.</li>
          <li><strong>Sign out.</strong> Choose Sign Out at the bottom of the menu on the left.</li>
        </ul>
        <p>If a page says &ldquo;Your account has no staff role,&rdquo; you are signed in but have not been given a role. Ask an admin to invite you. If it says &ldquo;Admins only,&rdquo; that screen is not open to editors. Users, Players and Subscribers are for admins, so editors do not see them in the menu.</p>
      </section>

      <section className="dash-section" id="daily-routine" aria-labelledby="help-daily-routine">
        <h2 id="help-daily-routine">A day&rsquo;s work, start to finish</h2>
        <ol>
          <li>Open <strong>Dashboard</strong> to see what is waiting.</li>
          <li>Open <strong>Games</strong>, check each draft the AI wrote, fix any mistakes, and publish the good ones.</li>
          <li>Open <strong>Today&rsquo;s Five</strong> and choose the day&rsquo;s five stories.</li>
          <li>Open <strong>Newsletter Draft</strong> to copy the day&rsquo;s email.</li>
          <li>Open <strong>Community Events</strong> and <strong>Reader Questions</strong> to deal with what readers sent in.</li>
          <li>Rate a few games under <strong>Train the AI</strong> so tomorrow&rsquo;s drafts are better.</li>
        </ol>
        <p>You do not have to do everything every day. The menu is on the left of every admin screen, and the screen you are on is highlighted.</p>
      </section>

      <section className="dash-section" id="dashboard" aria-labelledby="help-dashboard">
        <h2 id="help-dashboard">Dashboard</h2>
        <p>The Dashboard only shows you things. It changes nothing. It counts your own newsroom&rsquo;s games and lists the five newest stories.</p>
        <ul>
          <li><strong>Drafts Waiting.</strong> Draft games that nobody has published yet. Choose Open Drafts to go straight to them.</li>
          <li><strong>Results Due.</strong> What Happens Next? questions whose decision date has passed and that have no result yet. Choose Record Results to go and enter them.</li>
          <li><strong>Games Published Today.</strong> How many of your games went live since midnight, Mountain time.</li>
          <li><strong>Public Game Pages.</strong> Shows which game readers are playing on each game&rsquo;s public page, or that nothing is published there yet.</li>
        </ul>
      </section>

      <section className="dash-section" id="todays-five" aria-labelledby="help-todays-five">
        <h2 id="help-todays-five">Today&rsquo;s Five and Newsletter Draft</h2>
        <h3>Choosing Today&rsquo;s Five</h3>
        <ol>
          <li>Open <strong>Today&rsquo;s Five</strong> in the menu.</li>
          <li>Each of the five numbered slots has a list of the top stories from the last 48 hours, newest first, with the outlet and how long ago it ran. A slot starts on the story already saved, if there is one.</li>
          <li>Pick a story for every slot. Use each story only once.</li>
          <li>Choose <strong>Save</strong>. If something is wrong, such as a story used twice, a message lists every problem and nothing is saved, so fix them and save again.</li>
        </ol>
        <p>The day changes at midnight, Mountain time. Saving again the same day replaces that day&rsquo;s five.</p>
        <h3>Making the newsletter</h3>
        <ol>
          <li>Open <strong>Newsletter Draft</strong>. It is built from the five stories you saved for today. If none are saved, it says so and links to Today&rsquo;s Five.</li>
          <li>Change the subject or the introduction if you like. The preview updates as you type.</li>
          <li>Choose <strong>Copy as Email HTML</strong> to paste into an email tool that keeps formatting, or <strong>Copy as Plain Text</strong> for a plain box. Type or paste the subject into your email tool separately: it is not in the copy.</li>
        </ol>
        <p>PressPlay does not send the newsletter, and it does not save your changes here. Reloading the page brings back the starting wording, so copy it before you leave.</p>
      </section>

      <section className="dash-section" id="stories" aria-labelledby="help-stories">
        <h2 id="help-stories">Stories, Sources, Missed Stories and Reader Clicks</h2>
        <p>Four screens that tell you what is happening in the news and how readers use it.</p>
        <ul>
          <li><strong>Stories.</strong> The highest-scoring stories of the last 48 hours, best first. Each row shows its headline, outlet, category, score and how many outlets cover the same event. Choose <strong>Hide</strong> on a story to take it off the public site, and <strong>Unhide</strong> to put it back. Use the search box and the sort buttons to find one.</li>
          <li><strong>Sources.</strong> Every news feed PressPlay reads, with how many stories each added in the last day and when its newest one ran. A feed that has gone quiet is highlighted. This screen only shows you things; to add or remove a feed, ask the person who looks after PressPlay.</li>
          <li><strong>Missed Stories.</strong> Pick one of the local outlets and see which events other local outlets covered in the last 48 hours that it did not. It matches stories by their wording, so treat it as a good hint, not proof.</li>
          <li><strong>Reader Clicks.</strong> How many readers PressPlay sent to each outlet in the last 30 days, and which stories they clicked. It counts one click per browser, per story, per day.</li>
        </ul>
      </section>

      <section className="dash-section" id="games" aria-labelledby="help-games">
        <h2 id="help-games">Games: checking and publishing</h2>
        <p>The AI drafts games from the day&rsquo;s stories. Nothing it writes reaches readers until a person publishes it. <strong>Games</strong> in the menu lists every game your newsroom has, newest first, and only published games are public. Only four kinds have a public page where readers can play them: Daily News Quiz, Know Your City, What Happens Next? and Fact, Fiction, or Satire. Community Pulse (a poll), Complete the Local Headline and Guess the Neighborhood also appear in Games and in Drafts Waiting, and Publish works on them, but no public page plays them yet, so publishing one reaches no reader.</p>
        <h3>Checking and publishing a draft</h3>
        <ol>
          <li>Open <strong>Games</strong>. The Type and Status boxes narrow the list. Choose Filter to apply them and Clear to start over.</li>
          <li>Choose a game&rsquo;s title to open it. For the four kinds with a public page, it shows the game the way a reader sees it, and nothing you do in that preview is saved. The other three kinds say there is nothing to preview.</li>
          <li>Fix anything that is wrong, such as the wording, the options, the right answer or the explanation. Choose <strong>Save</strong>. A message says what is wrong if something cannot be saved, for example a question with no right answer.</li>
          <li>When it is ready, choose <strong>Publish</strong> (or <strong>Approve and Publish</strong>). Publish stays off while you have unsaved changes, because it publishes the saved copy.</li>
        </ol>
        <h3>The other buttons</h3>
        <ul>
          <li><strong>Unpublish.</strong> Takes a published game off the public site and back to a draft. It asks &ldquo;Are you sure?&rdquo; first.</li>
          <li><strong>Retire.</strong> Retires a game for good. It asks first too.</li>
          <li><strong>Save and edit rules.</strong> Only a draft or approved game can be edited. A published game may already have been played, so unpublish it first. On a What Happens Next? question, do not change the question or its options once readers may have picked: their picks no longer match, and a reader who was right is not paid. Changing only the answer date is safe for their picks.</li>
          <li><strong>Draft Now.</strong> At the top of the Games page, one button per game asks the AI for a draft. Daily News Quiz, Know Your City and Fact, Fiction, or Satire make at most one draft a day, so the button helps only when today&rsquo;s draft is missing; if today&rsquo;s is already drafted, pressing it gives you no new game. What Happens Next? can write more, and spend more, on each press. Each draft costs a little, and there is a monthly spending cap, so press a button only when you need a draft.</li>
          <li><strong>New Game.</strong> Write a quiz yourself. It saves as a draft, and you publish it from its page.</li>
          <li><strong>Record Results.</strong> A What Happens Next? question needs its result entered after the decision date. On the Games list, find the published question, pick what happened and choose <strong>Record the Result</strong>. That is what pays out readers&rsquo; picks. Made a mistake? The button then says Correct the Result.</li>
        </ul>
        <p>You see and change only your own newsroom&rsquo;s games.</p>
      </section>

      <section className="dash-section" id="train" aria-labelledby="help-train">
        <h2 id="help-train">Train the AI</h2>
        <p>Your ratings teach the AI what a good game looks like. It follows what it learns in the games it drafts next.</p>
        <ol>
          <li>Open a game the AI drafted. Under it, find <strong>Rate This Game</strong>.</li>
          <li>For each question or headline choose <strong>Good</strong> or <strong>Needs Work</strong>. You can tick reasons and add a note, then choose <strong>Save Details</strong>.</li>
          <li>If you fix a draft and save it, that counts as feedback too. A question you have edited is no longer rated, because the words are no longer the AI&rsquo;s.</li>
        </ol>
        <p>Open <strong>Train the AI</strong> in the menu to see the games waiting for a rating and how each game is scoring. Choose a game there to see its <em>lessons</em>, the short rules the AI has learned from your feedback. You can turn a lesson off, reword it, delete it or write your own, and choose <strong>Update Lessons Now</strong> to refresh them. The AI always follows its rules on accuracy, neutrality and tone first, whatever a lesson says.</p>
      </section>

      <section className="dash-section" id="pages" aria-labelledby="help-pages">
        <h2 id="help-pages">Pages</h2>
        <p>Build simple public pages for your paper out of blocks, with no code.</p>
        <ol>
          <li>Open <strong>Pages</strong>. Type a title and an address in the boxes there, then choose <strong>New Page</strong>. The address may use only lower-case letters, numbers and single dashes, and it cannot be one the site already uses.</li>
          <li>The new page opens. Pick a block from the <strong>Add Block</strong> list, then choose <strong>Add</strong>. You can add a heading, text, a button link, a game card (for a game that is published; only a Know Your City quiz gets a Play button, so for any other game add a button link to the game&rsquo;s page too), the latest headlines, an Ask the Newsroom form, a Newsletter Signup form or a Sponsor Message. Each block can move up, move down or be removed.</li>
          <li>Choose <strong>Save</strong>. Do this before anything else: the editor does not warn you about unsaved changes, and leaving the screen loses them.</li>
          <li>Choose <strong>Preview</strong> to see the saved copy of the page the way readers will, even before it is published. It opens another page and shows only what you have saved. Only signed-in staff can see a preview.</li>
          <li>Choose <strong>Publish</strong> to put the page at its address. <strong>Unpublish</strong> makes it say &ldquo;Page not found&rdquo; again.</li>
        </ol>
        <p>A Sponsor Message needs a business name, a message, a full https:// link and a start and end date. It shows readers the words &ldquo;Paid sponsor,&rdquo; and only between those dates, in Mountain time. If someone else saves a page while you are working on it, your save is refused so you do not overwrite their work. Reload and try again.</p>
      </section>

      <section className="dash-section" id="readers" aria-labelledby="help-readers">
        <h2 id="help-readers">Community Events and Reader Questions</h2>
        <h3>Community Events</h3>
        <p>People send in local events from the public <Link href="/events">Events page</Link>. Nothing shows there until you approve it.</p>
        <ol>
          <li>Open <strong>Community Events</strong>. Events waiting for a decision are first.</li>
          <li>Read the title, time, place, description and link.</li>
          <li>Choose <strong>Approve</strong> to put it on the Events page, or <strong>Decline</strong> to keep it off. You can change your mind later: declining an approved event takes it off the page.</li>
        </ol>
        <p>You cannot edit or delete an event, or add one yourself.</p>
        <h3>Reader Questions</h3>
        <p>Readers send questions and story ideas through an Ask the Newsroom block on a page. They are newest first, with the name and email if the reader gave them.</p>
        <p>Use the list in each row to pick New, Following Up or Closed, then choose <strong>Change</strong> beside it. Nothing is saved until you choose Change. The screen does not send replies or alerts, so write back from your own email and check this screen now and then. Nothing a reader sends is published.</p>
      </section>

      <section className="dash-section" id="questions" aria-labelledby="help-questions">
        <h2 id="help-questions">Common questions</h2>
        <h3>Why can I not see Users, Players or Subscribers?</h3>
        <p>Those three screens are for admins. An admin can invite staff, change their role or remove their access.</p>
        <h3>Why will Publish not work?</h3>
        <p>Publish stays off while a game has unsaved changes. Save first. It also refuses a game that has already been retired, and the message on the screen says why.</p>
        <h3>I published a game but readers cannot see it.</h3>
        <p>Only four kinds of game have a public page: Daily News Quiz, Know Your City, What Happens Next? and Fact, Fiction, or Satire. Community Pulse, Complete the Local Headline and Guess the Neighborhood have none, so a published one reaches no reader. For the four, the newest published game shows on its page. The Dashboard&rsquo;s Public Game Pages list shows which game each page is showing, or that nothing is published. A newer What Happens Next? question does not replace an older one: several published questions show at once. Daily News Quiz and Know Your City each have their own page, even though the admin may label both as a quiz. Games of a second newsroom cannot be published until readers have a way to reach that newsroom&rsquo;s games, and the Publish button says so.</p>
        <h3>A screen says &ldquo;Query Failed&rdquo; or &ldquo;Supabase Is Not Connected.&rdquo;</h3>
        <p>The screen could not read its data, and it shows that message instead of an empty list, so you do not mistake it for &ldquo;nothing here.&rdquo; Try again in a minute. If it keeps happening, tell an admin.</p>
        <h3>Where do I get help with the games themselves?</h3>
        <p>Open <Link href="/help">Player Help</Link>, which explains the games the way readers see them.</p>
      </section>
    </main>
  );
}

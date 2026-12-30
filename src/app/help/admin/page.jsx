/**
 * PressPlay Today — Admin Manual (PP-150). For admins: the people who run the PressPlay admin and look after its staff and readers.
 *
 * One page of plain-language, step-by-step help. It is reached from the "Newspaper staff who use the admin?" line at the top of
 * the player help page (/help), which the "?" icon in the header opens. It needs no sign-in, so it holds no real person's name or email,
 * no setting names and no live figures: it says what each box means, never what it shows today. Most screens are covered by one short
 * paragraph that links to the Publisher Manual (/help/publishers) for the full steps. Written by hand: a change to an admin screen's
 * buttons needs a matching edit here.
 */
import Link from "next/link";

export const metadata = { title: "Admin Manual — PressPlay Today", robots: { index: false, follow: false } };

const TOPICS = [
  { id: "getting-in", label: "Getting in" },
  { id: "roles", label: "Admins and editors" },
  { id: "dashboard", label: "The Dashboard" },
  { id: "normal-day", label: "A normal day" },
  { id: "staff", label: "Managing staff (Users)" },
  { id: "players", label: "Managing players (Players)" },
  { id: "subscribers", label: "Newsletter subscribers (Subscribers)" },
  { id: "other-screens", label: "Every other screen" },
  { id: "questions", label: "Common questions" },
];

export default function AdminManual() {
  return (
    <main className="wrap dash help">
      <h1>Admin Manual</h1>
      <p className="sub">A step-by-step guide for the admins who run PressPlay and look after its staff and readers. Pick a topic.</p>
      <p>Looking for help playing the games? Open <Link href="/help">Player Help</Link>. Training an editor? Point them to the <Link href="/help/publishers">Publisher Manual</Link>.</p>

      <nav aria-label="Manual topics">
        <ol className="help-topics">
          {TOPICS.map((t) => <li key={t.id}><a href={`#${t.id}`}>{t.label}</a></li>)}
        </ol>
      </nav>

      <section className="dash-section" id="getting-in" aria-labelledby="help-getting-in">
        <h2 id="help-getting-in">Getting in</h2>
        <p>Staff accounts are made by invitation only. There is no sign-up form for staff.</p>
        <h3>Accepting an invite</h3>
        <ol>
          <li>Open the invitation email. Choose its button.</li>
          <li>Type a password twice. It needs at least 8 characters, and both boxes must match.</li>
          <li>Choose the button at the bottom. A person with no account yet sees <strong>Set Password and Continue</strong>. A person who already has an account sees <strong>Accept and Continue</strong>. You land in the admin.</li>
        </ol>
        <p>If the page says the invite link is not valid any more, the link has been used or has expired. Ask another admin to invite you again. The very first admin is set up when the site is installed, so that person does not need an invite.</p>
        <h3>Signing in and out</h3>
        <ul>
          <li><strong>Sign in.</strong> Open <Link href="/admin/login">the staff sign-in page</Link>, type your email and password, and choose <strong>Sign In</strong>. If it says &ldquo;Email or password is wrong,&rdquo; check both and try again.</li>
          <li><strong>Lost password.</strong> Use <Link href="/reset-password">the password reset page</Link>, follow the link in the email, and choose a new password. You then land on the public Games page, so open the staff sign-in page again to get back to the admin. Your role does not change.</li>
          <li><strong>Sign out.</strong> Choose <strong>Sign Out</strong> at the bottom of the menu on the left.</li>
        </ul>
      </section>

      <section className="dash-section" id="roles" aria-labelledby="help-roles">
        <h2 id="help-roles">Admins and editors</h2>
        <p>Every staff member has one of two roles.</p>
        <ul>
          <li><strong>Editor.</strong> Can open the Dashboard, Today&rsquo;s Five, Newsletter Draft, Stories, Sources, Missed Stories, Reader Clicks, Games (including publishing), Train the AI, Pages, Community Events and Reader Questions.</li>
          <li><strong>Admin.</strong> Can open all of those, and also <strong>Users</strong>, <strong>Players</strong> and <strong>Subscribers</strong>. Admins also see extra boxes on the Dashboard.</li>
        </ul>
        <p>The menu on the left shows only the screens your role may open. If an editor types the address of an admin-only screen, it says &ldquo;Admins only.&rdquo; Someone who has signed in but was never given a role sees &ldquo;Your account has no staff role.&rdquo;</p>
      </section>

      <section className="dash-section" id="dashboard" aria-labelledby="help-dashboard">
        <h2 id="help-dashboard">The Dashboard</h2>
        <p>The Dashboard only shows you things. It changes nothing. Each box reads on its own, so if one cannot be read, it says so and the others still work.</p>
        <h3>Boxes everyone on staff sees</h3>
        <ul>
          <li><strong>Drafts Waiting.</strong> Games the AI wrote that nobody has published yet. Choose <strong>Open Drafts</strong> to check them.</li>
          <li><strong>Results Due.</strong> What Happens Next? questions whose decision date has passed and that still have no result. Choose <strong>Record Results</strong> and enter what happened, so readers&rsquo; picks are paid.</li>
          <li><strong>Games Published Today.</strong> How many games went live since midnight, Mountain time.</li>
          <li><strong>Public Game Pages.</strong> For each public game page, which game readers are playing now. A page marked &ldquo;Nothing published&rdquo; shows readers an empty message, so choose <strong>Open Drafts</strong> beside it.</li>
          <li><strong>Newest Stories.</strong> The five newest stories. Choose <strong>Open Stories</strong> for the rest.</li>
        </ul>
        <h3>Boxes only admins see</h3>
        <ul>
          <li><strong>Game Drafters Today.</strong> One line for each AI helper that drafts games, saying whether it ran today, what it made, or why it did not. A red line means it failed. Read the reason, and tell the person who looks after PressPlay if it keeps happening. A helper that stopped because of the spending limit starts again when the limit resets.</li>
          <li><strong>Points Catch-Up.</strong> A once-a-day job, after midnight Mountain time, that makes sure readers&rsquo; points are right. It says when it last ran and how it went. &ldquo;Has not run yet&rdquo; is normal on a new site. A red failure is worth passing on.</li>
          <li><strong>AI Spend This Month.</strong> How much of the monthly AI spending limit your newsroom has used, as a bar, with how many calls were made. When the bar is full, the AI stops drafting until the month turns over. The month is counted in UTC, which is a few hours different from Mountain time.</li>
          <li><strong>Setup Check.</strong> A list of the things the site needs to work, each marked as set, missing or readable. A red line says what stops working because of it. You cannot fix these in the admin: pass the line on to the person who looks after PressPlay. Reading it costs nothing, so look whenever something seems off.</li>
        </ul>
      </section>

      <section className="dash-section" id="normal-day" aria-labelledby="help-normal-day">
        <h2 id="help-normal-day">A normal day</h2>
        <ol>
          <li>Open <strong>Dashboard</strong>. Look for red lines in the admin-only boxes.</li>
          <li>Open <strong>Today&rsquo;s Five</strong> and choose the day&rsquo;s five stories.</li>
          <li>Open <strong>Games</strong> from Drafts Waiting. Check each draft, fix mistakes, and publish the good ones.</li>
          <li>Open <strong>Newsletter Draft</strong> to copy the day&rsquo;s email.</li>
          <li>If Results Due is not zero, choose <strong>Record Results</strong> and enter what happened.</li>
          <li>Check <strong>Community Events</strong> and <strong>Reader Questions</strong> for anything waiting.</li>
        </ol>
        <p>You do not have to do everything every day. Now and then, also look at <strong>Users</strong> to make sure only the right people have access. Remember that an admin set up when the site was installed may not appear in that list.</p>
      </section>

      <section className="dash-section" id="staff" aria-labelledby="help-staff">
        <h2 id="help-staff">Managing staff (Users)</h2>
        <p>Open <strong>Users</strong>. The list shows the staff members who were invited, with their email, role, state and the date they were added. An admin who was set up when the site was installed may not be listed. That person cannot be changed or removed here, and the person who looks after PressPlay handles their access. The state is <strong>Invited</strong> until they first sign in, then <strong>Active</strong>. You can search and sort the list.</p>
        <h3>Invite someone</h3>
        <ol>
          <li>At the bottom of the Users page, under <strong>Invite Someone</strong>, type their email.</li>
          <li>Choose their role, Editor or Admin. Editor is the safer choice if you are unsure: you can change it later.</li>
          <li>Choose <strong>Send Invite</strong>. A message says the invite was sent, or says what went wrong.</li>
        </ol>
        <p>If the person already has a player account, they get an email too. They become staff once they follow its link and choose a new password. If you invite someone whose invite is still waiting, the email is sent again. For a brand new person the role stays as it was. If the person already had an account, the new invite replaces the waiting role with whatever the Role box shows, and that box starts on Editor. So pick the role you intend every time you invite. If they are already on staff, the screen tells you to use the role box instead.</p>
        <h3>Change a role</h3>
        <ol>
          <li>Find the person in the list. In their Actions, pick Editor or Admin in the Role box.</li>
          <li>Choose <strong>Change</strong>. Nothing happens until you choose it.</li>
        </ol>
        <p>You cannot change your own role, and the screen will not let you change the last admin, so the site always has one. A message explains if a change is refused.</p>
        <h3>Remove someone&rsquo;s access</h3>
        <ol>
          <li>Choose the red person icon in their row. A question asks you to confirm, naming them.</li>
          <li>Choose <strong>Remove Access</strong>.</li>
        </ol>
        <p>Every admin page then refuses them. Their account stays, and you can invite them again later. You cannot remove your own access.</p>
        <h3>Accounts With No Access</h3>
        <p>Below the staff list, this table holds sign-in accounts that are not staff and not players, such as someone whose access was removed. They show on no other page, and their email cannot register again until the account is removed here. The State says why each is here:</p>
        <ul>
          <li><strong>No access.</strong> A former staff member, or an account with no role.</li>
          <li><strong>Invite waiting.</strong> Someone invited who has not accepted. Removing the account cancels the invite.</li>
          <li><strong>Registration not finished.</strong> Someone who started registering as a player and stopped. Removing the account ends that.</li>
        </ul>
        <p>To clear one, choose the red bin icon in its row and then <strong>Remove Account</strong>. The question names the email and warns you if the account has saved answers, points or badges. <strong>This deletes the account for good and cannot be undone.</strong> That email can then register again. If nothing is hidden, the page says so.</p>
      </section>

      <section className="dash-section" id="players" aria-labelledby="help-players">
        <h2 id="help-players">Managing players (Players)</h2>
        <p>Open <strong>Players</strong> to see the people who registered to play, with their name, email, when they joined and when they last signed in. Staff never show here: they are on Users.</p>
        <ul>
          <li><strong>Search.</strong> Type part of a name or email in Search Players and choose <strong>Search</strong>. Choose <strong>Clear</strong> to see everyone again.</li>
          <li><strong>Block.</strong> Choose <strong>Block</strong> in a player&rsquo;s row. They can no longer sign in, and their row says &ldquo;(blocked).&rdquo; Their points and history are kept.</li>
          <li><strong>Unblock.</strong> Choose <strong>Unblock</strong> in a blocked player&rsquo;s row. They can sign in again.</li>
          <li><strong>Remove.</strong> Choose the red bin icon, then <strong>Remove Player</strong> in the question that opens. <strong>Their account and everything saved with it are deleted for good. This cannot be undone.</strong> If you only want to stop someone from signing in, block them instead.</li>
        </ul>
        <p>A message at the top says whether each change worked.</p>
      </section>

      <section className="dash-section" id="subscribers" aria-labelledby="help-subscribers">
        <h2 id="help-subscribers">Newsletter subscribers (Subscribers)</h2>
        <p>Open <strong>Subscribers</strong> to see readers who joined the newsletter list from a Newsletter Signup block on a page. Each row shows the email, when they signed up, the page they used and the consent wording they saw. PressPlay does not send the newsletter itself.</p>
        <ul>
          <li><strong>Read the list.</strong> Newest first. Use the search box and the column headings to find someone.</li>
          <li><strong>Download it.</strong> Choose <strong>Download CSV</strong> to get the list as a file that opens in a spreadsheet. The button shows only when the list is not empty. The file holds readers&rsquo; email addresses, so keep it somewhere private.</li>
          <li><strong>Remove an address.</strong> Choose the red bin icon in its row, then <strong>Remove Subscriber</strong>. <strong>The address is deleted for good and cannot be brought back.</strong> It will not be in your next download. The reader can sign up again later.</li>
        </ul>
      </section>

      <section className="dash-section" id="other-screens" aria-labelledby="help-other-screens">
        <h2 id="help-other-screens">Every other screen</h2>
        <p>In the order of the menu. For fuller steps on any of these, open the <Link href="/help/publishers">Publisher Manual</Link>.</p>
        <ul>
          <li><strong>Dashboard.</strong> See above.</li>
          <li><strong>Today&rsquo;s Five.</strong> Pick the day&rsquo;s five top stories, one for each numbered slot, then choose <strong>Save</strong>. Use each story once.</li>
          <li><strong>Newsletter Draft.</strong> Builds the day&rsquo;s email from Today&rsquo;s Five. Choose <strong>Copy as Email HTML</strong> or <strong>Copy as Plain Text</strong> and paste it into your email tool. Changes here are not saved.</li>
          <li><strong>Stories.</strong> The best-scoring stories of the last 48 hours. Choose <strong>Hide</strong> to take one off the public site, and <strong>Unhide</strong> to put it back.</li>
          <li><strong>Sources.</strong> The news feeds PressPlay reads and whether each is still producing stories. It only shows things.</li>
          <li><strong>Missed Stories.</strong> Pick a local outlet to see which events other outlets covered that it did not. Treat it as a hint, not proof.</li>
          <li><strong>Reader Clicks.</strong> How many readers PressPlay sent to each outlet in the last 30 days, and which stories they clicked.</li>
          <li><strong>Games.</strong> Every game, newest first. Open one to fix it, then <strong>Save</strong> and <strong>Publish</strong>. <strong>Draft Now</strong> asks the AI for a new draft and uses part of the monthly AI spending limit, so press it only when you need a draft. <strong>Unpublish</strong> takes a game off the public site. <strong>Retire</strong> retires a game for good, and asks first.</li>
          <li><strong>Train the AI.</strong> Rate drafts <strong>Good</strong> or <strong>Needs Work</strong> so tomorrow&rsquo;s drafts improve, and manage the lessons the AI has learned. <strong>Delete</strong> on a lesson removes it for good and cannot be undone. To stop a lesson from being used, turn it off instead, which can be reversed.</li>
          <li><strong>Pages.</strong> Build simple public pages from blocks. Choose <strong>Save</strong> before anything else, because leaving the screen loses unsaved changes. <strong>Publish</strong> puts the page at its address.</li>
          <li><strong>Community Events.</strong> Events readers sent in. Choose <strong>Approve</strong> to show one on the Events page, or <strong>Decline</strong> to keep it off.</li>
          <li><strong>Reader Questions.</strong> Questions and story ideas readers sent in. Set each to New, Following Up or Closed and choose <strong>Change</strong>. Nothing is sent back to the reader, so reply from your own email.</li>
          <li><strong>Users, Players, Subscribers.</strong> Covered above.</li>
        </ul>
      </section>

      <section className="dash-section" id="questions" aria-labelledby="help-questions">
        <h2 id="help-questions">Common questions</h2>
        <h3>Someone sees &ldquo;Admins only.&rdquo;</h3>
        <p>They are signed in as an editor, and that screen is for admins. If they should have it, change their role on the Users page.</p>
        <h3>Someone sees &ldquo;Your account has no staff role.&rdquo;</h3>
        <p>They are signed in but were never invited, or their access was removed. Invite them from the Users page. If their access was removed, they may be listed under Accounts With No Access, which you can leave alone.</p>
        <h3>Someone did not get their invite email.</h3>
        <p>Ask them to check their spam folder. Then invite the same address again, and pick the role you intend in the Role box, because it starts on Editor and the new invite can replace the earlier role.</p>
        <h3>A screen says &ldquo;Query Failed&rdquo; or &ldquo;Supabase Is Not Connected.&rdquo;</h3>
        <p>The screen could not read its data, and it shows that instead of an empty list so you do not mistake it for &ldquo;nothing here.&rdquo; Try again in a minute. If it keeps happening, tell the person who looks after PressPlay.</p>
        <h3>Which actions cannot be undone?</h3>
        <ul>
          <li>Removing an account under Accounts With No Access.</li>
          <li>Removing a player.</li>
          <li>Removing a subscriber.</li>
          <li>Retiring a game.</li>
          <li>Deleting a lesson in Train the AI.</li>
        </ul>
        <p>Each asks you to confirm first. Blocking a player, removing someone&rsquo;s staff access and unpublishing a game can all be reversed.</p>
        <h3>Where do editors find their help?</h3>
        <p>In the <Link href="/help/publishers">Publisher Manual</Link>. Players have <Link href="/help">Player Help</Link>.</p>
      </section>
    </main>
  );
}

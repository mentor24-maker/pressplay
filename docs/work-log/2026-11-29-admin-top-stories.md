## 2026-11-29 — Add a protected admin page listing today's top stories (#23)

PressPlay now has a private page at `/admin` where Dane can see the
strongest recent stories before choosing Today's Five. It lists up to 50
stories published in the last 48 hours, highest score first, each with its
headline, outlet, category, score, and how many different outlets are
covering the same event. That last number counts outlets, not articles: two
pieces from the same outlet on one event count once.

The page is locked. The browser shows its usual password box, and the
password is a new server-only setting, `ADMIN_SECRET`. If that setting is
missing, the page stays shut rather than open, so forgetting it can never
expose anything. The lock sits only in front of `/admin`; the public home
page and the timed jobs are untouched.

It only reads. It never looks at the private article text or the fact
sheets, and nothing on it changes the database. Picking Today's Five comes
later. Once this is live, Dane adds the `ADMIN_SECRET` value in Vercel.

## 2026-11-28 — Match robots.txt rules on the reader name before the slash (#14)

News sites publish a robots.txt file saying which pages robots may read, and they can write rules just for PressPlay's reader. Some sites write our reader's name with a version number on it, like `PressPlayToday/0.1`. PressPlay only recognised the bare name, so it ignored those rules and followed the general ones instead — meaning a site could ask us to stay out of a section and we would not have noticed.

Now PressPlay looks only at the name before the slash, in any mix of capitals, so `PressPlayToday/0.1`, `pressplaytoday/2.0` and `PRESSPLAYTODAY` all count as us. Another robot's name (like `OtherBot/1.0`) or a partial name (`pressplay`) still does not. New tests check both directions.

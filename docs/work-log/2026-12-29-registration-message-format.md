## 2026-12-29 — Fix orphaned words and button overlap on registration message (#137)

The first thing a new player sees after registering is a small "You're registered" card. The last word of a line could sit alone underneath ("Earth!", "in."), and the Press Play button covered the bottom of the text above it. Text in these cards now wraps into even lines, and the button has its own space. The card shown for an expired password reset link had the same button problem and is fixed too. Only the styling changed.

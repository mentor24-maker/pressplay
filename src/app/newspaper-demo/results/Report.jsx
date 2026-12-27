/** One report: five figures, players per day, and the same days as a table (PP-90). The real count and the example month both use it, so the example shows nothing PressPlay does not measure. */
const n = (x) => x.toLocaleString("en-US");
const shortDay = (d) => d.label ?? new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** A percentage of a handful of people misleads, so small counts say "of 3 players". */
const share = (part, whole) => (whole >= 20 ? `${Math.round((part / whole) * 100)}% of players` : `of ${n(whole)} ${whole === 1 ? "player" : "players"}`);

export default function Report({ report, name }) {
  const { readers, players, finished, cameBack, toStory, daily } = report;
  const tiles = [
    ["Players", players, "started the quiz"],
    ["Finished", finished, share(finished, players)],
    ["Came back", cameBack, `${share(cameBack, players)}, on another day`],
    ["Back to the story", toStory, share(toStory, players)],
    ["Opened the page", readers, "with or without playing"],
  ];
  const top = Math.max(1, ...daily.map((d) => d.players));
  return (
    <>
      <dl className="pr-tiles">
        {tiles.map(([label, value, note]) => (
          <div key={label}><dt>{label}</dt><dd><strong>{n(value)}</strong><span>{note}</span></dd></div>
        ))}
      </dl>
      <h3>Players per day</h3>
      <div className="pr-chart" role="img" aria-label={`Players per day for ${name}. The most in one day was ${n(Math.max(...daily.map((d) => d.players)))}. The table below lists every day.`}>
        <span className="pr-top">{n(top)}</span>
        <div className="pr-bars">
          {daily.map((d, i) => (
            <div key={i} className={`pr-day${i > daily.length - 6 ? " late" : i < 5 ? " early" : ""}`} data-tip={`${shortDay(d)}: ${n(d.players)} ${d.players === 1 ? "player" : "players"}`}>
              {d.players > 0 && <i style={{ height: `${(d.players / top) * 100}%` }} />}
            </div>
          ))}
        </div>
        <p className="pr-axis"><span>{shortDay(daily[0])}</span><span>{shortDay(daily.at(-1))}</span></p>
      </div>
      <details className="pr-table">
        <summary>Show the days as a table</summary>
        <table>
          <thead><tr><th scope="col">Day</th><th scope="col">Players</th></tr></thead>
          <tbody>{daily.map((d, i) => <tr key={i}><td>{shortDay(d)}</td><td>{n(d.players)}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}

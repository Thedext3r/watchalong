const ROW_A = [
  ["🏆", "Esports finals"],
  ["📡", "Live streams"],
  ["🎬", "Premieres"],
  ["🚀", "Launch events"],
  ["🎤", "Music drops"],
  ["⚽", "Match day"],
  ["🎮", "Game reveals"],
];
const ROW_B = [
  ["🛰️", "Rocket launches"],
  ["🎙️", "Podcasts"],
  ["📚", "Study sessions"],
  ["🍿", "Watch-alongs"],
  ["🎨", "Creator streams"],
  ["🧑‍🍳", "Cook-alongs"],
  ["🗳️", "Election nights"],
];

function Row({ items, reverse }: { items: string[][]; reverse?: boolean }) {
  const doubled = [...items, ...items];
  return (
    <div className="group flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
      <div
        className={`flex shrink-0 gap-4 pr-4 motion-safe:animate-[marquee_40s_linear_infinite] group-hover:[animation-play-state:paused] ${
          reverse ? "[animation-direction:reverse]" : ""
        }`}
      >
        {doubled.map(([e, t], i) => (
          <span
            key={i}
            className="inline-flex items-center gap-2.5 rounded-full bg-card px-5 py-3 text-[17px] font-semibold whitespace-nowrap shadow-apple ring-1 ring-black/5 dark:ring-white/10"
          >
            <span className="text-2xl">{e}</span>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Two rows of use cases sliding in opposite directions. */
export function UseCaseMarquee() {
  return (
    <section className="py-16">
      <h2 className="text-display px-5 text-center text-4xl sm:text-5xl">
        One platform. <span className="text-muted-foreground">Every kind of party.</span>
      </h2>
      <div className="mt-12 grid gap-4">
        <Row items={ROW_A} />
        <Row items={ROW_B} reverse />
      </div>
    </section>
  );
}

import { LiveRooms } from "@/components/home/live-rooms";
import { FinalCta } from "@/components/home/landing/final-cta";
import { Hero } from "@/components/home/landing/hero";
import { UseCaseMarquee } from "@/components/home/landing/marquee";
import { Nav } from "@/components/home/landing/nav";
import { ScrollWords } from "@/components/home/landing/scroll-words";
import { Showcase } from "@/components/home/landing/showcase";
import { Story } from "@/components/home/landing/story";
import { TiltTiles } from "@/components/home/landing/tilt-tiles";
import { Logo } from "@/components/site/logo";

export default function Home() {
  return (
    // overflow-x-clip (not hidden) keeps decorative glows from widening the page
    // without breaking the sticky, scroll-pinned sections.
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <Nav />
      <main className="-mt-12 flex-1">
        <Hero />
        <LiveRooms />
        <Showcase />
        <ScrollWords />
        <Story />
        <UseCaseMarquee />
        <TiltTiles />
        <FinalCta />
      </main>
      <footer className="border-t border-separator/50">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Logo className="text-foreground" />
            <span>
              Created by <span className="font-medium text-foreground">Ayoghee</span>.
            </span>
          </div>
          <p>Not affiliated with YouTube. Videos play in YouTube&apos;s official embedded player.</p>
        </div>
      </footer>
    </div>
  );
}

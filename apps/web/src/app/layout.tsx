import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { ErrorReporter } from "@/components/site/error-reporter";
import { ThemeProvider } from "@/components/site/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSiteUrl } from "@/lib/room-meta";
import "./globals.css";

// SF Pro is used on Apple devices; Inter is the closest match everywhere else.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const SITE_TITLE = "Syncd: watch parties for YouTube, Twitch and Kick";
const SITE_DESC =
  "Create a room, share the link, and watch YouTube, Twitch, and Kick with friends in perfect sync, with a shared queue, live chat and voice. Free, no sign-up.";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: { default: SITE_TITLE, template: "%s · Syncd" },
  description: SITE_DESC,
  openGraph: {
    type: "website",
    siteName: "Syncd",
    title: SITE_TITLE,
    description: SITE_DESC,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESC,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} h-full`}>
      <body className="min-h-full bg-background text-foreground">
        <ErrorReporter />
        <ThemeProvider>
          <TooltipProvider delayDuration={400}>
            {children}
            <Toaster position="top-center" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

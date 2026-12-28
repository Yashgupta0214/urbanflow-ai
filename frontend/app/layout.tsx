import type { Metadata } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { Providers } from "./providers";
import { TopNav } from "@/components/ui/TopNav";

export const metadata: Metadata = {
  title: "UrbanFlow AI — Intelligent Urban Traffic Command Centre",
  description: "One Connected City. Smarter Signals. Faster Emergency Response.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-uf-bg text-uf-text antialiased">
        <Providers>
          <div className="flex h-screen flex-col">
            <TopNav />
            <main className="relative flex-1 overflow-auto">{children}</main>
          </div>
        </Providers>
      </body>
    </html>
  );
}

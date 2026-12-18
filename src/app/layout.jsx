import "./globals.css";
import { Inter } from "next/font/google";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

const body = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });

export const metadata = {
  title: "PressPlay Today — Where the News Becomes a Game",
  description: "Discover the stories capturing attention. Play them.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${body.variable}`}>
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}

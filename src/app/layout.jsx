import "./globals.css";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

const disp = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-disp", display: "swap" });
const body = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });

export const metadata = {
  title: "PressPlay Today — Where the News Becomes a Game",
  description: "Discover the stories capturing attention. Play them.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${disp.variable} ${body.variable}`}>
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}

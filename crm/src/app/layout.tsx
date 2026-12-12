import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Montserrat, JetBrains_Mono } from "next/font/google";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

const brandBody = Inter({
  variable: "--font-brand-body",
  subsets: ["latin"],
});

const brandHeading = Montserrat({
  variable: "--font-brand-heading",
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
});

const brandMono = JetBrains_Mono({
  variable: "--font-brand-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "JMDeLoCoaching — Coaching Workspace",
  description: "Client, training program, scheduling, and billing workspace for JMDeLoCoaching (@delo_lifts).",
  applicationName: "JMDeLoCoaching",
  icons: { apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }] },
  appleWebApp: { capable: true, title: "JMDeLo", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#123B30",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${brandBody.variable} ${brandHeading.variable} ${brandMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}

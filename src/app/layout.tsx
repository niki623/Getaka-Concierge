import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Getaka Concierge",
  description: "Staff-facing inquiry intake and configuration workbench"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

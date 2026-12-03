import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Premia Academy · School Transport",
  description: "Operated by Goutham Transport Solutions LLP",
  icons: { icon: "/premia-logo.png" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}

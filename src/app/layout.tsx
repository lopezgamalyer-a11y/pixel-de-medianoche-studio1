import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Oswald, Playfair_Display } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const oswald = Oswald({
  variable: "--font-oswald",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  style: ["normal", "italic"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pixel de Medianoche Studio — Producción Noir 9:16 Local-First",
  description:
    "PWA local-first para crear series verticales 9:16 de terror y suspenso estilo novela gráfica noir de los 90. Director IA, Posta Multi-IA, Estudio de Voz Masculina Grave ES-419 y Editor 35mm.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Pixel de Medianoche",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#08090C",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es-419"
      className={`${inter.variable} ${oswald.variable} ${playfair.variable} ${jetbrains.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#08090C] text-[#F2EFE9] selection:bg-[#FFD400] selection:text-[#08090C]">
        <div className="noir-grain-overlay" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Instrument_Sans, Plus_Jakarta_Sans } from "next/font/google";
import { brand } from "@/brand.config";
import { DEFAULT_SHARE_IMAGE, JsonLd, SITE_URL } from "@/lib/seo";
import { Toaster } from "@/components/toast";
import { AppBackButton, PwaRegister } from "@/components/app-install";
import { GoogleAnalyticsConsent } from "@/components/google-analytics-consent";
import "./globals.css";

const sans = Instrument_Sans({
  subsets: ["latin"],
  variable: "--rn-font-sans",
  display: "swap",
});

const display = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--rn-font-display",
  weight: ["600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "HMO Rooms & Supported Accommodation UK | RoomsNow", template: `%s | ${brand.name}` },
  description: brand.description,
  applicationName: brand.name,
  // Set GOOGLE_SITE_VERIFICATION / BING_SITE_VERIFICATION on Render to verify
  // the site in Search Console or Bing Webmaster Tools from any account.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
  },
  appleWebApp: { capable: true, title: brand.shortName, statusBarStyle: "default" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  openGraph: {
    type: "website",
    siteName: brand.name,
    locale: "en_GB",
    url: SITE_URL,
    title: "HMO Rooms & Supported Accommodation UK | RoomsNow",
    description: brand.description,
    images: [DEFAULT_SHARE_IMAGE],
  },
  twitter: { card: "summary_large_image", title: "HMO Rooms & Supported Accommodation UK | RoomsNow", description: brand.description, images: [DEFAULT_SHARE_IMAGE.url] },
};

export const viewport: Viewport = {
  themeColor: "#1666AA",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("roomsnow-theme");document.documentElement.dataset.theme=t==="dark"||t==="light"?t:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}catch(e){document.documentElement.dataset.theme="light"}`,
          }}
        />
      </head>
      <body>
        <JsonLd
          data={[
            {
              "@context": "https://schema.org",
              "@type": "Organization",
              "@id": `${SITE_URL}/#organisation`,
              name: brand.name,
              url: SITE_URL,
              email: brand.supportEmail,
              logo: `${SITE_URL}/brand/roomsnow-logo-fullcolor.svg`,
            },
            {
              "@context": "https://schema.org",
              "@type": "WebSite",
              "@id": `${SITE_URL}/#website`,
              name: brand.name,
              url: SITE_URL,
              publisher: { "@id": `${SITE_URL}/#organisation` },
              potentialAction: {
                "@type": "SearchAction",
                target: `${SITE_URL}/search?where={search_term_string}`,
                "query-input": "required name=search_term_string",
              },
            },
          ]}
        />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
        >
          Skip to content
        </a>
        {children}
        <Toaster />
        <PwaRegister />
        <AppBackButton />
        <Suspense fallback={null}>
          <GoogleAnalyticsConsent />
        </Suspense>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/layout/AppShell";
import { AuthProvider } from "@/hooks/useAuth";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: "#FFFFFF",
}

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: {
    template: '%s | MedAdapt AI',
    default: 'MedAdapt AI - Clinical Decision Support System',
  },
  description: "AI-powered clinical decision support system for chest X-ray analysis and diagnostic assistance for medical professionals",
  keywords: ["X-ray analysis", "AI diagnostics", "clinical decision support", "medical imaging", "pneumonia detection", "COVID-19 detection"],
  authors: [{ name: "MedAdapt AI Team" }],
  category: "Healthcare",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://medadapt-ai.example.com/',
    siteName: 'MedAdapt AI',
    title: 'MedAdapt AI - Clinical Decision Support System',
    description: 'AI-powered clinical decision support system for chest X-ray analysis',
    images: [
      {
        url: '/logo3.png',
        width: 1200,
        height: 630,
        alt: 'MedAdapt AI Logo',
      }
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MedAdapt AI - Clinical Decision Support System',
    description: 'AI-powered clinical decision support system for chest X-ray analysis',
    images: ['/logo3.png'],
  },
  icons: {
    icon: '/favicon.ico',
    apple: '/logo3.png',
  },
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Theme initialization script — defaults to light enterprise theme unless reading-room dark mode is saved */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var saved = localStorage.getItem('theme');
                  if (saved === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                } catch (err) { }
              })();
            `,
          }}
        />
        {/* Preload critical assets */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <meta name="theme-color" content="#FFFFFF" />
      </head>
      <body className="min-h-screen">
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "TRIAXIS-MOF — Insightful MOF Screener",
  description: "Advanced MOF Analysis and Screening Platform",
  icons: {
    icon: "/triaxismof.svg",
  },
};

const extensionCleanupScript = `(function(){try{var a=['bis_skin_checked','bis_register'],c=0,m=2000;function s(e){if(!e||e.nodeType!==1||c>=m)return;for(var i=0;i<a.length;i++){if(e.hasAttribute(a[i])){e.removeAttribute(a[i]);c++;}}}function w(){var n=document.querySelectorAll('[bis_skin_checked],[bis_register]');for(var i=0;i<n.length;i++)s(n[i]);}w();var o=new MutationObserver(function(l){for(var i=0;i<l.length;i++)s(l[i].target);});o.observe(document.documentElement,{attributes:true,subtree:true,attributeFilter:a});document.addEventListener('DOMContentLoaded',w,{once:true});window.addEventListener('load',function(){w();setTimeout(function(){o.disconnect();},2000);},{once:true});}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: extensionCleanupScript }} />
        {/* 3Dmol.js for molecular visualization */}
        <script 
          src="https://3Dmol.csb.pitt.edu/build/3Dmol-min.js"
          async
        />
      </head>
      <body suppressHydrationWarning className="min-h-full flex flex-col font-sans bg-[#F7F9FC] text-slate-900 selection:bg-blue-100 selection:text-blue-900">{children}</body>
    </html>
  );
}

import { Suspense, lazy, type ReactNode } from "react";
import { createHashRouter } from "react-router-dom";
import { RouteErrorState } from "@/components/common/RouteErrorState";
import { AppLayout } from "@/components/layout/AppLayout";
import DashboardPage from "@/pages/DashboardPage";
import DeveloperToolsPage from "@/pages/DeveloperToolsPage";
import HashCheckerPage from "@/pages/HashCheckerPage";
import ImageConverterPage from "@/pages/ImageConverterPage";
import NetworkToolkitPage from "@/pages/NetworkToolkitPage";
import PDFToolsPage from "@/pages/PDFToolsPage";
import SettingsPage from "@/pages/SettingsPage";
import TextUtilitiesPage from "@/pages/TextUtilitiesPage";
import YouTubeDownloaderPage from "@/pages/YouTubeDownloaderPage";
import type { RouteHandle } from "@/types/navigation";

const loadQrGeneratorPage = () => import("@/pages/QRGeneratorPage");
const QRGeneratorPage = lazy(loadQrGeneratorPage);

// Preload heavy QR module during idle time so navigating to it feels instant.
if (typeof window !== "undefined") {
  const scheduleIdle =
    window.requestIdleCallback ??
    ((cb: () => void) => window.setTimeout(cb, 800));
  scheduleIdle(() => {
    void loadQrGeneratorPage();
  });
}

function handle(title: string, subtitle?: string): RouteHandle {
  return { title, subtitle };
}

function withSuspense(node: ReactNode) {
  return (
    <Suspense
      fallback={
        <div className="surface-panel p-4">
          <div className="text-xs font-medium text-(--text-muted)">Loading module</div>
          <div className="mt-1.5 text-base font-semibold text-(--text-primary)">Preparing Forion...</div>
          <div className="mt-1 text-xs text-(--text-secondary)">Loading the page module.</div>
        </div>
      }
    >
      {node}
    </Suspense>
  );
}

export const router = createHashRouter([
  {
    path: "/",
    element: <AppLayout />,
    errorElement: <RouteErrorState />,
    children: [
      {
        index: true,
        element: <DashboardPage />,
        handle: handle(
          "Dashboard",
          "Quick access to every desktop utility.",
        ),
      },
      {
        path: "qr-generator",
        element: withSuspense(<QRGeneratorPage />),
        handle: handle(
          "QR Generator",
          "Create QR codes for URLs, text, Wi-Fi, WhatsApp, email, and contacts.",
        ),
      },
      {
        path: "image-converter",
        element: <ImageConverterPage />,
        handle: handle(
          "Image Converter",
          "Convert images in batches with format, quality, and output folder controls.",
        ),
      },
      {
        path: "pdf-tools",
        element: <PDFToolsPage />,
        handle: handle(
          "PDF Tools",
          "Merge, split, and create PDFs from local images.",
        ),
      },
      {
        path: "text-utilities",
        element: <TextUtilitiesPage />,
        handle: handle(
          "Text Utilities",
          "Format, encode, decode, and clean up text with input-output panels.",
        ),
      },
      {
        path: "hash-checker",
        element: <HashCheckerPage />,
        handle: handle(
          "Hash Checker",
          "Verify file integrity with MD5, SHA1, and SHA256.",
        ),
      },
      {
        path: "network-toolkit",
        element: <NetworkToolkitPage />,
        handle: handle(
          "Network Toolkit",
          "Check local IP, DNS, ping, ports, and HTTP status.",
        ),
      },
      {
        path: "developer-tools",
        element: <DeveloperToolsPage />,
        handle: handle(
          "Advanced Tools",
          "Tools for UUIDs, timestamps, regex, JWTs, and color conversion.",
        ),
      },
      {
        path: "youtube-downloader",
        element: <YouTubeDownloaderPage />,
        handle: handle(
          "YouTube Downloader",
          "Download video or audio from YouTube with yt-dlp.",
        ),
      },
      {
        path: "settings",
        element: <SettingsPage />,
        handle: handle(
          "Settings",
          "Customize appearance, output folders, and app preferences.",
        ),
      },
    ],
  },
]);

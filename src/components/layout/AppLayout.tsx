import { MotionConfig } from "framer-motion";
import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useAppBootstrap } from "@/hooks/useAppBootstrap";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppSidebar } from "@/components/layout/AppSidebar";

export function AppLayout() {
  const bootstrap = useAppBootstrap();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-(--app-bg) text-(--text-primary)">
        <div className="relative flex min-h-screen">
          <AppSidebar bootstrap={bootstrap} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
          {sidebarOpen ? (
            <button
              type="button"
              className="fixed inset-0 z-30 bg-black/50 lg:hidden"
              aria-label="Close sidebar overlay"
              onClick={() => setSidebarOpen(false)}
            />
          ) : null}
          <div className="relative z-10 flex min-h-screen min-w-0 flex-1 flex-col">
            <AppHeader bootstrap={bootstrap} onOpenSidebar={() => setSidebarOpen(true)} />
            <main className="min-w-0 flex-1 px-3.5 py-3.5 sm:px-4 lg:px-5 lg:py-4">
              <Outlet context={bootstrap} />
            </main>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}

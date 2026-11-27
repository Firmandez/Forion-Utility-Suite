import { X } from "lucide-react";
import { useEffect } from "react";
import { NavLink } from "react-router-dom";
import forionLogo from "@/assets/forion-logo.png";
import { navGroups } from "@/data/navigation";
import { cn } from "@/lib/utils";
import type { AppBootstrapState } from "@/types/app";

interface AppSidebarProps {
  bootstrap: AppBootstrapState;
  open: boolean;
  onClose: () => void;
}

export function AppSidebar({ bootstrap, open, onClose }: AppSidebarProps) {
  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex w-[232px] flex-col border-r bg-(--surface-1) p-3.5 transition-transform duration-200 lg:static lg:translate-x-0",
        open ? "translate-x-0" : "-translate-x-full",
      )}
    >
      <div className="mb-4 flex items-center justify-between gap-3 lg:mb-5">
        <div className="flex items-center gap-2.5">
          <img
            src={forionLogo}
            alt="Forion Utility Suite logo"
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-lg object-cover"
          />
          <div className="min-w-0 text-[13px] font-semibold leading-tight text-(--text-primary)">
            Forion Utility Suite
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border p-2 text-(--text-muted) hover:bg-(--surface-hover) hover:text-(--text-primary) lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="size-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-3 overflow-y-auto pr-1" aria-label="Tool categories">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="mb-1.5 px-2 text-[11px] font-semibold text-(--text-muted)">{group.label}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        "group flex min-h-11 items-center gap-2.5 rounded-lg border px-2 py-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--accent) lg:min-h-0",
                        isActive
                          ? "border-(--accent) bg-(--accent-surface) text-(--text-primary)"
                          : "border-transparent text-(--text-secondary) hover:bg-(--surface-hover) hover:text-(--text-primary)",
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon
                          className={cn(
                            "size-4 shrink-0",
                            isActive ? "text-(--accent-text)" : "text-(--text-muted) group-hover:text-(--text-primary)",
                          )}
                          aria-hidden="true"
                        />
                        <div className="text-[13px] font-medium">{item.title}</div>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="mt-4 px-2 font-mono text-xs tabular-nums text-(--text-muted)">
        v{bootstrap.data.version}
      </div>
    </aside>
  );
}

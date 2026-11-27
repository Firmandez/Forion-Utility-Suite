import { LoaderCircle, type LucideIcon } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "secondary" | "ghost" | "outline";
type ButtonSize = "sm" | "md" | "lg" | "icon";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leadingIcon?: LucideIcon;
}

const variantClassMap: Record<ButtonVariant, string> = {
  primary:
    "border-transparent bg-(--primary) text-(--on-primary) hover:brightness-95",
  secondary:
    "border-transparent bg-(--secondary) text-(--on-secondary) hover:brightness-110",
  ghost:
    "border-transparent bg-transparent text-(--text-secondary) hover:bg-(--surface-hover) hover:text-(--text-primary)",
  outline:
    "border-(--border-subtle) bg-transparent text-(--text-primary) hover:border-(--border-strong) hover:bg-(--surface-hover)",
};

const sizeClassMap: Record<ButtonSize, string> = {
  sm: "h-10 min-h-11 px-3 text-xs lg:h-8 lg:min-h-0 lg:px-2.5",
  md: "h-10 min-h-11 px-3.5 text-[13px] lg:h-9 lg:min-h-0 lg:px-3",
  lg: "h-11 min-h-11 px-4 text-sm lg:h-10 lg:min-h-0",
  icon: "h-10 w-10 min-h-11 min-w-11 px-0 lg:h-9 lg:w-9 lg:min-h-0 lg:min-w-0",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = "primary",
    size = "md",
    loading = false,
    leadingIcon: LeadingIcon,
    children,
    disabled,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-semibold transition duration-200 outline-none focus-visible:ring-2 focus-visible:ring-(--accent) disabled:cursor-not-allowed disabled:opacity-60",
        variantClassMap[variant],
        sizeClassMap[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : LeadingIcon ? <LeadingIcon className="size-4" /> : null}
      {size !== "icon" ? <span>{children}</span> : children}
    </button>
  );
});

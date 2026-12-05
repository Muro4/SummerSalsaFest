import { Link } from "@/routing";
import { Loader2 } from "lucide-react";

export default function Button({
  children,
  onClick,
  href,
  type = "button",
  variant = "primary",
  size = "md",
  icon: Icon,
  iconPosition = "left",
  isLoading = false,
  disabled = false,
  className = "",
  title,
  ...rest // aria-* and other native attributes
}) {
  const baseStyles = "inline-flex items-center justify-center gap-2 font-montserrat font-black uppercase whitespace-nowrap select-none outline-none focus-visible:ring-2 focus-visible:ring-salsa-pink focus-visible:ring-offset-2 transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100";

  // --- SIZES ---
  const sizes = {
    sm: "min-h-10 py-2 px-4 text-xs rounded-xl tracking-[0.12em]",
    md: "min-h-11 py-3 px-6 text-xs rounded-2xl tracking-[0.12em]",
    lg: "min-h-14 py-4 px-8 text-sm rounded-2xl tracking-[0.12em]",
    icon: "p-2 rounded-xl",
    sliderTab: "w-full py-3 text-xs rounded-xl tracking-[0.1em]",
    subSliderTab: "w-full py-2 text-[11px] rounded-[10px] tracking-[0.1em]",
  };

  // --- VARIANTS ---
  const variants = {
    primary: "bg-salsa-pink-deep text-white shadow-[0_6px_16px_-8px_rgba(208,58,120,0.7)] hover:bg-salsa-pink-deeper hover:shadow-[0_10px_22px_-10px_rgba(208,58,120,0.8)]",
    secondary: "bg-slate-900 text-white shadow-[0_6px_16px_-8px_rgba(15,23,42,0.6)] hover:bg-slate-700",
    ghost: "bg-transparent text-slate-600 hover:text-slate-900",
    outline: "bg-transparent border-2 border-slate-300 text-slate-900 hover:border-slate-900",
    danger: "bg-red-50 text-red-600 hover:bg-red-600 hover:text-white",
    dangerSolid: "bg-red-600 text-white hover:bg-red-700",
    actionIcon: "bg-transparent text-slate-800 hover:bg-slate-50 hover:text-salsa-pink",
  };

  const combinedClasses = `${baseStyles} ${sizes[size]} ${variants[variant]} ${className}`;

  const iconSize = size === "subSliderTab" ? 14 : 16;
  const content = (
    <>
      {isLoading && <Loader2 size={iconSize} className="animate-spin" />}
      {!isLoading && Icon && iconPosition === "left" && <Icon size={iconSize} />}
      {children}
      {!isLoading && Icon && iconPosition === "right" && <Icon size={iconSize} />}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={combinedClasses} title={title} {...rest}>
        {content}
      </Link>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={combinedClasses}
      title={title}
      {...rest}
    >
      {content}
    </button>
  );
}

export function BrandLogoMark({
  variant = "on-dark",
  size = 40,
}: {
  variant?: "on-dark" | "on-light";
  size?: number;
}) {
  const bg = variant === "on-dark" ? "var(--color-field-moss)" : "var(--color-field-forest)";
  const fg = variant === "on-dark" ? "var(--color-field-forest)" : "var(--color-field-mist)";
  const accent = variant === "on-dark" ? "var(--color-field-forest-raised)" : "var(--color-field-moss)";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="DeLoCo Training logo"
      className="shrink-0"
    >
      <rect width="48" height="48" rx="12" fill={bg} />
      {/* Precision barbell / strength plate frame */}
      <rect x="8.5" y="15.5" width="3.5" height="17" rx="1.2" fill={accent} />
      <rect x="13.5" y="12.5" width="3.5" height="23" rx="1.2" fill={fg} />
      <rect x="31" y="12.5" width="3.5" height="23" rx="1.2" fill={fg} />
      <rect x="36" y="15.5" width="3.5" height="17" rx="1.2" fill={accent} />
      {/* Central crossbar + architectural J·M monolith */}
      <rect x="17" y="22.25" width="14" height="3.5" fill={fg} />
      <rect x="22.25" y="14" width="3.5" height="20" rx="1" fill={fg} />
      <rect x="19.5" y="31.5" width="9" height="2.75" rx="1" fill={accent} />
    </svg>
  );
}

export function BrandWordmark({
  variant = "on-dark",
  subtitle = "@delo_lifts",
  size = 40,
}: {
  variant?: "on-dark" | "on-light";
  subtitle?: string;
  size?: number;
}) {
  const titleColor = variant === "on-dark" ? "text-field-mist" : "text-field-forest";
  const subColor = variant === "on-dark" ? "text-field-stone" : "text-field-muted";

  return (
    <div className="flex items-center gap-3">
      <BrandLogoMark variant={variant} size={size} />
      <div className="min-w-0">
        <strong className={`block truncate text-[15px] font-bold tracking-tight ${titleColor}`}>
          DeLoCo Training
        </strong>
        {subtitle && <small className={`block truncate text-xs ${subColor}`}>{subtitle}</small>}
      </div>
    </div>
  );
}

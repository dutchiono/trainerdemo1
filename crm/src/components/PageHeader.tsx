export function PageHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <header className="mb-7">
      <p className="mb-2 text-xs font-black uppercase tracking-[.18em] text-field-forest">{eyebrow}</p>
      <h1 className="text-3xl font-bold tracking-tight text-field-forest">{title}</h1>
      <p className="mt-2 text-sm text-field-muted">{description}</p>
    </header>
  );
}

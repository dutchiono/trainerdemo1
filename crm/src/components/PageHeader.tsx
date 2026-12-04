export function PageHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <header className="mb-7">
      <p className="mb-2 text-xs font-bold uppercase tracking-[.18em] text-[#6B665E]">{eyebrow}</p>
      <h1 className="text-3xl font-bold tracking-tight text-[#2A2926]">{title}</h1>
      <p className="mt-2 text-sm text-[#6B665E]">{description}</p>
    </header>
  );
}

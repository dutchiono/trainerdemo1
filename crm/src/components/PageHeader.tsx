export function PageHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <header className="mb-7">
      <p className="mb-2 text-xs font-black uppercase tracking-[.18em] text-[#237A59]">{eyebrow}</p>
      <h1 className="text-3xl font-bold tracking-tight text-[#17231F]">{title}</h1>
      <p className="mt-2 text-sm text-[#6B665E]">{description}</p>
    </header>
  );
}

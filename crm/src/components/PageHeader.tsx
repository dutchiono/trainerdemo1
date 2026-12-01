export function PageHeader({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <header className="mb-7"><p className="mb-2 text-xs font-black tracking-[.18em] text-[#5b8c3a]">{eyebrow}</p><h1 className="text-3xl font-black tracking-tight text-[#172019]">{title}</h1><p className="mt-2 text-sm text-[#667068]">{description}</p></header>;
}

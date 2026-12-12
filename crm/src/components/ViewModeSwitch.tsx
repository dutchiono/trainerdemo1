import Link from "next/link";

export function ViewModeSwitch({ clientView }: { clientView: boolean }) {
  const active = "rounded-full bg-[#2A2926] px-3.5 py-1.5 font-bold text-[#EEF0EA]";
  const inactive = "rounded-full border border-[#BDB2A1] bg-white px-3.5 py-1.5 font-bold text-[#2A2926]";
  return (
    <div className="mb-5 flex items-center justify-end gap-1.5 text-xs">
      <Link href="/" className="mr-2 font-semibold underline">Landing page</Link>
      <span className="mr-1.5 font-semibold text-[#6B665E]">View as</span>
      <form action="/api/view-mode/trainer">
        <button className={clientView ? inactive : active}>Trainer</button>
      </form>
      <form action="/api/view-mode/client">
        <button className={clientView ? active : inactive}>Client</button>
      </form>
    </div>
  );
}

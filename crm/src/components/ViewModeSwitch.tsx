import Link from "next/link";

export function ViewModeSwitch({ clientView }: { clientView: boolean }) {
  const active = "rounded-full bg-field-forest px-3.5 py-1.5 font-bold text-field-mist";
  const inactive = "rounded-full border border-field-stone bg-white px-3.5 py-1.5 font-bold text-field-forest";
  return (
    <div className="mb-5 flex items-center justify-end gap-1.5 text-xs">
      <Link href="/" className="mr-2 font-semibold underline">Landing page</Link>
      <span className="mr-1.5 font-semibold text-field-muted">View as</span>
      <form action="/api/view-mode/trainer">
        <button className={clientView ? inactive : active}>Trainer</button>
      </form>
      <form action="/api/view-mode/client">
        <button className={clientView ? active : inactive}>Client</button>
      </form>
    </div>
  );
}

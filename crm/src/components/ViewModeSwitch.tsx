export function ViewModeSwitch({ clientView }: { clientView: boolean }) {
  const active = "rounded-lg bg-[#172019] px-3 py-2 font-bold text-white";
  const inactive = "rounded-lg border border-[#a9b7aa] bg-white px-3 py-2 font-bold";
  return <div className="mb-5 flex items-center justify-end gap-1 text-sm"><span className="mr-2 text-[#667068]">View as</span><form action="/api/view-mode/trainer"><button className={clientView ? inactive : active}>Trainer</button></form><form action="/api/view-mode/client"><button className={clientView ? active : inactive}>Client</button></form></div>;
}

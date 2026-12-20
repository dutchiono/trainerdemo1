const domains = [
  { name: ".com", price: 11.17 },
  { name: ".xyz", price: 13.5 },
  { name: ".org", price: 11.2 },
  { name: ".net", price: 11.86 },
  { name: ".io", price: 50 },
];

export default function ProjectCostsPage() {
  return (
    <main className="min-h-screen bg-field-forest px-5 py-12 text-field-mist">
      <div className="mx-auto max-w-5xl">
        <p className="text-xs font-black uppercase tracking-[.18em] text-field-mist">
          Dutch Iono · project costs
        </p>
        <h1 className="mt-3 text-4xl font-black">Trainer CRM</h1>
        <p className="mt-2 max-w-3xl text-field-stone">
          Product discovery, solution design, engineering, launch, and optional services.
        </p>

        <section className="mt-8 rounded-2xl border border-field-stone/25 bg-field-forest-raised p-6">
          <p className="text-xs font-black uppercase tracking-[.14em] text-field-mist">
            Minimum engagement
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
            <strong className="text-4xl">$500</strong>
            <span className="pb-1 text-field-stone">credited toward the first 10 tracked hours</span>
          </div>
          <p className="mt-5 max-w-3xl leading-7 text-field-mist">
            A functional project normally needs at least five hours of product discovery, workflow
            analysis, solution design, and review. The remaining included time goes to engineering
            and QA. Build work beyond the first 10 hours is scoped and approved at
            $50/hour before it is performed.
          </p>
        </section>

        <section className="mt-5 overflow-x-auto rounded-2xl border border-field-stone/25 bg-field-forest-raised" aria-label="Work and rates" tabIndex={0}>
          <table className="w-full min-w-[440px] text-left">
            <thead className="bg-field-forest/70 text-xs uppercase text-field-stone">
              <tr><th className="p-4">Work</th><th>Project allowance</th><th>Rate</th></tr>
            </thead>
            <tbody>
              <tr className="border-t border-field-stone/25">
                <td className="p-4 font-bold">Discovery and solution design</td>
                <td>At least 5 hours</td>
                <td>Part of the $500 minimum</td>
              </tr>
              <tr className="border-t border-field-stone/25">
                <td className="p-4 font-bold">Engineering and QA</td>
                <td>Uses the balance of the first 10 hours</td>
                <td>Part of the $500 minimum</td>
              </tr>
              <tr className="border-t border-field-stone/25">
                <td className="p-4 font-bold">Additional approved build work</td>
                <td>Scoped after requirements are clear</td>
                <td>$50/hour</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="mt-5 overflow-x-auto rounded-2xl border border-field-stone/25 bg-field-forest-raised" aria-label="Monthly services" tabIndex={0}>
          <table className="w-full min-w-[300px] text-left">
            <thead className="bg-field-forest/70 text-xs uppercase text-field-stone">
              <tr><th className="p-4">Monthly service</th><th>Total</th></tr>
            </thead>
            <tbody>
              {[
                ["Core hosting", "$5/month · $60/year"],
                ["Reminder plan", "$10/month · $120/year"],
                ["Agent+", "Starts at $20/month · $240/year"],
                ["Agent+ with light phone/SMS", "Up to about $40/month · $480/year"],
              ].map(([name, total]) => (
                <tr key={name} className="border-t border-field-stone/25">
                  <td className="p-4 font-bold">{name}</td><td>{total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mt-5 overflow-x-auto rounded-2xl border border-field-stone/25 bg-field-forest-raised" aria-label="Domain rates" tabIndex={0}>
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-field-forest/70 text-xs uppercase text-field-stone">
              <tr><th className="p-4">Domain</th><th>Minimum first year</th><th>Following years</th></tr>
            </thead>
            <tbody>
              {domains.map((domain) => (
                <tr key={domain.name} className="border-t border-field-stone/25">
                  <td className="p-4 font-bold">{domain.name} · ${domain.price.toFixed(2)}</td>
                  <td>${(560 + domain.price).toFixed(2)}</td>
                  <td>${(60 + domain.price).toFixed(2)}/year</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <p className="mt-5 text-sm leading-6 text-field-stone">
          Minimum first-year totals include the $500 engagement, one year of core hosting, and the
          listed domain. Third-party services and build time beyond 10 hours are separate. Clear
          screenshots, copy, priorities, access, and decisions keep more paid time in the product.
        </p>
      </div>
    </main>
  );
}

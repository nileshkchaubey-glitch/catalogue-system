type Section = {label: string; target: string; count?: number};

// In-page shortcuts, not hidden tab panels: fields remain in their original form
// and DOM order, including the fields used by validation and keyboard focus.
export function MobileSectionNav({ label, sections }: { label: string; sections: Section[] }) {
  return <nav className="mobile-section-nav" aria-label={label}>
    {sections.map(section => <button key={section.target} className="secondary" type="button"
      onClick={event => {
        const target = event.currentTarget.closest("form")?.querySelector<HTMLElement>(section.target);
        target?.focus({preventScroll:true});
        (target?.closest("label") ?? target)?.scrollIntoView({block:"start"});
      }}>{section.label}{section.count!==undefined&&<small>{section.count}</small>}</button>)}
  </nav>;
}

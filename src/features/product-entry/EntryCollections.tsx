import { useState } from "react";
import { FolderOpen } from "lucide-react";

type Props = {
  choices: string[];
  selected: string[];
  suggestions?: string[];
  change: (names: string[]) => void;
};

/** The whole product belongs to a collection, independent of its selected size. */
export function EntryCollections({ choices, selected, suggestions = [], change }: Props) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const ordered = [...suggestions, ...choices.filter(name => !suggestions.includes(name))];
  const matches = ordered.filter(name => name.toLowerCase().includes(search));
  const checked = new Set(selected);
  return <div role="group" aria-label="Product collections">
    <details className="fold entry-collections" onToggle={event => {
      if (!event.currentTarget.open) setQuery("");
    }}>
      <summary>
        <FolderOpen size={16} aria-hidden="true" /> Collections ({selected.length})
        <span className="entry-memberships">
          {selected.slice(0, 2).map(name => <span key={name}>{name}</span>)}
          {selected.length > 2 && <span>+{selected.length - 2} more</span>}
          {!selected.length && <small>None selected</small>}
        </span>
      </summary>
      <p>{choices.length ? "Applies to all sizes of this product." : "No collections available yet."}</p>
      {choices.length > 6 && <input type="search" aria-label="Find a collection" placeholder="Find a collection"
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape" && query) {
            event.preventDefault();
            event.stopPropagation();
            setQuery("");
          }
        }} />}
      <div className="checks">
        {matches.map(name => <label className="check" key={name}>
          <input type="checkbox" checked={checked.has(name)} onChange={event =>
            change(event.target.checked ? [...selected, name] : selected.filter(item => item !== name))} />
          <span>{name}{suggestions.includes(name) && <small> (Suggested)</small>}</span>
        </label>)}
        {!!search && !matches.length && <small role="status">No matching collections.</small>}
      </div>
    </details>
  </div>;
}

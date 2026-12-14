import { FolderOpen } from "lucide-react";

export function CollectionNames({names}:{names:string[]}) {
  const label = names[0] || "No collection";
  const first = <><FolderOpen size={14} aria-hidden="true"/><span>{label}</span></>;
  if (names.length < 2) return <div className="membership-name" data-empty={!names.length}>{first}</div>;
  return <details className="membership-list">
    <summary className="membership-name" title="Show or hide other collections">
      {first}<b>+{names.length - 1}</b>
    </summary>
    {names.slice(1).map(name => <div className="membership-name" key={name}><FolderOpen size={14} aria-hidden="true"/><span>{name}</span></div>)}
  </details>;
}

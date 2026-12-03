// Active and private entry-recovery media references, including duplicates.
// Keep validation, backup and isolated staging inventories consistent.
export function workspaceMediaReferences(document) {
 const recovery=document.entryRecovery?.entry;
 return [...document.families.flatMap(family=>[
  family.photo,...family.gallery,...family.variants.map(v=>v.overridePhoto),
  ...(family.brandImages??[]).flatMap(set=>set.pictures)
 ]),...(recovery?[recovery.photo,...recovery.gallery,
  ...(recovery.brandImages??[]).flatMap(set=>set.pictures),...recovery.rows.map(row=>row.overridePhoto)
 ]:[])].filter(Boolean);
}

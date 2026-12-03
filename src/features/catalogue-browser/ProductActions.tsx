import { MoreMenu } from "../../ui";
import type { Family } from "../../model";

export type ProductActions = {
  duplicate: (family: Family) => void;
  archive?: (ids: string[]) => void;
};

export function ProductMenu({ family, duplicate, archive, rates, edit, disabled }: ProductActions & {
  family: Family;
  rates?: () => void;
  edit?: () => void;
  disabled?: boolean;
}) {
  return <MoreMenu name={`Actions for ${family.name}`} compact actions={[
    ...(edit ? [{ label: "Edit product details", run: edit, disabled }] : []),
    ...(rates ? [{ label: "Update product rates", run: rates, disabled }] : []),
    { label: "Duplicate as draft", run: () => duplicate(family), disabled },
    ...(archive ? [{ label: "Archive product", run: () => archive([family.id]), disabled, danger: true }] : []),
  ]} />;
}

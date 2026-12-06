import { PetRecord } from "shared/data/PlayerData";

export { PET_RARITY_COLORS } from "shared/config/Pets";

export function followerKey(record: PetRecord): string {
 return record.PetId + ":" + (record.Variant ?? "Normal") + ":" + (record.Shiny ? "S" : "N");
}
export function getPivot(instance: Instance): CFrame {
 if (instance.IsA("Model")) return instance.GetPivot();
 if (instance.IsA("BasePart")) return instance.CFrame;
 return CFrame.identity;
}
export function setPivot(instance: Instance, pivot: CFrame) {
 if (instance.IsA("Model")) instance.PivotTo(pivot);
 else if (instance.IsA("BasePart")) instance.CFrame = pivot;
}
export function preparePet(instance: Instance) {
 const parts: BasePart[] = [];
 if (instance.IsA("BasePart")) parts.push(instance);
 for (const child of instance.GetDescendants()) if (child.IsA("BasePart")) parts.push(child);
 for (const part of parts) {
  part.Anchored = true;
  part.CanCollide = false;
  part.CanTouch = false;
  part.CanQuery = false;
  part.Massless = true;
 }
}

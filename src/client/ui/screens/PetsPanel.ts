import { create, source } from "@rbxts/vide";
import { PetController } from "client/controllers/PetController";
import { Window } from "client/ui/components/Window";\nimport { SimButton } from "client/ui/components/SimButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { getPet, PetRarity, equippedPetMultiplier, MAX_EQUIPPED_PETS } from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";

const RARITY_COLORS: Record<PetRarity, Color3> = {
 Common: Color3.fromRGB(155, 165, 185),
 Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245),
 Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
};

export function PetsPanel() {
 const open = UiStore.isOpen("pets");
 const pets = PlayerDataStore.get<PetRecord[]>(["Pets"]);
 const clicks = PlayerDataStore.get<number>(["Clicks"]);
 const searchText = source("");

 const searchBox = create("TextBox")({
  Name: "PetSearch",
  Size: new UDim2(0, 300, 0, 42),
  Position: new UDim2(1, -8, 0.5, 0),
  AnchorPoint: new Vector2(1, 0.5),
  BackgroundColor3: Color3.fromRGB(238, 241, 250),
  BorderSizePixel: 0,
  ClearTextOnFocus: false,
  PlaceholderText: "Search",
  PlaceholderColor3: Color3.fromRGB(110, 115, 135),
  Text: "",
  TextColor3: Color3.fromRGB(35, 40, 60),
  TextSize: 20,
  FontFace: Theme.fonts.bold,
  [0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
  [1]: create("UIPadding")({ PaddingLeft: new UDim(0, 12), PaddingRight: new UDim(0, 12) }),
 }) as TextBox;
 searchBox.GetPropertyChangedSignal("Text").Connect(() => searchText(searchBox.Text));

 const cards: Instance[] = [];
 for (let index = 0; index < 200; index++) {
  const cardIndex = index;
  cards.push(create("TextButton")({
   Name: "PetSlot" + index,
   Size: UDim2.fromOffset(128, 132),
   BackgroundColor3: () => {
    const record = pets()?.[cardIndex];
    return record?.Equipped ? Color3.fromRGB(70, 125, 100) : Color3.fromRGB(55, 62, 105);
   },
   BorderSizePixel: 0,
   AutoButtonColor: false,
   Visible: () => {
    const record = pets()?.[cardIndex];
    if (!record) return false;
    const def = getPet(record.PetId);
    if (!def) return true;
    const query = string.lower(searchText());
    if (query.size() === 0) return true;
    const [found] = string.find(string.lower(def.Name), query);
    return found !== undefined;
   },
   Text: () => {
    const record = pets()?.[cardIndex];
    if (!record) return "";
    const def = getPet(record.PetId);
    if (!def) return "Unknown Pet";
    return def.Emoji + "\n" + def.Name + "\nx" + def.Multiplier + "\n" + (record.Equipped ? "EQUIPPED" : def.Rarity);
   },
   TextSize: 19,
   TextWrapped: true,
   TextYAlignment: Enum.TextYAlignment.Center,
   FontFace: Theme.fonts.bold,
   TextColor3: () => {
    const record = pets()?.[cardIndex];
    const def = record ? getPet(record.PetId) : undefined;
    return record?.Equipped ? Color3.fromRGB(255, 255, 255) : def ? RARITY_COLORS[def.Rarity] : Color3.fromRGB(255, 255, 255);
   },
   Activated: () => {
    const record = pets()?.[cardIndex];
    if (!record) return;
    let equippedCount = 0;
    for (const pet of pets() ?? []) if (pet.Equipped) equippedCount++;
    if (!record.Equipped && equippedCount >= MAX_EQUIPPED_PETS) {
     PetController.setMessage("You can equip up to " + MAX_EQUIPPED_PETS + " pets.");
     return;
    }
    PetController.setEquipped(record.Id, !record.Equipped);
   },
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 14) }),
   [1]: create("UIStroke")({
    Color: () => pets()?.[cardIndex]?.Equipped ? Color3.fromRGB(255, 220, 100) : Color3.fromRGB(25, 30, 55),
    Thickness: 3,
   }),
  }));
 }

 const teamActions = create("Frame")({\n  Name: "TeamActions",\n  Size: new UDim2(1, 0, 0, 48),\n  LayoutOrder: 3,\n  BackgroundTransparency: 1,\n  [0]: SimButton({ name: "EquipBest", text: "EQUIP BEST", size: UDim2.fromOffset(190, 44), position: UDim2.fromOffset(0, 2), textSize: 22, color: Color3.fromRGB(65, 190, 110), onClick: () => PetController.equipBest() }),\n  [1]: SimButton({ name: "UnequipAll", text: "UNEQUIP ALL", size: UDim2.fromOffset(190, 44), position: UDim2.fromOffset(202, 2), textSize: 22, color: Color3.fromRGB(210, 95, 95), onClick: () => PetController.unequipAll() }),\n });\n\n const inventory = create("ScrollingFrame")({
  Name: "PetInventory",
  Size: new UDim2(1, 0, 1, -104),
  LayoutOrder: 3,
  BackgroundColor3: Color3.fromRGB(31, 35, 70),
  BorderSizePixel: 0,
  ScrollBarThickness: 8,
  ScrollBarImageColor3: Color3.fromRGB(145, 150, 195),
  CanvasSize: UDim2.fromOffset(0, 0),
  AutomaticCanvasSize: Enum.AutomaticSize.Y,
  ScrollingDirection: Enum.ScrollingDirection.Y,
  [0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
  [1]: create("UIPadding")({
   PaddingTop: new UDim(0, 12), PaddingBottom: new UDim(0, 12),
   PaddingLeft: new UDim(0, 12), PaddingRight: new UDim(0, 12),
  }),
  [2]: create("UIGridLayout")({
   CellSize: UDim2.fromOffset(128, 132),
   CellPadding: UDim2.fromOffset(10, 10),
   SortOrder: Enum.SortOrder.LayoutOrder,
  }),
 });
 for (let i = 0; i < cards.size(); i++) {
  (cards[i] as GuiObject).LayoutOrder = i;
  cards[i].Parent = inventory;
 }

 const header = create("Frame")({
  Name: "InventoryHeader",
  Size: new UDim2(1, 0, 0, 54),
  LayoutOrder: 1,
  BackgroundTransparency: 1,
  [0]: create("TextLabel")({
   Name: "TeamCount",
   Size: new UDim2(0.55, 0, 1, 0),
   BackgroundTransparency: 1,
   Text: () => {
    let count = 0;
    for (const pet of pets() ?? []) if (pet.Equipped) count++;
    return "Your Team  " + count + "/" + MAX_EQUIPPED_PETS;
   },
   TextXAlignment: Enum.TextXAlignment.Left,
   TextSize: 28,
   FontFace: Theme.fonts.display,
   TextColor3: Color3.fromRGB(55, 65, 110),
   [0]: create("UIStroke")({ Color: Color3.fromRGB(255, 255, 255), Thickness: 2 }),
  }),
  [1]: searchBox,
 });

 const summary = create("TextLabel")({
  Name: "InventorySummary",
  Size: new UDim2(1, 0, 0, 38),
  LayoutOrder: 2,
  BackgroundTransparency: 1,
  Text: () => {
   let equipped = 0;
   for (const pet of pets() ?? []) if (pet.Equipped) equipped++;
   return "PETS  " + (pets()?.size() ?? 0) + "/200    •    CLICK BONUS  x" +
    string.format("%.2f", equippedPetMultiplier(pets() ?? [])) +
    "    •    " + formatCompact(clicks() ?? 0) + " clicks";
  },
  TextSize: 20,
  FontFace: Theme.fonts.bold,
  TextColor3: Color3.fromRGB(65, 75, 125),
  TextXAlignment: Enum.TextXAlignment.Left,
  [0]: create("UIStroke")({ Color: Color3.fromRGB(255, 255, 255), Thickness: 1.5 }),
 });

 return Window({
  name: "PetsPanel",
  title: "INVENTORY!",
  size: UDim2.fromOffset(940, 760),
  visible: open,
  onClose: () => UiStore.close(),
  children: [header, summary, teamActions, inventory],
 });
}

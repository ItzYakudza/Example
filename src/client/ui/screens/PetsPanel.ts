import { create, effect, source } from "@rbxts/vide";
import { ReplicatedStorage } from "@rbxts/services";
import { PetController } from "client/controllers/PetController";
import { Window } from "client/ui/components/Window";
import { SimButton } from "client/ui/components/SimButton";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import {
 getPet, getPetMultiplier, equippedPetMultiplier,
 MAX_EQUIPPED_PETS, MAX_PET_INVENTORY,
} from "shared/config/Pets";
import { PetRecord } from "shared/data/PlayerData";
import { formatCompact } from "shared/utils/FormatNumber";


const PET_RARITY_COLORS = {
 Common: Color3.fromRGB(155, 165, 185),
 Uncommon: Color3.fromRGB(80, 205, 120),
 Rare: Color3.fromRGB(75, 160, 245),
 Epic: Color3.fromRGB(185, 100, 245),
 Legendary: Color3.fromRGB(255, 190, 65),
} as const;

export function PetsPanel() {
 const open = UiStore.isOpen("pets");
 const pets = PlayerDataStore.get<PetRecord[]>(["Pets"]);
 const clicks = PlayerDataStore.get<number>(["Clicks"]);
 const searchText = source("");
 const selectedId = source<string | undefined>(undefined);
 const selectedIds = source<string[]>([]);
 const multiSelect = source(false);

 const searchBox = create("TextBox")({
  Name: "PetSearch",
  Size: new UDim2(0, 300, 0, 42),
  Position: new UDim2(1, -8, 0.5, 0),
  AnchorPoint: new Vector2(1, 0.5),
  BackgroundColor3: Color3.fromRGB(34, 39, 76),
  BorderSizePixel: 0,
  ClearTextOnFocus: false,
  PlaceholderText: "Search pets...",
  PlaceholderColor3: Color3.fromRGB(165, 175, 210),
  Text: "",
  TextColor3: Color3.fromRGB(255, 255, 255),
  TextSize: 20,
  FontFace: Theme.fonts.bold,
  [0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
  [1]: create("UIPadding")({ PaddingLeft: new UDim(0, 12), PaddingRight: new UDim(0, 12) }),
 }) as TextBox;
 searchBox.GetPropertyChangedSignal("Text").Connect(() => searchText(searchBox.Text));

 const cards: Instance[] = [];
 for (let index = 0; index < MAX_PET_INVENTORY; index++) {
  const cardIndex = index;
  cards.push(create("TextButton")({
   Name: "PetSlot" + index,
   Size: UDim2.fromOffset(170, 176),
   BackgroundColor3: () => {
    const record = pets()?.[cardIndex];
    if (!record) return Color3.fromRGB(45, 50, 80);
    if (selectedIds().includes(record.Id) || selectedId() === record.Id) return Color3.fromRGB(92, 100, 165);
    return record.Equipped ? Color3.fromRGB(48, 91, 77) : Color3.fromRGB(37, 45, 70);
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
    const text = string.lower(def.Name + " " + def.Rarity + " " + (record.Variant ?? "Normal") +
     (record.Shiny ? " shiny" : "") + (record.Locked ? " locked" : ""));
    const [found] = string.find(text, query);
    return found !== undefined;
   },
   Text: "",
   TextSize: 1,
   TextWrapped: true,
   TextStrokeColor3: Color3.fromRGB(12, 16, 30),
   TextStrokeTransparency: 1,
   TextYAlignment: Enum.TextYAlignment.Center,
   FontFace: Theme.fonts.bold,
   TextColor3: () => {
    const record = pets()?.[cardIndex];
    const def = record ? getPet(record.PetId) : undefined;
    if (record?.Variant === "Rainbow") return Color3.fromRGB(215, 170, 255);
    if (record?.Variant === "Gold") return Color3.fromRGB(255, 215, 105);
    return record?.Equipped ? Color3.fromRGB(255, 255, 255)
     : def ? PET_RARITY_COLORS[def.Rarity] : Color3.fromRGB(255, 255, 255);
   },
   Activated: () => {
    const record = pets()?.[cardIndex];
    if (!record) return;
    if (multiSelect()) {
     const selectedCopy = [...selectedIds()];
     const indexOf = selectedCopy.indexOf(record.Id);
     if (indexOf >= 0) {
      const filtered = selectedCopy.filter(id => id !== record.Id);
      selectedIds(filtered);
      return;
     } else selectedCopy.push(record.Id);
     selectedIds(selectedCopy);
    } else {
     selectedId(record.Id);
    }
   },
   [0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
   [1]: create("UIStroke")({
    Color: () => {
     const record = pets()?.[cardIndex];
     const def = record ? getPet(record.PetId) : undefined;
     return selectedIds().includes(record?.Id ?? "") || selectedId() === record?.Id
      ? Color3.fromRGB(135, 165, 255)
      : record?.Locked ? Color3.fromRGB(255, 205, 80)
      : record?.Equipped ? Color3.fromRGB(120, 245, 160)
      : def ? PET_RARITY_COLORS[def.Rarity] : Color3.fromRGB(25, 30, 55);
    },
    Thickness: () => {
     const record = pets()?.[cardIndex];
     return record?.Locked || record?.Equipped || selectedIds().includes(record?.Id ?? "") || selectedId() === record?.Id ? 4 : 2;
    },
   }),
   [2]: create("Frame")({
    Name: "RarityAccent",
    Size: new UDim2(1, 0, 0, 8),
    BackgroundColor3: () => {
     const record = pets()?.[cardIndex];
     const def = record ? getPet(record.PetId) : undefined;
     return def ? PET_RARITY_COLORS[def.Rarity] : Color3.fromRGB(80, 90, 130);
    },
    BorderSizePixel: 0,
    [0]: create("UICorner")({ CornerRadius: new UDim(0, 16) }),
   }),
   [3]: create("TextLabel")({
    Name: "PetEmoji",
    Size: new UDim2(1, -12, 0, 58),
    Position: UDim2.fromOffset(6, 12),
    BackgroundTransparency: 1,
    Text: () => {
     const record = pets()?.[cardIndex];
     const def = record ? getPet(record.PetId) : undefined;
     return def?.Emoji ?? "?";
    },
    TextSize: 42,
    FontFace: Theme.fonts.display,
    TextColor3: Color3.fromRGB(255, 255, 255),
   }),
   [4]: create("TextLabel")({
    Name: "PetName",
    Size: new UDim2(1, -12, 0, 30),
    Position: UDim2.fromOffset(6, 72),
    BackgroundTransparency: 1,
    Text: () => {
     const record = pets()?.[cardIndex];
     const def = record ? getPet(record.PetId) : undefined;
     return def?.Name ?? "Unknown Pet";
    },
    TextSize: 19,
    TextTruncate: Enum.TextTruncate.AtEnd,
    FontFace: Theme.fonts.display,
    TextColor3: Color3.fromRGB(255, 255, 255),
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
   }),
   [5]: create("TextLabel")({
    Name: "PetMultiplier",
    Size: new UDim2(1, -12, 0, 24),
    Position: UDim2.fromOffset(6, 104),
    BackgroundTransparency: 1,
    Text: () => {
     const record = pets()?.[cardIndex];
     return record ? "x" + string.format("%.2f", getPetMultiplier(record)) : "";
    },
    TextSize: 20,
    FontFace: Theme.fonts.display,
    TextColor3: Color3.fromRGB(255, 225, 125),
    [0]: create("UIStroke")({ Color: Theme.colors.textOutline, Thickness: 2 }),
   }),
   [6]: create("TextLabel")({
    Name: "PetStatus",
    Size: new UDim2(1, -12, 0, 24),
    Position: UDim2.fromOffset(6, 136),
    BackgroundTransparency: 1,
    Text: () => {
     const record = pets()?.[cardIndex];
     const def = record ? getPet(record.PetId) : undefined;
     if (!record || !def) return "";
     const variant = record.Shiny ? "SHINY" : record.Variant !== "Normal" ? string.upper(record.Variant ?? "") : string.upper(def.Rarity);
     return (record.Locked ? "🔒 " : "") + (record.Equipped ? "EQUIPPED" : variant);
    },
    TextSize: 14,
    FontFace: Theme.fonts.bold,
    TextColor3: () => {
     const record = pets()?.[cardIndex];
     return record?.Equipped ? Color3.fromRGB(145, 255, 175)
      : record?.Locked ? Color3.fromRGB(255, 215, 115)
      : Color3.fromRGB(205, 215, 245);
    },
   }),
  }));
 }

 const teamActions = create("Frame")({
  Name: "TeamActions",
  Size: new UDim2(1, 0, 0, 48),
  LayoutOrder: 3,
  BackgroundTransparency: 1,
  [0]: SimButton({
   name: "EquipBest", text: "EQUIP BEST", size: UDim2.fromOffset(172, 44),
   position: UDim2.fromOffset(0, 2), textSize: 19, color: Color3.fromRGB(65, 190, 110),
   onClick: () => PetController.equipBest(),
  }),
  [1]: SimButton({
   name: "UnequipAll", text: "UNEQUIP", size: UDim2.fromOffset(150, 44),
   position: UDim2.fromOffset(180, 2), textSize: 19, color: Color3.fromRGB(210, 95, 95),
   onClick: () => PetController.unequipAll(),
  }),
  [2]: SimButton({
   name: "MultiSelect", text: () => multiSelect() ? "CANCEL SELECT" : "MULTI SELECT",
   size: UDim2.fromOffset(180, 44), position: UDim2.fromOffset(338, 2), textSize: 17,
   color: Color3.fromRGB(80, 135, 220),
   onClick: () => {
    multiSelect(!multiSelect());
    selectedIds([]);
    selectedId(undefined);
   },
  }),
  [3]: SimButton({
   name: "DeleteSelected", text: () => "DELETE (" + selectedIds().size() + ")",
   size: UDim2.fromOffset(160, 44), position: UDim2.fromOffset(526, 2), textSize: 17,
   color: Color3.fromRGB(205, 75, 85),
   disabled: () => selectedIds().size() === 0,
   onClick: () => {
    PetController.deletePets(selectedIds());
    selectedIds([]);
    multiSelect(false);
    PetController.setMessage("Unlocked, unequipped pets deleted. Locked/equipped pets are protected.");
   },
  }),
 });

 const previewViewport = create("ViewportFrame")({
  Name: "PetPreviewViewport",
  Size: UDim2.fromOffset(96, 82),
  Position: UDim2.fromOffset(0, 0),
  BackgroundColor3: Color3.fromRGB(28, 34, 65),
  BorderSizePixel: 0,
  [0]: create("UICorner")({ CornerRadius: new UDim(0, 10) }),
 }) as ViewportFrame;
 const previewWorld = new Instance("WorldModel");
 previewWorld.Parent = previewViewport;
 const previewCamera = new Instance("Camera");
 previewCamera.Parent = previewViewport;
 previewViewport.CurrentCamera = previewCamera;

 effect(() => {
  const id = selectedId();
  const record = pets()?.find(pet => pet.Id === id);
  previewWorld.ClearAllChildren();
  if (!record) return;
  const folder = ReplicatedStorage.FindFirstChild("PetModels");
  const template = folder?.FindFirstChild(record.PetId);
  if (!template || (!template.IsA("Model") && !template.IsA("BasePart"))) return;
  const clone = template.Clone();
  if (clone.IsA("Model")) {
   clone.PivotTo(CFrame.identity);
   for (const part of clone.GetDescendants()) {
    if (part.IsA("BasePart")) {
     part.Anchored = true;
     part.CanCollide = false;
   }
   }
  } else {
   clone.CFrame = CFrame.identity;
   clone.Anchored = true;
   clone.CanCollide = false;
  }
  clone.Parent = previewWorld;
  const size = clone.IsA("Model") ? clone.GetExtentsSize() : clone.Size;
  const distance = math.max(3, size.Magnitude * 1.35);
  previewCamera.CFrame = CFrame.lookAt(new Vector3(0, size.Y * 0.12, distance), Vector3.zero);
 });

 const selectedText = create("TextLabel")({
  Name: "SelectedPetDetails",
  Size: new UDim2(1, -108, 1, 0),
  Position: UDim2.fromOffset(108, 0),
  BackgroundTransparency: 1,
  TextXAlignment: Enum.TextXAlignment.Left,
  TextYAlignment: Enum.TextYAlignment.Center,
  TextWrapped: true,
  TextSize: 17,
  FontFace: Theme.fonts.bold,
  TextColor3: Color3.fromRGB(240, 243, 255),
  Text: () => {
   const record = pets()?.find(pet => pet.Id === selectedId());
   if (!record) return multiSelect() ? "Select pets to delete multiple at once." : "Select a pet to preview it.";
   const def = getPet(record.PetId);
   if (!def) return "Unknown pet";
   return def.Emoji + "  " + (record.Variant !== "Normal" ? record.Variant + " " : "") +
    (record.Shiny ? "Shiny " : "") + def.Name + "\n" + def.Rarity + " • x" +
    string.format("%.2f", getPetMultiplier(record)) + " • " +
    (record.Equipped ? "Equipped" : "Not equipped") + " • " + (record.Locked ? "Locked" : "Unlocked");
  },
 });

 const selectedInfo = create("Frame")({
  Name: "SelectedPetPreview",
  Size: new UDim2(1, -470, 0, 82),
  BackgroundTransparency: 1,
  [0]: previewViewport,
  [1]: selectedText,
 });

 const selectedActions = create("Frame")({
  Name: "SelectedActions",
  Size: new UDim2(0, 455, 0, 82),
  Position: new UDim2(1, 0, 0, 0),
  AnchorPoint: new Vector2(1, 0),
  BackgroundTransparency: 1,
  [0]: SimButton({
   name: "EquipSelected",
   text: () => pets()?.find(pet => pet.Id === selectedId())?.Equipped ? "UNEQUIP" : "EQUIP",
   size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(0, 7), textSize: 17,
   color: Color3.fromRGB(65, 170, 110),
   disabled: () => selectedId() === undefined,
   onClick: () => {
    const record = pets()?.find(pet => pet.Id === selectedId());
    if (record) PetController.setEquipped(record.Id, !record.Equipped);
   },
  }),
  [1]: SimButton({
   name: "LockSelected",
   text: () => pets()?.find(pet => pet.Id === selectedId())?.Locked ? "UNLOCK" : "LOCK",
   size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(113, 7), textSize: 17,
   color: Color3.fromRGB(210, 160, 65),
   disabled: () => selectedId() === undefined,
   onClick: () => {
    const record = pets()?.find(pet => pet.Id === selectedId());
    if (record) PetController.setPetLocked(record.Id, !record.Locked);
   },
  }),
  [2]: SimButton({
   name: "DeleteSelected", text: "DELETE",
   size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(226, 7), textSize: 17,
   color: Color3.fromRGB(205, 75, 85),
   disabled: () => {
    const record = pets()?.find(pet => pet.Id === selectedId());
    return record === undefined || record.Locked || record.Equipped;
   },
   onClick: () => {
    const id = selectedId();
    if (id) PetController.deletePets([id]);
    selectedId(undefined);
   },
  }),
  [3]: SimButton({
   name: "ClearSelection", text: "CLEAR",
   size: UDim2.fromOffset(105, 48), position: UDim2.fromOffset(339, 7), textSize: 17,
   color: Color3.fromRGB(85, 105, 150),
   disabled: () => selectedId() === undefined,
   onClick: () => selectedId(undefined),
  }),
 });

 const detailRow = create("Frame")({
  Name: "PetDetails",
  Size: new UDim2(1, 0, 0, 82),
  LayoutOrder: 4,
  BackgroundTransparency: 1,
  [0]: selectedInfo,
  [1]: selectedActions,
 });

 const inventory = create("ScrollingFrame")({
  Name: "PetInventory",
  Size: new UDim2(1, 0, 1, -270),
  LayoutOrder: 5,
  BackgroundColor3: Color3.fromRGB(25, 29, 59),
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
   CellSize: UDim2.fromOffset(170, 176),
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
    return "YOUR TEAM  " + count + "/" + MAX_EQUIPPED_PETS;
   },
   TextXAlignment: Enum.TextXAlignment.Left,
   TextSize: 28,
   FontFace: Theme.fonts.display,
   TextColor3: Color3.fromRGB(255, 255, 255),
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
   const records = pets() ?? [];
   let equipped = 0;
   let locked = 0;
   for (const pet of records) {
    if (pet.Equipped) equipped++;
    if (pet.Locked) locked++;
   }
   return "PETS  " + records.size() + "/" + MAX_PET_INVENTORY +
    "   •   LOCKED " + locked +
    "   •   CLICK BONUS x" + string.format("%.2f", equippedPetMultiplier(records)) +
    "   •   " + formatCompact(clicks() ?? 0) + " CLICKS" +
    (PetController.resultMessage() !== "" ? "   •   " + PetController.resultMessage() : "");
  },
  TextSize: 18,
  FontFace: Theme.fonts.bold,
  TextColor3: Color3.fromRGB(215, 222, 250),
  TextXAlignment: Enum.TextXAlignment.Left,
  [0]: create("UIStroke")({ Color: Color3.fromRGB(255, 255, 255), Thickness: 1.5 }),
 });

 return Window({
  name: "PetsPanel",
  title: "PET INVENTORY",
  size: UDim2.fromOffset(1040, 780),
  visible: open,
  onClose: () => UiStore.close(),
		instantClose: UiStore.isInstantClosing("pets"),
  children: [header, summary, teamActions, detailRow, inventory],
 });
}

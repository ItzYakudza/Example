import type { PlayerData } from "shared/data/PlayerData";
import { rebirthCost } from "shared/config/Economy";

export interface TutorialContext {
 RebirthPanelOpen: boolean;
 UpgradeTreeOpen: boolean;
}

export interface TutorialStepDefinition {
 Id: string;
 Target: string;
 Title: string;
 Tip: string;
 ClosePanel?: "rebirth" | "stats" | "upgrades" | "codes" | "spin" | "daily" | "pets" | "shop" | "admin";
 CompleteWhen: (data: PlayerData, context: TutorialContext) => boolean;
}

/** Add tutorial steps here. The overlay handles targets, dimming, tips and progression generically. */
export const TUTORIAL_STEPS: readonly TutorialStepDefinition[] = [
 {
  Id: "FirstClicks",
  Target: "ClickButton",
  Title: "START CLICKING",
  Tip: "Click the big button to earn Clicks. Keep going until you can perform your first Rebirth.",
  CompleteWhen: (data) => data.Clicks >= rebirthCost(data.Rebirths),
 },
 {
  Id: "OpenRebirth",
  Target: "RebirthButton",
  Title: "YOUR FIRST REBIRTH",
  Tip: "Great! You have enough Clicks. Open the Rebirth menu to see your first Rebirth option.",
  CompleteWhen: (_data, context) => context.RebirthPanelOpen,
 },
 {
  Id: "BuyFirstRebirth",
  Target: "Rebirth1",
  Title: "REBIRTH",
  Tip: "Choose the x1 Rebirth card. Rebirthing resets your Clicks, increases your multiplier and rewards Gems.",
  CompleteWhen: (data) => data.Rebirths >= 1,
 },
 {
  Id: "OpenUpgrades",
  Target: "UpgradesButton",
  Title: "UPGRADE YOUR POWER",
  Tip: "Open the Upgrades tree. Here you can spend Gems to improve your clicking power and unlock stronger bonuses.",
  ClosePanel: "rebirth",
  CompleteWhen: (_data, context) => context.UpgradeTreeOpen,
 },
 {
  Id: "BuyClickPower",
  Target: "ClickPower_I",
  Title: "FIRST UPGRADE",
  Tip: "Select the Click Power node to purchase your first permanent boost. The tree shows the cost and what each upgrade improves.",
  CompleteWhen: (data) => (data.Upgrades.ClickPower ?? 0) >= 1,
 },
];

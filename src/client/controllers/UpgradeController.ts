import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { UpgradeCategoryId } from "shared/config/UpgradeTree";

/** UI requests purchases; the server validates every transaction and updates player data. */
export const UpgradeController: ServiceModule & {
 buy(nodeId: string): void;
 unlockCategory(id: UpgradeCategoryId): void;
 setAuto(which: "Free" | "Fast", enabled: boolean): void;
} = {
 Id: "UpgradeController",

 buy(nodeId: string) {
  Network.fireServer("BuyUpgrade", nodeId);
 },

 unlockCategory(id: UpgradeCategoryId) {
  Network.fireServer("UnlockUpgradeCategory", id);
 },

 setAuto(which: "Free" | "Fast", enabled: boolean) {
  Network.fireServer("SetAuto", which, enabled);
 },
};

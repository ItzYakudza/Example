import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";

/** UI requests purchases; the server validates every transaction and updates player data. */
export const UpgradeController: ServiceModule & {
 buy(upgradeName: string): void;
 setAuto(enabled: boolean): void;
} = {
 Id: "UpgradeController",

 buy(upgradeName: string) {
  Network.fireServer("BuyUpgrade", upgradeName);
 },

 setAuto(enabled: boolean) {
  Network.fireServer("SetAuto", enabled);
 },
};

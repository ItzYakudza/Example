import { Network } from "shared/network/Network";
import { ServiceModule } from "shared/Bootstrap";
import { PlayerDataService } from "server/services/PlayerDataService";

export const TutorialService: ServiceModule = {
 Id: "TutorialService",
 DependsOn: ["PlayerDataService"],
 Init() {
  Network.onServer("CompleteTutorial", (player) => {
   const data = PlayerDataService.getData(player);
   if (data && data.TutorialCompleted !== true) PlayerDataService.set(player, ["TutorialCompleted"], true);
  });
 },
};

import { cleanup } from "@rbxts/vide";
import { EventsController } from "client/controllers/EventsController";
import { PlayerDataController } from "client/controllers/PlayerDataController";
import { Effects } from "client/ui/effects/Effects";
import { Assets } from "client/ui/theme/Assets";

/** Gems reflect the credited balance. Shards fly only for combat drops. */
export function connectFeedback() {
	cleanup(EventsController.onDrop.connect(amount => Effects.gemReward(Assets.baseCurrency, amount, "ShardsRow")));
	cleanup(PlayerDataController.onChanged.connect((_data, action) => {
		if (action.Type !== "Set" || action.Delta === undefined || action.Delta <= 0) return;
		if (action.Path[0] === "Gems") Effects.gemReward(Assets.gem, action.Delta);
		if (action.Path[0] === "Rebirths") Effects.flash();
	}));
}

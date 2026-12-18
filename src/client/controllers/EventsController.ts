import type { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import { Signal } from "shared/utils/Signal";
import type { PetRecord } from "shared/data/PetStacks";
import type { ArenaScene } from "shared/data/PlayerState";

let lifecycle = new Connector();
let initialUpdates: Set<number> | undefined;
export const EventsController: ServiceModule & {
	onRoll: Signal<[pets: PetRecord[], kept: number]>;
	onDrop: Signal<[amount: number]>;
	onNotice: Signal<[message: string]>;
	onScene: Signal<[scene: ArenaScene]>;
} = {
	Id: "EventsController",
	onRoll: new Signal<[pets: PetRecord[], kept: number]>(),
	onDrop: new Signal<[amount: number]>(),
	onNotice: new Signal<[message: string]>(),
	onScene: new Signal<[scene: ArenaScene]>(),
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.own(Network.onClient("RollResult", (pets, kept) => this.onRoll.fire(pets, kept)));
		lifecycle.own(Network.onClient("ShardDrop", amount => this.onDrop.fire(amount)));
		lifecycle.own(Network.onClient("PetNotice", message => this.onNotice.fire(message)));
		initialUpdates = new Set<number>();
		lifecycle.own(Network.onClient("ArenaUpdate", scene => {
			initialUpdates?.add(scene.UserId);
			this.onScene.fire(scene);
		}));
	},
	Start() {
		// Join midway through a wave, including courts paused at the results screen.
		const pending = initialUpdates;
		for (const scene of Network.invokeServer("RequestArenas") ?? []) {
			if (pending === initialUpdates && !pending?.has(scene.UserId)) this.onScene.fire(scene);
		}
		initialUpdates = undefined;
	},
	Destroy() {
		initialUpdates = undefined;
		lifecycle.dispose();
		this.onRoll.clear();
		this.onDrop.clear();
		this.onNotice.clear();
		this.onScene.clear();
	},
};

// server/services/PlayerStateService.ts
import { DEFAULT_PLAYER_STATE, PlayerState } from "shared/data/PlayerState";
import { GroupService } from "@rbxts/services";
import { AUTO_HATCH_GROUP_ID } from "shared/config/Monetization";
import { Network } from "shared/network/Network";
import { StateAction } from "shared/network/Actions";
import { createDataSet } from "shared/data/DataReplication";
import { deepCopy } from "shared/utils/DeepCopy";
import { ServiceModule } from "shared/Bootstrap";

const states = new Map<Player, PlayerState>();

export const PlayerStateService: ServiceModule & {
	DEFAULT_STATE: PlayerState;
	create(player: Player): PlayerState;
	remove(player: Player): void;
	getState(player: Player): PlayerState | undefined;
	send(player: Player): boolean;
	set(player: Player, key: keyof PlayerState, value: PlayerState[keyof PlayerState]): boolean;
} = {
	Id: "PlayerStateService",
	DEFAULT_STATE: deepCopy(DEFAULT_PLAYER_STATE),

	Init() {
		Network.onServer("SetAutoOpen", (player, enabled) => {
			if (!enabled) {
				this.set(player, "AutoOpen", false);
				return;
			}

			if (AUTO_HATCH_GROUP_ID <= 0) {
				this.set(player, "AutoOpen", false);
				Network.fireClient("AutoHatchAccessResult", player, false, false, "Auto Hatch group is not configured yet.");
				return;
			}

			// Use the server's group list instead of Player:IsInGroupAsync: its per-peer
			// cache can remain stale after the client joins through PromptJoinAsync.
			const [checked, groups] = pcall(() =>
				(GroupService as unknown as { GetGroupsAsync(userId: User): Array<{ Id: number }> })
					.GetGroupsAsync(player.UserId as unknown as User),
			);
			if (!checked) {
				this.set(player, "AutoOpen", false);
				Network.fireClient("AutoHatchAccessResult", player, false, false, "Could not verify group membership. Please try again.");
				return;
			}
			let isMember = false;
			for (const group of groups) {
				if (group.Id === AUTO_HATCH_GROUP_ID) {
					isMember = true;
					break;
				}
			}
			if (!isMember) {
				this.set(player, "AutoOpen", false);
				Network.fireClient("AutoHatchAccessResult", player, false, true, "Join our Roblox group to unlock Auto Hatch.");
				return;
			}

			this.set(player, "AutoOpen", true);
			Network.fireClient("AutoHatchAccessResult", player, true, false, "Auto Hatch enabled.");
		});
	},

	PlayerAdded(player: Player) {
		this.create(player);
	},

	PlayerRemoving(player: Player) {
		this.remove(player);
	},

	create(player: Player): PlayerState {
		const existing = states.get(player);
		if (existing) return existing;

		const state = deepCopy(DEFAULT_PLAYER_STATE);
		states.set(player, state);
		return state;
	},

	remove(player: Player) {
		states.delete(player);
	},

	getState(player: Player): PlayerState | undefined {
		return states.get(player);
	},

	send(player: Player): boolean {
		const state = this.getState(player);
		if (!state) return false;

		const action: StateAction = {
			Type: "Init",
			State: deepCopy(state),
		};

		Network.fireClient("StateUpdate", player, action);
		return true;
	},

	set(player: Player, key: keyof PlayerState, value: PlayerState[keyof PlayerState]): boolean {
		const state = this.getState(player);
		if (!state || key !== "AutoOpen" || !typeIs(value, "boolean")) return false;

		const oldValue = state[key];
		if (oldValue === value) return true;
		state[key] = value;

		const action: StateAction = createDataSet([key], value, oldValue);
		Network.fireClient("StateUpdate", player, action);
		return true;
	},

	Destroy() {
		states.clear();
	},
};

import { Players, Workspace } from "@rbxts/services";
import { Connector } from "shared/Connector";
import type { ServiceModule } from "shared/Bootstrap";
import { ARENA } from "shared/config/Arena";
import { Signal } from "shared/utils/Signal";

interface Court {
	Center: CFrame;
	Label?: TextLabel;
	Vacant: string;
	Player?: Player;
}

const courts: Court[] = [];
const sessions = new Map<Player, Connector>();
let lifecycle = new Connector();

function occupy(player: Player, court: Court) {
	const session = sessions.get(player);
	if (!session || !player.IsDescendantOf(Players)) return;
	court.Player = player;
	if (court.Label) court.Label.Text = player.DisplayName;
	const place = (character: Model) => session.spawn(() => {
		const root = character.WaitForChild("HumanoidRootPart", 10);
		if (!root || player.Character !== character || court.Player !== player) return;
		character.PivotTo(court.Center.mul(new CFrame(0, 4, ARENA.SpawnZ)));
	});
	session.connect(player.CharacterAdded, place);
	if (player.Character) place(player.Character);
	ArenaMapService.assigned.fire(player);
}

/** Studio owns the map. This service only binds scene markers to player sessions. */
export const ArenaMapService: ServiceModule & {
	assigned: Signal<[player: Player]>;
	center(player: Player): CFrame | undefined;
} = {
	Id: "ArenaMapService",
	assigned: new Signal<[player: Player]>(),
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		const plaza = Workspace.FindFirstChild("ArenaPlaza");
		for (let i = 1; i <= ARENA.Slots; i++) {
			const model = plaza?.FindFirstChild("Court" + i);
			const marker = model?.FindFirstChild("Center");
			if (!marker?.IsA("BasePart")) {
				warn(`[Arena] Missing Workspace.ArenaPlaza.Court${i}.Center`);
				continue;
			}
			const owner = model?.FindFirstChild("Owner", true);
			const label = owner?.IsA("TextLabel") ? owner : undefined;
			courts.push({ Center: marker.CFrame, Label: label, Vacant: label?.Text ?? "" });
		}
	},
	center(player) {
		return courts.find(court => court.Player === player)?.Center;
	},
	PlayerAdded(player) {
		sessions.set(player, lifecycle.child());
		const available = courts.find(court => !court.Player);
		if (available) occupy(player, available);
	},
	PlayerRemoving(player) {
		sessions.get(player)?.dispose();
		sessions.delete(player);
		const court = courts.find(slot => slot.Player === player);
		if (!court) return;
		court.Player = undefined;
		if (court.Label) court.Label.Text = court.Vacant;
		for (const [other] of sessions) {
			if (!other.IsDescendantOf(Players) || this.center(other)) continue;
			occupy(other, court);
			break;
		}
	},
	Destroy() {
		lifecycle.dispose();
		this.assigned.clear();
		for (const court of courts) if (court.Label) court.Label.Text = court.Vacant;
		courts.clear();
		sessions.clear();
	},
};

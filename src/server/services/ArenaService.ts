import type { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { Network } from "shared/network/Network";
import type { ArenaScene } from "shared/data/PlayerState";
import { ARENA } from "shared/config/Arena";
import { shardDrop } from "shared/config/Economy";
import { ArenaBattle } from "./ArenaBattle";
import { ArenaMapService } from "./ArenaMapService";
import { PlayerDataService } from "./PlayerDataService";
import { PlayerStateService } from "./PlayerStateService";
import { RebirthService } from "./RebirthService";
import { PetService } from "./PetService";

const battles = new Map<Player, ArenaBattle>();
let lifecycle = new Connector();
let luckUntil = 0;

function publish(player: Player, battle: ArenaBattle, refreshHud: boolean) {
	const changed = battle.takeSceneChange();
	if (changed || refreshHud) PlayerStateService.set(player, "Battle", battle.view());
	if (changed) Network.fireAllClients("ArenaUpdate", battle.scene(player.UserId));
}

function begin(player: Player, attempts = 0) {
	const data = PlayerDataService.getData(player);
	const center = ArenaMapService.center(player);
	if (!data || !center) return;
	const battle = new ArenaBattle(center, attempts, data);
	battles.set(player, battle);
	publish(player, battle, true);
}

function tickBattle(player: Player, battle: ArenaBattle, refreshHud: boolean) {
	if (battle.defeat !== "") return;
	const data = PlayerDataService.getData(player);
	if (!data) return;
	const root = battle.orb && player.Character?.FindFirstChild("HumanoidRootPart");
	const cleared = battle.step(root?.IsA("BasePart") ? root.Position : undefined);
	const kills = battle.kills;
	if (kills > 0) {
		const shards = shardDrop(battle.wave, data) * kills;
		PlayerDataService.incrementMany(player, [[["Shards"], shards], [["Kills"], kills]]);
		Network.fireClient("ShardDrop", player, shards);
		for (let i = 0; i < kills; i++) battle.dropOrb();
		battle.kills = 0;
	}
	if (battle.criticals > 0) {
		PlayerDataService.increment(player, ["CritCount"], battle.criticals);
		battle.criticals = 0;
	}
	if (cleared) {
		const wave = battle.wave;
		if (wave > data.MaxWave) PlayerDataService.set(player, ["MaxWave"], wave);
		if (wave > data.RunBest) {
			PlayerDataService.set(player, ["RunBest"], wave);
			if (wave % ARENA.MiniBossEvery === 0) PlayerDataService.increment(player, ["Gems"], ARENA.MilestoneGems);
		}
		battle.advance();
	}
	const running = battle.hasTeam() || battle.wave % ARENA.BossEvery === 0;
	publish(player, battle, (refreshHud && running) || battle.defeat !== "");
}

export const ArenaService: ServiceModule = {
	Id: "ArenaService",
	DependsOn: ["ArenaMapService", "PetService", "PlayerService", "RebirthService"],
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		Network.onServerInvoke("RequestArenas", () => {
			const scenes: ArenaScene[] = [];
			for (const [other, battle] of battles) scenes.push(battle.scene(other.UserId));
			return scenes;
		});
		Network.onServer("Strike", player => battles.get(player)?.strike());
		Network.onServer("UseSkill", (player, id) => battles.get(player)?.cast(id));
		Network.onServer("RetryWave", player => {
			const battle = battles.get(player);
			if (!battle || battle.defeat === "") return;
			if (!battle.hasTeam()) PetService.equipBest(player);
			begin(player, battle.attempts + 1);
		});
		lifecycle.add(PlayerDataService.onChanged.connect((player, action) => {
			const battle = battles.get(player);
			if (!battle) return;
			if (action.Path[0] === "Pets") battle.syncTeam();
			if (action.Path[0] === "Collection") battle.syncCollection();
		}));
		lifecycle.add(ArenaMapService.assigned.connect(player => {
			if (!battles.has(player)) begin(player);
		}));
		lifecycle.add(RebirthService.completed.connect((player, rank) => {
			if (!battles.has(player)) return;
			PetService.equipBest(player);
			begin(player);
			if (rank === 1) Network.fireClient("PetNotice", player, "First Token earned! Unlock permanent perks in Rebirth.");
			if (rank % ARENA.ServerLuckEvery === 0) {
				luckUntil = os.time() + ARENA.LuckSeconds;
				for (const [other] of battles) {
					PlayerStateService.set(other, "ServerLuckUntil", luckUntil);
					Network.fireClient("PetNotice", other, player.DisplayName + " boosted luck for the whole server!");
				}
			}
		}));
		let pulse = 0;
		lifecycle.every(ARENA.Tick, () => {
			pulse++;
			for (const [player, battle] of battles) tickBattle(player, battle, pulse % 2 === 1);
		});
	},
	PlayerAdded(player) {
		PlayerStateService.set(player, "ServerLuckUntil", luckUntil);
		begin(player);
	},
	PlayerRemoving(player) { battles.delete(player); },
	Destroy() {
		lifecycle.dispose();
		battles.clear();
		luckUntil = 0;
	},
};

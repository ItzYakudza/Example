import { Players, Workspace } from "@rbxts/services";
import { create } from "@rbxts/vide";
import { Connector } from "shared/Connector";
import type { ServiceModule } from "shared/Bootstrap";
import { Network } from "shared/network/Network";
import { ARENA, enemySpecies, waveKind } from "shared/config/Arena";
import type { ArenaScene } from "shared/data/PlayerState";
import type { Potion } from "shared/data/PlayerData";
import { getPet } from "shared/config/Pets";
import { Assets } from "client/ui/theme/Assets";
import { Theme } from "client/ui/theme/Theme";
import { EventsController } from "./EventsController";
import { createPetModel, fitToSize, getPrimary, preparePet, setPetFacing } from "./pets/PetVisuals";

interface CourtView {
	scope: Connector;
	wave: number;
	enemies: { model: Model; bar: Frame }[];
	orb?: Attachment;
}
const courts = new Map<number, CourtView>();
let lifecycle = new Connector();

function makeOpponent(scene: ArenaScene, index: number, scope: Connector) {
	const id = enemySpecies(scene.Wave, index);
	const kind = waveKind(scene.Wave);
	const model = scope.instance(createPetModel(id));
	const size = kind === "Boss" ? 6 : kind === "Mini-boss" ? 4.8 : 3.2;
	preparePet(model);
	fitToSize(model, size);
	const offset = (index - (scene.Enemies.size() - 1) / 2) * 6;
	setPetFacing(model, scene.Center.add(new Vector3(offset, size / 2, -6)), new Vector3(0, 0, -1));
	const bar = create("Frame")({
		Size: UDim2.fromScale(1, 1),
		BorderSizePixel: 0,
		BackgroundColor3: Color3.fromRGB(255, 255, 255),
		[0]: create("UIGradient")({ Color: Theme.gradients.red, Rotation: 90 }),
		[1]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
	});
	const board = create("BillboardGui")({
		Name: "Enemy",
		Adornee: getPrimary(model),
		Size: UDim2.fromScale(5.4, 1.4),
		StudsOffsetWorldSpace: new Vector3(0, size * 0.62 + 0.85, 0),
		MaxDistance: 80,
		LightInfluence: 0,
		[0]: create("TextLabel")({
			Size: UDim2.fromScale(1, 0.7),
			BackgroundColor3: Theme.colors.outline,
			BackgroundTransparency: 0.2,
			Text: kind === "Wave" ? getPet(id)?.Name ?? id : kind,
			TextColor3: Color3.fromRGB(255, 243, 223),
			TextScaled: true,
			FontFace: Theme.fonts.display,
			[0]: create("UICorner")({ CornerRadius: new UDim(0.35, 0) }),
		}),
		[1]: create("Frame")({
			Position: UDim2.fromScale(0, 0.75),
			Size: UDim2.fromScale(1, 0.25),
			BackgroundColor3: Theme.colors.outline,
			[0]: bar,
			[1]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
		}),
	});
	board.Parent = model;
	return { model, bar };
}

function updateCourt(scene: ArenaScene) {
	if (!Players.GetPlayerByUserId(scene.UserId)) return;
	let view = courts.get(scene.UserId);
	if (!view || view.wave !== scene.Wave) {
		view?.scope.dispose();
		const scope = lifecycle.child();
		view = { scope, wave: scene.Wave, enemies: scene.Enemies.map((_, i) => makeOpponent(scene, i, scope)) };
		courts.set(scene.UserId, view);
	}
	for (let i = 0; i < view.enemies.size(); i++) {
		const enemy = view.enemies[i];
		const hp = scene.Enemies[i] ?? 0;
		enemy.model.Parent = hp > 0 ? Workspace : undefined;
		enemy.bar.Size = UDim2.fromScale(hp / scene.MaxHealth, 1);
	}
	if (view.orb && (!scene.Orb || view.orb.WorldPosition !== scene.Orb.Position)) {
		view.orb.Destroy();
		view.orb = undefined;
	}
	if (scene.Orb && !view.orb && scene.UserId === Players.LocalPlayer.UserId) {
		const attachment = view.scope.instance(new Instance("Attachment"));
		attachment.Parent = Workspace.Terrain;
		attachment.WorldPosition = scene.Orb.Position;
		const marker = create("BillboardGui")({
			Adornee: attachment,
			Size: UDim2.fromScale(4, 3),
			AlwaysOnTop: true,
			MaxDistance: 90,
			[0]: create("ImageLabel")({
				Size: UDim2.fromScale(1, 0.7),
				BackgroundTransparency: 1,
				Image: scene.Orb.Kind === "Heal" ? Assets.hearth : Assets.crit,
				ScaleType: Enum.ScaleType.Fit,
			}),
			[1]: create("TextLabel")({
				Position: UDim2.fromScale(0, 0.7),
				Size: UDim2.fromScale(1, 0.3),
				Text: scene.Orb.Kind === "Heal" ? `+${ARENA.Heal * 100}% HP` : "2x DMG",
				BackgroundColor3: Theme.colors.outline,
				TextColor3: Color3.fromRGB(255, 255, 255),
				TextScaled: true,
				FontFace: Theme.fonts.display,
			}),
		});
		marker.Parent = attachment;
		view.orb = attachment;
	}
}

export const ArenaController: ServiceModule & {
	roll(): void;
	strike(): void;
	retry(): void;
	train(id: string, count: 1 | 5): void;
	cast(id: string): void;
	fuse(stackId: string): void;
	drink(kind: Potion): void;
} = {
	Id: "ArenaController",
	DependsOn: ["EventsController"],
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		lifecycle.add(EventsController.onScene.connect(updateCourt));
		lifecycle.connect(Players.PlayerRemoving, player => {
			courts.get(player.UserId)?.scope.dispose();
			courts.delete(player.UserId);
		});
	},
	roll() { Network.fireServer("Roll"); },
	strike() { Network.fireServer("Strike"); },
	retry() { Network.fireServer("RetryWave"); },
	train(id, count) { Network.fireServer("LevelPet", id, count); },
	cast(id) { Network.fireServer("UseSkill", id); },
	fuse(stackId) { Network.fireServer("FusePets", stackId); },
	drink(kind) { Network.fireServer("UsePotion", kind); },
	Destroy() {
		lifecycle.dispose();
		courts.clear();
	},
};

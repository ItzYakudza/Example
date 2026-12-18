import { Workspace } from "@rbxts/services";
import { Connector } from "shared/Connector";
import type { ServiceModule } from "shared/Bootstrap";
import { ARENA, arenaCenter } from "shared/config/Arena";

const stone = Color3.fromRGB(39, 48, 85);
const floor = Color3.fromRGB(86, 109, 161);
const trim = Color3.fromRGB(188, 213, 244);
const gold = Color3.fromRGB(255, 195, 79);
const accents = [
	Color3.fromRGB(70, 231, 211), Color3.fromRGB(99, 183, 255), Color3.fromRGB(195, 137, 255),
	Color3.fromRGB(255, 152, 112), Color3.fromRGB(255, 124, 184), Color3.fromRGB(174, 231, 88),
];
let origin = Vector3.zero;
let plaza: Folder;
let lifecycle = new Connector();
const slots = new Map<Player, number>();
const owners = new Map<number, TextLabel>();

function block(parent: Instance, name: string, center: Vector3, size: Vector3, color: Color3, glow = false): Part {
	const part = new Instance("Part");
	part.Name = name;
	part.Anchored = true;
	part.Size = size;
	part.Position = center;
	part.Color = color;
	part.Material = glow ? Enum.Material.Neon : Enum.Material.Plastic;
	part.TopSurface = glow ? Enum.SurfaceType.Smooth : Enum.SurfaceType.Studs;
	part.BottomSurface = Enum.SurfaceType.Smooth;
	part.CanTouch = false;
	part.Parent = parent;
	return part;
}

function court(parent: Folder, index: number) {
	const center = arenaCenter(origin, index);
	const accent = accents[index % accents.size()];
	const name = "Court" + (index + 1);
	const tile = (id: string, x: number, y: number, z: number, w: number, h: number, d: number, color: Color3, glow = false) =>
		block(parent, name + id, center.add(new Vector3(x, y, z)), new Vector3(w, h, d), color, glow);

	tile("Base", 0, -1.1, 0, 36, 2, 36, stone);
	tile("Field", 0, -0.5, 0, 32, 1, 32, floor);
	tile("Team", 0, 0.05, 2, 28, 0.1, 4, accent.Lerp(floor, 0.55));
	tile("Rivals", 0, 0.05, -6, 28, 0.1, 5, stone);
	tile("Line", 0, 0.04, -1.5, 27, 0.08, 0.35, trim);
	tile("Gate", 0, -0.5, 17, 12, 1, 2, accent);
	for (const side of [-1, 1]) {
		tile("Edge", side * 16.5, 0, 0, 1, 0.4, 33, accent);
		tile("Inlay", side * 15, 0.05, -1, 0.32, 0.1, 29, accent, true);
		for (const z of [-14, 14]) {
			const height = z < 0 ? 6 : 2;
			tile("Post", side * 16, height / 2, z, 3, height, 3, stone);
			tile("Cap", side * 16, height + 0.25, z, 3.5, 0.5, 3.5, trim);
			tile("Beacon", side * 16, height + 0.8, z, 2, 0.6, 2, accent, true);
		}
	}
	const banner = tile("Banner", 0, 3.5, -16, 24, 5, 1, stone);
	tile("Crown", 0, 6.25, -16, 25, 0.5, 1.5, accent);
	const face = new Instance("SurfaceGui");
	face.Face = Enum.NormalId.Back;
	face.CanvasSize = new Vector2(960, 200);
	face.Parent = banner;
	const label = new Instance("TextLabel");
	label.Size = UDim2.fromScale(0.94, 0.8);
	label.Position = UDim2.fromScale(0.03, 0.1);
	label.BackgroundTransparency = 1;
	label.TextScaled = true;
	label.TextColor3 = accent;
	label.Font = Enum.Font.FredokaOne;
	label.Text = "ARENA " + (index + 1);
	label.Parent = face;
	owners.set(index, label);
}

function spawnAtCourt(player: Player, character: Model, center: Vector3) {
	const root = character.WaitForChild("HumanoidRootPart", 10);
	if (!root || player.Character !== character || !slots.has(player)) return;
	const position = center.add(new Vector3(0, 4, 11));
	character.PivotTo(CFrame.lookAt(position, position.add(new Vector3(0, 0, -1))));
}

const sessions = new Map<Player, Connector>();
export const ArenaMapService: ServiceModule & {
	center(player: Player): Vector3 | undefined;
	lobby(): Vector3;
} = {
	Id: "ArenaMapService",
	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		const spawn = Workspace.FindFirstChildWhichIsA("SpawnLocation", true);
		origin = spawn ? spawn.Position.add(new Vector3(0, spawn.Size.Y / 2 + 0.15, 0)) : new Vector3(0, 1, 0);
		const map = lifecycle.instance(new Instance("Folder"));
		map.Name = "ArenaPlaza";
		plaza = map;
		const width = ARENA.Pitch * ARENA.Slots + 12;
		block(map, "Foundation", origin.add(new Vector3(0, -3, -10)), new Vector3(width, 5, 94), stone);
		block(map, "Promenade", origin.add(new Vector3(0, -0.5, 8)), new Vector3(width, 1, 44), floor);
		for (const z of [-10, 4, 28]) {
			block(map, "Lane", origin.add(new Vector3(0, 0.04, z)), new Vector3(width, 0.08, 1), trim);
		}
		for (const side of [-1, 1]) {
			block(map, "Boundary", origin.add(new Vector3(side * (width / 2 - 1), 0.5, -10)), new Vector3(2, 2, 94), trim);
			block(map, "VaultTrim", origin.add(new Vector3(side * 36, 0.05, 15)), new Vector3(1, 0.1, 20), gold);
		}
		for (let i = 0; i < ARENA.Slots; i++) court(map, i);
		map.Parent = Workspace;
	},
	lobby() { return origin; },
	center(player) {
		const slot = slots.get(player);
		return slot === undefined ? undefined : arenaCenter(origin, slot);
	},
	PlayerAdded(player) {
		const used = new Set<number>();
		for (const [, slot] of slots) used.add(slot);
		let index = 0;
		while (used.has(index)) index++;
		if (index >= ARENA.Slots && !owners.has(index)) {
			// Keep overflow servers playable when MaxPlayers has not yet been set to six.
			court(plaza, index);
			block(plaza, "Extension", arenaCenter(origin, index).add(new Vector3(0, -0.5, 28)),
				new Vector3(ARENA.Pitch, 1, 20), floor);
		}
		slots.set(player, index);
		const label = owners.get(index)!;
		label.Text = player.DisplayName + "  /  " + (index + 1);
		const center = arenaCenter(origin, index);
		const scope = lifecycle.child();
		sessions.set(player, scope);
		const place = (character: Model) => scope.spawn(() => spawnAtCourt(player, character, center));
		scope.connect(player.CharacterAdded, place);
		if (player.Character) place(player.Character);
	},
	PlayerRemoving(player) {
		const slot = slots.get(player);
		if (slot !== undefined) owners.get(slot)!.Text = "ARENA " + (slot + 1);
		sessions.get(player)?.dispose();
		sessions.delete(player);
		slots.delete(player);
	},
	Destroy() {
		lifecycle.dispose();
		slots.clear();
		owners.clear();
		sessions.clear();
	},
};

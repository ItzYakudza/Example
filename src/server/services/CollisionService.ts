// server/services/CollisionService.ts
import { PhysicsService } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { ServiceModule } from "shared/Bootstrap";

const GROUP = "Characters";
const playerScopes = new Map<number, Connector>();

function setCharacterGroup(character: Model) {
	for (const descendant of character.GetDescendants()) {
		if (descendant.IsA("BasePart")) descendant.CollisionGroup = GROUP;
	}
}

function bindPlayer(player: Player) {
	playerScopes.get(player.UserId)?.dispose();
	const scope = new Connector();
	playerScopes.set(player.UserId, scope);

	let characterScope: Connector | undefined;
	const bindCharacter = (character: Model) => {
		characterScope?.dispose();
		setCharacterGroup(character);
		const nextScope = scope.child();
		characterScope = nextScope;
		nextScope.connect(character.DescendantAdded, descendant => {
			if (descendant.IsA("BasePart")) descendant.CollisionGroup = GROUP;
		});
		nextScope.once(character.Destroying, () => {
			nextScope.dispose();
			if (characterScope === nextScope) characterScope = undefined;
		});
	};

	scope.connect(player.CharacterAdded, bindCharacter);
	scope.connect(player.CharacterRemoving, () => {
		characterScope?.dispose();
		characterScope = undefined;
	});

	if (player.Character) bindCharacter(player.Character);
}

function unbindPlayer(player: Player) {
	playerScopes.get(player.UserId)?.dispose();
	playerScopes.delete(player.UserId);
}

export const CollisionService: ServiceModule = {
	Id: "CollisionService",

	Init() {
		const [ok] = pcall(() => PhysicsService.RegisterCollisionGroup(GROUP));
		if (!ok) {
			// The collision group may already exist.
		}
		PhysicsService.CollisionGroupSetCollidable(GROUP, GROUP, false);
	},

	PlayerAdded(player: Player) {
		bindPlayer(player);
	},

	PlayerRemoving(player: Player) {
		unbindPlayer(player);
	},
};

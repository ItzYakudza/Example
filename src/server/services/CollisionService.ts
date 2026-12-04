// server/services/CollisionService.ts
import { PhysicsService, Players } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";

const GROUP = "Characters";

function setCharacterGroup(character: Model) {
	for (const descendant of character.GetDescendants()) {
		if (descendant.IsA("BasePart")) {
			descendant.CollisionGroup = GROUP;
		}
	}

	character.DescendantAdded.Connect((descendant) => {
		if (descendant.IsA("BasePart")) {
			descendant.CollisionGroup = GROUP;
		}
	});
}

export const CollisionService: ServiceModule = {
	Id: "CollisionService",

	Init() {
		// Создаём группу и отключаем коллизию внутри неё
		const [ok] = pcall(() => PhysicsService.RegisterCollisionGroup(GROUP));
		if (!ok) {
			// группа уже могла существовать
		}
		PhysicsService.CollisionGroupSetCollidable(GROUP, GROUP, false);
	},

	PlayerAdded(player: Player) {
		const onCharacter = (character: Model) => {
			setCharacterGroup(character);
		};

		if (player.Character) {
			onCharacter(player.Character);
		}

		player.CharacterAdded.Connect(onCharacter);
	},
};
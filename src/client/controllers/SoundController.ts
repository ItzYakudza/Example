import { SoundService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { SOUND_DEFINITIONS, SoundName } from "shared/config/Sounds";

export interface SoundPlayOptions {
	volume?: number;
	playbackSpeed?: number;
}

const MAX_ACTIVE_SOUNDS = 14;
const SOUND_LIFETIME_LIMIT = 12;

const activeSounds: Sound[] = [];
const lastPlayed = new Map<SoundName, number>();
let soundGroup: SoundGroup | undefined;
let enabled = true;
let masterVolume = 0.8;

function removeSound(sound: Sound) {
	const index = activeSounds.indexOf(sound);
	if (index >= 0) activeSounds.remove(index);
	if (sound.Parent) {
		sound.Stop();
		sound.Destroy();
	}
}

export const SoundController: ServiceModule & {
	play(name: SoundName, options?: SoundPlayOptions): void;
	setEnabled(value: boolean): void;
	setVolume(value: number): void;
} = {
	Id: "SoundController",

	Init() {
		const previous = SoundService.FindFirstChild("GameSFX");
		previous?.Destroy();

		const group = new Instance("SoundGroup");
		group.Name = "GameSFX";
		group.Volume = masterVolume;
		group.Parent = SoundService;
		soundGroup = group;
	},

	Destroy() {
		while (activeSounds.size() > 0) {
			removeSound(activeSounds[activeSounds.size() - 1]);
		}
		soundGroup?.Destroy();
		soundGroup = undefined;
		lastPlayed.clear();
	},

	play(name, options = {}) {
		const definition = SOUND_DEFINITIONS[name];
		if (!enabled || !soundGroup || definition.id <= 0) return;

		const now = os.clock();
		const previousPlay = lastPlayed.get(name) ?? -math.huge;
		if (now - previousPlay < definition.cooldown) return;
		lastPlayed.set(name, now);

		while (activeSounds.size() >= MAX_ACTIVE_SOUNDS) {
			removeSound(activeSounds[0]);
		}

		const pitchOffset = (math.random() * 2 - 1) * definition.pitchVariance;
		const sound = new Instance("Sound");
		sound.Name = `SFX_${name}`;
		sound.SoundId = `rbxassetid://${definition.id}`;
		sound.Volume = math.clamp(definition.volume * (options.volume ?? 1), 0, 1);
		sound.PlaybackSpeed = math.max(0.1, options.playbackSpeed ?? definition.playbackSpeed + pitchOffset);
		sound.SoundGroup = soundGroup;
		sound.Parent = SoundService;
		activeSounds.push(sound);

		const endedConnection = sound.Ended.Connect(() => removeSound(sound));
		sound.Destroying.Connect(() => endedConnection.Disconnect());
		task.delay(SOUND_LIFETIME_LIMIT, () => removeSound(sound));
		sound.Play();
	},

	setEnabled(value) {
		enabled = value;
		if (soundGroup) soundGroup.Volume = enabled ? masterVolume : 0;
	},

	setVolume(value) {
		masterVolume = math.clamp(value, 0, 1);
		if (soundGroup) soundGroup.Volume = enabled ? masterVolume : 0;
	},
};

import { SoundService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { MUSIC_DEFINITION, SOUND_DEFINITIONS, SoundName } from "shared/config/Sounds";

export interface SoundPlayOptions {
	volume?: number;
	playbackSpeed?: number;
}

const activeSounds = new Set<Sound>();
const lastPlayed = new Map<SoundName, number>();

let sfxGroup: SoundGroup | undefined;
let musicGroup: SoundGroup | undefined;
let musicSound: Sound | undefined;
let enabled = true;
let masterSfxVolume = 0.8;
let masterMusicVolume: number = MUSIC_DEFINITION.volume;

function removeSound(sound: Sound): void {
	activeSounds.delete(sound);
	if (sound.Parent) {
		sound.Stop();
		sound.Destroy();
	}
}

function startMusic(): void {
	if (!enabled || !musicGroup || MUSIC_DEFINITION.id <= 0) return;

	if (!musicSound || !musicSound.Parent) {
		const sound = new Instance("Sound");
		sound.Name = "BackgroundMusic";
		sound.SoundId = `rbxassetid://${MUSIC_DEFINITION.id}`;
		sound.Volume = 1;
		sound.PlaybackSpeed = 1;
		sound.Looped = true;
		sound.SoundGroup = musicGroup;
		sound.Parent = SoundService;
		musicSound = sound;
	}

	if (!musicSound.IsPlaying) musicSound.Play();
}

export const SoundController: ServiceModule & {
	play(name: SoundName, options?: SoundPlayOptions): void;
	startMusic(): void;
	stopMusic(): void;
	setEnabled(value: boolean): void;
	setVolume(value: number): void;
	setMusicVolume(value: number): void;
} = {
	Id: "SoundController",

	Init() {
		SoundService.FindFirstChild("GameSFX")?.Destroy();
		SoundService.FindFirstChild("GameMusicGroup")?.Destroy();
		SoundService.FindFirstChild("BackgroundMusic")?.Destroy();

		const effects = new Instance("SoundGroup");
		effects.Name = "GameSFX";
		effects.Volume = enabled ? masterSfxVolume : 0;
		effects.Parent = SoundService;
		sfxGroup = effects;

		const music = new Instance("SoundGroup");
		music.Name = "GameMusicGroup";
		music.Volume = enabled ? masterMusicVolume : 0;
		music.Parent = SoundService;
		musicGroup = music;
	},

	Start() {
		this.startMusic();
	},

	Destroy() {
		const sounds: Sound[] = [];
		for (const sound of activeSounds) sounds.push(sound);
		for (const sound of sounds) removeSound(sound);
		activeSounds.clear();

		musicSound?.Stop();
		musicSound?.Destroy();
		musicSound = undefined;

		sfxGroup?.Destroy();
		sfxGroup = undefined;
		musicGroup?.Destroy();
		musicGroup = undefined;
		lastPlayed.clear();
	},

	play(name, options = {}) {
		const definition = SOUND_DEFINITIONS[name];
		if (!enabled || !sfxGroup || definition.id <= 0) return;

		const now = os.clock();
		const previousPlay = lastPlayed.get(name) ?? -math.huge;
		if (now - previousPlay < definition.cooldown) return;
		lastPlayed.set(name, now);

		const pitchOffset = (math.random() * 2 - 1) * definition.pitchVariance;
		const sound = new Instance("Sound");
		sound.Name = `SFX_${name}`;
		sound.SoundId = `rbxassetid://${definition.id}`;
		sound.Volume = math.clamp(definition.volume * (options.volume ?? 1), 0, 1);
		sound.PlaybackSpeed = math.max(0.1, options.playbackSpeed ?? definition.playbackSpeed + pitchOffset);
		sound.SoundGroup = sfxGroup;
		sound.Parent = SoundService;
		activeSounds.add(sound);

		// Each effect lives until Roblox reports that playback has ended.
		sound.Ended.Connect(() => removeSound(sound));
		sound.Play();
	},

	startMusic() {
		startMusic();
	},

	stopMusic() {
		musicSound?.Stop();
	},

	setEnabled(value) {
		enabled = value;
		if (sfxGroup) sfxGroup.Volume = enabled ? masterSfxVolume : 0;
		if (musicGroup) musicGroup.Volume = enabled ? masterMusicVolume : 0;
		if (enabled && !musicSound?.IsPlaying) startMusic();
	},

	setVolume(value) {
		masterSfxVolume = math.clamp(value, 0, 1);
		if (sfxGroup) sfxGroup.Volume = enabled ? masterSfxVolume : 0;
	},

	setMusicVolume(value) {
		masterMusicVolume = math.clamp(value, 0, 1);
		if (musicGroup) musicGroup.Volume = enabled ? masterMusicVolume : 0;
	},
};

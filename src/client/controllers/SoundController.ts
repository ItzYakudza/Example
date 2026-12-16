import { ContentProvider, SoundService, UserInputService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { Connector } from "shared/Connector";
import { MUSIC_DEFINITION, SOUND_DEFINITIONS, SoundName } from "shared/config/Sounds";

export interface SoundPlayOptions {
	volume?: number;
	playbackSpeed?: number;
}

const SOUND_NAMES: SoundName[] = [
	"UI_CLICK",
	"WINDOW_OPEN",
	"WINDOW_CLOSE",
	"EGG_WOBBLE",
	"EGG_CRACK",
	"PET_REVEAL",
	"RARE_PET_REVEAL",
	"ERROR",
];

const SOUND_POOL_SIZES: Record<SoundName, number> = {
	UI_CLICK: 8,
	WINDOW_OPEN: 2,
	WINDOW_CLOSE: 2,
	EGG_WOBBLE: 2,
	EGG_CRACK: 2,
	PET_REVEAL: 2,
	RARE_PET_REVEAL: 2,
	ERROR: 2,
};

const soundPools = new Map<SoundName, Sound[]>();
const nextSoundIndex = new Map<SoundName, number>();
const lastPlayed = new Map<SoundName, number>();
let preloadAssets: Instance[] = [];
let preloadStarted = false;
let preloadGeneration = 0;

let sfxGroup: SoundGroup | undefined;
let musicGroup: SoundGroup | undefined;
let musicSound: Sound | undefined;
let enabled = true;
let masterSfxVolume = 1;
let masterMusicVolume: number = MUSIC_DEFINITION.volume;
let assetsReady = false;
let destroyed = false;
let lifecycle = new Connector();

function preload(): void {
	if (preloadStarted || assetsReady || destroyed) return;
	preloadStarted = true;
	const generation = preloadGeneration;

	lifecycle.spawn(() => {
		try {
			ContentProvider.PreloadAsync(preloadAssets);
		} catch (error) {
			warn(`[SoundController] Audio preload failed: ${error}`);
		}

		if (destroyed || generation !== preloadGeneration) return;
		assetsReady = true;
		startMusic();
	});
}

function startMusic(): void {
	if (!enabled || !assetsReady || !musicGroup || !musicSound || MUSIC_DEFINITION.id <= 0) return;
	if (!musicSound.IsPlaying) musicSound.Play();
}

function createSoundPool(preloadAssets: Instance[]): void {
	for (const name of SOUND_NAMES) {
		const definition = SOUND_DEFINITIONS[name];
		const pool: Sound[] = [];

		for (let index = 0; index < SOUND_POOL_SIZES[name]; index++) {
			const sound = new Instance("Sound");
			sound.Name = `SFX_${name}_${index + 1}`;
			sound.SoundId = `rbxassetid://${definition.id}`;
			sound.Volume = 1;
			sound.PlaybackSpeed = definition.playbackSpeed;
			sound.SoundGroup = sfxGroup;
			sound.Parent = SoundService;
			pool.push(sound);
			preloadAssets.push(sound);
		}

		soundPools.set(name, pool);
		nextSoundIndex.set(name, 0);
	}

	if (MUSIC_DEFINITION.id > 0 && musicGroup) {
		const sound = new Instance("Sound");
		sound.Name = "BackgroundMusic";
		sound.SoundId = `rbxassetid://${MUSIC_DEFINITION.id}`;
		sound.Volume = 1;
		sound.PlaybackSpeed = 1;
		sound.Looped = true;
		sound.SoundGroup = musicGroup;
		sound.Parent = SoundService;
		musicSound = sound;
		preloadAssets.push(sound);
	}
}

export const SoundController: ServiceModule & {
	play(name: SoundName, options?: SoundPlayOptions): void;
	startMusic(): void;
	stopMusic(): void;
	setEnabled(value: boolean): void;
	setVolume(value: number): void;
	setMusicVolume(value: number): void;
	Preload(): void;
} = {
	Id: "SoundController",

	Init() {
		if (!lifecycle.isConnected()) lifecycle = new Connector();
		destroyed = false;
		assetsReady = false;
		preloadStarted = false;
		preloadGeneration++;
		preloadAssets = [];
		soundPools.clear();
		nextSoundIndex.clear();
		lastPlayed.clear();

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

		createSoundPool(preloadAssets);
		lifecycle.connect(UserInputService.InputBegan, (input, gameProcessed) => {
			if (!gameProcessed && (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch)) {
				this.play("UI_CLICK");
			}
		});
	},

	Start() {
		this.Preload();
	},

	Destroy() {
		destroyed = true;
		lifecycle.dispose();
		lifecycle = new Connector();
		assetsReady = false;
		preloadStarted = false;
		preloadGeneration++;

		for (const [, pool] of soundPools) {
			for (const sound of pool) {
				sound.Stop();
				sound.Destroy();
			}
		}
		soundPools.clear();
		nextSoundIndex.clear();

		musicSound?.Stop();
		musicSound?.Destroy();
		musicSound = undefined;

		sfxGroup?.Destroy();
		sfxGroup = undefined;
		musicGroup?.Destroy();
		musicGroup = undefined;
		lastPlayed.clear();
		preloadAssets = [];
	},

	Preload() {
		preload();
	},

	play(name, options = {}) {
		if (!enabled || !assetsReady || !sfxGroup) return;

		const definition = SOUND_DEFINITIONS[name];
		if (definition.id <= 0) return;

		const now = os.clock();
		const previousPlay = lastPlayed.get(name) ?? -math.huge;
		if (now - previousPlay < definition.cooldown) return;
		lastPlayed.set(name, now);

		const pool = soundPools.get(name);
		if (!pool || pool.size() === 0) return;

		const startIndex = nextSoundIndex.get(name) ?? 0;
		let selectedSound: Sound | undefined;

		for (let offset = 0; offset < pool.size(); offset++) {
			const index = (startIndex + offset) % pool.size();
			const candidate = pool[index];
			if (!candidate.IsPlaying) {
				selectedSound = candidate;
				nextSoundIndex.set(name, (index + 1) % pool.size());
				break;
			}
		}

		if (!selectedSound) {
			selectedSound = pool[startIndex];
			selectedSound.Stop();
			nextSoundIndex.set(name, (startIndex + 1) % pool.size());
		}

		const pitchOffset = (math.random() * 2 - 1) * definition.pitchVariance;
		selectedSound.Volume = math.clamp(definition.volume * (options.volume ?? 1), 0, 1);
		selectedSound.PlaybackSpeed = math.max(
			0.1,
			options.playbackSpeed ?? definition.playbackSpeed + pitchOffset,
		);
		selectedSound.TimePosition = 0;
		selectedSound.Play();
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
		if (enabled) startMusic();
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

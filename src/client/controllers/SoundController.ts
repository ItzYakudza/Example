import { ContentProvider, SoundService } from "@rbxts/services";
import { ServiceModule } from "shared/Bootstrap";
import { MUSIC_DEFINITION, SOUND_DEFINITIONS, SoundName } from "shared/config/Sounds";

export interface SoundPlayOptions {
	volume?: number;
	playbackSpeed?: number;
}

const SOUND_NAMES: SoundName[] = [
	"UI_CLICK",
	"MAIN_CLICK",
	"WINDOW_OPEN",
	"WINDOW_CLOSE",
	"EGG_WOBBLE",
	"EGG_CRACK",
	"PET_REVEAL",
	"RARE_PET_REVEAL",
	"ERROR",
];
const SFX_VOICES_PER_SOUND = 4;

const soundPools = new Map<SoundName, Sound[]>();
const nextVoiceIndex = new Map<SoundName, number>();
const lastPlayed = new Map<SoundName, number>();

let sfxFolder: Folder | undefined;
let sfxGroup: SoundGroup | undefined;
let musicGroup: SoundGroup | undefined;
let musicSound: Sound | undefined;
let enabled = true;
let masterSfxVolume = 0.9;
let masterMusicVolume: number = MUSIC_DEFINITION.volume;
let musicRequested = false;

function startMusic(): void {
	musicRequested = true;
	if (!enabled || !musicGroup || !musicSound || !musicSound.IsLoaded) return;
	if (!musicSound.IsPlaying) musicSound.Play();
}

function preloadAudio(assets: Instance[]): void {
	task.spawn(() => {
		try {
			ContentProvider.PreloadAsync(assets);
		} catch {
			warn("[SoundController] Some audio assets failed to preload.");
		}

		// Music starts only after its asset has been prepared, avoiding a delayed first play.
		if (musicRequested) startMusic();
	});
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
		SoundService.FindFirstChild("GameSFXSounds")?.Destroy();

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

		const folder = new Instance("Folder");
		folder.Name = "GameSFXSounds";
		folder.Parent = SoundService;
		sfxFolder = folder;

		const preloadAssets: Instance[] = [];

		for (const name of SOUND_NAMES) {
			const definition = SOUND_DEFINITIONS[name];
			const voices: Sound[] = [];

			for (let index = 0; index < SFX_VOICES_PER_SOUND; index++) {
				const sound = new Instance("Sound");
				sound.Name = `SFX_${name}_${index + 1}`;
				sound.SoundId = `rbxassetid://${definition.id}`;
				sound.Volume = definition.volume;
				sound.PlaybackSpeed = definition.playbackSpeed;
				sound.SoundGroup = effects;
				sound.Parent = folder;
				voices.push(sound);
				preloadAssets.push(sound);
			}

			soundPools.set(name, voices);
			nextVoiceIndex.set(name, 0);
		}

		const musicTrack = new Instance("Sound");
		musicTrack.Name = "BackgroundMusic";
		musicTrack.SoundId = `rbxassetid://${MUSIC_DEFINITION.id}`;
		musicTrack.Volume = 1;
		musicTrack.PlaybackSpeed = 1;
		musicTrack.Looped = true;
		musicTrack.SoundGroup = music;
		musicTrack.Parent = SoundService;
		musicSound = musicTrack;
		preloadAssets.push(musicTrack);

		preloadAudio(preloadAssets);
	},

	Start() {
		this.startMusic();
	},

	Destroy() {
		for (const voices of soundPools.values()) {
			for (const sound of voices) {
				sound.Stop();
				sound.Destroy();
			}
		}
		soundPools.clear();
		nextVoiceIndex.clear();
		lastPlayed.clear();

		musicSound?.Stop();
		musicSound?.Destroy();
		musicSound = undefined;

		sfxFolder?.Destroy();
		sfxFolder = undefined;
		sfxGroup?.Destroy();
		sfxGroup = undefined;
		musicGroup?.Destroy();
		musicGroup = undefined;
		musicRequested = false;
	},

	play(name, options = {}) {
		const definition = SOUND_DEFINITIONS[name];
		if (!enabled || !sfxGroup) return;

		const now = os.clock();
		const previousPlay = lastPlayed.get(name) ?? -math.huge;
		if (now - previousPlay < definition.cooldown) return;

		const voices = soundPools.get(name);
		if (!voices || voices.size() === 0) return;

		const startIndex = nextVoiceIndex.get(name) ?? 0;
		let selected: Sound | undefined;
		let selectedIndex = startIndex;

		// Prefer a loaded idle voice so rapid clicks never wait for an earlier sound.
		for (let offset = 0; offset < voices.size(); offset++) {
			const index = (startIndex + offset) % voices.size();
			const candidate = voices[index];
			if (candidate.IsLoaded && !candidate.IsPlaying) {
				selected = candidate;
				selectedIndex = index;
				break;
			}
		}

		// If all voices are busy, reuse the next loaded one rather than allocating a new Sound.
		if (!selected) {
			for (let offset = 0; offset < voices.size(); offset++) {
				const index = (startIndex + offset) % voices.size();
				const candidate = voices[index];
				if (candidate.IsLoaded) {
					selected = candidate;
					selectedIndex = index;
					break;
				}
			}
		}

		// Never queue an unloaded sound; that would play noticeably late.
		if (!selected) return;

		lastPlayed.set(name, now);
		nextVoiceIndex.set(name, (selectedIndex + 1) % voices.size());

		if (selected.IsPlaying) selected.Stop();
		selected.TimePosition = 0;
		const pitchOffset = (math.random() * 2 - 1) * definition.pitchVariance;
		selected.Volume = math.clamp(definition.volume * (options.volume ?? 1), 0, 1);
		selected.PlaybackSpeed = math.max(0.1, options.playbackSpeed ?? definition.playbackSpeed + pitchOffset);
		selected.Play();
	},

	startMusic() {
		startMusic();
	},

	stopMusic() {
		musicRequested = false;
		musicSound?.Stop();
	},

	setEnabled(value) {
		enabled = value;
		if (sfxGroup) sfxGroup.Volume = enabled ? masterSfxVolume : 0;
		if (musicGroup) musicGroup.Volume = enabled ? masterMusicVolume : 0;
		if (enabled && musicRequested) startMusic();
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

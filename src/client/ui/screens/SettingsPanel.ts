import { Lighting, UserInputService } from "@rbxts/services";
import { Connector } from "shared/Connector";
import { cleanup, create, effect, source } from "@rbxts/vide";
import { SoundController } from "client/controllers/SoundController";
import { FeatureButton } from "client/ui/components/FeatureButton";
import { Window } from "client/ui/components/Window";
import { PlayerDataStore } from "client/ui/stores/PlayerDataStore";
import { UiStore } from "client/ui/stores/UiStore";
import { Theme } from "client/ui/theme/Theme";
import { getAvailablePetRarities } from "shared/config/Pets";
import type { PetRarity } from "shared/config/PetCatalog";
import { GraphicsMode, KeepRarity, PlayerSettings } from "shared/data/PlayerData";
import { Network } from "shared/network/Network";

const WHITE = Color3.fromRGB(255, 255, 255);
const DARK = Color3.fromRGB(28, 31, 57);
const MUTED = Color3.fromRGB(190, 198, 225);

function settingLabel(name: string, text: string, position: UDim2, size: UDim2, textSize = 26) {
	return create("TextLabel")({
		Name: name,
		Size: size,
		Position: position,
		BackgroundTransparency: 1,
		Text: text,
		TextSize: textSize,
		FontFace: Theme.fonts.display,
		TextColor3: WHITE,
		TextXAlignment: Enum.TextXAlignment.Left,
		TextYAlignment: Enum.TextYAlignment.Center,
		[0]: create("UIStroke")({
			Color: Theme.colors.textOutline,
			Thickness: Theme.sizes.textStroke,
			LineJoinMode: Enum.LineJoinMode.Bevel,
		}),
	});
}

function VolumeSlider(name: string, title: string, y: number, value: () => number, onChanged: (value: number) => void) {
	const lifecycle = new Connector();
	let dragging = false;
	let track!: Frame;
	let knobScale!: UIScale;

	const updateFromX = (screenX: number) => {
		if (track.AbsoluteSize.X <= 0) return;
		const ratio = math.clamp((screenX - track.AbsolutePosition.X) / track.AbsoluteSize.X, 0, 1);
		onChanged(math.floor(ratio * 100 + 0.5) / 100);
	};

	const trackInput = create("TextButton")({
		Name: "Input",
		Size: UDim2.fromScale(1, 1),
		BackgroundTransparency: 1,
		Text: "",
		AutoButtonColor: false,
		ZIndex: 5,
		InputBegan: (input: InputObject) => {
			if (input.UserInputType !== Enum.UserInputType.MouseButton1 && input.UserInputType !== Enum.UserInputType.Touch) return;
			dragging = true;
			lifecycle.tween(knobScale, new TweenInfo(0.1, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1.18 });
			updateFromX(input.Position.X);
		},
	});

	track = create("Frame")({
		Name: name + "Track",
		Size: new UDim2(1, 0, 0, 24),
		Position: UDim2.fromOffset(0, 42),
		BackgroundColor3: DARK,
		BorderSizePixel: 0,
		ZIndex: 2,
		[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
		[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3 }),
		[2]: create("Frame")({
			Name: "Fill",
			Size: () => UDim2.fromScale(value(), 1),
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			ZIndex: 3,
			[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
			[1]: create("UIGradient")({ Color: Theme.gradients.blue, Rotation: 0 }),
		}),
		[3]: create("Frame")({
			Name: "Knob",
			Size: UDim2.fromOffset(30, 30),
			Position: () => new UDim2(value(), 0, 0.5, 0),
			AnchorPoint: new Vector2(0.5, 0.5),
			BackgroundColor3: WHITE,
			BorderSizePixel: 0,
			ZIndex: 4,
			[0]: create("UICorner")({ CornerRadius: new UDim(1, 0) }),
			[1]: create("UIStroke")({ Color: Theme.colors.outline, Thickness: 3 }),
			[2]: (knobScale = create("UIScale")({ Scale: 1 }) as UIScale),
		}),
		[4]: trackInput,
	});

	lifecycle.connect(UserInputService.InputChanged, (input) => {
		if (!dragging) return;
		if (input.UserInputType === Enum.UserInputType.MouseMovement || input.UserInputType === Enum.UserInputType.Touch) {
			updateFromX(input.Position.X);
		}
	});
	lifecycle.connect(UserInputService.InputEnded, (input) => {
		if (input.UserInputType === Enum.UserInputType.MouseButton1 || input.UserInputType === Enum.UserInputType.Touch) {
			dragging = false;
			lifecycle.tween(knobScale, new TweenInfo(0.12, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Scale: 1 });
		}
	});
	cleanup(() => {
		dragging = false;
		lifecycle.dispose();
	});

	return create("Frame")({
		Name: name,
		Size: new UDim2(1, 0, 0, 76),
		Position: UDim2.fromOffset(0, y),
		BackgroundTransparency: 1,
		[0]: settingLabel(name + "Label", title, UDim2.fromOffset(0, 0), new UDim2(0.75, 0, 0, 34), 25),
		[1]: create("TextLabel")({
			Name: "Value",
			Size: new UDim2(0.25, 0, 0, 34),
			Position: new UDim2(0.75, 0, 0, 0),
			BackgroundTransparency: 1,
			Text: () => `${math.floor(value() * 100 + 0.5)}%`,
			TextSize: 23,
			FontFace: Theme.fonts.bold,
			TextColor3: MUTED,
			TextXAlignment: Enum.TextXAlignment.Right,
		}),
		[2]: track,
	});
}

function nextKeepRarity(current: KeepRarity): KeepRarity {
	const available = getAvailablePetRarities();
	if (current === "All") return available[0] ?? "All";
	const index = available.indexOf(current as PetRarity);
	return available[index + 1] ?? "All";
}

export function SettingsPanel() {
	const lifecycle = new Connector();
	const open = UiStore.isOpen("settings");
	const savedSettings = PlayerDataStore.get<PlayerSettings>(["Settings"]);
	const soundsEnabled = source(true);
	const sfxVolume = source(1);
	const musicVolume = source(0.2);
	const keepRarity = source<KeepRarity>("All");
	const graphicsMode = source<GraphicsMode>("Balanced");

	let soundSaveGeneration = 0;
	let raritySaveGeneration = 0;
	let graphicsSaveGeneration = 0;

	const queueSoundSettingsSave = () => {
		const generation = ++soundSaveGeneration;
		const send = () => {
			if (generation !== soundSaveGeneration) return;
			if (!PlayerDataStore.isReady()) {
				lifecycle.delay(0.2, send);
				return;
			}
			Network.fireServer("SetSoundSettings", soundsEnabled(), sfxVolume(), musicVolume());
		};
		lifecycle.delay(0.25, send);
	};

	const queueGraphicsModeSave = (value: GraphicsMode) => {
		const generation = ++graphicsSaveGeneration;
		const send = () => {
			if (generation !== graphicsSaveGeneration) return;
			if (!PlayerDataStore.isReady()) { lifecycle.delay(0.2, send); return; }
			Network.fireServer("SetGraphicsMode", value);
		};
		lifecycle.delay(0.1, send);
	};
	const applyGraphicsMode = (mode: GraphicsMode) => {
		Lighting.GlobalShadows = mode !== "Low";
		Lighting.EnvironmentDiffuseScale = mode === "Low" ? 0.25 : mode === "Balanced" ? 0.65 : 1;
		Lighting.EnvironmentSpecularScale = mode === "Low" ? 0.2 : mode === "Balanced" ? 0.65 : 1;
	};
	let graphicsIndicator: Frame | undefined;
	const selectGraphicsMode = (mode: GraphicsMode) => {
		graphicsMode(mode);
		if (graphicsIndicator) {
			lifecycle.tween(
				graphicsIndicator,
				new TweenInfo(0.2, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
				{ Position: UDim2.fromOffset(mode === "Low" ? 154 : 4, 6) },
			);
		}
		applyGraphicsMode(mode);
		queueGraphicsModeSave(mode);
	};

	const queueKeepRaritySave = (value: KeepRarity) => {
		const generation = ++raritySaveGeneration;
		const send = () => {
			if (generation !== raritySaveGeneration) return;
			if (!PlayerDataStore.isReady()) {
				lifecycle.delay(0.2, send);
				return;
			}
			Network.fireServer("SetKeepRarity", value);
		};
		lifecycle.delay(0.1, send);
	};

	effect(() => {
		const settings = savedSettings();
		if (!settings) return;
		soundsEnabled(settings.SoundsEnabled);
		sfxVolume(settings.SfxVolume);
		musicVolume(settings.MusicVolume);
		keepRarity(settings.KeepRarity);
		graphicsMode(settings.GraphicsMode ?? "Balanced");
		applyGraphicsMode(settings.GraphicsMode ?? "Balanced");
		SoundController.setEnabled(settings.SoundsEnabled);
		SoundController.setVolume(settings.SfxVolume);
		SoundController.setMusicVolume(settings.MusicVolume);
	});

	cleanup(() => {
		lifecycle.dispose();
		soundSaveGeneration++;
		raritySaveGeneration++;
		graphicsSaveGeneration++;
	});

	const changeSfxVolume = (value: number) => {
		sfxVolume(value);
		SoundController.setVolume(value);
		queueSoundSettingsSave();
	};
	const changeMusicVolume = (value: number) => {
		musicVolume(value);
		SoundController.setMusicVolume(value);
		queueSoundSettingsSave();
	};
	const toggleSounds = () => {
		const enabled = !soundsEnabled();
		soundsEnabled(enabled);
		SoundController.setEnabled(enabled);
		queueSoundSettingsSave();
	};
	const cycleRarity = () => {
		const nextValue = nextKeepRarity(keepRarity());
		keepRarity(nextValue);
		queueKeepRaritySave(nextValue);
	};

	const rarityText = () => keepRarity() === "All" ? "All" : keepRarity() + "+";
	const rarityGradient = () => {
		if (keepRarity() === "All") return Theme.gradients.solidWhite;
		const gradients = Theme.rarity as unknown as Partial<Record<PetRarity, ColorSequence>>;
		return gradients[keepRarity() as PetRarity] ?? Theme.gradients.rainbow;
	};

	return Window({
		name: "SettingsPanel",
		title: "SETTINGS",
		size: UDim2.fromOffset(900, 820),
		visible: open,
		onClose: () => UiStore.close("settings"),
		instantClose: UiStore.isInstantClosing("settings"),
		children: [
			settingLabel("AudioHeading", "AUDIO", UDim2.fromOffset(0, 0), new UDim2(1, 0, 0, 34), 28),
			settingLabel("SoundEnabledLabel", "Sounds", UDim2.fromOffset(0, 43), new UDim2(0.6, 0, 0, 56), 26),
			FeatureButton({
				name: "SoundEnabledToggle",
				text: () => soundsEnabled() ? "ON" : "OFF",
				size: UDim2.fromOffset(150, 58),
				position: UDim2.fromOffset(600, 42),
				anchorPoint: new Vector2(0, 0),
				gradient: () => soundsEnabled() ? Theme.gradients.green : Theme.gradients.red,
				textSize: 30,
				onClick: toggleSounds,
			}),
			VolumeSlider("SfxVolume", "SFX Volume", 116, sfxVolume, changeSfxVolume),
			VolumeSlider("MusicVolume", "Music Volume", 214, musicVolume, changeMusicVolume),
			create("Frame")({
				Name: "SettingsDivider",
				Size: new UDim2(1, 0, 0, 3),
				Position: UDim2.fromOffset(0, 316),
				BackgroundColor3: Color3.fromRGB(120, 130, 170),
				BackgroundTransparency: 0.35,
				BorderSizePixel: 0,
			}),
			settingLabel("KeepRarityHeading", "KEEP RARITY", UDim2.fromOffset(0, 338), new UDim2(1, 0, 0, 34), 28),
			FeatureButton({
				name: "KeepRarityButton",
				text: rarityText,
				size: UDim2.fromOffset(360, 72),
				position: UDim2.fromOffset(206, 382),
				anchorPoint: new Vector2(0, 0),
				gradient: rarityGradient,
				textColor: () => keepRarity() === "All" ? Color3.fromRGB(40, 40, 40) : WHITE,
				textSize: 34,
				textStrokeThickness: () => keepRarity() === "All" ? 0 : Theme.sizes.textStrokeStrong,
				onClick: cycleRarity,
			}),
			create("TextLabel")({
				Name: "KeepRarityDescription",
				Size: new UDim2(1, 0, 0, 52),
				Position: UDim2.fromOffset(0, 468),
				BackgroundTransparency: 1,
				Text: "Pets below this rarity are discarded when hatching eggs.",
				TextSize: 20,
				TextWrapped: true,
				FontFace: Theme.fonts.bold,
				TextColor3: MUTED,
			}),
 			settingLabel("GraphicsHeading", "GRAPHICS MODE", UDim2.fromOffset(0, 530), new UDim2(1, 0, 0, 34), 28),
			create("Frame")({
				Name: "GraphicsModeSelector",
				Size: UDim2.fromOffset(300, 78),
				Position: UDim2.fromOffset(276, 584),
				BackgroundColor3: Color3.fromRGB(17, 17, 17),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
				[1]: create("UIStroke")({ Color: Color3.fromRGB(85, 85, 85), Thickness: 2 }),
				[2]: (graphicsIndicator = create("Frame")({
					Name: "ActiveIndicator",
					Size: UDim2.fromOffset(142, 66),
					Position: UDim2.fromOffset(graphicsMode() === "Low" ? 154 : 4, 6),
					BackgroundColor3: WHITE,
					BorderSizePixel: 0,
					ZIndex: 2,
					[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[1]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 0 }),
				}) as Frame),
				[3]: create("TextButton")({
					Name: "GraphicsHigh",
					Size: UDim2.fromOffset(105, 53),
					Position: UDim2.fromOffset(4, 6),
					BackgroundTransparency: 1,
					BorderSizePixel: 0,
					Text: "",
					AutoButtonColor: false,
					ZIndex: 2,
					Activated: () => selectGraphicsMode("High"),
					[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[2]: create("ImageLabel")({
						Name: "Icon",
						Size: UDim2.fromOffset(34, 36),
						Position: UDim2.fromOffset(24, 15),
						BackgroundTransparency: 1,
						Image: "rbxassetid://114839053080424",
						ScaleType: Enum.ScaleType.Fit,
						ImageColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(155, 155, 155) : Color3.fromRGB(35, 38, 48),
						ZIndex: 3,
					}),
					[3]: create("TextLabel")({
						Name: "Label",
						Size: UDim2.fromOffset(66, 36),
						Position: UDim2.fromOffset(66, 15),
						BackgroundTransparency: 1,
						Text: "HIGH",
						TextSize: 19,
						FontFace: Theme.fonts.bold,
						TextColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(155, 155, 155) : Color3.fromRGB(35, 38, 48),
						ZIndex: 3,
					}),
				}),
				[4]: create("TextButton")({
					Name: "GraphicsLow",
					Size: UDim2.fromOffset(105, 53),
					Position: UDim2.fromOffset(154, 6),
					BackgroundTransparency: 1,
					BorderSizePixel: 0,
					Text: "",
					AutoButtonColor: false,
					ZIndex: 2,
					Activated: () => selectGraphicsMode("Low"),
					[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[2]: create("ImageLabel")({
						Name: "Icon",
						Size: UDim2.fromOffset(25, 30),
						Position: UDim2.fromOffset(12, 8),
						BackgroundTransparency: 1,
						Image: "rbxassetid://98406248182349",
						ScaleType: Enum.ScaleType.Fit,
						ImageColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(35, 38, 48) : Color3.fromRGB(155, 155, 155),
						ZIndex: 3,
					}),
					[3]: create("TextLabel")({
						Name: "Label",
						Size: UDim2.fromOffset(58, 30),
						Position: UDim2.fromOffset(39, 8),
						BackgroundTransparency: 1,
						Text: "LOW",
						TextSize: 15,
						FontFace: Theme.fonts.bold,
						TextColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(35, 38, 48) : Color3.fromRGB(155, 155, 155),
						ZIndex: 3,
					}),
				}),
			}),
		],
		content: create("ScrollingFrame")({
			Name: "Content",
			Size: new UDim2(1, -48, 1, -100),
			Position: UDim2.fromOffset(24, 88),
			BackgroundTransparency: 1,
			BorderSizePixel: 0,
			ScrollBarThickness: 6,
			ScrollBarImageColor3: Theme.colors.outline,
			ScrollingDirection: Enum.ScrollingDirection.Y,
			AutomaticCanvasSize: Enum.AutomaticSize.Y,
			CanvasSize: UDim2.fromOffset(0, 0),
			ClipsDescendants: true,
settingLabel("AudioHeading", "AUDIO", UDim2.fromOffset(0, 0), new UDim2(1, 0, 0, 34), 28),
			settingLabel("SoundEnabledLabel", "Sounds", UDim2.fromOffset(0, 43), new UDim2(0.6, 0, 0, 56), 26),
			FeatureButton({
				name: "SoundEnabledToggle",
				text: () => soundsEnabled() ? "ON" : "OFF",
				size: UDim2.fromOffset(150, 58),
				position: UDim2.fromOffset(600, 42),
				anchorPoint: new Vector2(0, 0),
				gradient: () => soundsEnabled() ? Theme.gradients.green : Theme.gradients.red,
				textSize: 30,
				onClick: toggleSounds,
			}),
			VolumeSlider("SfxVolume", "SFX Volume", 116, sfxVolume, changeSfxVolume),
			VolumeSlider("MusicVolume", "Music Volume", 214, musicVolume, changeMusicVolume),
			create("Frame")({
				Name: "SettingsDivider",
				Size: new UDim2(1, 0, 0, 3),
				Position: UDim2.fromOffset(0, 316),
				BackgroundColor3: Color3.fromRGB(120, 130, 170),
				BackgroundTransparency: 0.35,
				BorderSizePixel: 0,
			}),
			settingLabel("KeepRarityHeading", "KEEP RARITY", UDim2.fromOffset(0, 338), new UDim2(1, 0, 0, 34), 28),
			FeatureButton({
				name: "KeepRarityButton",
				text: rarityText,
				size: UDim2.fromOffset(360, 72),
				position: UDim2.fromOffset(206, 382),
				anchorPoint: new Vector2(0, 0),
				gradient: rarityGradient,
				textColor: () => keepRarity() === "All" ? Color3.fromRGB(40, 40, 40) : WHITE,
				textSize: 34,
				textStrokeThickness: () => keepRarity() === "All" ? 0 : Theme.sizes.textStrokeStrong,
				onClick: cycleRarity,
			}),
			create("TextLabel")({
				Name: "KeepRarityDescription",
				Size: new UDim2(1, 0, 0, 52),
				Position: UDim2.fromOffset(0, 468),
				BackgroundTransparency: 1,
				Text: "Pets below this rarity are discarded when hatching eggs.",
				TextSize: 20,
				TextWrapped: true,
				FontFace: Theme.fonts.bold,
				TextColor3: MUTED,
			}),
 			settingLabel("GraphicsHeading", "GRAPHICS MODE", UDim2.fromOffset(0, 530), new UDim2(1, 0, 0, 34), 28),
			create("Frame")({
				Name: "GraphicsModeSelector",
				Size: UDim2.fromOffset(300, 78),
				Position: UDim2.fromOffset(276, 584),
				BackgroundColor3: Color3.fromRGB(17, 17, 17),
				BorderSizePixel: 0,
				[0]: create("UICorner")({ CornerRadius: new UDim(0, 12) }),
				[1]: create("UIStroke")({ Color: Color3.fromRGB(85, 85, 85), Thickness: 2 }),
				[2]: (graphicsIndicator = create("Frame")({
					Name: "ActiveIndicator",
					Size: UDim2.fromOffset(142, 66),
					Position: UDim2.fromOffset(graphicsMode() === "Low" ? 154 : 4, 6),
					BackgroundColor3: WHITE,
					BorderSizePixel: 0,
					ZIndex: 2,
					[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[1]: create("UIGradient")({ Color: Theme.gradients.gloss, Rotation: 0 }),
				}) as Frame),
				[3]: create("TextButton")({
					Name: "GraphicsHigh",
					Size: UDim2.fromOffset(105, 53),
					Position: UDim2.fromOffset(4, 6),
					BackgroundTransparency: 1,
					BorderSizePixel: 0,
					Text: "",
					AutoButtonColor: false,
					ZIndex: 2,
					Activated: () => selectGraphicsMode("High"),
					[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[2]: create("ImageLabel")({
						Name: "Icon",
						Size: UDim2.fromOffset(34, 36),
						Position: UDim2.fromOffset(24, 15),
						BackgroundTransparency: 1,
						Image: "rbxassetid://114839053080424",
						ScaleType: Enum.ScaleType.Fit,
						ImageColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(155, 155, 155) : Color3.fromRGB(35, 38, 48),
						ZIndex: 3,
					}),
					[3]: create("TextLabel")({
						Name: "Label",
						Size: UDim2.fromOffset(66, 36),
						Position: UDim2.fromOffset(66, 15),
						BackgroundTransparency: 1,
						Text: "HIGH",
						TextSize: 19,
						FontFace: Theme.fonts.bold,
						TextColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(155, 155, 155) : Color3.fromRGB(35, 38, 48),
						ZIndex: 3,
					}),
				}),
				[4]: create("TextButton")({
					Name: "GraphicsLow",
					Size: UDim2.fromOffset(105, 53),
					Position: UDim2.fromOffset(154, 6),
					BackgroundTransparency: 1,
					BorderSizePixel: 0,
					Text: "",
					AutoButtonColor: false,
					ZIndex: 2,
					Activated: () => selectGraphicsMode("Low"),
					[0]: create("UICorner")({ CornerRadius: new UDim(0, 8) }),
					[2]: create("ImageLabel")({
						Name: "Icon",
						Size: UDim2.fromOffset(25, 30),
						Position: UDim2.fromOffset(12, 8),
						BackgroundTransparency: 1,
						Image: "rbxassetid://98406248182349",
						ScaleType: Enum.ScaleType.Fit,
						ImageColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(35, 38, 48) : Color3.fromRGB(155, 155, 155),
						ZIndex: 3,
					}),
					[3]: create("TextLabel")({
						Name: "Label",
						Size: UDim2.fromOffset(58, 30),
						Position: UDim2.fromOffset(39, 8),
						BackgroundTransparency: 1,
						Text: "LOW",
						TextSize: 15,
						FontFace: Theme.fonts.bold,
						TextColor3: () => graphicsMode() === "Low" ? Color3.fromRGB(35, 38, 48) : Color3.fromRGB(155, 155, 155),
						ZIndex: 3,
					}),
				}),
			}),
		}),
	});
}

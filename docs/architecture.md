# Project architecture

## Runtime layers

- `src/shared/config`: shared game rules, limits, formulas and feature configuration. Client and server must consume the same definitions instead of maintaining local copies.
- `src/shared/data`: persisted player schema, defaults and explicit version-to-version migrations.
- `src/shared/network`: the typed remote contract. Event interfaces, remote maps, validators and rate limits must be updated together.
- `src/server/services`: authoritative game rules and mutations. Persisted player data should be changed through `PlayerDataService`; consumers subscribe to its change signal instead of polling.
- `src/client/controllers`: client-side orchestration and network state. Public controllers keep stable APIs while feature-specific implementation can live in subfolders.
- `src/client/ui/components`: reusable UI primitives; `theme/Theme.ts` owns shared tokens and `ui/utils` owns shared interaction helpers.
- `src/client/ui/stores`: reactive views over controller state. Stores should not mutate controller-owned data.

## Configuration ownership

Keep each feature's shared definitions in one config instead of duplicating literals across data schemas, services, network contracts and UI:

- `config/Pets.ts` owns the pet catalog, pet and egg definitions, rarity, variants, chances, multipliers, limits and pet-related formulas. `data/PlayerData.ts` imports pet types but owns only the persisted inventory shape (`PetStack` / `PetInstance`). Flattened, non-persisted pet views belong in `data/PetStacks.ts`.
- `config/Settings.ts` owns setting types, allowed options, validation and defaults. `PlayerData.Settings` only references that type; screens and services must use the shared defaults and validators.
- `config/Upgrades.ts` and `config/UpgradeTree.ts` own upgrade IDs and category IDs. The persisted `UpgradeProgress` type derives its keys from those definitions rather than maintaining a second literal union.
- `config/PlayerTotals.ts` owns the source-to-lifetime-total mapping and initial total values. `PlayerData.Totals` stores the values; `PlayerDataService` applies positive deltas.
- `config/PlayerStats.ts` owns the shared leaderstat keys used by the server and admin network contract.
- `config/Leaderboards.ts` owns leaderboard keys, titles and colors used by both the server publisher and client renderer.
- Persisted field names and migration history remain in `data/PlayerData.ts` and `data/Migrations.ts`. Do not move persisted defaults or migrations into services.

Import types with `import type` when a module only needs them for typing. This keeps config/data boundaries from creating unnecessary runtime dependency cycles.

## Bootstrap and dependencies

`Bootstrap` discovers service modules, binds their singleton objects into `DI`, validates the dependency graph and runs lifecycle hooks in topological order. `DependsOn` expresses lifecycle ordering; it is not constructor injection. Prefer direct imports for statically known, typed dependencies. Use `DI.get` only when a dependency genuinely needs to be resolved dynamically by token.

A module intended only as a helper must not export lifecycle-shaped members such as `Init`, `Start` or `DependsOn`, otherwise Bootstrap may discover it as a service.

## Resource ownership and cleanup

Use `shared/Connector` for resources that have a clear lifetime. Create one scope per controller/service, UI window, player, character or temporary action, then dispose it when that owner ends.

```ts
import { Connector } from "shared/Connector";

const scope = new Connector();
scope.connect(button.Activated, onActivated);
scope.own(Network.onClient("PetNotice", onNotice));
scope.delay(2, showHint);
scope.tween(frame, tweenInfo, { Position: target });
const characterScope = scope.child();

// When the owner is removed:
scope.dispose();
```

- `connect` / `once` own Roblox event connections. `own` tracks a connection or a custom cleanup function via `add`.
- `tween` creates a tween and destroys it on completion; disposing the scope cancels and destroys it. Use `ownTween` for an already-created tween.
- `delay`, `spawn` and `every` return release functions. Disposing the parent scope cancels pending work. A repeating callback should not start another untracked loop.
- `instance` owns an Instance and destroys it on disposal. `bindToRenderStep` pairs Bind/Unbind.
- `child` creates a nested lifetime; manually disposing a child also detaches it from the parent.
- A resource must have exactly one clear owner. Do not register permanent game-wide listeners in transient scopes, and do not dispose a shared service scope from a UI component.

Existing Vide UI should continue using Vide `cleanup` for resources created inside its scope. Connector complements Vide; it does not replace reactive cleanup.

## Data flow

Server services mutate persisted data through `PlayerDataService.set/increment/decrement/incrementMany`. The service emits `onChanged` after successful mutations. Derived systems such as leaderstats and leaderboards subscribe and filter the paths they need. Related base-stat and lifetime-total changes are sent in one `DataUpdate` batch. The client applies scalar and array actions through `shared/data/DataReplication` and notifies reactive stores.

`PlayerData` is the sole source of truth for saved values, including `Totals`, `OpenedEggs`, currencies, upgrades, settings and pet inventory. Do not copy persisted values into `PlayerState`.

`PlayerState` is a small per-session state shared between the server and owning client, never saved to ProfileStore. It currently stores `AutoOpen`, which is needed by both the hatch controller and server. `PlayerStateService` creates/removes it with the player session; updates use `createDataSet` and the client applies them with `applyDataSet`. `PlayerStateStore` is the reactive UI-facing reader.

`Upgrades.ts` owns each upgrade's ID, economic definition, maximum level and effect formula. `UpgradeTree.ts` owns graph topology, visible tier layout, category parents and hex coordinates. It derives tier targets/costs from `UPGRADES`; eligibility checks are shared helpers, not separate reimplementations in the server and UI.

## Pet system

- **Server** (`PetService`) owns inventory, equip/lock/delete rules, egg rolls and charging. Hatching writes the pets first and charges afterwards, every action answers the client (`PetHatchResult` / `PetNotice`), and follower visuals are rebroadcast from `PlayerDataService.onChanged` for the `Pets` path, so any writer keeps other players' followers in sync.
- `shared/config/Pets.ts` is the single source of truth for eggs, pets, limits, world layout, follow layout, power formulas and `bestPetIds` (used by Equip Best). Rarity *colors* are a UI token in `Theme.rarity`.
- `PetController` is the stable client facade used by UI.
- `controllers/pets/PetInventory` caches the local inventory/clicks as Vide sources; UI must read these instead of deep-copying `PlayerData`.
- `controllers/pets/PetHatchController` owns egg discovery, proximity, hatch requests, auto-hatch and the hatch state. Its world menu is `ui/screens/EggBillboard`; the animation is `controllers/pets/PetReveal`.
- `controllers/pets/PetFollowerController` owns follower snapshots, positioning and pooling. `controllers/pets/PetVisuals` owns model creation (designer model from `ReplicatedStorage.PetModels` or a generated fallback), the shared Highlight budget and viewports.
- `Init()` of these controllers only registers listeners; anything that yields (remote invokes, `WaitForChild`) runs in `Start()`.

## Verification

Run `npm test` for static cross-file contract checks and `npm run build` for the roblox-ts compiler. CI runs both on pushes and pull requests to `main`.

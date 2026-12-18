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

- `config/Pets.ts` owns the pet catalog, pet definitions, rarity, variants, chances, multipliers, limits and pet-related formulas. `data/PlayerData.ts` imports pet types but owns only the persisted inventory shape (`PetStack` / `PetInstance`). Flattened, non-persisted pet views belong in `data/PetStacks.ts`.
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

`PlayerData` is the sole source of truth for saved values, including `Totals`, `Rolls`, `RunBest`, `MaxWave`, currencies, upgrades, settings and pet inventory. Do not copy persisted values into `PlayerState`.

`PlayerState` contains the owner's current `Battle` view, `NextRoll` deadline and `ServerLuckUntil`. `PlayerStateService` creates and removes this state with each session. Its typed `set` publishes changes using `createDataSet`. `PlayerStateController` applies them with `applyDataSet`, and Vide reads them through `PlayerStateStore`.

Arena profiles start at version 1 in `Arena_Studio_v1` and `Arena_Production_v1`. Previous stores are left untouched. For the next saved-schema change, update `DEFAULT_PLAYER_DATA`, increase `DATA_VERSION` and add a transform keyed by the previous version to `Migrations.ts`. `PlayerDataService` calls it before `Reconcile` for online and offline profiles.

`Upgrades.ts` owns each upgrade's ID, economic definition, maximum level and effect formula. `UpgradeTree.ts` owns graph topology, visible tier layout, category parents and hex coordinates. It derives tier targets/costs from `UPGRADES`; eligibility checks are shared helpers, not separate reimplementations in the server and UI.

## Pet system

- `PetService` owns inventory, equipment, locks, fusion and training. `PetStacks.ts` groups by species, variant and Shiny. Each instance retains its ID, level and equip order. Trained copies are shown individually in the inventory.
- `RollService` validates capacity, cooldown and perks before rolling. `PetService.grantRoll` indexes discoveries, applies the rarity filter and equips stronger pets. `RollResult` contains every roll and the number kept. Inventory changes still travel through `PlayerDataService`.
- `PetController` exposes the inventory, overlays and equipment actions. `controllers/pets/PetInventory` reconciles per-ID Vide sources. `PetFollowerController` uses equip order to place the team on its court and hides knocked-out slots.
- `PetVisuals` is the shared source of models, viewport rendering and variant highlights. The arena currently uses the existing pet catalog for both teams. To change the opponent roster, edit `enemySpecies` in `shared/config/Arena.ts`.

## Arena

| Change | Entry point |
| --- | --- |
| Assign a class or tune waves, skills, checkpoints, or roll guarantees | `shared/config/Arena.ts` |
| Change pet stats, rarity or capacity | `shared/config/Pets.ts`, `PetCapacity.ts` |
| Tune Shards, training prices, rebirth targets and rewards | `shared/config/Economy.ts` |
| Adjust permanent upgrade effects, tiers or positions | `shared/config/CombatBonuses.ts`, `Upgrades.ts`, `UpgradeTree.ts` |
| Change Token perks or playtime drops | `shared/config/Monetization.ts`, `PLAYTIME_DROPS` in `Arena.ts` |
| Move the plaza, courts or spawn points | `server/services/ArenaMapService.ts` |
| Edit controls, team cards, results or collection | `client/ui/screens/ArenaControls.ts`, `ArenaTeam.ts`, `ArenaHud.ts`, `ArenaPanels.ts` |

`ArenaService` owns one `ArenaBattle` per player. Bootstrap starts the service after the map, pet, player and rebirth services. The battle is a plain simulation with no Roblox world objects or profile writes. It reads the live profile and keeps combat health, energy, cooldowns and orbs in memory. The service credits kills and wave rewards through `PlayerDataService`. `RunBest` protects milestones from duplicate payouts across retries. `MaxWave` tracks lifetime progress and speeds up repeat clears. `RebirthService.completed` starts a fresh battle after the profile reset.

`RequestArenas` initializes a joining client. `ArenaUpdate` carries visual changes through `EventsController` to `ArenaController` and the existing pet followers. The owning client receives the HUD through `PlayerState`. The client requests actions by ID. Limits, validators and typed payloads live in `shared/network/Events.ts`.

## Verification

Run `npm test` for static cross-file contract checks and `npm run build` for the roblox-ts compiler. CI runs both on pushes and pull requests to `main`.

# Project architecture

## Runtime layers

- `src/shared/config`: shared game rules, limits, formulas and feature configuration. Client and server must consume the same definitions instead of maintaining local copies.
- `src/shared/data`: persisted player schema, defaults and explicit version-to-version migrations.
- `src/shared/network`: the typed remote contract. Event interfaces, remote maps, validators and rate limits must be updated together.
- `src/server/services`: authoritative game rules and mutations. Persisted player data should be changed through `PlayerDataService`; consumers subscribe to its change signal instead of polling.
- `src/client/controllers`: client-side orchestration and network state. Public controllers keep stable APIs while feature-specific implementation can live in subfolders.
- `src/client/ui/components`: reusable UI primitives; `theme/Theme.ts` owns shared tokens and `ui/utils` owns shared interaction helpers.
- `src/client/ui/stores`: reactive views over controller state. Stores should not mutate controller-owned data.

## Bootstrap and dependencies

`Bootstrap` discovers service modules, binds their singleton objects into `DI`, validates the dependency graph and runs lifecycle hooks in topological order. `DependsOn` expresses lifecycle ordering; it is not constructor injection. Prefer direct imports for statically known, typed dependencies. Use `DI.get` only when a dependency genuinely needs to be resolved dynamically by token.

A module intended only as a helper must not export lifecycle-shaped members such as `Init`, `Start` or `DependsOn`, otherwise Bootstrap may discover it as a service.

## Data flow

Server services mutate persisted data through `PlayerDataService.set/increment/decrement/incrementMany`. The service emits `onChanged` after successful mutations. Derived systems such as leaderstats subscribe and filter the paths they need. The client receives typed actions, applies them through the shared path helper and notifies reactive stores.

`PlayerState` is transient runtime state and remains separate from persisted `PlayerData`. Their controllers and stores share low-level helpers, but keep distinct public APIs and update contracts.

## Pet system

- `PetController` is the stable client facade used by UI.
- `controllers/pets/PetHatchController` owns egg discovery, hatch UI, input and reveal animation.
- `controllers/pets/PetFollowerController` owns follower snapshots, positioning and pooling.
- `controllers/pets/PetVisuals` owns model preparation and pivot helpers.
- `shared/config/Pets.ts` is the source of truth for pet rarity colors, equip/inventory limits and egg interaction/layout settings.

## Verification

Run `npm test` for static cross-file contract checks and `npm run build` for the roblox-ts compiler. CI runs both on pushes and pull requests to `main`.

# nblab 2.0 core-sim contracts (team integration)

The core-sim domain modules are pure TypeScript (no React/DOM/Three imports); React/Three/WebAudio live only in `src/app-v2`, `src/renderer-3d` and `src/audio`.

Shared types: `src/core-sim/types.ts`; Zod schemas: `src/core-sim/schema/state.ts`; elements: `src/core-sim/catalog/elements.ts`.

## Catalog exports
`catalog/species.ts`: `SPECIES: Record<string, SpeciesSpec>`, `ORGANIC_SPECIES: SpeciesSpec[]`, `getSpecies(id)`, `searchSpecies(query, opts?)`, `allSpecies()`, `speciesByIon(ion)`, `speciesByGroup(fg)`.
`catalog/ions.ts`: `KSP_TABLE` (key -> {species, ksp25, ions}), `DENSITY_TABLES: Record<string, [molarity, density][]>`, `AMPHOTERIC`, `FLAME_COLORS`, `INDICATORS`, `WATER_KW` helpers.
`catalog/rules.ts`: `RULES_V2: ReactionRuleV2[]`, `getRule(id)`, `rulesByMedium(medium)`, `LEGACY_RULE_INDEX_TO_KEY`.
`catalog/apparatus.ts`: `APPARATUS_SPECS` (key -> Device & {tareMassG, ports, category, role corrections, heatSource?}), `portTemplates(key)`, `getApparatus(key)`.

## Solver exports
`solvers/equilibrium.ts`: `waterKw(tempC)`, `solvePH(concM, tempC?, db?)`, `distributionFractions(pKa, pH)`, `equilibrateVessel(vessel: VesselChemState, opts?: {dtSeconds?, volumeMl?})` -> `{ ph: number; events: SimEvent[] }`, `precipitate(vessel, tempC?) -> SimEvent[]`, `dissolvePrecipitates(vessel) -> SimEvent[]`, `complexDissolve(vessel) -> SimEvent[]`.
`solvers/kinetics.ts`: `effectiveRate(rule, ctx)`, `stepKinetics(vessel: VesselChemState, dtSeconds, opts: {timeMs, ruleIds?, trigger?, catalyst?, medium?})` -> `{ events: SimEvent[]; extent: Record<string, number> }`, `findEligibleRules(vessel, opts)`.
`solvers/thermo.ts`: `stepThermo(vessel, dtSeconds, opts: {ambientC?, heated?, heatPowerW?, targetC?, hasMesh?, vesselKey?, timeMs?})` -> `{ events: SimEvent[]; cracked?: boolean }`, `coolingRate`, `boilingPointOf(vessel)`, `dilutionHeat(amountAcidMmol, waterMmol, acidId)`, `solutionDensity(concentrationM, soluteId, tempC?)`, `massFraction(concentrationM, soluteId, density?) -> percent`, `thermalStressCheck(...)`.
`solvers/phaseSplit.ts`: `stepPhaseSplit(vessel, opts?: {shake?: boolean})` -> `SimEvent[]`, `extractIntoOrganic(vessel, speciesId, kd?)`, `drainPhase(vessel, phase, volumeMl)`.
`solvers/gasNetwork.ts`: `gasPressure(vessel, tempC?)`, `stepGasNetwork(state: WorldState, dtSeconds, events)` -> `WorldState` (or mutates vessel state + pushes events), `gasDensityRelativeToAir(id)`, `collectByWaterDisplacement(...)`, `collectByAirDisplacement(...)`, `washBottleDirection(edge)`, `checkSuckBack(state)`.

## Higher level exports
`graph/index.ts`: `defaultPortsFor(key)`, `addEdge(graph, edge)`, `removeEdge(graph, edgeId)`, `validateConnection(state, edge): {ok, reason?}`, `validateFiltration(state, fromId, toId): boolean`, `validateDistillation(state, fromId, toId): {ok, complete, reason?}`, `coolantConnected(graph, vesselId)`, `isClampable(key)`, `connectedGasComponents(graph)`.
`compliance/index.ts`: `createComplianceRecord(state, input)`, `diagnoseAction(state, action: Command | {type:string; ...}): ComplianceRecord[]`, `assessCompliance(records): {score, maxScore, grade, issues}`, `stepExposure(state, dtSeconds, events)`.
`sensors/index.ts`: `computeConductivity(vessel)`, `computeVoltage(vessel)`, `sampleVessel(vessel, t)`, `recordSensorSamples(state, dtSeconds)`, `exportSensorCSV`, `exportSensorSVG`, `SeriesBuffer`.
`tasks/index.ts`: `semantic` object (`gasDelivery`, `hasSpecies`, `phaseObserved`, `temperatureAtLeast`, `bound` etc.), `evaluateTask(task, state, history?)`, `checkSemantic(...)`.
`plugins/index.ts`: `validatePack(raw, existingSpecies?): {ok, pack?, errors}`, `checkRuleBalance(rule, speciesDb?)`, `installPack(pack)`.
`schema/migrate.ts`: `migrateV1ToV2(lab)`, `parseWorldState(input)`, `upgradeSave(input)`, `isV2State(input)`.
`world.ts`: `applyCommand(state, command, meta?): {state, events}`, `stepWorld(state, dtMs=50, timeScale=1, events?: SimEvent[]): WorldState` (immutable, pushes events into provided array), `stepWorldWithEvents(state, dtMs, timeScale): StepOutput`, `runUntilEquilibrium(state, maxSeconds?): StepOutput`, `SimEventBus`, `createWorld(name?)`, `createVessel(key, id, x, y)`, `dispatchCommands(state, commands)`.
`index.ts`: re-export all of the above.

## Ownership
- core-sim: `src/core-sim/**` (catalog / solvers / graph / compliance / sensors / tasks / plugins / schema / world), tests in `tests/core-*.test.ts`.
- renderer-3d: `src/renderer-3d/**` (including migrated `units`/`vessels`/`models`/`shards`/`thumbnails`/`types`), tests in `tests/renderer-3d.test.ts`, `tests/three-models.test.ts`, `tests/shards.test.ts`.
- audio: `src/audio/**` (`index`/`director`/`mixer`/`patches`/`scenes`), tests in `tests/audio.test.ts`, `tests/audio-director.test.ts`, `tests/audio-browser.mjs`.
- app-v2: `src/app-v2/**`, `src/main.tsx`, `src/style.css`, tests in `tests/app-v2-*.test.ts`, `tests/browser-v2.mjs`.

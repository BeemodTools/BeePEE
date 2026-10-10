/**
 * The tests in an If block's slot (Scratch's hexagons): what kinds there
 * are, and new ones. The backend writes them as BEE2's tests (testEntries
 * in backend/models/items.js); And, Or and Not have tests in them.
 */

/** The tests a slot takes, as its + menu lists them: [type, name, what] */
export const TEST_TYPES = [
    ["fixup", "Fixup", "A fixup's value"],
    ["config", "Config", "A value players set in BEE2's ItemVar menu"],
    ["and", "And", "All of its tests are true"],
    ["or", "Or", "Any of its tests is true"],
    ["not", "Not", "Its test isn't true"],
    ["mode", "Co-op or Single Player", "The map's game mode"],
    ["item", "Item in the Map", "Whether the map has another item"],
    ["random", "Random Chance", "True for some placements of the item"],
    ["space", "Surroundings", "A wall, pit or goo near the item"],
]

/** What's in a voxel, as BEE2's BlockType test has them: [type, name] */
export const SPACE_TYPES = [
    ["SOLID", "A wall"],
    ["EMBED", "A hollow wall"],
    ["AIR", "Open space"],
    ["OCCUPIED", "An item's space"],
    ["PIT", "A pit"],
    ["GOO", "Goo"],
    ["VOID", "Outside the map"],
]

/**
 * A seed for BEE2's random (a Random Chance test, a Random or Random Number
 * block): BEE2 rolls once for an instance and seed, so two that share one
 * roll the same
 */
export const newSeed = () => Math.random().toString(36).slice(2, 8)

/** A new test of a type, for an empty slot */
export function newTest(type) {
    switch (type) {
        case "fixup":
            return { type, variable: "", operator: "==", value: "" }
        case "config":
            return {
                type,
                group: "",
                widget: "",
                timer: "",
                matchVariable: "$timer_delay",
                infinite: "3",
                operator: "==",
                value: "",
            }
        case "and":
        case "or":
            return { type, tests: [null, null] }
        case "not":
            return { type, test: null }
        case "mode":
            return { type, mode: "coop" }
        case "item":
            return { type, item: "" }
        case "random":
            return { type, chance: "50", seed: newSeed() }
        case "space":
            // The voxel the item is in: under goo. x, y and z, in voxels
            return { type, block: "GOO", offset: ["0", "0", "1"] }
        default:
            return null
    }
}

/**
 * An If block's test (what's in its slot, null: empty). One saved before If
 * blocks had a slot tests its variable, operator and value.
 */
export function conditionOf(block) {
    if (block.condition !== undefined) return block.condition
    if (!block.variable && (block.value ?? "") === "") return null
    return {
        type: "fixup",
        variable: block.variable ?? "",
        operator: block.operator || "==",
        value: block.value ?? "",
    }
}

/** An If block with a test in its slot (its old variable, operator and value go) */
export function withCondition(block, condition) {
    const { variable, operator, value, ...rest } = block
    return { ...rest, condition }
}

/** A test, and the tests in it, with seeds of their own (a copy's) */
export function withNewSeeds(test) {
    if (!test || typeof test !== "object") return test
    const next = { ...test }
    if (next.type === "random") next.seed = newSeed()
    if (Array.isArray(next.tests)) next.tests = next.tests.map(withNewSeeds)
    if (next.test !== undefined) next.test = withNewSeeds(next.test)
    return next
}

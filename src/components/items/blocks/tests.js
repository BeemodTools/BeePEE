/**
 * The tests in an If block's slot: what kinds there are, and new ones. The
 * backend writes them as BEE2's tests (testEntries in
 * backend/models/items.js); And, Or and Not have tests in them.
 */
import {
    Block,
    DataObject,
    GroupOutlined,
    Inventory2Outlined,
    JoinFull,
    JoinInner,
    Percent,
    Tune,
    ViewInArOutlined,
} from "@mui/icons-material"

/**
 * The kinds of test, as the Add a Test menu lists them (simple tests, then
 * groups): name is on its card, what in the menu, and help in its card's
 * help tooltip
 */
export const TEST_TYPES = [
    {
        type: "fixup",
        name: "Fixup",
        icon: DataObject,
        what: "A fixup's value",
        help: "True when a fixup of the item's instance has a value: one of its variables (Variables tab), or one BEE2 sets, like its connection count.",
    },
    {
        type: "config",
        name: "Config",
        icon: Tune,
        what: "A value players set in BEE2's ItemVar menu",
        help: "True when a value players set in BEE2's ItemVar menu (the package's config groups, in Edit > Package Config) is, or isn't, a value.",
    },
    {
        type: "mode",
        name: "Game Mode",
        icon: GroupOutlined,
        what: "Co-op or single player",
        help: "True in co-op maps, or in single player ones.",
    },
    {
        type: "item",
        name: "Item in Map",
        icon: Inventory2Outlined,
        what: "Whether the map has another item",
        help: "True when the map has one of another item, by its ID (this package's, or another's like BEE2's own).",
    },
    {
        type: "random",
        name: "Random Chance",
        icon: Percent,
        what: "True for some placements of the item",
        help: "True for about this many placements of the item, picked at random. Each placement gets its own, the same each time the map compiles.",
    },
    {
        type: "space",
        name: "Surroundings",
        icon: ViewInArOutlined,
        what: "A wall, pit or goo near the item",
        help: "True when a voxel near the item has a wall, a pit, goo... In voxels, along the item's own axes (as in its instance in Hammer): 0 0 0 is the voxel it's placed on, 0 0 1 the one it's in.",
    },
    {
        type: "and",
        name: "And",
        icon: JoinInner,
        group: true,
        what: "All of its tests are true",
        help: "True when all of its tests are. Its name switches it to Any of these (Or).",
    },
    {
        type: "or",
        name: "Or",
        icon: JoinFull,
        group: true,
        what: "Any of its tests is true",
        help: "True when any of its tests is. Its name switches it to All of these (And).",
    },
    {
        type: "not",
        name: "Not",
        icon: Block,
        group: true,
        what: "Its test isn't true",
        help: "True when its test isn't.",
    },
]

/** A kind of test (TEST_TYPES'), by its type */
export const testType = (type) => TEST_TYPES.find((each) => each.type === type)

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
            return { type, tests: [] }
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

/*
 * Where a test is in an If's slot: a path of steps from its test, an index
 * in an And's or Or's tests, or "test" (a Not's). [] is the slot's own test.
 */

/** The test at a path */
export function testAt(root, path) {
    let test = root
    for (const step of path) {
        test = step === "test" ? test?.test : test?.tests?.[step]
    }
    return test ?? null
}

/** The slot's test with the test at a path set */
export function setTestAt(root, path, value) {
    if (path.length === 0) return value
    const [step, ...rest] = path
    if (step === "test") {
        return { ...root, test: setTestAt(root.test ?? null, rest, value) }
    }
    const tests = [...(root.tests ?? [])]
    tests[step] = setTestAt(tests[step] ?? null, rest, value)
    return { ...root, tests }
}

/**
 * The slot's test without the one at a path: out of its And's or Or's
 * tests, or its slot emptied
 */
export function removeTestAt(root, path) {
    const step = path[path.length - 1]
    if (typeof step !== "number") return setTestAt(root, path, null)
    const parent = path.slice(0, -1)
    const group = testAt(root, parent)
    return setTestAt(root, parent, {
        ...group,
        tests: (group.tests ?? []).filter((each, i) => i !== step),
    })
}

/** The slot's test with a test put in an And's or Or's tests, at an index */
export function insertTestAt(root, groupPath, index, test) {
    const group = testAt(root, groupPath)
    const tests = [...(group.tests ?? [])]
    tests.splice(index, 0, test)
    return setTestAt(root, groupPath, { ...group, tests })
}

/**
 * Where a test's well is once the test at `from` is taken out of its And's
 * or Or's tests: the tests after it move up one
 */
export function pathWithout(path, from) {
    const step = from[from.length - 1]
    if (typeof step !== "number") return path
    const depth = from.length - 1
    const same = from.slice(0, depth).every((each, i) => path[i] === each)
    if (!same || path.length <= depth || typeof path[depth] !== "number") {
        return path
    }
    if (path[depth] <= step) return path
    return [...path.slice(0, depth), path[depth] - 1, ...path.slice(depth + 1)]
}

/**
 * A test's copy right after it: in its And's or Or's tests, or (alone in a
 * slot) both in an And
 */
export function withCopyAt(root, path) {
    const test = testAt(root, path)
    const copy = withNewSeeds(test)
    const step = path[path.length - 1]
    if (typeof step === "number") {
        return insertTestAt(root, path.slice(0, -1), step + 1, copy)
    }
    return setTestAt(root, path, { type: "and", tests: [test, copy] })
}

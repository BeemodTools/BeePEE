/**
 * BEE2 conditions as the editor's blocks. A condition BeePEE didn't write (a
 * package's own) opens as a raw block, but a simple one opens as the blocks
 * it is (blockFromCondition): a Switch Case, an If, or an action. Only when
 * those blocks write a condition BEE2 runs the same (sameCondition);
 * otherwise it stays raw.
 *
 * What BEE2 runs the same is from its own code (BEE2 2.4.46.1,
 * src/precomp/conditions): Condition.parse (a Condition or Switch next to a
 * condition's tests is one of its results), res_switch ("flag" is the old
 * name of a Switch's "test", its method is "first" unless another is set)
 * and test_instvar with instvar_comp ("$x 1", "$x = 1" and "$x == 1" are the
 * same test). Keys are in any case, as BEE2 reads them.
 */
const { sameEntries } = require("./keyvalues")

const lower = (text) => String(text ?? "").toLowerCase()

/** BEE2's instVar comparisons (INSTVAR_COMP), as the operator each one is */
const INSTVAR_OPERATORS = {
    "=": "==",
    "==": "==",
    "!=": "!=",
    "<>": "!=",
    "=/=": "!=",
    "<": "<",
    ">": ">",
    ">=": ">=",
    "=>": ">=",
    "<=": "<=",
    "=<": "<=",
}

/** Python's text.split(" ", 2): at each single space, into 3 parts at most */
function splitInThree(text) {
    const parts = []
    let rest = text
    while (parts.length < 2) {
        const at = rest.indexOf(" ")
        if (at === -1) break
        parts.push(rest.slice(0, at))
        rest = rest.slice(at + 1)
    }
    parts.push(rest)
    return parts
}

/**
 * An instVar test's text as BEE2 compares it (test_instvar, instvar_comp):
 * { variable, operator, value }, with "=" as "==", "==" when there's no
 * operator (or a "$" before the first value, when neither has one). Null
 * for one BEE2 reads another way: a fixup alone (true or false), or an
 * operator that's a fixup's value.
 */
function instVarComparison(text) {
    const parts = splitInThree(String(text ?? ""))
    let variable, operator, value
    if (parts.length === 3) {
        ;[variable, operator, value] = parts
        if (operator.includes("$")) return null
        operator = INSTVAR_OPERATORS[operator] ?? "=="
    } else if (parts.length === 2) {
        ;[variable, value] = parts
        // "$x ==": compared with nothing
        if (Object.hasOwn(INSTVAR_OPERATORS, value)) {
            operator = INSTVAR_OPERATORS[value]
            value = ""
        } else {
            operator = "=="
        }
    } else {
        return null
    }
    if (!variable.includes("$") && !value.includes("$")) {
        variable = `$${variable}`
    }
    return { variable, operator, value }
}

/** An instVar test's text, one way for each comparison BEE2 makes */
function comparedAs(text) {
    const compared = instVarComparison(text)
    return compared
        ? `compared: ${compared.variable} ${compared.operator} ${compared.value}`
        : `as is: ${text}`
}

/**
 * A condition's tests, results and Else's results, as BEE2 reads them
 * (Condition.parse): a Result's and Else's are their blocks', and a
 * Condition or Switch next to the tests is a result too (ElseCondition and
 * ElseSwitch the Else's). Priority (and BEE2's __src__) are the rest. Null
 * when a Result or Else isn't a block.
 */
function conditionParts(entries) {
    const parts = { tests: [], results: [], elses: [], rest: [] }
    for (const entry of entries) {
        const key = lower(entry.key)
        if (key === "result" || key === "else") {
            if (!entry.children) return null
            parts[key === "result" ? "results" : "elses"].push(
                ...entry.children,
            )
        } else if (key === "condition" || key === "switch") {
            parts.results.push(entry)
        } else if (key === "elsecondition" || key === "elseswitch") {
            parts.elses.push({ ...entry, key: entry.key.slice(4) })
        } else if (key === "priority" || key === "__src__") {
            parts.rest.push(entry)
        } else {
            parts.tests.push(entry)
        }
    }
    return parts
}

/** BEE2's tests of other tests, whose entries are tests */
const LOGIC_TESTS = new Set(["and", "or", "not", "nor", "nand"])

/** A test as BEE2 runs it: instVar's as it compares them */
function canonicalTest(entry) {
    const name = lower(entry.key).replace(/^!/, "")
    if (entry.children) {
        return {
            key: entry.key,
            children: LOGIC_TESTS.has(name)
                ? entry.children.map(canonicalTest)
                : entry.children,
        }
    }
    return {
        key: entry.key,
        value: name === "instvar" ? comparedAs(entry.value) : entry.value,
    }
}

/** A result as BEE2 runs it: Conditions' and Switches' as theirs */
function canonicalResult(entry) {
    const key = lower(entry.key)
    if (entry.children && key === "condition") {
        return {
            key: "Condition",
            children: canonicalCondition(entry.children),
        }
    }
    if (entry.children && key === "switch") {
        return { key: "Switch", children: canonicalSwitch(entry.children) }
    }
    return entry
}

/** The ways a Switch looks for its cases (SwitchType) */
const SWITCH_METHODS = new Set(["first", "last", "random", "all"])

/**
 * A Switch's entries as BEE2 runs them (res_switch): its method (the last
 * valid one, or "first"), its test (the last "test", or "flag", its old
 * name), its seed when it's random, each case (its test's text: an
 * instVar's as BEE2 compares it), and its <default>s' results together.
 * BEE2 ignores anything else in it.
 */
function canonicalSwitch(entries) {
    let test = ""
    let method = "first"
    let seed = null
    const cases = []
    const defaults = []
    for (const entry of entries) {
        const key = lower(entry.key)
        if (entry.children) {
            if (key === "<default>") defaults.push(...entry.children)
            else cases.push(entry)
        } else if (key === "test" || key === "flag") {
            test = entry.value
        } else if (key === "method") {
            if (SWITCH_METHODS.has(lower(entry.value))) {
                method = lower(entry.value)
            }
        } else if (key === "seed") {
            seed = entry.value
        }
    }
    const instVar = lower(test) === "instvar"
    return [
        { key: "method", value: method },
        { key: "test", value: lower(test) },
        ...(method === "random" && seed !== null
            ? [{ key: "seed", value: seed }]
            : []),
        // The case's text is a value (keys are compared in any case)
        ...cases.map((entry) => ({
            key: "case",
            children: [
                {
                    key: "test",
                    value: instVar
                        ? comparedAs(entry.key)
                        : `as is: ${entry.key}`,
                },
                {
                    key: "results",
                    children: entry.children.map(canonicalResult),
                },
            ],
        })),
        ...(defaults.length
            ? [{ key: "<default>", children: defaults.map(canonicalResult) }]
            : []),
    ]
}

/**
 * A condition's entries as BEE2 runs them: its tests, then all of its
 * results in one Result, then its Else's in one Else, then its Priority.
 * Throws when BEE2 can't read it.
 */
function canonicalCondition(entries) {
    const parts = conditionParts(entries)
    if (!parts) throw new Error("A Result or Else isn't a block")
    return [
        ...parts.tests.map(canonicalTest),
        ...(parts.results.length
            ? [{ key: "Result", children: parts.results.map(canonicalResult) }]
            : []),
        ...(parts.elses.length
            ? [{ key: "Else", children: parts.elses.map(canonicalResult) }]
            : []),
        ...parts.rest,
    ]
}

/**
 * Whether BEE2 runs two conditions the same (their entries, as
 * keyvalues.parse reads them)
 */
function sameCondition(a, b) {
    try {
        return sameEntries(canonicalCondition(a), canonicalCondition(b))
    } catch {
        return false
    }
}

// --- Conditions as blocks ---

/** A block's entries by key ("a key": its value or its entries), or null when a key repeats */
function keysOf(entries, allowed) {
    const keys = {}
    for (const entry of entries ?? []) {
        const key = lower(entry.key)
        if (!allowed.includes(key) || key in keys) return null
        keys[key] = entry.children ?? entry.value
    }
    return keys
}

/** "speed", "speed[7]", "speed[0]" (the infinite one) or "speed[$timer_delay]", as a widget and slot */
function widgetSlotOf(name) {
    const slotted = /^(.+)\[(\d+|\$\w+)\]$/.exec(name)
    const slot = slotted?.[2] ?? ""
    return {
        widget: slotted ? slotted[1] : name,
        timer: !slot
            ? ""
            : slot.startsWith("$")
              ? "match"
              : slot === "0"
                ? "inf"
                : slot,
        matchVariable: slot.startsWith("$") ? slot : "$timer_delay",
        infinite: slot.startsWith("$") ? "inf" : "3",
    }
}

/** A GetItemConfig (with an ID, Name, ResultVar and Default), as a Get Config block's */
function getItemConfigOf(entry) {
    if (lower(entry?.key) !== "getitemconfig" || !entry.children) return null
    const keys = keysOf(entry.children, ["id", "name", "resultvar", "default"])
    if (
        !keys ||
        !["id", "name", "resultvar", "default"].every(
            (key) => typeof keys[key] === "string",
        )
    ) {
        return null
    }
    const { widget, timer, matchVariable, infinite } = widgetSlotOf(keys.name)
    return {
        group: keys.id,
        widget,
        variable: keys.resultvar,
        default: keys.default,
        timer,
        ...(timer === "match" ? { matchVariable, infinite } : {}),
    }
}

/**
 * A Get Config block's: a GetItemConfig, or one for a fixup's slot with
 * slot 3's under 3 (a Condition testing "$fixup < 3", Else the fixup's)
 */
function getConfigOf(entry, id) {
    const block = (props) =>
        props && { id, type: "getConfig", displayName: "Get Config", ...props }
    if (lower(entry.key) !== "condition" || !entry.children) {
        return block(getItemConfigOf(entry))
    }
    const parts = entry.children
    const part = (key) => parts.find((each) => lower(each.key) === key)
    const tested = /^(\$\w+) < 3$/.exec(part("instvar")?.value ?? "")
    const high = getItemConfigOf(part("else")?.children?.[0])
    if (
        !tested ||
        high?.timer !== "match" ||
        high.matchVariable !== tested[1]
    ) {
        return null
    }
    return block({ ...high, infinite: "3" })
}

/** An item in the map's test: "<ITEM_ID>" (BEE2's !hasInst) */
const itemTestOf = (value) => ({
    type: "item",
    item: String(value).replace(/^<(.*)>$/, "$1"),
})

/** An ItemConfig test, as a Config test's (inverted: "!ItemConfig", its !=) */
function configTestOf(entry, inverted) {
    const keys = keysOf(entry.children, ["id", "name", "value"])
    if (
        !keys ||
        !["id", "name", "value"].every((key) => typeof keys[key] === "string")
    ) {
        return null
    }
    return {
        type: "config",
        group: keys.id,
        ...widgetSlotOf(keys.name),
        operator: inverted ? "!=" : "==",
        value: keys.value,
    }
}

/** A BEE2 test as an If's (see tests.js in the editor), or null */
function testOf(entry) {
    const key = lower(entry.key)
    const leaf = typeof entry.value === "string"
    switch (key) {
        case "instvar": {
            const compared = leaf && instVarComparison(entry.value)
            return compared ? { type: "fixup", ...compared } : null
        }
        case "itemconfig":
        case "!itemconfig":
            return entry.children
                ? configTestOf(entry, key.startsWith("!"))
                : null
        case "ifmode": {
            const mode = leaf ? entry.value : ""
            return mode === "coop" || mode === "sp"
                ? { type: "mode", mode }
                : null
        }
        // BEE2's hasInst is true when the map has none of the item's
        // instances (2.4.44 to 2.4.46.1): "!hasInst" is that it has one
        case "!hasinst":
            return leaf ? itemTestOf(entry.value) : null
        case "hasinst":
            return leaf ? { type: "not", test: itemTestOf(entry.value) } : null
        case "random": {
            const keys = !leaf && keysOf(entry.children, ["chance", "seed"])
            return keys && typeof keys.chance === "string"
                ? { type: "random", chance: keys.chance, seed: keys.seed ?? "" }
                : null
        }
        case "blocktype": {
            const keys = !leaf && keysOf(entry.children, ["offset", "type"])
            return keys &&
                typeof keys.offset === "string" &&
                typeof keys.type === "string"
                ? {
                      type: "space",
                      block: keys.type,
                      offset: keys.offset.trim().split(/\s+/),
                  }
                : null
        }
        case "and":
        case "or": {
            if (leaf) return null
            const tests = entry.children.map(testOf)
            return tests.every(Boolean) ? { type: key, tests } : null
        }
        default: {
            if (!key.startsWith("!")) return null
            const inner = testOf({ ...entry, key: entry.key.slice(1) })
            return inner && { type: "not", test: inner }
        }
    }
}

/** A condition's tests as an If's: one test, or all of them (And) */
function testOfAll(tests) {
    const each = tests.map(testOf)
    if (each.length === 0 || !each.every(Boolean)) return null
    return each.length === 1 ? each[0] : { type: "and", tests: each }
}

/** Results as blocks (each id "prefix_N"), or null when one isn't a block's */
function blocksOf(results, prefix) {
    const blocks = results.map((entry, i) =>
        blockOfResult(entry, `${prefix}_${i}`),
    )
    return blocks.every(Boolean) ? blocks : null
}

/** A Condition (one that's a result) as an If block, or an If Else with an Else */
function ifBlockOf(entries, id) {
    const parts = conditionParts(entries)
    if (!parts || parts.rest.length) return null
    const condition = testOfAll(parts.tests)
    const thenBlocks = blocksOf(parts.results, `${id}_then`)
    const elseBlocks = blocksOf(parts.elses, `${id}_else`)
    if (!condition || !thenBlocks || !elseBlocks) return null
    return parts.elses.length
        ? {
              id,
              type: "ifElse",
              displayName: "If Else Block",
              condition,
              thenBlocks,
              elseBlocks,
          }
        : { id, type: "if", displayName: "If Block", condition, thenBlocks }
}

/** A Switch of a fixup's values (its test instVar), as a Switch Case block */
function switchBlockOf(entries, id) {
    let test = ""
    let method = "first"
    const cases = []
    for (const entry of entries) {
        const key = lower(entry.key)
        if (entry.children) {
            // A case for when none match: a Switch Case has none
            if (key === "<default>") return null
            cases.push(entry)
        } else if (key === "test" || key === "flag") {
            test = entry.value
        } else if (key === "method" && SWITCH_METHODS.has(lower(entry.value))) {
            method = lower(entry.value)
        }
    }
    if (lower(test) !== "instvar" || cases.length === 0) return null
    let variable = null
    const caseBlocks = cases.map((entry, i) => {
        const compared = instVarComparison(entry.key)
        if (!compared || compared.operator !== "==") return null
        variable ??= compared.variable
        if (compared.variable !== variable) return null
        const thenBlocks = blocksOf(entry.children, `${id}_${i}`)
        return (
            thenBlocks && {
                id: `${id}_${i}`,
                type: "case",
                displayName: "Case",
                value: compared.value,
                thenBlocks,
            }
        )
    })
    if (!caseBlocks.every(Boolean)) return null
    return {
        id,
        type: "switchCase",
        displayName: "Switch Case",
        variable,
        method,
        cases: caseBlocks,
    }
}

/** A random result with groups (BEE2's random), as a Random block */
function randomBlockOf(entries, id) {
    let chance = "100"
    let weights = null
    let seed = ""
    const groups = []
    for (const entry of entries) {
        const key = lower(entry.key)
        if (key === "group" && entry.children) groups.push(entry.children)
        else if (entry.children) return null
        else if (key === "chance") chance = entry.value
        else if (key === "weights") weights = entry.value.split(",")
        else if (key === "seed") seed = entry.value
        else return null
    }
    if (groups.length === 0 || (weights && weights.length !== groups.length)) {
        return null
    }
    const options = groups.map((results, i) => {
        const thenBlocks = blocksOf(results, `${id}_${i}`)
        return (
            thenBlocks && {
                id: `${id}_${i}`,
                type: "randomOption",
                displayName: "Option",
                weight: weights ? weights[i].trim() : "1",
                thenBlocks,
            }
        )
    })
    if (!options.every(Boolean)) return null
    return { id, type: "random", displayName: "Random", chance, seed, options }
}

/** A result as a block, or null when it isn't a block's */
function blockOfResult(entry, id) {
    const key = lower(entry.key)
    const value = typeof entry.value === "string" ? entry.value : null
    const block = (type, displayName, props) =>
        props && { id, type, displayName, ...props }
    switch (key) {
        case "changeinstance":
            return block(
                "changeInstance",
                "Change Instance",
                value !== null && { instanceName: value },
            )
        case "addoverlay":
            return block(
                "addOverlay",
                "Add Overlay",
                value !== null && { overlayName: value },
            )
        case "addglobal": {
            const keys = entry.children && keysOf(entry.children, ["file"])
            return block(
                "addGlobalEnt",
                "Add Global Instance",
                typeof keys?.file === "string" && { instanceName: keys.file },
            )
        }
        case "offsetinstance":
            return block(
                "offsetInstance",
                "Offset Instance",
                value !== null && { offset: value },
            )
        case "setinstvar": {
            if (value === null) return null
            const space = value.indexOf(" ")
            return block("setInstVar", "Change Fixup", {
                variable: space === -1 ? value : value.slice(0, space),
                newValue: space === -1 ? "" : value.slice(space + 1),
            })
        }
        case "debug":
            return block(
                "debug",
                "Debug Output",
                value !== null && { message: value },
            )
        case "getitemconfig":
            return getConfigOf(entry, id)
        case "randomnum": {
            const keys =
                entry.children &&
                keysOf(entry.children, [
                    "resultvar",
                    "min",
                    "max",
                    "decimal",
                    "seed",
                ])
            return block(
                "randomNumber",
                "Random Number",
                typeof keys?.resultvar === "string" && {
                    variable: keys.resultvar,
                    min: keys.min ?? "0",
                    max: keys.max ?? "1",
                    decimal: keys.decimal === "1",
                    seed: keys.seed ?? "",
                },
            )
        }
        case "operation": {
            if (!entry.children) return null
            let op = null
            let variable = null
            const types = new Set()
            for (const each of entry.children) {
                const name = lower(each.key)
                if (each.children) return null
                if (name === "op") op = each.value
                else if (name === "resultvar") variable = each.value
                else if (name.startsWith("$")) types.add(lower(each.value))
                else return null
            }
            return block(
                "operation",
                "Math",
                op !== null &&
                    variable !== null && {
                        variable,
                        formula: op,
                        numbers:
                            types.size === 1 && types.has("int")
                                ? "int"
                                : "float",
                    },
            )
        }
        case "random":
            return entry.children ? randomBlockOf(entry.children, id) : null
        case "condition":
            if (!entry.children) return null
            return getConfigOf(entry, id) ?? ifBlockOf(entry.children, id)
        case "switch":
            return entry.children ? switchBlockOf(entry.children, id) : null
        default:
            return null
    }
}

/**
 * A condition (its entries) as the block BeePEE writes it from, or null:
 * the item's Instance test with one result (a Switch Case, a Get Config, an
 * If Else, an action) or with other tests (an If, the results its actions).
 * id: the block's (its blocks' are id_N...). It may write something BEE2
 * runs another way, so check what it writes with sameCondition.
 */
function blockFromCondition(entries, id) {
    const parts = conditionParts(entries)
    // An Else next to the Instance test runs on every other instance
    if (!parts || parts.rest.length || parts.elses.length) return null
    const [instance, ...tests] = parts.tests
    if (lower(instance?.key) !== "instance" || instance.children) return null
    if (tests.length > 0) {
        const condition = testOfAll(tests)
        const thenBlocks = blocksOf(parts.results, `${id}_then`)
        return condition && thenBlocks
            ? { id, type: "if", displayName: "If Block", condition, thenBlocks }
            : null
    }
    return parts.results.length === 1
        ? blockOfResult(parts.results[0], id)
        : null
}

module.exports = {
    blockFromCondition,
    instVarComparison,
    sameCondition,
}

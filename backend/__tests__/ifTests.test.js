jest.mock("electron", () => ({
    app: { isPackaged: false, getPath: () => require("os").tmpdir() },
    dialog: {},
    ipcMain: { handle() {}, on() {} },
}))

const fs = require("fs")
const os = require("os")
const path = require("path")
const { parse } = require("../utils/keyvalues")
const { Package } = require("../models/package")

/** Entries as [key, value or children] */
const keyvalues = (entries) =>
    entries.map(({ key, value, children }) => [
        key,
        children ? keyvalues(children) : value,
    ])

describe("If blocks' tests, and the Random, Random Number, Math and Show Error blocks", () => {
    let dir
    let itemDir

    /** The package, with the BOMB item and a config group */
    const loadItem = async () => {
        fs.mkdirSync(itemDir, { recursive: true })
        fs.writeFileSync(
            path.join(itemDir, "editoritems.json"),
            JSON.stringify({
                Item: {
                    Type: "ITEM_BOMB",
                    Editor: { SubType: { Name: "Bomb" } },
                    Exporting: {
                        Instances: { 0: { Name: "instances/b.vmf" } },
                    },
                },
            }),
        )
        fs.writeFileSync(
            path.join(itemDir, "properties.json"),
            JSON.stringify({ Properties: { Authors: "Tester" } }),
        )
        fs.writeFileSync(
            path.join(dir, "info.json"),
            JSON.stringify({
                ID: "TEST",
                Name: "Test",
                Item: {
                    ID: "ITEM_BOMB",
                    Version: { Styles: { BEE2_CLEAN: "bomb" } },
                },
                ConfigGroup: {
                    ID: "TEST_OPTIONS",
                    Name: "Options",
                    Widget: [
                        { ID: "glow", Type: "checkbox", Default: "1" },
                        {
                            ID: "speed",
                            Type: "slider",
                            UseTimer: "1",
                            Default: "5",
                        },
                    ],
                },
                // Another package's token, which stays
                TransToken: { ID: "OTHER", Text: "Not BeePEE's" },
            }),
        )
        const pkg = new Package(path.join(dir, "info.json"))
        pkg.packageDir = dir
        await pkg.load()
        return pkg.items[0]
    }

    const written = () =>
        fs.readFileSync(path.join(itemDir, "vbsp_config.cfg"), "utf8")
    const conditions = () =>
        keyvalues(
            parse(written()).find((entry) => entry.key === "Conditions")
                .children,
        )
    const info = () =>
        JSON.parse(fs.readFileSync(path.join(dir, "info.json"), "utf8"))

    /** A Change Fixup block setting `variable` to 1 */
    const setFixup = (id, variable) => ({
        id,
        type: "setInstVar",
        variable,
        newValue: "1",
    })
    const set = (variable) => ["setInstVar", `${variable} 1`]
    const instance = ["Instance", "<ITEM_BOMB>"]
    const itemConfig = (id, name, value, key = "ItemConfig") => [
        key,
        [
            ["ID", id],
            ["Name", name],
            ["Value", value],
        ],
    ]
    /** An If block testing `condition`, setting $<id>_then */
    const ifBlock = (id, condition, more = {}) => ({
        id,
        type: "if",
        condition,
        thenBlocks: [setFixup(`${id}Then`, `$${id}_then`)],
        ...more,
    })
    const fixup = (variable, value, operator = "==") => ({
        type: "fixup",
        variable,
        operator,
        value,
    })

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-if-tests-"))
        itemDir = path.join(dir, "items", "bomb")
    })

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true })
    })

    test("write each test as BEE2's, And's flat, and open as the blocks they were", async () => {
        const item = await loadItem()
        const blocks = [
            // Saved before If blocks had a slot: written as it was
            {
                id: "old",
                type: "if",
                variable: "$start_enabled",
                operator: "==",
                value: "",
                thenBlocks: [setFixup("oldThen", "$old_then")],
            },
            // The same test in its slot writes the same
            ifBlock("slot", fixup("$start_enabled", "")),
            ifBlock("glow", {
                type: "config",
                group: "TEST_OPTIONS",
                widget: "glow",
                operator: "!=",
                value: "1",
            }),
            // And: a condition's tests, all of them
            ifBlock("both", {
                type: "and",
                tests: [
                    fixup("$timer_delay", "5", ">"),
                    { type: "mode", mode: "coop" },
                    fixup("$start_enabled", "1"),
                ],
            }),
            // Or, with an And in it
            ifBlock("either", {
                type: "or",
                tests: [
                    { type: "mode", mode: "sp" },
                    {
                        type: "and",
                        tests: [
                            fixup("$start_enabled", "0"),
                            { type: "random", chance: "30", seed: "abc123" },
                        ],
                    },
                ],
            }),
            // Not: "!" before the test, two cancel out
            ifBlock("neither", {
                type: "not",
                test: {
                    type: "or",
                    tests: [
                        { type: "item", item: "ITEM_BUTTON" },
                        {
                            type: "not",
                            test: { type: "item", item: "<ITEM_CUBE>" },
                        },
                    ],
                },
            }),
            // Surroundings, Else on
            ifBlock(
                "pit",
                {
                    type: "space",
                    block: "PIT",
                    offset: ["1", "0", "1"],
                },
                {
                    type: "ifElse",
                    elseBlocks: [setFixup("noPit", "$no_pit")],
                },
            ),
            // An empty slot (in an And too): nothing
            ifBlock("empty", null),
            ifBlock("half", {
                type: "and",
                tests: [fixup("$start_enabled", "1"), null],
            }),
        ]
        item.saveConditions({ blocks })

        expect(conditions()).toEqual([
            [
                "Condition",
                [
                    instance,
                    ["instVar", "$start_enabled == 1"],
                    ["Result", [set("$old_then")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    ["instVar", "$start_enabled == 1"],
                    ["Result", [set("$slot_then")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    itemConfig("TEST_OPTIONS", "glow", "1", "!ItemConfig"),
                    ["Result", [set("$glow_then")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    ["instVar", "$timer_delay > 5"],
                    ["instVar", "$start_enabled == 1"],
                    ["ifMode", "coop"],
                    ["Result", [set("$both_then")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "OR",
                        [
                            ["ifMode", "sp"],
                            [
                                "AND",
                                [
                                    ["instVar", "$start_enabled == 0"],
                                    [
                                        "random",
                                        [
                                            ["chance", "30"],
                                            ["seed", "abc123"],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                    ],
                    ["Result", [set("$either_then")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "!OR",
                        [
                            // BEE2's hasInst is true when the map has none
                            ["!hasInst", "<ITEM_BUTTON>"],
                            ["hasInst", "<ITEM_CUBE>"],
                        ],
                    ],
                    ["Result", [set("$neither_then")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "Condition",
                        [
                            [
                                "BlockType",
                                [
                                    ["offset", "1 0 1"],
                                    ["type", "PIT"],
                                ],
                            ],
                            ["Result", [set("$pit_then")]],
                            ["Else", [set("$no_pit")]],
                        ],
                    ],
                ],
            ],
            ["Condition", [instance]],
            ["Condition", [instance]],
        ])

        // They open as the blocks, and write the same again
        const text = written()
        const opened = item.getConditions().blocks
        expect(opened).toEqual(blocks)
        item.saveConditions({ blocks: opened })
        expect(written()).toBe(text)
    })

    test("write Random, Random Number and Math as BEE2's random, RandomNum and Operation", async () => {
        const item = await loadItem()
        const option = (id, weight, thenBlocks) => ({
            id,
            type: "randomOption",
            weight,
            thenBlocks,
        })
        const blocks = [
            {
                id: "pick",
                type: "random",
                chance: "80",
                seed: "s1",
                options: [
                    option("a", "3", [
                        setFixup("a1", "$a"),
                        ifBlock("inA", fixup("$start_enabled", "1")),
                    ]),
                    option("b", "", []),
                ],
            },
            // Equal weights and every time: neither written
            {
                id: "even",
                type: "random",
                chance: "100",
                options: [
                    option("c", "1", [setFixup("c1", "$c")]),
                    option("d", "1", [setFixup("d1", "$d")]),
                ],
            },
            // No weight over 0: nothing
            {
                id: "none",
                type: "random",
                options: [option("e", "0", [setFixup("e1", "$e")])],
            },
            {
                id: "number",
                type: "randomNumber",
                variable: "skin",
                min: "0",
                max: "3",
                decimal: false,
                seed: "s2",
            },
            {
                id: "math",
                type: "operation",
                variable: "$fast",
                formula: "$Speed * 2 + $speed // $Count",
                numbers: "int",
            },
        ]
        item.saveConditions({ blocks })

        expect(conditions()).toEqual([
            [
                "Condition",
                [
                    instance,
                    [
                        "Result",
                        [
                            [
                                "random",
                                [
                                    ["chance", "80"],
                                    ["weights", "3,1"],
                                    ["seed", "s1"],
                                    [
                                        "group",
                                        [
                                            set("$a"),
                                            [
                                                "Condition",
                                                [
                                                    [
                                                        "instVar",
                                                        "$start_enabled == 1",
                                                    ],
                                                    [
                                                        "Result",
                                                        [set("$inA_then")],
                                                    ],
                                                ],
                                            ],
                                        ],
                                    ],
                                    ["group", []],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "Result",
                        [
                            [
                                "random",
                                [
                                    ["group", [set("$c")]],
                                    ["group", [set("$d")]],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
            ["Condition", [instance]],
            [
                "Condition",
                [
                    instance,
                    [
                        "Result",
                        [
                            [
                                "RandomNum",
                                [
                                    ["ResultVar", "$skin"],
                                    ["min", "0"],
                                    ["max", "3"],
                                    ["seed", "s2"],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "Result",
                        [
                            [
                                "Operation",
                                [
                                    // BEE2 casefolds the fixups it's given,
                                    // not the formula's
                                    ["$speed", "int"],
                                    ["$count", "int"],
                                    ["op", "$speed * 2 + $speed // $count"],
                                    ["ResultVar", "$fast"],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ])

        const text = written()
        expect(item.getConditions().blocks).toEqual(blocks)
        item.saveConditions({ blocks })
        expect(written()).toBe(text)
    })

    test("keep Show Error blocks' messages as TransTokens in info.json, and drop the old ones", async () => {
        const item = await loadItem()
        const error = (id, message) => ({ id, type: "error", message })
        item.saveConditions({
            blocks: [
                ifBlock("tooFast", fixup("$timer_delay", "20", ">"), {
                    thenBlocks: [error("err1", "Too fast!")],
                }),
                error("err2", "Line one\nLine two"),
            ],
        })
        expect(conditions()).toEqual([
            [
                "Condition",
                [
                    instance,
                    ["instVar", "$timer_delay > 20"],
                    [
                        "Result",
                        [
                            [
                                "Error",
                                [
                                    ["ID", "TEST:BEEPEE_ERROR_ITEM_BOMB_ERR1"],
                                    [
                                        "Marker",
                                        [
                                            ["Type", "Voxel"],
                                            ["Offset", "0 0 0"],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "Result",
                        [
                            [
                                "Error",
                                [
                                    ["ID", "TEST:BEEPEE_ERROR_ITEM_BOMB_ERR2"],
                                    [
                                        "Marker",
                                        [
                                            ["Type", "Voxel"],
                                            ["Offset", "0 0 0"],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ])
        expect(info().TransToken).toEqual([
            { ID: "OTHER", Text: "Not BeePEE's" },
            { ID: "BEEPEE_ERROR_ITEM_BOMB_ERR1", Text: "Too fast!" },
            {
                ID: "BEEPEE_ERROR_ITEM_BOMB_ERR2",
                Text: ["Line one", "Line two"],
            },
        ])

        // One gone, one changed: theirs follow; the other package's stays
        item.saveConditions({ blocks: [error("err2", "Changed")] })
        expect(info().TransToken).toEqual([
            { ID: "OTHER", Text: "Not BeePEE's" },
            { ID: "BEEPEE_ERROR_ITEM_BOMB_ERR2", Text: "Changed" },
        ])
        item.saveConditions({ blocks: [] })
        expect(info().TransToken).toEqual({ ID: "OTHER", Text: "Not BeePEE's" })
    })

    test("aren't taken for conditions an earlier BeePEE wrote", async () => {
        const item = await loadItem()
        const written = item.blockConditions(
            [
                ifBlock("a", fixup("$start_enabled", "1")),
                { id: "b", type: "random", options: [] },
                { id: "c", type: "operation", variable: "$x", formula: "1" },
            ],
            { legacy: true },
        )
        for (const condition of written) {
            expect(JSON.stringify(condition)).toContain('"unknown"')
        }
    })
})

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

describe("If blocks testing a config value", () => {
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

    /** A Change Fixup block setting `variable` to 1 */
    const setFixup = (id, variable) => ({
        id,
        type: "setInstVar",
        variable,
        newValue: "1",
    })
    const itemConfig = (id, name, value, key = "ItemConfig") => [
        key,
        [
            ["ID", id],
            ["Name", name],
            ["Value", value],
        ],
    ]
    const set = (variable) => ["setInstVar", `${variable} 1`]
    const instance = ["Instance", "<ITEM_BOMB>"]

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "beepee-config-tests-"))
        itemDir = path.join(dir, "items", "bomb")
    })

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true })
    })

    test("write BEE2's ItemConfig test, and open as the blocks they were", async () => {
        const item = await loadItem()
        const blocks = [
            // The package's checkbox
            {
                id: "glow",
                type: "if",
                test: "config",
                group: "TEST_OPTIONS",
                widget: "glow",
                operator: "==",
                value: "1",
                thenBlocks: [setFixup("glowOn", "$glow_on")],
            },
            // Isn't: another package's (BEE2's own)
            {
                id: "restart",
                type: "if",
                test: "config",
                group: "VALVE_MANDATORY",
                widget: "RestartOnExit",
                operator: "!=",
                value: "1",
                thenBlocks: [setFixup("noRestart", "$no_restart")],
            },
            // If Else, of a set slot
            {
                id: "speed7",
                type: "ifElse",
                test: "config",
                group: "TEST_OPTIONS",
                widget: "speed",
                timer: "7",
                operator: "==",
                value: "5",
                thenBlocks: [setFixup("fast", "$fast")],
                elseBlocks: [setFixup("slow", "$slow")],
            },
            // The item's timer's slot, an infinite timer slot 3's
            {
                id: "speedTimer",
                type: "if",
                test: "config",
                group: "TEST_OPTIONS",
                widget: "speed",
                timer: "match",
                matchVariable: "$timer_delay",
                infinite: "3",
                operator: "==",
                value: "5",
                thenBlocks: [setFixup("fastNow", "$fast_now")],
            },
            // In an If testing a fixup
            {
                id: "outer",
                type: "if",
                variable: "$start_enabled",
                operator: "==",
                value: "1",
                thenBlocks: [
                    {
                        id: "inner",
                        type: "if",
                        test: "config",
                        group: "TEST_OPTIONS",
                        widget: "glow",
                        value: "0",
                        thenBlocks: [setFixup("dark", "$dark")],
                    },
                ],
            },
            // No widget yet: nothing
            {
                id: "unfinished",
                type: "if",
                test: "config",
                group: "TEST_OPTIONS",
                value: "1",
                thenBlocks: [setFixup("never", "$never")],
            },
        ]
        item.saveConditions({ blocks })

        expect(conditions()).toEqual([
            [
                "Condition",
                [
                    instance,
                    itemConfig("TEST_OPTIONS", "glow", "1"),
                    ["Result", [set("$glow_on")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    itemConfig(
                        "VALVE_MANDATORY",
                        "RestartOnExit",
                        "1",
                        "!ItemConfig",
                    ),
                    ["Result", [set("$no_restart")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "Condition",
                        [
                            itemConfig("TEST_OPTIONS", "speed[7]", "5"),
                            ["Result", [set("$fast")]],
                            ["Else", [set("$slow")]],
                        ],
                    ],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    [
                        "OR",
                        [
                            [
                                "AND",
                                [
                                    ["instVar", "$timer_delay < 3"],
                                    itemConfig("TEST_OPTIONS", "speed[3]", "5"),
                                ],
                            ],
                            [
                                "AND",
                                [
                                    ["instVar", "$timer_delay >= 3"],
                                    itemConfig(
                                        "TEST_OPTIONS",
                                        "speed[$timer_delay]",
                                        "5",
                                    ),
                                ],
                            ],
                        ],
                    ],
                    ["Result", [set("$fast_now")]],
                ],
            ],
            [
                "Condition",
                [
                    instance,
                    ["instVar", "$start_enabled == 1"],
                    [
                        "Result",
                        [
                            [
                                "Condition",
                                [
                                    itemConfig("TEST_OPTIONS", "glow", "0"),
                                    ["Result", [set("$dark")]],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
            ["Condition", [instance]],
        ])

        // They open as the blocks, and write the same again
        const text = written()
        const opened = item.getConditions().blocks
        expect(opened).toEqual(blocks)
        item.saveConditions({ blocks: opened })
        expect(written()).toBe(text)
    })

    test("aren't taken for conditions an earlier BeePEE wrote", async () => {
        const item = await loadItem()
        const [legacy] = item.blockConditions(
            [
                {
                    id: "glow",
                    type: "if",
                    test: "config",
                    group: "TEST_OPTIONS",
                    widget: "glow",
                    value: "1",
                },
            ],
            { legacy: true },
        )
        expect(legacy.unknown).toBeDefined()
    })
})

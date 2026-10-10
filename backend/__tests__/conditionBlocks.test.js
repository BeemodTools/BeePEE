const { parse } = require("../utils/keyvalues")
const {
    blockFromCondition,
    instVarComparison,
    sameCondition,
} = require("../utils/conditionBlocks")

/** A condition's entries, from the text inside it */
const condition = (text) => parse(`"Condition" {\n${text}\n}`)[0].children

describe("Conditions BEE2 runs the same", () => {
    test("compare instVar tests the way BEE2 does", () => {
        const compared = (variable, operator, value) => ({
            variable,
            operator,
            value,
        })
        // No operator, "=" and "==" are the same
        expect(instVarComparison("$x 1")).toEqual(compared("$x", "==", "1"))
        expect(instVarComparison("$x = 1")).toEqual(compared("$x", "==", "1"))
        expect(instVarComparison("$x == 1")).toEqual(compared("$x", "==", "1"))
        expect(instVarComparison("$x <> 1")).toEqual(compared("$x", "!=", "1"))
        expect(instVarComparison("$x =< 1")).toEqual(compared("$x", "<=", "1"))
        // An operator BEE2 doesn't have is ==
        expect(instVarComparison("$x ~ 1")).toEqual(compared("$x", "==", "1"))
        // "$x ==": compared with nothing
        expect(instVarComparison("$x ==")).toEqual(compared("$x", "==", ""))
        // Neither has a $: the first one's a fixup
        expect(instVarComparison("x 1")).toEqual(compared("$x", "==", "1"))
        // A fixup alone is true or false, and a fixup's operator is only
        // known when the map compiles
        expect(instVarComparison("$x")).toBeNull()
        expect(instVarComparison("$x $op 1")).toBeNull()
    })

    test("are the same with a Switch's old flag, its default method and its cases either way", () => {
        expect(
            sameCondition(
                condition(
                    '"instance" "<A>" "Switch" { "Flag" "instvar" "$x 0" { "changeInstance" "a.vmf" } }',
                ),
                condition(
                    '"Instance" "<A>" "Result" { "Switch" { "method" "first" "test" "instvar" "$x = 0" { "changeInstance" "a.vmf" } } }',
                ),
            ),
        ).toBe(true)
        // ElseSwitch is a Switch in its Else
        expect(
            sameCondition(
                condition(
                    '"instvar" "$y 1" "ElseSwitch" { "test" "instvar" "$x 0" { "addOverlay" "a.vmf" } }',
                ),
                condition(
                    '"instvar" "$y == 1" "Else" { "Switch" { "test" "instvar" "$x == 0" { "addOverlay" "a.vmf" } } }',
                ),
            ),
        ).toBe(true)
    })

    test("differ when BEE2 runs them another way", () => {
        const base =
            '"instance" "<A>" "Switch" { "test" "instvar" "$x 0" { "changeInstance" "a.vmf" } "$x 1" { "changeInstance" "b.vmf" } }'
        const same = (other) => sameCondition(condition(base), condition(other))
        expect(same(base)).toBe(true)
        expect(same(base.replace("$x 1", "$x 2"))).toBe(false)
        expect(same(base.replace("$x 1", "$x != 1"))).toBe(false)
        expect(same(base.replace("$x 1", "$X 1"))).toBe(false)
        expect(
            same(base.replace('"test" "instvar"', '"test" "styleVar"')),
        ).toBe(false)
        expect(same(base.replace('"test"', '"method" "last" "test"'))).toBe(
            false,
        )
        expect(same(base.replace("a.vmf", "A.vmf"))).toBe(false)
        expect(same(base.replace('"<A>"', '"<B>"'))).toBe(false)
        // A result next to the tests: its order counts
        expect(
            sameCondition(
                condition(
                    '"instance" "<A>" "Result" { "addOverlay" "a.vmf" } "Condition" { "instvar" "$x 1" }',
                ),
                condition(
                    '"instance" "<A>" "Condition" { "instvar" "$x 1" } "Result" { "addOverlay" "a.vmf" }',
                ),
            ),
        ).toBe(false)
    })
})

describe("Conditions as blocks", () => {
    test("are a Switch Case, an If or an action on the item's instances", () => {
        expect(
            blockFromCondition(
                condition(
                    '"instance" "<A>" "Switch" { "Flag" "instvar" "$cube_type 0" { "Changeinstance" "a.vmf" } }',
                ),
                "vbsp_0_0",
            ),
        ).toEqual({
            id: "vbsp_0_0",
            type: "switchCase",
            displayName: "Switch Case",
            variable: "$cube_type",
            method: "first",
            cases: [
                {
                    id: "vbsp_0_0_0",
                    type: "case",
                    displayName: "Case",
                    value: "0",
                    thenBlocks: [
                        {
                            id: "vbsp_0_0_0_0",
                            type: "changeInstance",
                            displayName: "Change Instance",
                            instanceName: "a.vmf",
                        },
                    ],
                },
            ],
        })
        expect(
            blockFromCondition(
                condition(
                    '"instance" "<A>" "instvar" "$a 1" "!hasInst" "<ITEM_B>" "Result" { "setInstVar" "$b 2" }',
                ),
                "x",
            ),
        ).toMatchObject({
            type: "if",
            condition: {
                type: "and",
                tests: [
                    {
                        type: "fixup",
                        variable: "$a",
                        operator: "==",
                        value: "1",
                    },
                    { type: "item", item: "ITEM_B" },
                ],
            },
            thenBlocks: [{ type: "setInstVar", variable: "$b", newValue: "2" }],
        })
    })

    test("aren't anything else", () => {
        const none = (text) => blockFromCondition(condition(text), "x")
        // No Instance test, a Priority, a top-level Else, two results with
        // nothing to test, a test or result there's no block for
        expect(
            none('"instvar" "$a 1" "Result" { "addOverlay" "a.vmf" }'),
        ).toBeNull()
        expect(
            none(
                '"Priority" "1" "instance" "<A>" "Result" { "addOverlay" "a.vmf" }',
            ),
        ).toBeNull()
        expect(
            none(
                '"instance" "<A>" "instvar" "$a 1" "Else" { "addOverlay" "a.vmf" }',
            ),
        ).toBeNull()
        expect(
            none(
                '"instance" "<A>" "Result" { "addOverlay" "a.vmf" "addOverlay" "b.vmf" }',
            ),
        ).toBeNull()
        expect(
            none(
                '"instance" "<A>" "styleVar" "BigItems" "Result" { "addOverlay" "a.vmf" }',
            ),
        ).toBeNull()
        expect(
            none('"instance" "<A>" "Result" { "TemplateBrush" "a" }'),
        ).toBeNull()
    })
})

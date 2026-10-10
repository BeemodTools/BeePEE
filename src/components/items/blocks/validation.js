import {
    INFINITE,
    TIMER_VALUES,
    valueError,
} from "../../../utils/configWidgets"
import { BLOCK_DEFINITIONS } from "./definitions"
import { conditionOf } from "./tests"

export const validateBlock = (
    block,
    allBlocks = [],
    availableVariables = [],
    formData = {},
) => {
    const errors = []

    switch (block.type) {
        case "if":
            return validateIfBlock(block, availableVariables, formData)
        case "ifElse":
            return validateIfElseBlock(block, availableVariables, formData)
        case "switchCase":
            return validateSwitchBlock(block, availableVariables, formData)
        case "case":
            return validateCaseBlock(
                block,
                allBlocks,
                availableVariables,
                formData,
            )
        case "changeInstance":
            return validateChangeInstanceBlock(block, formData)
        case "randomSelection":
            return validateRandomSelectionBlock(block, formData)
        case "addOverlay":
            return validateAddOverlayBlock(block, formData)
        case "addGlobalEnt":
            return validateAddGlobalEntBlock(block, formData, allBlocks)
        case "offsetInstance":
            return validateOffsetInstanceBlock(block)
        case "debug":
            return validateDebugBlock(block, availableVariables)
        case "setInstVar":
            return validateSetInstVarBlock(block)
        case "getConfig":
            return validateGetConfigBlock(block, formData)
        case "random":
            return validateRandomBlock(block)
        case "randomNumber":
            return validateRandomNumberBlock(block)
        case "operation":
            return validateMathBlock(block)
        case "error":
            return validateShowErrorBlock(block)
        default:
            return []
    }
}

/** What's wrong with an If block: its test (in its slot), and its actions */
export const validateIfBlock = (
    block,
    availableVariables = [],
    formData = {},
) => {
    const errors = testErrors(conditionOf(block), availableVariables, formData)
    if (!block.thenBlocks || block.thenBlocks.length === 0) {
        errors.push({
            type: "warning",
            message:
                "IF block has no actions defined - it will not do anything",
            field: "thenBlocks",
        })
    }
    return errors
}

/** What's wrong with an If block with Else on */
export const validateIfElseBlock = (
    block,
    availableVariables = [],
    formData = {},
) => {
    const errors = testErrors(conditionOf(block), availableVariables, formData)
    if (!block.thenBlocks || block.thenBlocks.length === 0) {
        errors.push({
            type: "warning",
            message: "If-Else block has no THEN actions defined",
            field: "thenBlocks",
        })
    }
    if (!block.elseBlocks || block.elseBlocks.length === 0) {
        errors.push({
            type: "warning",
            message: "If-Else block has no ELSE actions defined",
            field: "elseBlocks",
        })
    }
    return errors
}

/** What's wrong with an And, Or or Not itself: it has no tests */
const groupErrors = (test) => {
    const empty =
        test.type === "not" ? !test.test : (test.tests ?? []).length === 0
    if (!empty) return []
    const name = { and: "An And", or: "An Or", not: "A Not" }[test.type]
    return [
        { type: "error", message: `${name} needs a test`, field: "condition" },
    ]
}

/**
 * What's wrong with an If block's test, and the tests in it (And, Or and
 * Not's), each problem once. An empty slot is the If's own problem (field
 * "test"); the rest are its tests' (inTest), on their own cards.
 */
export const testErrors = (test, availableVariables = [], formData = {}) => {
    const all = []
    const error = (message, field = "condition") =>
        all.push({ type: "error", message, field })
    if (!test) {
        return [{ type: "error", message: "An If needs a test", field: "test" }]
    }
    const visit = (each) => {
        if (!each) {
            error("A test slot is empty: pick a test for it, or remove it")
            return
        }
        switch (each.type) {
            case "fixup":
                all.push(...fixupTestErrors(each, availableVariables, formData))
                break
            case "config":
                all.push(...validateConfigTest(each, formData))
                break
            case "and":
            case "or":
                all.push(...groupErrors(each))
                ;(each.tests ?? []).forEach(visit)
                break
            case "not":
                all.push(...groupErrors(each))
                if (each.test) visit(each.test)
                break
            case "item":
                if (!String(each.item ?? "").trim()) {
                    error("Item in Map needs the item's ID", "item")
                }
                break
            case "random": {
                const chance = String(each.chance ?? "").trim()
                if (!/^\d+(\.\d+)?$/.test(chance) || Number(chance) > 100) {
                    error(
                        "Random Chance needs a chance from 0 to 100%",
                        "chance",
                    )
                }
                break
            }
            case "space": {
                const offset = Array.isArray(each.offset)
                    ? each.offset
                    : String(each.offset ?? "")
                          .trim()
                          .split(/\s+/)
                if (
                    offset.length !== 3 ||
                    offset.some((part) => !/^-?\d+$/.test(String(part).trim()))
                ) {
                    error(
                        "Surroundings needs whole numbers of voxels for x, y and z",
                        "offset",
                    )
                }
                break
            }
            case "mode":
                break
            default:
                error(
                    `A test BeePEE doesn't know (${each.type}) is written as nothing`,
                )
        }
    }
    visit(test)
    return all
        .filter(
            (each, i) =>
                all.findIndex((other) => other.message === each.message) === i,
        )
        .map((each) => ({ ...each, inTest: true }))
}

/**
 * What's wrong with one test in an If's slot, for its card: an And's, Or's
 * or Not's own (it has no tests), not its tests'
 */
export const ownTestErrors = (test, availableVariables = [], formData = {}) =>
    !test
        ? []
        : ["and", "or", "not"].includes(test.type)
          ? groupErrors(test)
          : testErrors(test, availableVariables, formData)

/** What's wrong with a test of a fixup's value */
export const fixupTestErrors = (
    test,
    availableVariables = [],
    formData = {},
) => {
    const errors = []

    if (!test.variable || test.variable.trim() === "") {
        errors.push({
            type: "error",
            message: "A Fixup test must have a fixup selected",
            field: "variable",
        })
        return errors
    }

    const fullVariableData =
        availableVariables.find((v) => v.fixupName === test.variable) ||
        itemVariables(formData).find((v) => v.fixupName === test.variable)

    // Get effective values (including UI defaults)
    const effectiveOperator = test.operator || "==" // UI default
    const effectiveValue = getEffectiveValue(test, fullVariableData)

    // Validate operator - account for defaults and variable type compatibility
    const validOperators = getValidOperatorsForVariable(fullVariableData)
    if (!validOperators.includes(effectiveOperator)) {
        errors.push({
            type: "warning",
            message: `Operator "${effectiveOperator}" may not be valid for this variable type`,
            field: "operator",
        })
    }

    // Validate value - account for UI defaults and type requirements
    if (effectiveValue === null || effectiveValue === undefined) {
        errors.push({
            type: "error",
            message: "A Fixup test must have a value specified",
            field: "value",
        })
    } else if (fullVariableData) {
        // Type-specific value validation
        if (
            fullVariableData.type === "boolean" &&
            effectiveValue !== "0" &&
            effectiveValue !== "1"
        ) {
            errors.push({
                type: "warning",
                message: `Boolean variable should have value "0" (False) or "1" (True), not "${effectiveValue}"`,
                field: "value",
            })
        } else if (
            fullVariableData.type === "enum" &&
            fullVariableData.enumValues
        ) {
            const validEnumValues = Object.keys(fullVariableData.enumValues)
            if (!validEnumValues.includes(effectiveValue.toString())) {
                errors.push({
                    type: "warning",
                    message: `Value "${effectiveValue}" is not a valid option for this enum variable`,
                    field: "value",
                })
            }
        } else if (fullVariableData.type === "number") {
            const numValue = parseFloat(effectiveValue)
            if (isNaN(numValue)) {
                errors.push({
                    type: "warning",
                    message: `Value "${effectiveValue}" should be a number for numeric variables`,
                    field: "value",
                })
            }
        }
    }

    return errors
}

/** What's wrong with a Random block: its chance, its options' weights */
export const validateRandomBlock = (block) => {
    const errors = []
    const options = block.options ?? []
    const chance = String(block.chance ?? "100").trim()
    if (!/^\d+(\.\d+)?$/.test(chance) || Number(chance) > 100) {
        errors.push({
            type: "error",
            message: "Random needs a chance from 0 to 100%",
            field: "chance",
        })
    }
    if (options.length === 0) {
        errors.push({
            type: "error",
            message: "Random needs an option",
            field: "options",
        })
        return errors
    }
    const weights = options.map((option) => String(option.weight ?? "").trim())
    if (weights.some((weight) => weight !== "" && !/^\d+$/.test(weight))) {
        errors.push({
            type: "error",
            message: "Random's weights are whole numbers (0 or more)",
            field: "options",
        })
    } else if (
        weights.every((weight) => weight !== "" && Number(weight) === 0)
    ) {
        errors.push({
            type: "warning",
            message:
                "Every option of Random has a weight of 0, so none of them runs",
            field: "options",
        })
    }
    if (options.every((option) => !option.thenBlocks?.length)) {
        errors.push({
            type: "warning",
            message: "No option of Random has actions: it does nothing",
            field: "options",
        })
    }
    return errors
}

/** What's wrong with a Random Number block */
export const validateRandomNumberBlock = (block) => {
    const errors = []
    if (!String(block.variable ?? "").trim()) {
        errors.push({
            type: "error",
            message: "Random Number must have a fixup to set",
            field: "variable",
        })
    }
    const pattern = block.decimal ? /^-?\d+(\.\d+)?$/ : /^-?\d+$/
    const from = String(block.min ?? "0").trim()
    const to = String(block.max ?? "10").trim()
    if (!pattern.test(from) || !pattern.test(to)) {
        errors.push({
            type: "error",
            message: block.decimal
                ? "Random Number's from and to must be numbers"
                : "Random Number's from and to must be whole numbers (or turn on Decimals)",
            field: "min",
        })
    } else if (Number(from) > Number(to)) {
        errors.push({
            type: "error",
            message:
                "Random Number's from is over its to: BEE2 would stop compiling",
            field: "min",
        })
    }
    return errors
}

/**
 * What's wrong with a Math block's formula, as BEE2 reads one (a Python
 * expression of the fixups in it, numbers and operators), or null
 */
export const formulaProblem = (formula) => {
    const text = String(formula ?? "").trim()
    if (!text) return "Math needs a formula"
    if (/[^\w\s$.+\-*/%()<>=!]/.test(text)) {
        return "Math's formula can only have fixups, numbers, ( ) and + - * / % < > = !"
    }
    if (/<>/.test(text)) return "Math compares with != (not <>)"
    if (/!(?!=)/.test(text))
        return "Math's formula has ! on its own: use not, or !="
    if (/(^|[^=!<>])=(?!=)/.test(text))
        return "Math compares with == (one = sets a value)"
    if (/\$\d/.test(text))
        return "A fixup's name in Math can't start with a number"
    if (/\$_/.test(text))
        return "BEE2 doesn't take fixups starting with _ in Math"
    const words = text.replace(/\$\w+/g, " ").match(/\b[A-Za-z_]\w*\b/g) ?? []
    const allowed = new Set(["and", "or", "not", "if", "else", "True", "False"])
    const word = words.find((each) => !allowed.has(each))
    if (word) return `Math's ${word} needs a $ to be a fixup`
    let depth = 0
    for (const char of text) {
        if (char === "(") depth++
        if (char === ")" && --depth < 0) break
    }
    if (depth !== 0) return "Math's brackets don't match"
    return null
}

/** What's wrong with a Math block */
export const validateMathBlock = (block) => {
    const errors = []
    if (!String(block.variable ?? "").trim()) {
        errors.push({
            type: "error",
            message: "Math must have a fixup to set",
            field: "variable",
        })
    }
    const problem = formulaProblem(block.formula)
    if (problem) {
        errors.push({ type: "error", message: problem, field: "formula" })
    }
    return errors
}

/** What's wrong with a Show Error block */
export const validateShowErrorBlock = (block) =>
    String(block.message ?? "").trim()
        ? []
        : [
              {
                  type: "error",
                  message: "Show Error must have a message",
                  field: "message",
              },
          ]

// Helper function to get the effective value (including UI defaults)
export const getEffectiveValue = (block, fullVariableData) => {
    // If block has explicit value, use it
    if (
        block.value !== undefined &&
        block.value !== null &&
        block.value.toString().trim() !== ""
    ) {
        return block.value
    }

    // Apply UI defaults based on variable type (matching component behavior)
    if (fullVariableData?.type === "boolean") {
        return "1" // Default to True
    } else if (
        fullVariableData?.type === "enum" &&
        fullVariableData?.enumValues
    ) {
        const enumKeys = Object.keys(fullVariableData.enumValues)
        return enumKeys.length > 0 ? enumKeys[0] : null // Default to first enum value
    }

    // For other types or when no variable selected, no default
    return null
}

// Helper function to get the effective case value (including UI defaults for case blocks)
export const getEffectiveCaseValue = (block, fullVariableData) => {
    // If block has explicit value, use it
    if (
        block.value !== undefined &&
        block.value !== null &&
        block.value.toString().trim() !== ""
    ) {
        return block.value
    }

    // Apply UI defaults based on parent switch variable type (matching case component behavior)
    if (fullVariableData?.type === "boolean") {
        return "1" // Default to True (matching the case component default)
    } else if (
        fullVariableData?.type === "enum" &&
        fullVariableData?.enumValues
    ) {
        const enumKeys = Object.keys(fullVariableData.enumValues)
        return enumKeys.length > 0 ? enumKeys[0] : null // Default to first enum value
    }

    // For other types or when no parent switch variable selected, no default
    return null
}

// Helper function to get valid operators for a variable type
export const getValidOperatorsForVariable = (variableData) => {
    if (!variableData) {
        return ["==", "!="] // Default operators when no variable type is known
    }

    if (variableData.type === "boolean" || variableData.type === "enum") {
        return ["==", "!="]
    }

    if (variableData.type === "number") {
        return ["==", "!=", ">", "<", ">=", "<="]
    }

    return ["==", "!="] // Default fallback
}

export const validateSwitchBlock = (
    block,
    availableVariables = [],
    formData = {},
) => {
    const errors = []

    if (!block.variable || block.variable.trim() === "") {
        errors.push({
            type: "error",
            message: "Switch block must have a variable selected",
            field: "variable",
        })
        return errors // If no variable, can't validate cases properly
    }

    // Find variable data to understand expected case values
    const fullVariableData =
        availableVariables.find((v) => v.fixupName === block.variable) ||
        formData.variables?.find((v) => v.fixupName === block.variable)

    if (!block.cases || block.cases.length === 0) {
        errors.push({
            type: "error",
            message: "Switch block must have at least one case",
            field: "cases",
        })
    } else {
        // Check for duplicate case values
        const caseValues = block.cases
            .map((c) => c.value)
            .filter(
                (v) =>
                    v !== undefined && v !== null && v.toString().trim() !== "",
            )
        const duplicates = caseValues.filter(
            (value, index) => caseValues.indexOf(value) !== index,
        )
        if (duplicates.length > 0) {
            errors.push({
                type: "warning",
                message: `Duplicate case values found: ${[...new Set(duplicates)].join(", ")}`,
                field: "cases",
            })
        }

        // For enum variables, warn if cases don't match enum values
        if (fullVariableData?.type === "enum" && fullVariableData?.enumValues) {
            const validEnumValues = Object.keys(fullVariableData.enumValues)
            const invalidCaseValues = caseValues.filter(
                (value) => !validEnumValues.includes(value),
            )
            if (invalidCaseValues.length > 0) {
                errors.push({
                    type: "warning",
                    message: `Case values don't match enum options: ${invalidCaseValues.join(", ")}`,
                    field: "cases",
                })
            }
        }

        // For boolean variables, warn about invalid case values
        if (fullVariableData?.type === "boolean") {
            const invalidBooleanValues = caseValues.filter(
                (value) => value !== "0" && value !== "1",
            )
            if (invalidBooleanValues.length > 0) {
                errors.push({
                    type: "warning",
                    message: `Boolean variable should only have case values "0" (False) or "1" (True), found: ${invalidBooleanValues.join(", ")}`,
                    field: "cases",
                })
            }
        }
    }

    return errors
}

export const validateCaseBlock = (
    block,
    allBlocks = [],
    availableVariables = [],
    formData = {},
) => {
    const errors = []

    // Find the parent switch to understand expected value types
    const findParentSwitch = (caseBlockId, blockList) => {
        const searchInBlock = (blocks) => {
            for (const searchBlock of blocks) {
                if (searchBlock.type === "switchCase" && searchBlock.cases) {
                    const hasCase = searchBlock.cases.some(
                        (caseBlock) => caseBlock.id === caseBlockId,
                    )
                    if (hasCase) {
                        return searchBlock
                    }
                }

                // Check child containers recursively
                if (BLOCK_DEFINITIONS[searchBlock.type]?.canContainChildren) {
                    const childContainers =
                        BLOCK_DEFINITIONS[searchBlock.type].childContainers ||
                        []
                    for (const container of childContainers) {
                        if (
                            searchBlock[container] &&
                            Array.isArray(searchBlock[container])
                        ) {
                            const found = searchInBlock(searchBlock[container])
                            if (found) return found
                        }
                    }
                }
            }
            return null
        }

        return searchInBlock(blockList)
    }

    const parentSwitch = findParentSwitch(block.id, allBlocks)
    const switchVariable = parentSwitch?.variable
    const fullVariableData =
        availableVariables.find((v) => v.fixupName === switchVariable) ||
        formData.variables?.find((v) => v.fixupName === switchVariable)

    // Get effective case value (including UI defaults)
    const effectiveCaseValue = getEffectiveCaseValue(block, fullVariableData)

    if (effectiveCaseValue === null || effectiveCaseValue === undefined) {
        // Truly empty case value - can be intentional (default case)
        errors.push({
            type: "warning",
            message: "Case has no value - this will act as a default case",
            field: "value",
        })
    } else if (fullVariableData) {
        // Validate that case value is appropriate for the variable type
        if (
            fullVariableData.type === "boolean" &&
            effectiveCaseValue !== "0" &&
            effectiveCaseValue !== "1"
        ) {
            errors.push({
                type: "warning",
                message: `Boolean case should be "0" (False) or "1" (True), not "${effectiveCaseValue}"`,
                field: "value",
            })
        } else if (
            fullVariableData.type === "enum" &&
            fullVariableData.enumValues
        ) {
            const validEnumValues = Object.keys(fullVariableData.enumValues)
            if (!validEnumValues.includes(effectiveCaseValue.toString())) {
                errors.push({
                    type: "warning",
                    message: `Case value "${effectiveCaseValue}" is not a valid option for this enum variable`,
                    field: "value",
                })
            }
        } else if (fullVariableData.type === "number") {
            const numValue = parseFloat(effectiveCaseValue)
            if (isNaN(numValue)) {
                errors.push({
                    type: "warning",
                    message: `Case value "${effectiveCaseValue}" should be a number for numeric variables`,
                    field: "value",
                })
            }
        }
    }

    if (!block.thenBlocks || block.thenBlocks.length === 0) {
        errors.push({
            type: "warning",
            message: "Case has no actions defined - it will not do anything",
            field: "thenBlocks",
        })
    }

    return errors
}

export const validateChangeInstanceBlock = (block, formData = {}) => {
    const errors = []

    if (!block.instanceName || block.instanceName.trim() === "") {
        errors.push({
            type: "error",
            message: "Change Instance block must have an instance selected",
            field: "instanceName",
        })
    } else if (formData.instances) {
        // Check if the instance actually exists
        const instanceExists = Object.values(formData.instances).some(
            (instance) =>
                !instance._toRemove &&
                sameInstance(instance.Name, block.instanceName),
        )
        if (!instanceExists) {
            errors.push({
                type: "warning",
                message:
                    "Selected instance does not exist in the current package",
                field: "instanceName",
            })
        }
    }

    return errors
}

export const validateRandomSelectionBlock = (block, formData = {}) => {
    const errors = []

    if (
        !block.options ||
        !Array.isArray(block.options) ||
        block.options.length === 0
    ) {
        errors.push({
            type: "error",
            message: "Random Selection block must have at least one option",
            field: "options",
        })
    } else if (block.options.length < 2) {
        errors.push({
            type: "warning",
            message:
                "Random Selection should have at least 2 options to be useful",
            field: "options",
        })
    }

    // Validate each option if they're instance paths
    if (block.options && formData.instances) {
        block.options.forEach((option, index) => {
            if (typeof option === "string" && option.trim() !== "") {
                const instanceExists = Object.values(formData.instances).some(
                    (instance) =>
                        !instance._toRemove &&
                        sameInstance(instance.Name, option),
                )
                if (!instanceExists) {
                    errors.push({
                        type: "info",
                        message: `Option ${index + 1}: Instance "${option}" may not exist in the package`,
                        field: `options[${index}]`,
                    })
                }
            }
        })
    }

    return errors
}

export const validateAddOverlayBlock = (block, formData = {}) => {
    const errors = []

    if (!block.overlayName || block.overlayName.trim() === "") {
        errors.push({
            type: "error",
            message: "Add Overlay block must have an overlay selected",
            field: "overlayName",
        })
    } else if (formData.instances) {
        // Check if the overlay instance exists
        const instanceExists = Object.values(formData.instances).some(
            (instance) =>
                !instance._toRemove &&
                sameInstance(instance.Name, block.overlayName),
        )
        if (!instanceExists) {
            errors.push({
                type: "warning",
                message:
                    "Selected overlay instance does not exist in the current package",
                field: "overlayName",
            })
        }
    }

    return errors
}

/** Blocks that set fixups: BEE2 sets them on the item's own instance only */
export const FIXUP_BLOCKS = new Set(["setInstVar", "getConfig", "mapInstVar"])

/** Every block in `blocks`, and the ones in them */
export const everyBlock = (blocks = []) =>
    blocks.flatMap((block) => [
        block,
        ...everyBlock(
            (BLOCK_DEFINITIONS[block?.type]?.childContainers ?? []).flatMap(
                (key) => block[key] ?? [],
            ),
        ),
    ])

export const validateAddGlobalEntBlock = (
    block,
    formData = {},
    allBlocks = [],
) => {
    const errors = []

    // It looks like the fixups the item's blocks set go to it too, but BEE2
    // sets them on the item's own instance only
    if (everyBlock(allBlocks).some((other) => FIXUP_BLOCKS.has(other.type))) {
        errors.push({
            type: "warning",
            message:
                "Fixups the item's blocks set (Change Fixup, Get Config) go to the item's own instance, not to this global one. BEE2 also adds a global instance only once per map.",
            field: "instanceName",
        })
    }

    if (!block.instanceName || block.instanceName.trim() === "") {
        errors.push({
            type: "error",
            message: "Add Global Instance block must have an instance selected",
            field: "instanceName",
        })
    } else if (formData.instances) {
        // Check if the instance actually exists
        const instanceExists = Object.values(formData.instances).some(
            (instance) =>
                !instance._toRemove &&
                sameInstance(instance.Name, block.instanceName),
        )
        if (!instanceExists) {
            errors.push({
                type: "warning",
                message:
                    "Selected instance does not exist in the current package",
                field: "instanceName",
            })
        }
    }

    return errors
}

export const validateOffsetInstanceBlock = (block) => {
    const errors = []

    // Get effective offset value (component defaults to "0 0 0")
    const offsetValue = block.offset || "0 0 0"

    if (!offsetValue || offsetValue.toString().trim() === "") {
        errors.push({
            type: "error",
            message: "Offset Instance block must have an offset value",
            field: "offset",
        })
    } else {
        // Validate X Y Z coordinate format (e.g., "0 0 0", "10 -5 3.5")
        const parts = offsetValue.toString().trim().split(/\s+/)

        if (parts.length !== 3) {
            errors.push({
                type: "warning",
                message:
                    'Offset should have 3 coordinates (X Y Z), e.g., "0 0 0"',
                field: "offset",
            })
        } else {
            // Validate each coordinate is a valid number
            const invalidCoords = []
            parts.forEach((part, index) => {
                const coord = parseFloat(part)
                if (isNaN(coord)) {
                    invalidCoords.push(["X", "Y", "Z"][index])
                }
            })

            if (invalidCoords.length > 0) {
                errors.push({
                    type: "error",
                    message: `Invalid coordinate values for ${invalidCoords.join(", ")}. Each coordinate must be a number.`,
                    field: "offset",
                })
            }
        }
    }

    return errors
}

export const validateDebugBlock = (block, availableVariables = []) => {
    const errors = []

    if (!block.message || block.message.trim() === "") {
        errors.push({
            type: "warning",
            message:
                "Debug block has no message - consider adding one for better debugging",
            field: "message",
        })
    }

    return errors
}

export const validateSetInstVarBlock = (block) => {
    const errors = []

    if (!block.variable || block.variable.trim() === "") {
        errors.push({
            type: "error",
            message: "Change Fixup must have a variable entered",
            field: "variable",
        })
    }

    if (!block.newValue || block.newValue.trim() === "") {
        errors.push({
            type: "warning",
            message: "Change Fixup has no new value set",
            field: "newValue",
        })
    }

    return errors
}

/**
 * Whether two paths are one instance: in any case, with either slash (as
 * Windows, and so Portal 2 and BEE2, find them)
 */
export const sameInstance = (a, b) => {
    const path = (name) =>
        String(name ?? "")
            .replace(/\\/g, "/")
            .toLowerCase()
    return path(a) === path(b)
}

/** The item's variables, as a list */
export const itemVariables = (formData = {}) =>
    Array.isArray(formData.variables)
        ? formData.variables
        : Object.values(formData.variables ?? {})

/**
 * Whether the item's instance has the fixup: its own variables' are all it
 * has for sure (BEE2 stops compiling on a config value for one it doesn't
 * have)
 */
export const itemHasFixup = (formData, fixup) => {
    const name = String(fixup ?? "")
        .replace(/^\$/, "")
        .toLowerCase()
    return itemVariables(formData).some(
        (v) =>
            String(v?.fixupName ?? "")
                .replace(/^\$/, "")
                .toLowerCase() === name,
    )
}

/**
 * The config group and widget a Get Config block reads, when the package
 * has them (formData.configGroups: Package Config's, null while loading)
 */
export const configWidgetOf = (block, formData = {}) => {
    const group = (formData.configGroups ?? []).find(
        (each) => each.id === block.group,
    )
    const widget = group?.widgets.find(
        (each) =>
            each.type &&
            each.id.toLowerCase() === String(block.widget ?? "").toLowerCase(),
    )
    return { group, widget }
}

/**
 * What a Get Config block reading the package's own widget falls back to
 * (GetItemConfig's Default, when BEE2 has no value): the slot's default in
 * Package Config, a fixup's slot slot 3's. Null for another package's group,
 * or while they load.
 */
export const fallbackOf = (block, formData = {}) => {
    const { widget } = configWidgetOf(block, formData)
    if (!widget) return null
    if (!widget.timer) return String(widget.default ?? "")
    const timer = String(block.timer ?? "")
    const slot =
        timer === INFINITE || TIMER_VALUES.includes(timer) ? timer : "3"
    return String(widget.defaults?.[slot] ?? widget.defaults?.["3"] ?? "")
}

export const validateGetConfigBlock = (block, formData = {}) => {
    const errors = []
    const error = (message, field) =>
        errors.push({ type: "error", message, field })
    const warning = (message, field) =>
        errors.push({ type: "warning", message, field })
    const timer = String(block.timer ?? "")

    if (!block.variable || block.variable.trim() === "") {
        error("Get Config must have a fixup to set", "variable")
    }
    if (!block.group) {
        error(
            "Get Config must have a config group to read (Edit > Package Config)",
            "group",
        )
        return errors
    }
    // Still loading
    if (!formData.configGroups) return errors
    const { group, widget } = configWidgetOf(block, formData)
    if (!group) {
        // Another package's (BEE2's own, ...): its widgets aren't known
        warning(
            `${block.group} isn't one of this package's config groups: players need the package that has it (like BEE2's own), or Get Config gives its default`,
            "group",
        )
        if (!block.widget) {
            error(
                "Get Config must have a widget of the group to read",
                "widget",
            )
        }
        if (timer === "match" && !block.matchVariable) {
            error(
                "Get Config must have a fixup whose value picks the slot",
                "matchVariable",
            )
        } else if (
            timer === "match" &&
            !itemHasFixup(formData, block.matchVariable)
        ) {
            error(
                `Get Config uses ${block.matchVariable}'s value, which this item doesn't have: BEE2 would stop compiling`,
                "matchVariable",
            )
        }
        // When it has slots
        infiniteSlotErrors(block, block.widget || "its widget", warning)
        return errors
    }
    if (!block.widget) {
        error("Get Config must have a widget of the group to read", "widget")
        return errors
    }
    if (!widget) {
        error(
            `Config group ${group.name || group.id} has no widget ${block.widget} anymore: Get Config would always give its default`,
            "widget",
        )
        return errors
    }

    const name = widget.label || widget.id
    if (widget.timer && !timer) {
        error(
            `${name} has a slot for each timer value: pick which slot, or Get Config always gives its default`,
            "timer",
        )
    }
    if (!widget.timer && timer) {
        warning(
            `${name} has one value now, not slots: the slot is left out`,
            "timer",
        )
    }
    if (widget.timer && timer === "match") {
        if (!block.matchVariable) {
            error(
                "Get Config must have a fixup whose value picks the slot",
                "matchVariable",
            )
        } else if (!itemHasFixup(formData, block.matchVariable)) {
            error(
                `Get Config uses ${block.matchVariable}'s value, which this item doesn't have: BEE2 would stop compiling`,
                "matchVariable",
            )
        }
    }
    if (widget.timer) infiniteSlotErrors(block, name, error)
    return errors
}

/**
 * A config block reading a timer widget's slot for an infinite timer: BEE2
 * 4.46.1 stops compiling on it (options.get_itemconf looks a slot outside 3
 * to 30 up with a list; fixed after it, in BEE2 commit 05275061d)
 */
export const infiniteSlotErrors = (block, name, add) => {
    const timer = String(block.timer ?? "")
    if (timer === INFINITE) {
        add(
            `BEE2 4.46.1 stops compiling when a condition reads ${name}'s slot for an infinite timer (fixed in its next version): pick a slot from 3 to 30`,
            "timer",
        )
    } else if (timer === "match" && block.infinite === INFINITE) {
        add(
            `BEE2 4.46.1 stops compiling when a condition reads ${name}'s slot for an infinite timer (fixed in its next version): make an infinite timer get slot 3`,
            "infinite",
        )
    }
}

/**
 * What's wrong with an If block's test of a config value (test "config"):
 * what it reads, as a Get Config block's, and a value the widget can't have
 */
export const validateConfigTest = (block, formData = {}) => {
    const errors = []
    const error = (message, field) =>
        errors.push({ type: "error", message, field })
    const warning = (message, field) =>
        errors.push({ type: "warning", message, field })
    const timer = String(block.timer ?? "")
    const checkFixup = () => {
        if (timer !== "match") return
        if (!block.matchVariable) {
            error(
                "The test must have a fixup whose value picks the slot",
                "matchVariable",
            )
        } else if (!itemHasFixup(formData, block.matchVariable)) {
            error(
                `The test uses ${block.matchVariable}'s value, which this item doesn't have: BEE2 would stop compiling`,
                "matchVariable",
            )
        }
    }

    if (!block.group) {
        error(
            "The test must have a config group to read (Edit > Package Config)",
            "group",
        )
        return errors
    }
    // Still loading
    if (!formData.configGroups) return errors
    const { group, widget } = configWidgetOf(block, formData)
    if (!group) {
        // Another package's (BEE2's own, ...): its widgets aren't known
        warning(
            `${block.group} isn't one of this package's config groups: players need the package that has it (like BEE2's own), or there's no value to test (= is false, != is true)`,
            "group",
        )
        if (!block.widget) {
            error("The test must have a widget of the group to read", "widget")
        }
        checkFixup()
        // When it has slots
        infiniteSlotErrors(block, block.widget || "its widget", warning)
        return errors
    }
    if (!block.widget) {
        error("The test must have a widget of the group to read", "widget")
        return errors
    }
    if (!widget) {
        error(
            `Config group ${group.name || group.id} has no widget ${block.widget} anymore: there's no value to test (= is false, != is true)`,
            "widget",
        )
        return errors
    }

    const name = widget.label || widget.id
    if (widget.timer && !timer) {
        error(
            `${name} has a slot for each timer value: pick which slot, or there's no value to test (= is false, != is true)`,
            "timer",
        )
    }
    if (!widget.timer && timer) {
        warning(
            `${name} has one value now, not slots: the slot is left out`,
            "timer",
        )
    }
    if (widget.timer) {
        checkFixup()
        infiniteSlotErrors(block, name, error)
    }
    const problem = valueError(widget, block.value)
    if (problem) {
        warning(
            `${name} can't be "${block.value ?? ""}" (${problem.toLowerCase()}), so = is always false and != always true`,
            "value",
        )
    }
    return errors
}

// Get all validation errors for a list of blocks recursively
export const getAllBlockErrors = (
    blocks = [],
    allBlocks = [],
    availableVariables = [],
    formData = {},
) => {
    let allErrors = []

    blocks.forEach((block) => {
        const blockErrors = validateBlock(
            block,
            allBlocks,
            availableVariables,
            formData,
        )
        if (blockErrors.length > 0) {
            allErrors.push({
                blockId: block.id,
                blockType: block.type,
                blockName: block.displayName || block.type,
                errors: blockErrors,
            })
        }

        // Check child blocks recursively
        if (BLOCK_DEFINITIONS[block.type]?.canContainChildren) {
            const childContainers =
                BLOCK_DEFINITIONS[block.type].childContainers || []
            childContainers.forEach((container) => {
                if (block[container] && Array.isArray(block[container])) {
                    const childErrors = getAllBlockErrors(
                        block[container],
                        allBlocks,
                        availableVariables,
                        formData,
                    )
                    allErrors = allErrors.concat(childErrors)
                }
            })
        }
    })

    return allErrors
}

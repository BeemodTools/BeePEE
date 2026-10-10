import {
    INFINITE,
    TIMER_VALUES,
    valueError,
} from "../../../utils/configWidgets"
import { BLOCK_DEFINITIONS } from "./definitions"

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
        default:
            return []
    }
}

export const validateIfBlock = (
    block,
    availableVariables = [],
    formData = {},
) => {
    // A config value's test (no variable)
    if (block.test === "config") {
        const errors = validateConfigTest(block, formData)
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

    const errors = []

    if (!block.variable || block.variable.trim() === "") {
        errors.push({
            type: "error",
            message: "IF condition must have a variable selected",
            field: "variable",
        })
        return errors // If no variable, can't validate other fields properly
    }

    // Find variable data to understand expected defaults
    const selectedVariable = availableVariables.find(
        (v) => v.fixupName === block.variable,
    )
    const fullVariableData =
        availableVariables.find((v) => v.fixupName === block.variable) ||
        formData.variables?.find((v) => v.fixupName === block.variable)

    // Get effective values (including UI defaults)
    const effectiveOperator = block.operator || "==" // UI default
    const effectiveValue = getEffectiveValue(block, fullVariableData)

    // Validate operator - account for defaults and variable type compatibility
    if (effectiveOperator) {
        const validOperators = getValidOperatorsForVariable(fullVariableData)
        if (!validOperators.includes(effectiveOperator)) {
            errors.push({
                type: "warning",
                message: `Operator "${effectiveOperator}" may not be valid for this variable type`,
                field: "operator",
            })
        }
    }

    // Validate value - account for UI defaults and type requirements
    if (effectiveValue === null || effectiveValue === undefined) {
        errors.push({
            type: "error",
            message: "IF condition must have a value specified",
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

export const validateIfElseBlock = (
    block,
    availableVariables = [],
    formData = {},
) => {
    // A config value's test (no variable)
    if (block.test === "config") {
        const errors = validateConfigTest(block, formData)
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

    const errors = []

    if (!block.variable || block.variable.trim() === "") {
        errors.push({
            type: "error",
            message: "If-Else condition must have a variable selected",
            field: "variable",
        })
        return errors // If no variable, can't validate other fields properly
    }

    // Find variable data to understand expected defaults
    const selectedVariable = availableVariables.find(
        (v) => v.fixupName === block.variable,
    )
    const fullVariableData =
        availableVariables.find((v) => v.fixupName === block.variable) ||
        formData.variables?.find((v) => v.fixupName === block.variable)

    // Get effective values (including UI defaults)
    const effectiveOperator = block.operator || "==" // UI default
    const effectiveValue = getEffectiveValue(block, fullVariableData)

    // Validate operator - account for defaults and variable type compatibility
    if (effectiveOperator) {
        const validOperators = getValidOperatorsForVariable(fullVariableData)
        if (!validOperators.includes(effectiveOperator)) {
            errors.push({
                type: "warning",
                message: `Operator "${effectiveOperator}" may not be valid for this variable type`,
                field: "operator",
            })
        }
    }

    // Validate value - account for UI defaults and type requirements
    if (effectiveValue === null || effectiveValue === undefined) {
        errors.push({
            type: "error",
            message: "If-Else condition must have a value specified",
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

    // Validate THEN blocks
    if (!block.thenBlocks || block.thenBlocks.length === 0) {
        errors.push({
            type: "warning",
            message: "If-Else block has no THEN actions defined",
            field: "thenBlocks",
        })
    }

    // Validate ELSE blocks
    if (!block.elseBlocks || block.elseBlocks.length === 0) {
        errors.push({
            type: "warning",
            message: "If-Else block has no ELSE actions defined",
            field: "elseBlocks",
        })
    }

    return errors
}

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
                !instance._toRemove && instance.Name === block.instanceName,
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
                        !instance._toRemove && instance.Name === option,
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
                !instance._toRemove && instance.Name === block.overlayName,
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
                !instance._toRemove && instance.Name === block.instanceName,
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

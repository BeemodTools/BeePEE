export const BLOCK_DEFINITIONS = {
    if: {
        displayName: "If Block",
        description:
            "Execute actions when a variable meets a specific condition (e.g., if myVariable == 1, then do something)",
        category: "Logic",
        canContainChildren: true,
        childContainers: ["thenBlocks"],
    },
    ifElse: {
        displayName: "If Else Block",
        description:
            "Execute different actions based on whether a condition is true or false (if-then-else logic)",
        category: "Logic",
        canContainChildren: true,
        childContainers: ["thenBlocks", "elseBlocks"],
    },
    switchCase: {
        displayName: "Switch Case",
        description:
            "Compare a variable against multiple values and execute different actions for each match",
        category: "Logic",
        canContainChildren: true,
        childContainers: ["cases"],
    },
    case: {
        displayName: "Case",
        description:
            "Define a specific value to match in a switch statement and the actions to execute when matched",
        category: "Logic",
        canContainChildren: true,
        childContainers: ["thenBlocks"],
    },
    changeInstance: {
        displayName: "Change Instance",
        description:
            "Replace the current map instance with a different VMF file (e.g., change door.vmf to large_door.vmf)",
        category: "Actions",
        canContainChildren: false,
    },
    addOverlay: {
        displayName: "Add Overlay",
        description:
            "Add an additional instance file on top of the current one (e.g., add another thing ontop of it)",
        category: "Actions",
        canContainChildren: false,
    },
    addGlobalEnt: {
        displayName: "Add Global Instance",
        description:
            "Add a global instance to the map that affects the entire level (e.g., add global lighting or scripts)",
        category: "Actions",
        canContainChildren: false,
    },
    mapInstVar: {
        displayName: "Map Instance Variable",
        description:
            "Transform one variable into another with custom value mappings (e.g., convert number to text)",
        category: "Variables",
        canContainChildren: false,
        childContainers: [],
    },
    offsetInstance: {
        displayName: "Offset Instance",
        description:
            "Move the instance position by X Y Z coordinates (e.g., shift 64 units up: 0 0 64)",
        category: "Actions",
        canContainChildren: false,
        childContainers: [],
    },
    debug: {
        displayName: "Debug Output",
        description:
            "Print debug messages to console with variable values for troubleshooting your conditions",
        category: "Actions",
        canContainChildren: false,
        childContainers: [],
    },
    setInstVar: {
        displayName: "Change Fixup",
        description:
            "Set an instance variable to a new value (e.g., change $start_enabled to 1)",
        category: "Actions",
        canContainChildren: false,
        childContainers: [],
    },
    getConfig: {
        displayName: "Get Config",
        description:
            "Set a fixup to a value players set in BEE2's ItemVar menu, from the package's config groups (Edit > Package Config)",
        category: "Actions",
        canContainChildren: false,
        childContainers: [],
    },
    // Not in the Add Block list: these come from the item's VBSP config
    rawVbsp: {
        displayName: "Raw VBSP",
        description:
            "A condition from the item's vbsp_config.cfg that BeePEE has no blocks for. It's written back exactly as it was.",
        category: "Raw",
        canContainChildren: false,
        childContainers: [],
    },
}

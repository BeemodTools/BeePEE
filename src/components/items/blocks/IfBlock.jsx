import {
    Box,
    Typography,
    TextField,
    Stack,
    Tooltip,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
    Grid,
    ToggleButton,
    ToggleButtonGroup,
} from "@mui/material"
import { Code, Hive } from "@mui/icons-material"
import {
    INFINITE,
    bee2Value,
    defaultOf,
    labelsItself,
} from "../../../utils/configWidgets"
import ConfigValueField from "../../ConfigValueField"
import {
    configPicker,
    ConfigWidgetFields,
    ConfigSlotFields,
} from "./configFields"

function IfBlock({
    block,
    onUpdateProperty,
    onUpdateBlock,
    availableVariables,
    formData,
}) {
    // Testing a config value
    if (block.test === "config") {
        return (
            <Box sx={{ p: 2 }}>
                <Box sx={{ mb: 2 }}>
                    <Typography
                        variant="subtitle2"
                        color="text.secondary"
                        gutterBottom>
                        IF Condition
                    </Typography>
                    <TestKindSwitch
                        block={block}
                        onUpdateBlock={onUpdateBlock}
                    />
                    <ConfigTest
                        block={block}
                        onUpdateProperty={onUpdateProperty}
                        onUpdateBlock={onUpdateBlock}
                        availableVariables={availableVariables}
                        formData={formData}
                    />
                </Box>
            </Box>
        )
    }
    return (
        <Box sx={{ p: 2 }}>
            {/* IF Condition Configuration */}
            <Box sx={{ mb: 2 }}>
                <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom>
                    IF Condition
                </Typography>
                <TestKindSwitch block={block} onUpdateBlock={onUpdateBlock} />
                <Box sx={{ mt: 2 }}>
                    <Grid container spacing={2} alignItems="center">
                        <Grid xs={4}>
                            <FormControl fullWidth size="small">
                                <InputLabel>Variable</InputLabel>
                                <Select
                                    value={block.variable || ""}
                                    onChange={(e) =>
                                        onUpdateProperty(
                                            "variable",
                                            e.target.value,
                                        )
                                    }
                                    label="Variable"
                                    sx={{
                                        "& .MuiOutlinedInput-root": {
                                            height: 40,
                                            minHeight: 40,
                                            maxHeight: 40,
                                        },
                                        "& .MuiSelect-select": {
                                            height: "20px !important",
                                            lineHeight: "20px !important",
                                            paddingTop: "10px !important",
                                            paddingBottom: "10px !important",
                                            minWidth: "120px",
                                            display: "flex",
                                            alignItems: "center",
                                        },
                                    }}>
                                    {availableVariables.map((variable) => (
                                        <MenuItem
                                            key={variable.fixupName}
                                            value={variable.fixupName}>
                                            <Box
                                                sx={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    gap: 1,
                                                    py: 0.5,
                                                }}>
                                                {variable.isSystemVariable ? (
                                                    <Hive
                                                        fontSize="small"
                                                        sx={{
                                                            color: "#FFC107",
                                                        }}
                                                    />
                                                ) : (
                                                    <Code fontSize="small" />
                                                )}
                                                {variable.displayName}
                                            </Box>
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid xs={4}>
                            <FormControl fullWidth size="small">
                                <InputLabel>Operator</InputLabel>
                                <Select
                                    value={block.operator || "=="}
                                    onChange={(e) =>
                                        onUpdateProperty(
                                            "operator",
                                            e.target.value,
                                        )
                                    }
                                    label="Operator"
                                    sx={{
                                        "& .MuiOutlinedInput-root": {
                                            height: 40,
                                            minHeight: 40,
                                            maxHeight: 40,
                                        },
                                        "& .MuiSelect-select": {
                                            height: "20px !important",
                                            lineHeight: "20px !important",
                                            paddingTop: "10px !important",
                                            paddingBottom: "10px !important",
                                            minWidth: "80px",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        },
                                    }}>
                                    {(() => {
                                        const selectedVariable =
                                            availableVariables.find(
                                                (v) =>
                                                    v.fixupName ===
                                                    block.variable,
                                            )
                                        const fullVariableData =
                                            availableVariables.find(
                                                (v) =>
                                                    v.fixupName ===
                                                    block.variable,
                                            ) ||
                                            formData.variables?.find(
                                                (v) =>
                                                    v.fixupName ===
                                                    block.variable,
                                            )

                                        // For boolean and enum types, only show == and !=
                                        if (
                                            fullVariableData?.type ===
                                                "boolean" ||
                                            fullVariableData?.type === "enum"
                                        ) {
                                            return [
                                                <MenuItem key="eq" value="==">
                                                    =
                                                </MenuItem>,
                                                <MenuItem key="ne" value="!=">
                                                    !=
                                                </MenuItem>,
                                            ]
                                        }

                                        // For number types, show all operators
                                        if (
                                            fullVariableData?.type === "number"
                                        ) {
                                            return [
                                                <MenuItem key="eq" value="==">
                                                    =
                                                </MenuItem>,
                                                <MenuItem key="ne" value="!=">
                                                    !=
                                                </MenuItem>,
                                                <MenuItem key="gt" value=">">
                                                    &gt;
                                                </MenuItem>,
                                                <MenuItem key="lt" value="<">
                                                    &lt;
                                                </MenuItem>,
                                                <MenuItem key="gte" value=">=">
                                                    &gt;=
                                                </MenuItem>,
                                                <MenuItem key="lte" value="<=">
                                                    &lt;=
                                                </MenuItem>,
                                            ]
                                        }

                                        // Default fallback - show basic operators when no variable is selected
                                        return [
                                            <MenuItem key="eq" value="==">
                                                =
                                            </MenuItem>,
                                            <MenuItem key="ne" value="!=">
                                                !=
                                            </MenuItem>,
                                        ]
                                    })()}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid xs={4}>
                            {/* Dynamic value field based on variable type */}
                            {(() => {
                                const selectedVariable =
                                    availableVariables.find(
                                        (v) => v.fixupName === block.variable,
                                    )
                                if (!selectedVariable) {
                                    return (
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Value"
                                            value={block.value || ""}
                                            onChange={(e) =>
                                                onUpdateProperty(
                                                    "value",
                                                    e.target.value,
                                                )
                                            }
                                            sx={{
                                                "& .MuiOutlinedInput-root": {
                                                    height: 40,
                                                    minHeight: 40,
                                                    maxHeight: 40,
                                                },
                                                "& .MuiInputBase-input": {
                                                    height: "20px !important",
                                                    lineHeight:
                                                        "20px !important",
                                                    paddingTop:
                                                        "10px !important",
                                                    paddingBottom:
                                                        "10px !important",
                                                    minWidth: "100px",
                                                    display: "flex",
                                                    alignItems: "center",
                                                },
                                            }}
                                        />
                                    )
                                }

                                // Find the full variable data from formData to get type and enum values
                                const fullVariableData =
                                    availableVariables.find(
                                        (v) => v.fixupName === block.variable,
                                    ) ||
                                    formData.variables?.find(
                                        (v) => v.fixupName === block.variable,
                                    )

                                if (fullVariableData?.type === "boolean") {
                                    return (
                                        <FormControl fullWidth size="small">
                                            <InputLabel>Value</InputLabel>
                                            <Select
                                                value={block.value || "1"}
                                                onChange={(e) =>
                                                    onUpdateProperty(
                                                        "value",
                                                        e.target.value,
                                                    )
                                                }
                                                label="Value"
                                                sx={{
                                                    "& .MuiOutlinedInput-root":
                                                        {
                                                            height: 40,
                                                            minHeight: 40,
                                                            maxHeight: 40,
                                                        },
                                                    "& .MuiSelect-select": {
                                                        height: "20px !important",
                                                        lineHeight:
                                                            "20px !important",
                                                        paddingTop:
                                                            "10px !important",
                                                        paddingBottom:
                                                            "10px !important",
                                                        minWidth: "100px",
                                                        display: "flex",
                                                        alignItems: "center",
                                                    },
                                                }}>
                                                <MenuItem value="1">
                                                    True
                                                </MenuItem>
                                                <MenuItem value="0">
                                                    False
                                                </MenuItem>
                                            </Select>
                                        </FormControl>
                                    )
                                } else if (
                                    fullVariableData?.type === "enum" &&
                                    fullVariableData?.enumValues
                                ) {
                                    return (
                                        <FormControl fullWidth size="small">
                                            <InputLabel>Value</InputLabel>
                                            <Select
                                                value={
                                                    block.value ||
                                                    Object.keys(
                                                        fullVariableData.enumValues,
                                                    )[0]
                                                }
                                                onChange={(e) =>
                                                    onUpdateProperty(
                                                        "value",
                                                        e.target.value,
                                                    )
                                                }
                                                label="Value"
                                                sx={{
                                                    "& .MuiOutlinedInput-root":
                                                        {
                                                            height: 40,
                                                            minHeight: 40,
                                                            maxHeight: 40,
                                                        },
                                                    "& .MuiSelect-select": {
                                                        height: "20px !important",
                                                        lineHeight:
                                                            "20px !important",
                                                        paddingTop:
                                                            "10px !important",
                                                        paddingBottom:
                                                            "10px !important",
                                                        minWidth: "120px",
                                                        display: "flex",
                                                        alignItems: "center",
                                                    },
                                                }}>
                                                {Object.entries(
                                                    fullVariableData.enumValues,
                                                ).map(([value, label]) => (
                                                    <MenuItem
                                                        key={value}
                                                        value={value}>
                                                        {label}
                                                    </MenuItem>
                                                ))}
                                            </Select>
                                        </FormControl>
                                    )
                                } else {
                                    return (
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Value"
                                            type={
                                                fullVariableData?.type ===
                                                "number"
                                                    ? "number"
                                                    : "text"
                                            }
                                            value={block.value || ""}
                                            onChange={(e) => {
                                                let value = e.target.value
                                                if (
                                                    block.variable ===
                                                        "$timer_delay" &&
                                                    value !== ""
                                                ) {
                                                    const numValue =
                                                        Number(value)
                                                    if (
                                                        !isNaN(numValue) &&
                                                        numValue < 3 &&
                                                        numValue !== -1
                                                    ) {
                                                        value = -1
                                                    }
                                                }
                                                onUpdateProperty("value", value)
                                            }}
                                            inputProps={{
                                                min:
                                                    fullVariableData?.type ===
                                                    "number"
                                                        ? 0
                                                        : undefined,
                                                step:
                                                    fullVariableData?.type ===
                                                    "number"
                                                        ? 1
                                                        : undefined,
                                            }}
                                            sx={{
                                                "& .MuiOutlinedInput-root": {
                                                    height: 40,
                                                    minHeight: 40,
                                                    maxHeight: 40,
                                                },
                                                "& .MuiInputBase-input": {
                                                    height: "20px !important",
                                                    lineHeight:
                                                        "20px !important",
                                                    paddingTop:
                                                        "10px !important",
                                                    paddingBottom:
                                                        "10px !important",
                                                    minWidth: "100px",
                                                    display: "flex",
                                                    alignItems: "center",
                                                },
                                            }}
                                        />
                                    )
                                }
                            })()}
                        </Grid>
                    </Grid>
                </Box>
            </Box>
        </Box>
    )
}

/**
 * What an If block tests: a fixup's value, or a value players set in BEE2's
 * ItemVar menu (a config value, see ConfigTest). The operator and value go
 * back to the start with the other.
 */
export function TestKindSwitch({ block, onUpdateBlock }) {
    const kind = block.test === "config" ? "config" : "fixup"
    return (
        <ToggleButtonGroup
            exclusive
            size="small"
            value={kind}
            aria-label="What it tests"
            onChange={(event, next) => {
                if (!next || next === kind) return
                const { test, ...rest } = block
                onUpdateBlock({
                    ...rest,
                    ...(next === "config" ? { test: "config" } : {}),
                    operator: block.operator === "!=" ? "!=" : "==",
                    value: "",
                })
            }}
            // The picked one in gold: the theme's text is dimmer than an
            // unpicked button's
            sx={{
                mb: 1,
                "& .MuiToggleButton-root.Mui-selected": {
                    color: "primary.main",
                },
            }}>
            <ToggleButton value="fixup" sx={{ px: 2 }}>
                <Tooltip title="A fixup's value">
                    <span>Fixup</span>
                </Tooltip>
            </ToggleButton>
            <ToggleButton value="config" sx={{ px: 2 }}>
                <Tooltip title="A value players set in BEE2's ItemVar menu (Edit > Package Config)">
                    <span>Config</span>
                </Tooltip>
            </ToggleButton>
        </ToggleButtonGroup>
    )
}

/**
 * An If block's test of a config value: whether the value players set in
 * BEE2's ItemVar menu is one (BEE2's ItemConfig test), or isn't. A timer
 * widget's slot is picked as a Get Config block's is.
 */
export function ConfigTest({
    block,
    onUpdateProperty,
    onUpdateBlock,
    availableVariables = [],
    formData,
}) {
    const picker = configPicker({
        block,
        onUpdateBlock,
        availableVariables,
        formData,
        // Tested against the widget's default at first
        onPick: (picked) => ({
            value: picked
                ? bee2Value(picked, defaultOf(picked))
                : (block.value ?? ""),
        }),
    })
    const { widget, timer, external } = picker
    const type = widget?.type ?? "string"
    const value = String(block.value ?? "")

    const tested =
        timer === "match"
            ? `Players set each slot in BEE2's ItemVar menu: this tests the one whose number is the fixup's value, like the item's timer. ${
                  block.infinite === INFINITE && (widget?.inf || external)
                      ? "Under 3 or over 30 (an infinite timer) tests the slot for an infinite timer"
                      : "Under 3 (an infinite timer) tests slot 3"
              }.`
            : timer === INFINITE
              ? "Players set each slot in BEE2's ItemVar menu: this tests the one for an infinite timer."
              : timer
                ? `Players set each slot in BEE2's ItemVar menu: this tests slot ${timer}.`
                : "Tests the value players set in BEE2's ItemVar menu."

    return (
        <Stack spacing={2} sx={{ mt: 1 }}>
            <ConfigWidgetFields
                block={block}
                picker={picker}
                onUpdateProperty={onUpdateProperty}
            />
            <ConfigSlotFields
                block={block}
                picker={picker}
                onUpdateProperty={onUpdateProperty}
            />

            <Box
                sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    flexWrap: "wrap",
                }}>
                <FormControl size="small" sx={{ minWidth: 100 }}>
                    <InputLabel>Operator</InputLabel>
                    <Select
                        value={block.operator === "!=" ? "!=" : "=="}
                        label="Operator"
                        onChange={(e) =>
                            onUpdateProperty("operator", e.target.value)
                        }>
                        <MenuItem value="==">=</MenuItem>
                        <MenuItem value="!=">!=</MenuItem>
                    </Select>
                </FormControl>
                {type === "checkbox" ? (
                    <FormControl size="small" sx={{ minWidth: 120 }}>
                        <InputLabel>Value</InputLabel>
                        <Select
                            value={value === "0" || value === "1" ? value : ""}
                            label="Value"
                            onChange={(e) =>
                                onUpdateProperty("value", e.target.value)
                            }>
                            <MenuItem value="1">On</MenuItem>
                            <MenuItem value="0">Off</MenuItem>
                        </Select>
                    </FormControl>
                ) : (
                    <>
                        {!labelsItself(type) && (
                            <Typography variant="body2" color="text.secondary">
                                Value
                            </Typography>
                        )}
                        <ConfigValueField
                            widget={widget ?? { type: "string" }}
                            label="Value"
                            value={value}
                            onChange={(next) => onUpdateProperty("value", next)}
                            // As BEE2 writes it (it compares the text)
                            onBlur={() => {
                                const written = widget
                                    ? bee2Value(widget, value)
                                    : value
                                if (written !== value) {
                                    onUpdateProperty("value", written)
                                }
                            }}
                        />
                    </>
                )}
            </Box>

            <Typography variant="caption" color="text.secondary">
                {tested}
                {external
                    ? " Players without the package that has the group have no value for it: = is false, != is true."
                    : ""}
            </Typography>
        </Stack>
    )
}

export default IfBlock

import {
    Autocomplete,
    Box,
    Typography,
    TextField,
    Select,
    MenuItem,
    FormControl,
    InputLabel,
} from "@mui/material"
import { Code } from "@mui/icons-material"
import {
    INFINITE,
    TIMER_VALUES,
    WIDGET_TYPES,
    minutesSeconds,
} from "../../../utils/configWidgets"
import { rgbToHex } from "../../../utils/bee2Colors"
import { configWidgetOf } from "./validation"

/**
 * A slot's default (Package Config), as it looks: a swatch for a color, the
 * value for the rest
 */
export function SlotDefault({ widget, slot }) {
    if (!widget?.timer) return null
    return <ValuePreview widget={widget} value={widget.defaults?.[slot]} />
}

/** A widget's value as it looks: a swatch for a color, the value for the rest */
export function ValuePreview({ widget, value: given }) {
    const value = String(given ?? "")
    if (widget.type === "color") {
        return (
            <Box
                sx={{
                    width: 18,
                    height: 18,
                    flexShrink: 0,
                    borderRadius: 0.5,
                    bgcolor: rgbToHex(value),
                    border: "1px solid",
                    borderColor: "divider",
                }}
            />
        )
    }
    const shown =
        widget.type === "checkbox"
            ? value === "1"
                ? "On"
                : "Off"
            : widget.type === "dropdown"
              ? (widget.options ?? []).find((o) => o.id === value)?.label ||
                value
              : widget.type === "timer"
                ? minutesSeconds(value)
                : value
    return (
        <Typography
            variant="body2"
            color="text.secondary"
            noWrap
            sx={{ maxWidth: 200 }}>
            {shown}
        </Typography>
    )
}

/**
 * What a block reading a config value (Get Config, or an If testing one)
 * has picked, for its fields: the group and widget, the package's own or
 * another package's typed, and a timer widget's slot. `onPick` gives what
 * else changes with a widget picked.
 */
export function configPicker({
    block,
    onUpdateBlock,
    availableVariables = [],
    formData,
    onPick,
}) {
    const groups = formData?.configGroups ?? []
    const { group, widget } = configWidgetOf(block, formData)
    const timer = String(block.timer ?? "")

    // Only the item's own variables' fixups: BEE2 stops compiling on one
    // its instance doesn't have (one it doesn't have anymore stays shown, and
    // is an error)
    const fixups = availableVariables.filter(
        (v) => v.fixupName && !v.isSystemVariable,
    )
    if (
        block.matchVariable &&
        !fixups.some((v) => v.fixupName === block.matchVariable)
    ) {
        fixups.push({
            displayName: block.matchVariable,
            fixupName: block.matchVariable,
        })
    }

    // A widget picked: which of its values, and what changes with it
    const pickWidget = (groupId, widgetId) => {
        const picked = groups
            .find((g) => g.id === groupId)
            ?.widgets.find((w) => w.id === widgetId)
        onUpdateBlock({
            ...block,
            group: groupId,
            widget: widgetId,
            timer: picked?.timer ? timer || "match" : "",
            matchVariable: block.matchVariable || "$timer_delay",
            // Not the infinite slot: BEE2 4.46.1 stops compiling on it
            infinite: "3",
            ...onPick(picked),
        })
    }

    // The package's groups; another package's is typed (BEE2's own, ...)
    const groupOptions = groups.map((g) => ({
        id: g.id,
        label: g.name || g.id,
    }))
    const external =
        Array.isArray(formData?.configGroups) && Boolean(block.group) && !group
    const widgetOptions = [
        ...(group?.widgets ?? [])
            .filter((w) => w.type)
            .map((w) => ({
                id: w.id,
                label: `${w.label || w.id} (${WIDGET_TYPES[w.type]})`,
            })),
        ...(block.widget && !widget
            ? [
                  {
                      id: block.widget,
                      label: `${block.widget} (not in the group)`,
                  },
              ]
            : []),
    ]
    // A timer widget's slots, one for each timer value: by name, with what
    // each has by default
    const name = widget?.label || widget?.id || block.widget || "Value"
    const slotName = (slot) =>
        slot === ""
            ? `${name} (One Value, No Slots)`
            : slot === "match"
              ? `${name} Slot Matching a Fixup`
              : slot === INFINITE
                ? `${name} Slot for an Infinite Timer`
                : `${name} Slot ${slot}`
    const slotOption = (slot) => (
        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                width: "100%",
            }}>
            <Typography variant="body2" sx={{ flex: 1 }}>
                {slotName(slot)}
            </Typography>
            {slot !== "match" && <SlotDefault widget={widget} slot={slot} />}
        </Box>
    )
    const timers =
        timer &&
        timer !== "match" &&
        timer !== INFINITE &&
        !TIMER_VALUES.includes(timer)
            ? [timer, ...TIMER_VALUES]
            : TIMER_VALUES

    return {
        group,
        widget,
        timer,
        fixups,
        pickWidget,
        groupOptions,
        external,
        widgetOptions,
        slotOption,
        timers,
    }
}

/** A config block's group and widget (see configPicker) */
export function ConfigWidgetFields({ block, picker, onUpdateProperty }) {
    const { group, external, groupOptions, widgetOptions, pickWidget } = picker
    return (
        <>
            <Autocomplete
                freeSolo
                openOnFocus
                options={groupOptions}
                value={block.group || null}
                inputValue={block.group || ""}
                getOptionLabel={(option) =>
                    typeof option === "string" ? option : option.id
                }
                isOptionEqualToValue={(option, picked) =>
                    option.id ===
                    (typeof picked === "string" ? picked : picked?.id)
                }
                // Typed: another package's group (its widget is typed too)
                onInputChange={(event, next, reason) => {
                    if (reason !== "reset") onUpdateProperty("group", next)
                }}
                onChange={(event, picked) => {
                    if (picked && typeof picked === "object") {
                        pickWidget(picked.id, "")
                    }
                }}
                renderOption={({ key, ...props }, option) => (
                    <Box component="li" key={key} {...props}>
                        <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2" noWrap>
                                {option.label}
                            </Typography>
                            <Typography
                                variant="caption"
                                color="text.secondary"
                                noWrap
                                component="div">
                                {option.id}
                            </Typography>
                        </Box>
                    </Box>
                )}
                renderInput={(params) => (
                    <TextField
                        {...params}
                        size="small"
                        label="Config Group"
                        placeholder="One of Package Config's, or another package's ID"
                        helperText={
                            group
                                ? group.name
                                : external
                                  ? "Not in this package: players need the package that has it"
                                  : groupOptions.length === 0
                                    ? "Add one in Edit > Package Config, or type another package's"
                                    : undefined
                        }
                    />
                )}
            />

            {external ? (
                <TextField
                    fullWidth
                    size="small"
                    label="Widget"
                    placeholder="Its ID in the group"
                    value={block.widget || ""}
                    onChange={(e) => onUpdateProperty("widget", e.target.value)}
                />
            ) : (
                <FormControl fullWidth size="small" disabled={!block.group}>
                    <InputLabel>Widget</InputLabel>
                    <Select
                        value={block.widget || ""}
                        label="Widget"
                        onChange={(e) =>
                            pickWidget(block.group, e.target.value)
                        }>
                        {widgetOptions.length === 0 && (
                            <MenuItem disabled value="__none">
                                The group has no widgets
                            </MenuItem>
                        )}
                        {widgetOptions.map((option) => (
                            <MenuItem key={option.id} value={option.id}>
                                {option.label}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}
        </>
    )
}

/** A config block's slot of a timer widget (see configPicker) */
export function ConfigSlotFields({ block, picker, onUpdateProperty }) {
    const { widget, timer, external, fixups, slotOption, timers } = picker
    return (
        <>
            {(widget?.timer || timer || external) && (
                <FormControl fullWidth size="small">
                    <InputLabel shrink>Slot</InputLabel>
                    <Select
                        value={timer}
                        label="Slot"
                        notched
                        displayEmpty
                        renderValue={slotOption}
                        onChange={(e) =>
                            onUpdateProperty("timer", e.target.value)
                        }>
                        {/* Another package's widget may have one value */}
                        {(external || (!widget?.timer && !timer)) && (
                            <MenuItem value="">{slotOption("")}</MenuItem>
                        )}
                        <MenuItem value="match">{slotOption("match")}</MenuItem>
                        {/* Only a block that has it: BEE2 4.46.1 stops
                            compiling on it (see validateGetConfigBlock) */}
                        {timer === INFINITE && (
                            <MenuItem value={INFINITE}>
                                {slotOption(INFINITE)}
                            </MenuItem>
                        )}
                        {timers.map((value) => (
                            <MenuItem key={value} value={value}>
                                {slotOption(value)}
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            {timer === "match" && (
                <FormControl fullWidth size="small">
                    <InputLabel>Fixup</InputLabel>
                    <Select
                        value={block.matchVariable || ""}
                        label="Fixup"
                        onChange={(e) =>
                            onUpdateProperty("matchVariable", e.target.value)
                        }>
                        {fixups.length === 0 && (
                            <MenuItem disabled value="__none">
                                Add a variable in the Variables tab first
                            </MenuItem>
                        )}
                        {fixups.map((variable) => (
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
                                    <Code fontSize="small" />
                                    <Typography variant="body2">
                                        {variable.displayName}
                                    </Typography>
                                </Box>
                            </MenuItem>
                        ))}
                    </Select>
                </FormControl>
            )}

            {/* Only for a block whose infinite timer gets the infinite slot,
                to set it to slot 3 (BEE2 4.46.1 stops compiling on it) */}
            {timer === "match" && block.infinite === INFINITE && (
                <FormControl fullWidth size="small">
                    <InputLabel>An Infinite Timer Gets</InputLabel>
                    <Select
                        value={block.infinite === INFINITE ? INFINITE : "3"}
                        label="An Infinite Timer Gets"
                        renderValue={slotOption}
                        onChange={(e) =>
                            onUpdateProperty("infinite", e.target.value)
                        }>
                        <MenuItem value={INFINITE}>
                            {slotOption(INFINITE)}
                        </MenuItem>
                        <MenuItem value="3">{slotOption("3")}</MenuItem>
                    </Select>
                </FormControl>
            )}
        </>
    )
}

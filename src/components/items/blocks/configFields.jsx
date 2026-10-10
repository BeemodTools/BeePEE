import { useRef, useState } from "react"
import {
    Box,
    MenuItem,
    Popover,
    Stack,
    TextField,
    Typography,
} from "@mui/material"
import { ExpandLess, ExpandMore, Tune } from "@mui/icons-material"
import {
    INFINITE,
    TIMER_VALUES,
    WIDGET_TYPES,
    minutesSeconds,
} from "../../../utils/configWidgets"
import { rgbToHex } from "../../../utils/bee2Colors"
import { configWidgetOf } from "./validation"
import { FIELD, SelectField, TextInput } from "./fields"
import { DIM, FAINT } from "./look"

/** A widget's value as it looks: a swatch for a color, the value for the rest */
export function ValuePreview({ widget, value: given }) {
    const value = String(given ?? "")
    if (widget.type === "color") {
        return (
            <Box
                sx={{
                    width: 16,
                    height: 16,
                    flexShrink: 0,
                    borderRadius: "4px",
                    bgcolor: rgbToHex(value),
                    border: "1px solid rgba(255, 255, 255, 0.2)",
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
            component="span"
            noWrap
            sx={{ fontSize: 12, color: FAINT, maxWidth: 120 }}>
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

    // Another package's group (BEE2's own, ...) is typed
    const external =
        Array.isArray(formData?.configGroups) && Boolean(block.group) && !group
    const widgetOptions = [
        ...(group?.widgets ?? [])
            .filter((w) => w.type)
            .map((w) => ({
                id: w.id,
                label: w.label || w.id,
                type: WIDGET_TYPES[w.type],
            })),
        ...(block.widget && !widget
            ? [
                  {
                      id: block.widget,
                      label: block.widget,
                      type: "Not in the group",
                  },
              ]
            : []),
    ]
    // The match fixup, by its name in the Variables tab
    const matchName =
        fixups.find((v) => v.fixupName === block.matchVariable)?.displayName ||
        block.matchVariable ||
        "a fixup"
    const slotName = (slot) =>
        slot === ""
            ? "One value, no slots"
            : slot === "match"
              ? block.matchVariable === "$timer_delay"
                  ? "The timer's slot"
                  : `The slot ${matchName} picks`
              : slot === INFINITE
                ? "The infinite timer's slot"
                : `Slot ${slot}`
    const slotOption = (slot) => (
        <Box
            sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                width: "100%",
                minWidth: 0,
            }}>
            <Box component="span" sx={{ flex: 1 }}>
                {slotName(slot)}
            </Box>
            {slot !== "match" && widget?.timer && (
                <ValuePreview widget={widget} value={widget.defaults?.[slot]} />
            )}
        </Box>
    )
    const timers =
        timer &&
        timer !== "match" &&
        timer !== INFINITE &&
        !TIMER_VALUES.includes(timer)
            ? [timer, ...TIMER_VALUES]
            : TIMER_VALUES

    // What the block reads, in short: "Bomb Options: Speed", and its slot
    const named = Boolean(widget || (block.group && block.widget))
    const name = widget
        ? `${group.name || group.id}: ${widget.label || widget.id}`
        : named
          ? `${block.group}: ${block.widget}`
          : ""
    const slot = !timer
        ? ""
        : timer === "match"
          ? block.matchVariable === "$timer_delay"
              ? "Timer's slot"
              : `${matchName}'s slot`
          : timer === INFINITE
            ? "Infinite timer's slot"
            : `Slot ${timer}`

    return {
        group,
        widget,
        timer,
        fixups,
        groups,
        pickWidget,
        external,
        widgetOptions,
        slotOption,
        timers,
        matchName,
        name,
        slot,
    }
}

/** A config block's group and widget (see configPicker) */
export function ConfigWidgetFields({ block, picker, onUpdateProperty }) {
    const { group, groups, external, widgetOptions, pickWidget } = picker
    // Another package's group: its ID and its widget's are typed
    const [other, setOther] = useState(external)
    const typed = other || external
    return (
        <>
            <SelectField
                label="Group"
                value={typed ? "__other" : group ? group.id : ""}
                placeholder="Pick a group"
                options={[
                    ...groups.map((g) => [g.id, g.name || g.id]),
                    ["__other", "Another package's group"],
                ]}
                onChange={(picked) => {
                    if (picked === "__other") {
                        setOther(true)
                        if (group) pickWidget("", "")
                        return
                    }
                    setOther(false)
                    pickWidget(picked, "")
                }}
                width="100%"
            />
            {groups.length === 0 && !typed && (
                <Typography sx={{ fontSize: 12, color: FAINT, mt: -1 }}>
                    This package has no config groups: add one in Edit &gt;
                    Package Config
                </Typography>
            )}
            {typed ? (
                <>
                    <TextInput
                        label="Group ID"
                        placeholder="Like BEE2's own, VALVE_TEST_ELEM"
                        value={block.group}
                        onChange={(value) => onUpdateProperty("group", value)}
                        width="100%"
                    />
                    <TextInput
                        label="Widget ID"
                        placeholder="Its ID in the group"
                        value={block.widget}
                        onChange={(value) => onUpdateProperty("widget", value)}
                        width="100%"
                    />
                </>
            ) : (
                <TextField
                    select
                    size="small"
                    label="Widget"
                    value={block.widget || ""}
                    disabled={!block.group}
                    onChange={(e) => pickWidget(block.group, e.target.value)}
                    slotProps={{
                        inputLabel: { shrink: true },
                        select: {
                            displayEmpty: true,
                            renderValue: (picked) => {
                                const option = widgetOptions.find(
                                    (each) => each.id === picked,
                                )
                                if (!picked) {
                                    return (
                                        <Box
                                            component="span"
                                            sx={{ color: FAINT }}>
                                            Pick a widget
                                        </Box>
                                    )
                                }
                                return option ? (
                                    <>
                                        {option.label}
                                        <Box
                                            component="span"
                                            sx={{ color: FAINT }}>
                                            {` · ${option.type}`}
                                        </Box>
                                    </>
                                ) : (
                                    picked
                                )
                            },
                        },
                    }}
                    sx={{ ...FIELD, width: "100%" }}>
                    {widgetOptions.length === 0 && (
                        <MenuItem disabled value="__none">
                            The group has no widgets
                        </MenuItem>
                    )}
                    {widgetOptions.map((option) => (
                        <MenuItem key={option.id} value={option.id}>
                            {option.label}
                            <Box component="span" sx={{ color: FAINT, ml: 1 }}>
                                {option.type}
                            </Box>
                        </MenuItem>
                    ))}
                </TextField>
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
                <TextField
                    select
                    size="small"
                    label="Slot"
                    value={timer}
                    onChange={(e) => onUpdateProperty("timer", e.target.value)}
                    slotProps={{
                        inputLabel: { shrink: true },
                        select: { displayEmpty: true, renderValue: slotOption },
                    }}
                    sx={{ ...FIELD, width: "100%" }}>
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
                </TextField>
            )}

            {timer === "match" && (
                <SelectField
                    label="Picked by"
                    value={block.matchVariable || ""}
                    options={
                        fixups.length
                            ? fixups.map((v) => [v.fixupName, v.displayName])
                            : []
                    }
                    placeholder={
                        fixups.length
                            ? "Pick a fixup"
                            : "Add a variable in the Variables tab first"
                    }
                    onChange={(value) =>
                        onUpdateProperty("matchVariable", value)
                    }
                    width="100%"
                />
            )}

            {/* Only for a block whose infinite timer gets the infinite slot,
                to set it to slot 3 (BEE2 4.46.1 stops compiling on it) */}
            {timer === "match" && block.infinite === INFINITE && (
                <TextField
                    select
                    size="small"
                    label="An Infinite Timer Gets"
                    value={INFINITE}
                    onChange={(e) =>
                        onUpdateProperty("infinite", e.target.value)
                    }
                    slotProps={{ select: { renderValue: slotOption } }}
                    sx={{ ...FIELD, width: "100%" }}>
                    <MenuItem value={INFINITE}>{slotOption(INFINITE)}</MenuItem>
                    <MenuItem value="3">{slotOption("3")}</MenuItem>
                </TextField>
            )}
        </>
    )
}

/**
 * Which config value a block reads (a widget of a config group, and its
 * slot), as a field: it opens a popover with the group, widget and slot.
 * caption: what's under them there.
 */
export function ConfigValueField({
    label = "Config value",
    block,
    picker,
    onUpdateProperty,
    width = 216,
    error = false,
    caption,
}) {
    const [open, setOpen] = useState(false)
    const fieldRef = useRef(null)
    const { name, slot } = picker
    return (
        <>
            <TextField
                ref={fieldRef}
                select
                size="small"
                label={label}
                value="picked"
                error={error}
                focused={open || undefined}
                slotProps={{
                    inputLabel: { shrink: true },
                    select: {
                        open: false,
                        onOpen: () => setOpen(true),
                        IconComponent: open ? ExpandLess : ExpandMore,
                        renderValue: () => (
                            <Box
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 1,
                                    minWidth: 0,
                                }}>
                                <Tune sx={{ fontSize: 18, color: DIM }} />
                                <Box
                                    component="span"
                                    sx={{
                                        minWidth: 0,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                    }}>
                                    {name || (
                                        <Box
                                            component="span"
                                            sx={{ color: FAINT }}>
                                            Pick a config value
                                        </Box>
                                    )}
                                    {slot && (
                                        <Box
                                            component="span"
                                            sx={{ color: FAINT }}>
                                            {` · ${slot}`}
                                        </Box>
                                    )}
                                </Box>
                            </Box>
                        ),
                    },
                }}
                sx={{
                    ...FIELD,
                    width,
                    "&& .MuiSelect-select.MuiInputBase-input": {
                        pl: 1,
                        pr: "28px",
                    },
                    "& .MuiSelect-icon": { color: DIM, fontSize: 20, right: 4 },
                }}>
                <MenuItem value="picked" sx={{ display: "none" }} />
            </TextField>
            <Popover
                open={open}
                anchorEl={fieldRef.current}
                onClose={() => setOpen(false)}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                slotProps={{
                    paper: {
                        sx: {
                            mt: 0.5,
                            borderRadius: "8px",
                            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.55)",
                        },
                    },
                }}>
                <Stack spacing={2} sx={{ p: 2, width: 320 }}>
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
                    {caption && (
                        <Typography sx={{ fontSize: 12, color: DIM }}>
                            {caption}
                        </Typography>
                    )}
                </Stack>
            </Popover>
        </>
    )
}

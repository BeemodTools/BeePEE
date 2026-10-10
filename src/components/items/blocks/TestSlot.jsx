import { Fragment, useState } from "react"
import {
    Autocomplete,
    Box,
    Button,
    ButtonBase,
    IconButton,
    InputAdornment,
    ListItemText,
    Menu,
    MenuItem,
    Popover,
    Stack,
    TextField,
    Tooltip,
    Typography,
} from "@mui/material"
import { Add, Close } from "@mui/icons-material"
import ConfigValueField from "../../ConfigValueField"
import { INFINITE, bee2Value, defaultOf } from "../../../utils/configWidgets"
import {
    ConfigSlotFields,
    ConfigWidgetFields,
    configPicker,
} from "./configFields"
import { SPACE_TYPES, TEST_TYPES, newTest } from "./tests"

/** BeePEE's: its cards' color and border, and logic blocks' orange */
const CARD = "#2a2d30"
const BORDER = "#555"
const LOGIC = "#FF9800"

/** One test: a card, its type's name first */
const card = {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 1,
    px: 1.5,
    py: 1,
    border: "1px solid",
    borderColor: BORDER,
    borderRadius: 1.5,
    bgcolor: CARD,
}

/** And, Or and Not: the tests in them, with logic's orange bar */
const group = {
    display: "flex",
    flexDirection: "column",
    gap: 1,
    p: 1.25,
    pl: 1.5,
    border: "1px solid",
    borderColor: "rgba(255, 152, 0, 0.3)",
    borderLeft: `3px solid ${LOGIC}`,
    borderRadius: 1.5,
    bgcolor: "rgba(255, 152, 0, 0.04)",
}

/** A test's type, at the start of its card */
const LABEL = {
    minWidth: 92,
    fontSize: "0.7rem",
    fontWeight: 700,
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: "text.secondary",
}

/** And, Or and Not, in logic's orange */
const LOGIC_WORD = {
    fontSize: "0.75rem",
    fontWeight: 700,
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: LOGIC,
}

/** The names of tests' types, on their cards */
const CARD_NAMES = {
    fixup: "Fixup",
    config: "Config",
    mode: "Game Mode",
    item: "Item in Map",
    random: "Random",
    space: "Surroundings",
}

/** A small select, for a test's fields: options as [value, name] */
function FieldSelect({ label, value, options, onChange, width = 120 }) {
    return (
        <TextField
            select
            size="small"
            label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            sx={{ width }}>
            {options.map(([option, name]) => (
                <MenuItem key={option} value={option}>
                    {name}
                </MenuItem>
            ))}
        </TextField>
    )
}

/** A small text or number field, for a test's fields */
function SmallField({
    label,
    value,
    onChange,
    type = "text",
    width = 110,
    end,
    inputProps,
}) {
    return (
        <TextField
            size="small"
            type={type}
            label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            InputProps={
                end
                    ? {
                          endAdornment: (
                              <InputAdornment position="end">
                                  {end}
                              </InputAdornment>
                          ),
                      }
                    : undefined
            }
            inputProps={inputProps}
            sx={{ width }}
        />
    )
}

/** The button removing a test (or an And's or Or's slot) */
function RemoveButton({ title = "Remove this test", onClick }) {
    return (
        <Tooltip title={title}>
            <IconButton size="small" onClick={onClick}>
                <Close fontSize="small" />
            </IconButton>
        </Tooltip>
    )
}

/** A test of a fixup's value: the fixup, how it compares, and to what */
function FixupFields({ test, onChange, ctx }) {
    const variables = ctx.availableVariables ?? []
    const data = variables.find((v) => v.fixupName === test.variable)
    const set = (key, value) => onChange({ ...test, [key]: value })
    const options = variables.map((v) => [
        v.fixupName,
        v.displayName || v.fixupName,
    ])
    // One the item doesn't have anymore stays shown (and is an error)
    if (test.variable && !data) options.push([test.variable, test.variable])
    const operators =
        data?.type === "number"
            ? [
                  ["==", "="],
                  ["!=", "!="],
                  [">", ">"],
                  ["<", "<"],
                  [">=", ">="],
                  ["<=", "<="],
              ]
            : [
                  ["==", "="],
                  ["!=", "!="],
              ]

    // A fixup picked: its first value, and = unless it's a number
    const pick = (variable) => {
        const picked = variables.find((v) => v.fixupName === variable)
        onChange({
            ...test,
            variable,
            operator:
                picked?.type === "number" || test.operator === "!="
                    ? test.operator || "=="
                    : "==",
            value:
                picked?.type === "boolean"
                    ? "1"
                    : picked?.type === "enum"
                      ? (Object.keys(picked.enumValues ?? {})[0] ?? "")
                      : "",
        })
    }

    let field
    if (data?.type === "boolean") {
        field = (
            <FieldSelect
                label="Value"
                value={test.value === "0" ? "0" : "1"}
                options={[
                    ["1", "True"],
                    ["0", "False"],
                ]}
                onChange={(value) => set("value", value)}
                width={110}
            />
        )
    } else if (data?.type === "enum" && data.enumValues) {
        field = (
            <FieldSelect
                label="Value"
                value={test.value ?? ""}
                options={Object.entries(data.enumValues)}
                onChange={(value) => set("value", value)}
                width={160}
            />
        )
    } else {
        field = (
            <SmallField
                label="Value"
                type={data?.type === "number" ? "number" : "text"}
                value={test.value ?? ""}
                onChange={(value) => set("value", value)}
            />
        )
    }
    return (
        <>
            <FieldSelect
                label="Fixup"
                value={test.variable ?? ""}
                options={options}
                onChange={pick}
                width={170}
            />
            <FieldSelect
                label="Is"
                value={test.operator || "=="}
                options={operators}
                onChange={(value) => set("operator", value)}
                width={80}
            />
            {field}
        </>
    )
}

/**
 * A test of a config value: which one (a button opening its group, widget
 * and slot), and what it's tested to be
 */
function ConfigFields({ test, onChange, ctx }) {
    const [anchor, setAnchor] = useState(null)
    const picker = configPicker({
        block: test,
        onUpdateBlock: onChange,
        availableVariables: ctx.availableVariables,
        formData: ctx.formData,
        // Tested against the widget's default at first
        onPick: (picked) => ({
            value: picked
                ? bee2Value(picked, defaultOf(picked))
                : (test.value ?? ""),
        }),
    })
    const { group, widget, timer, external } = picker
    const set = (key, value) => onChange({ ...test, [key]: value })
    const value = String(test.value ?? "")
    const named = Boolean(widget || (test.group && test.widget))
    const name = widget
        ? `${group.name || group.id}: ${widget.label || widget.id}`
        : named
          ? `${test.group}: ${test.widget}`
          : "Pick a Config Value"
    const slot = !timer
        ? ""
        : timer === "match"
          ? "the timer's slot"
          : timer === INFINITE
            ? "an infinite timer's slot"
            : `slot ${timer}`
    const tested =
        timer === "match"
            ? `Players set each slot in BEE2's ItemVar menu: this tests the one whose number is the fixup's value, like the item's timer. ${
                  test.infinite === INFINITE && (widget?.inf || external)
                      ? "Under 3 or over 30 (an infinite timer) tests the slot for an infinite timer"
                      : "Under 3 (an infinite timer) tests slot 3"
              }.`
            : timer === INFINITE
              ? "Players set each slot in BEE2's ItemVar menu: this tests the one for an infinite timer."
              : timer
                ? `Players set each slot in BEE2's ItemVar menu: this tests slot ${timer}.`
                : "Tests the value players set in BEE2's ItemVar menu."

    return (
        <>
            <Button
                size="small"
                variant="outlined"
                color={named ? "inherit" : "primary"}
                onClick={(e) => setAnchor(e.currentTarget)}
                sx={{
                    textTransform: "none",
                    borderColor: named ? BORDER : undefined,
                    height: 40,
                }}>
                {name}
                {slot && (
                    <Typography
                        component="span"
                        variant="caption"
                        color="text.secondary"
                        sx={{ ml: 0.75 }}>
                        {slot}
                    </Typography>
                )}
            </Button>
            <Popover
                open={Boolean(anchor)}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}>
                <Stack spacing={2} sx={{ p: 2, width: 420 }}>
                    <ConfigWidgetFields
                        block={test}
                        picker={picker}
                        onUpdateProperty={set}
                    />
                    <ConfigSlotFields
                        block={test}
                        picker={picker}
                        onUpdateProperty={set}
                    />
                    <Typography variant="caption" color="text.secondary">
                        {tested}
                        {external
                            ? " Players without the package that has the group have no value for it: = is false, != is true."
                            : ""}
                    </Typography>
                </Stack>
            </Popover>
            <FieldSelect
                label="Is"
                value={test.operator === "!=" ? "!=" : "=="}
                options={[
                    ["==", "="],
                    ["!=", "!="],
                ]}
                onChange={(next) => set("operator", next)}
                width={80}
            />
            {(widget?.type ?? "string") === "checkbox" ? (
                <FieldSelect
                    label="Value"
                    value={value === "0" || value === "1" ? value : ""}
                    options={[
                        ["1", "On"],
                        ["0", "Off"],
                    ]}
                    onChange={(next) => set("value", next)}
                    width={100}
                />
            ) : (
                <ConfigValueField
                    widget={widget ?? { type: "string" }}
                    label="Value"
                    value={value}
                    onChange={(next) => set("value", next)}
                    // As BEE2 writes it (it compares the text)
                    onBlur={() => {
                        const written = widget
                            ? bee2Value(widget, value)
                            : value
                        if (written !== value) set("value", written)
                    }}
                />
            )}
        </>
    )
}

/** A test of the map's game mode (BEE2's ifMode) */
function ModeField({ test, onChange }) {
    return (
        <FieldSelect
            label="Game is"
            value={test.mode === "sp" ? "sp" : "coop"}
            options={[
                ["coop", "Co-op"],
                ["sp", "Single player"],
            ]}
            onChange={(mode) => onChange({ ...test, mode })}
            width={150}
        />
    )
}

/** A test of whether the map has another item: the item's ID */
function ItemField({ test, onChange, ctx }) {
    const items = ctx.formData?.packageItems ?? []
    return (
        <Autocomplete
            freeSolo
            openOnFocus
            size="small"
            options={items}
            value={test.item || null}
            inputValue={test.item || ""}
            getOptionLabel={(option) =>
                typeof option === "string" ? option : option.id
            }
            isOptionEqualToValue={(option, picked) =>
                option.id === (typeof picked === "string" ? picked : picked?.id)
            }
            // Typed: another package's (BEE2's own, ...)
            onInputChange={(event, item, reason) => {
                if (reason !== "reset") onChange({ ...test, item })
            }}
            onChange={(event, picked) => {
                if (picked && typeof picked === "object") {
                    onChange({ ...test, item: picked.id })
                }
            }}
            renderOption={({ key, ...props }, option) => (
                <Box component="li" key={key} {...props}>
                    <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap>
                            {option.name}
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
                    label="The map has"
                    placeholder="ITEM_BUTTON_PEDESTAL"
                />
            )}
            sx={{ width: 280 }}
        />
    )
}

/** A test with a chance of being true (BEE2's random) */
function RandomField({ test, onChange }) {
    return (
        <SmallField
            label="Chance"
            type="number"
            value={test.chance ?? ""}
            onChange={(chance) => onChange({ ...test, chance })}
            end="%"
            inputProps={{ min: 0, max: 100 }}
        />
    )
}

/**
 * A test of what's in a voxel near the item (BEE2's BlockType): in voxels,
 * along the item's own axes
 */
function SpaceFields({ test, onChange }) {
    const offset = [0, 1, 2].map((i) =>
        Array.isArray(test.offset)
            ? String(test.offset[i] ?? "0")
            : (String(test.offset ?? "")
                  .trim()
                  .split(/\s+/)[i] ?? "0"),
    )
    return (
        <>
            <FieldSelect
                label="There's"
                value={test.block ?? "GOO"}
                options={SPACE_TYPES}
                onChange={(block) => onChange({ ...test, block })}
                width={160}
            />
            <Tooltip title="In voxels, along the item's own axes (as in its instance in Hammer): 0 0 0 is the voxel it's placed on, 0 0 1 the one it's in">
                <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ cursor: "help", textDecoration: "underline dotted" }}>
                    at
                </Typography>
            </Tooltip>
            {["x", "y", "z"].map((axis, i) => (
                <SmallField
                    key={axis}
                    label={axis}
                    type="number"
                    value={offset[i]}
                    onChange={(next) =>
                        onChange({
                            ...test,
                            offset: offset.map((part, j) =>
                                j === i ? next : part,
                            ),
                        })
                    }
                    width={70}
                    inputProps={{ step: 1 }}
                />
            ))}
        </>
    )
}

/** A test's fields, by its type */
function TestFields({ test, onChange, ctx }) {
    switch (test.type) {
        case "fixup":
            return <FixupFields test={test} onChange={onChange} ctx={ctx} />
        case "config":
            return <ConfigFields test={test} onChange={onChange} ctx={ctx} />
        case "mode":
            return <ModeField test={test} onChange={onChange} />
        case "item":
            return <ItemField test={test} onChange={onChange} ctx={ctx} />
        case "random":
            return <RandomField test={test} onChange={onChange} />
        case "space":
            return <SpaceFields test={test} onChange={onChange} />
        default:
            return (
                <Typography variant="body2" color="text.secondary">
                    A test BeePEE doesn't know ({String(test.type)})
                </Typography>
            )
    }
}

/** And or Or: its tests, one under the other */
function TestGroup({ test, onChange, onRemove, ctx }) {
    const tests = test.tests ?? []
    const other = test.type === "and" ? "or" : "and"
    return (
        <Box sx={group}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Tooltip title={`Switch to ${other}`}>
                    <Button
                        size="small"
                        variant="outlined"
                        onClick={() => onChange({ ...test, type: other })}
                        sx={{
                            ...LOGIC_WORD,
                            minWidth: 0,
                            px: 1,
                            py: 0,
                            borderColor: "rgba(255, 152, 0, 0.5)",
                            "&:hover": {
                                borderColor: LOGIC,
                                bgcolor: "rgba(255, 152, 0, 0.08)",
                            },
                        }}>
                        {test.type}
                    </Button>
                </Tooltip>
                <Typography variant="body2" color="text.secondary">
                    {test.type === "and"
                        ? "All of these are true"
                        : "Any of these is true"}
                </Typography>
                <Box sx={{ flex: 1 }} />
                <RemoveButton onClick={onRemove} />
            </Box>
            {tests.map((inner, i) => (
                <Fragment key={i}>
                    {i > 0 && (
                        <Typography sx={{ ...LOGIC_WORD, pl: 0.5 }}>
                            {test.type}
                        </Typography>
                    )}
                    <TestSlot
                        test={inner}
                        ctx={ctx}
                        onChange={(next) =>
                            onChange({
                                ...test,
                                tests: tests.map((each, j) =>
                                    j === i ? next : each,
                                ),
                            })
                        }
                        // Over two, its slot goes with it
                        onRemove={
                            tests.length > 2
                                ? () =>
                                      onChange({
                                          ...test,
                                          tests: tests.filter(
                                              (each, j) => j !== i,
                                          ),
                                      })
                                : undefined
                        }
                    />
                </Fragment>
            ))}
            <Button
                size="small"
                startIcon={<Add />}
                onClick={() => onChange({ ...test, tests: [...tests, null] })}
                sx={{ alignSelf: "flex-start" }}>
                Add Test
            </Button>
        </Box>
    )
}

/**
 * A slot for a test: its test, or a button picking one. onRemove: what
 * removing it does (empties the slot, unless it's given). ctx:
 * { availableVariables, formData } for the tests' fields.
 */
function TestSlot({ test, onChange, onRemove, ctx }) {
    const [menu, setMenu] = useState(null)
    const remove = onRemove ?? (() => onChange(null))

    if (!test) {
        return (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                <ButtonBase
                    onClick={(e) => setMenu(e.currentTarget)}
                    sx={{
                        flex: 1,
                        justifyContent: "flex-start",
                        gap: 1,
                        px: 1.5,
                        py: 1.25,
                        border: "1px dashed",
                        borderColor: BORDER,
                        borderRadius: 1.5,
                        color: "primary.main",
                        fontSize: "0.875rem",
                        fontWeight: 500,
                        "&:hover": {
                            borderColor: "primary.main",
                            bgcolor: "rgba(210, 176, 25, 0.08)",
                        },
                    }}>
                    <Add fontSize="small" />
                    Add a Test
                </ButtonBase>
                {onRemove && (
                    <RemoveButton title="Remove this slot" onClick={onRemove} />
                )}
                <Menu
                    anchorEl={menu}
                    open={Boolean(menu)}
                    onClose={() => setMenu(null)}>
                    {TEST_TYPES.map(([type, name, what]) => (
                        <MenuItem
                            key={type}
                            onClick={() => {
                                setMenu(null)
                                onChange(newTest(type))
                            }}>
                            <ListItemText primary={name} secondary={what} />
                        </MenuItem>
                    ))}
                </Menu>
            </Box>
        )
    }

    if (test.type === "and" || test.type === "or") {
        return (
            <TestGroup
                test={test}
                onChange={onChange}
                onRemove={remove}
                ctx={ctx}
            />
        )
    }

    if (test.type === "not") {
        return (
            <Box sx={group}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography sx={LOGIC_WORD}>Not</Typography>
                    <Typography variant="body2" color="text.secondary">
                        This isn't true
                    </Typography>
                    <Box sx={{ flex: 1 }} />
                    <RemoveButton onClick={remove} />
                </Box>
                <TestSlot
                    test={test.test ?? null}
                    ctx={ctx}
                    onChange={(next) => onChange({ ...test, test: next })}
                />
            </Box>
        )
    }

    return (
        <Box sx={card}>
            <Typography sx={LABEL}>
                {CARD_NAMES[test.type] ?? test.type}
            </Typography>
            <TestFields test={test} onChange={onChange} ctx={ctx} />
            <Box sx={{ flex: 1 }} />
            <RemoveButton onClick={remove} />
        </Box>
    )
}

export default TestSlot

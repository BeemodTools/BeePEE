import { Fragment, useState } from "react"
import {
    Autocomplete,
    Box,
    Button,
    Divider,
    IconButton,
    ListItemText,
    ListSubheader,
    Menu,
    MenuItem,
    TextField,
    Tooltip,
    Typography,
} from "@mui/material"
import { ArrowDropDown, Close } from "@mui/icons-material"
import { useDraggable, useDroppable } from "@dnd-kit/core"
import { INFINITE, bee2Value, defaultOf } from "../../../utils/configWidgets"
import { AddButton, BlockCard, InsertionLine, TypeTile, wellLook } from "./card"
import { ConfigValueField, configPicker } from "./configFields"
import { testId, testWellId, useDragState } from "./dragging"
import {
    ConfigValueInput,
    FIELD,
    SelectField,
    TextInput,
    VariableValueField,
    Word,
} from "./fields"
import {
    BORDER,
    DIM,
    ERROR,
    FAINT,
    GOLD,
    PAGE,
    SLOT_BORDER,
    SLOT_DASHES,
    TEST_BLUE,
} from "./look"
import {
    SPACE_TYPES,
    TEST_TYPES,
    insertTestAt,
    newTest,
    removeTestAt,
    setTestAt,
    testType,
    withCopyAt,
} from "./tests"
import { ownTestErrors } from "./validation"

/** The comparisons of a fixup's value: [operator, as it shows] */
const EQUALITY = [
    ["==", "="],
    ["!=", "!="],
]
const COMPARISONS = [
    ...EQUALITY,
    [">", ">"],
    ["<", "<"],
    [">=", ">="],
    ["<=", "<="],
]

/**
 * The Add a Test menu: a type's tile, name and what it tests (simple tests,
 * then groups)
 */
function TestMenu({ anchor, onClose, onPick }) {
    const item = (each) => (
        <MenuItem
            key={each.type}
            onClick={() => {
                onClose()
                onPick(each.type)
            }}
            sx={{ gap: 1.5, py: 1, px: 2 }}>
            <TypeTile kind="test" icon={each.icon} />
            <ListItemText
                primary={each.name}
                secondary={each.what}
                sx={{ my: 0 }}
                slotProps={{
                    primary: { fontSize: 14 },
                    secondary: { fontSize: 12, color: DIM },
                }}
            />
        </MenuItem>
    )
    return (
        <Menu
            anchorEl={anchor}
            open={Boolean(anchor)}
            onClose={onClose}
            slotProps={{
                paper: {
                    sx: {
                        width: 336,
                        borderRadius: "8px",
                        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.55)",
                    },
                },
            }}>
            {TEST_TYPES.filter((each) => !each.group).map(item)}
            <Divider sx={{ borderColor: BORDER }} />
            <ListSubheader
                sx={{
                    bgcolor: "transparent",
                    lineHeight: "24px",
                    px: 2,
                    pt: 0.5,
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: "0.5px",
                    textTransform: "uppercase",
                    color: FAINT,
                }}>
                Groups
            </ListSubheader>
            {TEST_TYPES.filter((each) => each.group).map(item)}
        </Menu>
    )
}

/**
 * Where a test goes: an empty slot (blue dashes) with Add a Test, which a
 * dragged test drops in too. problem: why it's red (an If's or Not's that
 * needs a test).
 */
function EmptySlot({ slot, path, problem, hint, onRemove, onPick, group }) {
    const id = testWellId(slot.ifId, path)
    const { target } = useDragState()
    const { setNodeRef } = useDroppable({
        id,
        data: { kind: "tests", ifId: slot.ifId, path, single: !group },
    })
    const over = target?.id === id
    const [menu, setMenu] = useState(null)
    return (
        <Box
            ref={setNodeRef}
            data-well={id}
            // A null in an And's or Or's tests is one of its places
            data-drag-id={onRemove ? `empty:${id}` : undefined}
            sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                p: 0.5,
                bgcolor: over ? "#2a2715" : PAGE,
                border: "1px dashed",
                borderColor: problem ? "rgba(244, 67, 54, 0.7)" : SLOT_DASHES,
                borderRadius: "6px",
                ...(over && { border: `1px solid ${GOLD}` }),
            }}>
            <AddButton
                onClick={(e) => setMenu(e.currentTarget)}
                sx={{ alignSelf: "center" }}>
                Add a Test
            </AddButton>
            <Typography
                sx={{
                    flex: 1,
                    fontSize: 12,
                    color: over ? GOLD : problem ? ERROR.text : FAINT,
                }}>
                {over ? "Drop to put the test here" : (problem ?? hint)}
            </Typography>
            {onRemove && (
                <Tooltip title="Remove this slot">
                    <IconButton
                        size="small"
                        onClick={onRemove}
                        sx={{ color: FAINT, borderRadius: "6px" }}>
                        <Close sx={{ fontSize: 18 }} />
                    </IconButton>
                </Tooltip>
            )}
            <TestMenu
                anchor={menu}
                onClose={() => setMenu(null)}
                onPick={(type) =>
                    onPick
                        ? onPick(newTest(type))
                        : slot.onChange(
                              setTestAt(slot.root, path, newTest(type)),
                          )
                }
            />
        </Box>
    )
}

/** And's and Or's name: switches between All of these and Any of these */
function AllAnyButton({ type, onChange }) {
    const [menu, setMenu] = useState(null)
    const pick = (next) => {
        setMenu(null)
        if (next !== type) onChange(next)
    }
    return (
        <>
            <Button
                onClick={(e) => setMenu(e.currentTarget)}
                endIcon={<ArrowDropDown />}
                sx={{
                    flex: "none",
                    mt: 0.5,
                    height: 32,
                    pl: 1,
                    pr: 0.25,
                    minWidth: 0,
                    borderRadius: "6px",
                    color: "text.primary",
                    fontSize: 14,
                    fontWeight: 600,
                    "& .MuiButton-endIcon": { ml: 0, color: DIM },
                    "&:hover": { bgcolor: "rgba(255, 255, 255, 0.06)" },
                }}>
                {type === "and" ? "All of these" : "Any of these"}
            </Button>
            <Menu
                anchorEl={menu}
                open={Boolean(menu)}
                onClose={() => setMenu(null)}>
                <MenuItem selected={type === "and"} onClick={() => pick("and")}>
                    <ListItemText
                        primary="All of these"
                        secondary="And: true when all of its tests are"
                    />
                </MenuItem>
                <MenuItem selected={type === "or"} onClick={() => pick("or")}>
                    <ListItemText
                        primary="Any of these"
                        secondary="Or: true when any of its tests is"
                    />
                </MenuItem>
            </Menu>
        </>
    )
}

/**
 * An And's or Or's tests, with the word between them saying how they join,
 * and Add Test: a well tests are dropped in. Empty, it's an empty slot.
 */
function GroupWell({ slot, path, test, problem }) {
    if ((test.tests ?? []).length > 0) {
        return <TestList slot={slot} path={path} test={test} />
    }
    return (
        <EmptySlot
            slot={slot}
            path={path}
            group
            problem={problem}
            hint="or drop a test here"
            onPick={(next) =>
                slot.onChange(insertTestAt(slot.root, path, 0, next))
            }
        />
    )
}

/** An And's or Or's tests (see GroupWell) */
function TestList({ slot, path, test }) {
    const id = testWellId(slot.ifId, path)
    const { target } = useDragState()
    const tests = test.tests ?? []
    const [menu, setMenu] = useState(null)
    const add = (next) =>
        slot.onChange(insertTestAt(slot.root, path, tests.length, next))
    const { setNodeRef } = useDroppable({
        id,
        data: { kind: "tests", ifId: slot.ifId, path, single: false },
    })
    const here = target?.id === id
    return (
        <Box
            ref={setNodeRef}
            data-well={id}
            sx={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                gap: 0.5,
                p: 1,
                bgcolor: PAGE,
                borderRadius: "6px",
                ...wellLook({ over: here }),
            }}>
            {tests.map((inner, i) => (
                <Fragment key={i}>
                    {i > 0 && (
                        <Box
                            sx={{
                                pl: 1.5,
                                fontSize: 12,
                                fontWeight: 700,
                                letterSpacing: "0.5px",
                                textTransform: "uppercase",
                                lineHeight: "20px",
                                color: TEST_BLUE,
                            }}>
                            {test.type}
                        </Box>
                    )}
                    {inner ? (
                        <TestCard
                            slot={slot}
                            path={[...path, i]}
                            test={inner}
                        />
                    ) : (
                        <EmptySlot
                            slot={slot}
                            path={[...path, i]}
                            problem="Pick a test for this slot, or remove it"
                            onRemove={() =>
                                slot.onChange(
                                    removeTestAt(slot.root, [...path, i]),
                                )
                            }
                        />
                    )}
                </Fragment>
            ))}
            <AddButton
                onClick={(e) => setMenu(e.currentTarget)}
                sx={{ mt: 0.5 }}>
                Add Test
            </AddButton>
            <TestMenu
                anchor={menu}
                onClose={() => setMenu(null)}
                onPick={(type) => add(newTest(type))}
            />
            {here && target.line !== null && (
                <InsertionLine top={target.line} />
            )}
        </Box>
    )
}

/** A test of a fixup's value: the fixup, how it compares, and to what */
function FixupFields({ test, onChange, ctx, errors }) {
    const variables = ctx.availableVariables ?? []
    const data = variables.find((v) => v.fixupName === test.variable)
    const set = (key, value) => onChange({ ...test, [key]: value })
    const options = variables.map((v) => [
        v.fixupName,
        v.displayName || v.fixupName,
    ])
    // One the item doesn't have anymore stays shown (and is an error)
    if (test.variable && !data) options.push([test.variable, test.variable])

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

    return (
        <>
            <SelectField
                label="Fixup"
                value={test.variable ?? ""}
                options={options}
                onChange={pick}
                placeholder="Pick a fixup"
                error={errors.has("variable")}
            />
            <SelectField
                label="Is"
                value={test.operator || "=="}
                options={data?.type === "number" ? COMPARISONS : EQUALITY}
                onChange={(value) => set("operator", value)}
                width={72}
                error={errors.has("operator")}
            />
            <VariableValueField
                variable={data}
                value={test.value}
                onChange={(value) => set("value", value)}
                error={errors.has("value")}
            />
        </>
    )
}

/**
 * A test of a config value: which one (a field opening its group, widget
 * and slot), and what it's tested to be
 */
function ConfigFields({ test, onChange, ctx, errors }) {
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
    const { widget, timer, external, matchName } = picker
    const set = (key, value) => onChange({ ...test, [key]: value })
    const value = String(test.value ?? "")
    const caption = [
        timer === "match"
            ? `Matches ${matchName}. ${
                  test.infinite === INFINITE && (widget?.inf || external)
                      ? "Under 3 or over 30 (an infinite timer) uses the infinite timer's slot."
                      : "Under 3 uses slot 3."
              }`
            : timer === INFINITE
              ? "The slot for an infinite timer."
              : "",
        external
            ? "Players without the package that has the group have no value for it: = is false, != is true."
            : "",
    ]
        .filter(Boolean)
        .join(" ")

    return (
        <>
            <ConfigValueField
                block={test}
                picker={picker}
                onUpdateProperty={set}
                error={["group", "widget", "timer", "matchVariable"].some(
                    (field) => errors.has(field),
                )}
                caption={caption}
            />
            <SelectField
                label="Is"
                value={test.operator === "!=" ? "!=" : "=="}
                options={EQUALITY}
                onChange={(next) => set("operator", next)}
                width={72}
            />
            <ConfigValueInput
                widget={widget ?? { type: "string" }}
                value={value}
                onChange={(next) => set("value", next)}
                error={errors.has("value")}
                // As BEE2 writes it (it compares the text)
                onBlur={() => {
                    const written = widget ? bee2Value(widget, value) : value
                    if (written !== value) set("value", written)
                }}
            />
        </>
    )
}

/** A test of whether the map has another item: the item's ID */
function ItemField({ test, onChange, ctx, errors }) {
    const items = ctx.formData?.packageItems ?? []
    return (
        <Autocomplete
            freeSolo
            openOnFocus
            disableClearable
            options={items}
            value={test.item || ""}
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
            slotProps={{
                popper: { placement: "bottom-start", sx: { minWidth: 280 } },
            }}
            sx={{ flex: "none", width: 200, maxWidth: "100%" }}
            renderInput={(params) => (
                <TextField
                    {...params}
                    size="small"
                    label="The map has"
                    placeholder="ITEM_BUTTON_PEDESTAL"
                    error={errors.has("item")}
                    InputLabelProps={{
                        ...params.InputLabelProps,
                        shrink: true,
                    }}
                    sx={FIELD}
                />
            )}
        />
    )
}

/**
 * A test of what's in a voxel near the item (BEE2's BlockType): in voxels,
 * along the item's own axes
 */
function SpaceFields({ test, onChange, errors }) {
    const offset = [0, 1, 2].map((i) =>
        Array.isArray(test.offset)
            ? String(test.offset[i] ?? "0")
            : (String(test.offset ?? "")
                  .trim()
                  .split(/\s+/)[i] ?? "0"),
    )
    return (
        <>
            <SelectField
                label="There's"
                value={test.block ?? "GOO"}
                options={SPACE_TYPES}
                onChange={(block) => onChange({ ...test, block })}
            />
            <Word>at</Word>
            {["x", "y", "z"].map((axis, i) => (
                <TextInput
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
                    width={56}
                    error={errors.has("offset")}
                    inputProps={{ step: 1 }}
                />
            ))}
            <Word small>voxels from the item</Word>
        </>
    )
}

/** A test's fields, by its type */
function TestFields({ test, onChange, ctx, errors }) {
    switch (test.type) {
        case "fixup":
            return (
                <FixupFields
                    test={test}
                    onChange={onChange}
                    ctx={ctx}
                    errors={errors}
                />
            )
        case "config":
            return (
                <ConfigFields
                    test={test}
                    onChange={onChange}
                    ctx={ctx}
                    errors={errors}
                />
            )
        case "mode":
            return (
                <SelectField
                    label="The game is"
                    value={test.mode === "sp" ? "sp" : "coop"}
                    options={[
                        ["coop", "Co-op"],
                        ["sp", "Single player"],
                    ]}
                    onChange={(mode) => onChange({ ...test, mode })}
                />
            )
        case "item":
            return (
                <ItemField
                    test={test}
                    onChange={onChange}
                    ctx={ctx}
                    errors={errors}
                />
            )
        case "random":
            return (
                <TextInput
                    label="Chance"
                    type="number"
                    value={test.chance}
                    onChange={(chance) => onChange({ ...test, chance })}
                    end="%"
                    error={errors.has("chance")}
                    inputProps={{ min: 0, max: 100 }}
                />
            )
        case "space":
            return (
                <SpaceFields test={test} onChange={onChange} errors={errors} />
            )
        default:
            return <Word>A test BeePEE doesn't know ({String(test.type)})</Word>
    }
}

/**
 * A test's card, by its type: And and Or have their tests in a well, Not its
 * one, and the rest their fields beside their name. slot: the If's slot
 * ({ ifId, root, onChange, ctx }), path: where the test is in it.
 */
export function TestCardView({
    slot,
    path,
    test,
    cardRef,
    handle,
    placeholder,
    lifted,
    cardProps,
}) {
    const { ctx } = slot
    const type = testType(test.type)
    const issues = ownTestErrors(test, ctx.availableVariables, ctx.formData)
    const errors = new Set(
        issues.filter((issue) => issue.type === "error").map((i) => i.field),
    )
    const change = (next) => slot.onChange(setTestAt(slot.root, path, next))
    const card = {
        kind: "test",
        icon: type?.icon,
        issues,
        help: type?.help ?? `A test BeePEE doesn't know (${test.type})`,
        nameWidth: 112,
        onDuplicate: () => slot.onChange(withCopyAt(slot.root, path)),
        onDelete: () => slot.onChange(removeTestAt(slot.root, path)),
        cardRef,
        handle,
        placeholder,
        lifted,
        cardProps,
    }

    if (test.type === "and" || test.type === "or") {
        return (
            <BlockCard
                {...card}
                name={
                    <AllAnyButton
                        type={test.type}
                        onChange={(next) => change({ ...test, type: next })}
                    />
                }
                words={test.type === "and" ? "are true" : "is true"}>
                <GroupWell
                    slot={slot}
                    path={path}
                    test={test}
                    problem={issues[0]?.message}
                />
            </BlockCard>
        )
    }
    if (test.type === "not") {
        const inner = [...path, "test"]
        return (
            <BlockCard {...card} name="Not" words="this is true">
                {test.test ? (
                    <Box
                        sx={{
                            display: "flex",
                            flexDirection: "column",
                            p: 1,
                            bgcolor: PAGE,
                            borderRadius: "6px",
                        }}>
                        <TestCard slot={slot} path={inner} test={test.test} />
                    </Box>
                ) : (
                    <EmptySlot
                        slot={slot}
                        path={inner}
                        problem={issues[0]?.message}
                        hint="or drop a test here"
                    />
                )}
            </BlockCard>
        )
    }
    return (
        <BlockCard
            {...card}
            name={type?.name ?? String(test.type)}
            fields={
                <TestFields
                    test={test}
                    onChange={change}
                    ctx={ctx}
                    errors={errors}
                />
            }
        />
    )
}

/** A test's card, dragged by its handle (to another place in an If's slot) */
function TestCard({ slot, path, test }) {
    const id = testId(slot.ifId, path)
    const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
        id,
        data: { kind: "test", ifId: slot.ifId, path, test },
    })
    return (
        <TestCardView
            slot={slot}
            path={path}
            test={test}
            cardRef={setNodeRef}
            handle={{ ...attributes, ...listeners }}
            placeholder={isDragging}
            cardProps={{ "data-drag-id": id }}
        />
    )
}

/**
 * An If block's test slot: its test (And, Or and Not have tests in them),
 * or Add a Test. ifId: the If's id; ctx: { availableVariables, formData }
 * for the tests' fields; problem: why the slot's red (it's empty).
 */
function TestSlot({ ifId, condition, onChange, ctx, problem }) {
    const slot = { ifId, root: condition, onChange, ctx }
    if (!condition) {
        return (
            <EmptySlot
                slot={slot}
                path={[]}
                problem={problem}
                hint="or drop a test here"
            />
        )
    }
    return (
        <Box
            sx={{
                display: "flex",
                flexDirection: "column",
                p: 1,
                bgcolor: PAGE,
                border: `1px solid ${SLOT_BORDER}`,
                borderRadius: "6px",
            }}>
            <TestCard slot={slot} path={[]} test={condition} />
        </Box>
    )
}

export default TestSlot

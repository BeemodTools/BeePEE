import { useRef, useState } from "react"
import {
    Autocomplete,
    Box,
    InputAdornment,
    ListItemText,
    MenuItem,
    MenuList,
    Paper,
    Popper,
    Switch,
    TextField,
    Tooltip,
    Typography,
} from "@mui/material"
import { ColorPickerButton } from "../../ColorPicker"
import { PRESET_COLORS, hexToRgb, rgbToHex } from "../../../utils/bee2Colors"
import { DIM, ERROR, FAINT, MONO } from "./look"
import { sameInstance } from "./validation"

/**
 * A field in a card's header: 40px tall like the header's row, a fixed width
 * (the design's: 56 coordinates, 72 operators, 80 to 104 numbers, 160
 * fixups, 280 instances, the rest of the row for messages)
 */
export const FIELD = {
    flex: "none",
    // Narrower than its row, it shrinks to fit (the row wraps first)
    maxWidth: "100%",
    "& .MuiInputBase-root": { height: 40, fontSize: 14, borderRadius: "6px" },
    "& .MuiInputLabel-root.Mui-error": { color: ERROR.text },
    // Numbers without the spinner, which the narrow ones have no room for
    "& input[type=number]": { MozAppearance: "textfield" },
    "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button":
        { WebkitAppearance: "none", m: 0 },
}

/** A message's room: the rest of the row, at least 280 */
export const WIDE = { flex: 1, minWidth: "min(280px, 100%)", width: "auto" }

/** A word between fields, as the block reads: "at", "into", "=" */
export function Word({ children, small = false }) {
    return (
        <Typography
            component="span"
            sx={{ fontSize: small ? 12 : 14, color: DIM, flex: "none" }}>
            {children}
        </Typography>
    )
}

/**
 * Text on one line, cut off with "..." when it's too long (a list's file
 * names): hovered then, all of it shows. Typography's props otherwise.
 */
export function ClippedText({ children, ...props }) {
    const [clipped, setClipped] = useState(false)
    return (
        <Tooltip
            title={clipped ? children : ""}
            placement="right"
            disableInteractive>
            <Typography
                noWrap
                {...props}
                onMouseEnter={(e) =>
                    setClipped(
                        e.currentTarget.scrollWidth >
                            e.currentTarget.clientWidth,
                    )
                }>
                {children}
            </Typography>
        </Tooltip>
    )
}

/**
 * A dropdown: options as [value, name], or [value, name, before] for one
 * with something dim before its name (an enum's value). A value that isn't
 * one of them (a package's condition's) is one too, as it is.
 */
export function SelectField({
    label,
    value,
    options: given,
    onChange,
    width = 160,
    error = false,
    disabled = false,
    placeholder,
    sx,
}) {
    const options =
        value && !given.some(([option]) => option === value)
            ? [...given, [value, value]]
            : given
    const shown = (option) => {
        const [, name, before] = options.find(([each]) => each === option) ?? [
            option,
            option,
        ]
        return before !== undefined ? (
            <>
                <Box component="span" sx={{ color: FAINT, mr: 1 }}>
                    {before}
                </Box>
                {name}
            </>
        ) : (
            name
        )
    }
    return (
        <TextField
            select
            size="small"
            label={label}
            value={value ?? ""}
            error={error}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            slotProps={{
                inputLabel: { shrink: true },
                select: {
                    displayEmpty: true,
                    renderValue: (option) =>
                        option === "" && placeholder ? (
                            <Box component="span" sx={{ color: FAINT }}>
                                {placeholder}
                            </Box>
                        ) : (
                            shown(option)
                        ),
                },
            }}
            sx={{ ...FIELD, width, ...sx }}>
            {options.map(([option, name, before]) => (
                <MenuItem key={option} value={option}>
                    {before !== undefined && (
                        <Box component="span" sx={{ color: FAINT, mr: 1 }}>
                            {before}
                        </Box>
                    )}
                    {name}
                </MenuItem>
            ))}
        </TextField>
    )
}

/** A text or number field; end: what's after its value (%, units, sec) */
export function TextInput({
    label,
    value,
    onChange,
    width = 104,
    type = "text",
    end,
    error = false,
    mono = false,
    placeholder,
    onBlur,
    readOnly = false,
    inputProps,
    sx,
}) {
    return (
        <TextField
            size="small"
            type={type}
            label={label}
            value={value ?? ""}
            error={error}
            placeholder={placeholder}
            onChange={(e) => onChange?.(e.target.value)}
            onBlur={onBlur}
            slotProps={{
                inputLabel: { shrink: true },
                input: {
                    readOnly,
                    endAdornment:
                        end !== undefined ? (
                            <InputAdornment
                                position="end"
                                sx={{ "& p": { fontSize: 14, color: DIM } }}>
                                {end}
                            </InputAdornment>
                        ) : undefined,
                    sx: mono ? { fontFamily: MONO } : undefined,
                },
                htmlInput: inputProps,
            }}
            sx={{ ...FIELD, width, ...sx }}
        />
    )
}

/** A switch, in gold, with what it's for after it */
export function SwitchField({ label, checked, onChange }) {
    return (
        <Box
            component="label"
            sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                cursor: "pointer",
                flex: "none",
            }}>
            <Switch
                size="small"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
            />
            <Typography component="span" sx={{ fontSize: 14 }}>
                {label}
            </Typography>
        </Box>
    )
}

/**
 * A fixup's name: typed, or picked from the ones the item's instances use
 * (the $names in their VMFs, formData.instanceFixups)
 */
export function FixupField({
    label = "Fixup to set",
    placeholder = "$name",
    value,
    onChange,
    fixups = [],
    width = 128,
    error = false,
}) {
    return (
        <Autocomplete
            freeSolo
            openOnFocus
            disableClearable
            options={fixups}
            value={value || ""}
            inputValue={value || ""}
            onInputChange={(event, next) => onChange(next)}
            onChange={(event, picked) =>
                onChange(
                    typeof picked === "string" ? picked : (picked?.name ?? ""),
                )
            }
            getOptionLabel={(option) =>
                typeof option === "string" ? option : option.name
            }
            isOptionEqualToValue={(option, picked) =>
                option.name ===
                (typeof picked === "string" ? picked : picked?.name)
            }
            // "speed" finds $item_speed
            filterOptions={(options, { inputValue }) => {
                const typed = inputValue.replace(/^\$/, "").toLowerCase()
                return options.filter((option) =>
                    option.name.slice(1).toLowerCase().includes(typed),
                )
            }}
            noOptionsText="The item's instances use no fixups like that"
            renderOption={({ key, ...props }, option) => (
                <Box component="li" key={key} {...props}>
                    <Box sx={{ minWidth: 0 }}>
                        <ClippedText variant="body2">{option.name}</ClippedText>
                        <ClippedText
                            variant="caption"
                            color="text.secondary"
                            component="div">
                            In {option.files.join(", ")}
                        </ClippedText>
                    </Box>
                </Box>
            )}
            slotProps={{
                popper: { placement: "bottom-start", sx: { minWidth: 260 } },
            }}
            sx={{ flex: "none", width, maxWidth: "100%" }}
            renderInput={(params) => (
                <TextField
                    {...params}
                    size="small"
                    label={label}
                    placeholder={placeholder}
                    error={error}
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

/** An instance of the item's: by the name it has in the Instances tab */
export function InstanceField({
    label = "Instance",
    value,
    onChange,
    instances = [],
    editingNames = {},
    error = false,
}) {
    const nameOf = (instance, i) =>
        editingNames[instance.index] !== undefined
            ? editingNames[instance.index]
            : instance.displayName || `Instance ${i}`
    // The item's instance it names, in any case ("bee2" is "BEE2"): picked
    // as the item has it, so the list has it
    const known = instances.find((instance) =>
        sameInstance(instance.Name, value),
    )
    return (
        <TextField
            select
            size="small"
            label={label}
            value={known ? known.Name : value || ""}
            error={error}
            onChange={(e) => onChange(e.target.value)}
            slotProps={{
                inputLabel: { shrink: true },
                select: {
                    displayEmpty: true,
                    renderValue: (picked) => {
                        if (!picked) {
                            return (
                                <Box component="span" sx={{ color: FAINT }}>
                                    Pick an instance
                                </Box>
                            )
                        }
                        const i = instances.findIndex((instance) =>
                            sameInstance(instance.Name, picked),
                        )
                        return i === -1 ? picked : nameOf(instances[i], i)
                    },
                },
            }}
            sx={{ ...FIELD, width: 280 }}>
            {instances.length === 0 && (
                <MenuItem disabled value="__none">
                    Add one in the Instances tab first
                </MenuItem>
            )}
            {instances.map((instance, i) => (
                <MenuItem key={instance.index ?? i} value={instance.Name}>
                    <ListItemText
                        primary={nameOf(instance, i)}
                        secondary={instance.Name}
                        slotProps={{
                            primary: { fontSize: 14 },
                            secondary: { fontSize: 12, noWrap: true },
                        }}
                    />
                </MenuItem>
            ))}
            {/* One the item doesn't have anymore stays shown */}
            {value && !known && <MenuItem value={value}>{value}</MenuItem>}
        </TextField>
    )
}

/**
 * A value for a variable, as its type has them: True or False, one of its
 * values, a number, or text
 */
export function VariableValueField({
    label = "Value",
    variable,
    value,
    onChange,
    error = false,
    placeholder,
    width,
}) {
    if (variable?.type === "boolean") {
        return (
            <SelectField
                label={label}
                value={value === "0" ? "0" : "1"}
                options={[
                    ["1", "True"],
                    ["0", "False"],
                ]}
                onChange={onChange}
                width={width ?? 104}
                error={error}
            />
        )
    }
    if (variable?.type === "enum" && variable.enumValues) {
        return (
            <SelectField
                label={label}
                value={value ?? ""}
                options={Object.entries(variable.enumValues).map(
                    ([option, name]) => [option, name, option],
                )}
                onChange={onChange}
                width={width ?? 180}
                error={error}
            />
        )
    }
    return (
        <TextInput
            label={label}
            type={variable?.type === "number" ? "number" : "text"}
            value={value}
            onChange={onChange}
            error={error}
            placeholder={placeholder}
            width={width ?? 104}
        />
    )
}

/**
 * A config widget's value, as its type has them: On or Off, one of its
 * options, a color, a number, seconds or text. onBlur: when a typed one is
 * left.
 */
export function ConfigValueInput({
    label = "Value",
    widget,
    value,
    onChange,
    onBlur,
    width = 104,
    error = false,
    readOnly = false,
}) {
    const text = String(value ?? "")
    switch (widget?.type) {
        case "checkbox":
            return (
                <SelectField
                    label={label}
                    value={text === "0" || text === "1" ? text : ""}
                    options={[
                        ["1", "On"],
                        ["0", "Off"],
                    ]}
                    onChange={onChange}
                    width={width}
                    error={error}
                    disabled={readOnly}
                />
            )
        case "dropdown":
            return (
                <SelectField
                    label={label}
                    value={
                        (widget.options ?? []).some((o) => o.id === text)
                            ? text
                            : ""
                    }
                    options={(widget.options ?? []).map((o) => [
                        o.id,
                        o.label || o.id,
                    ])}
                    onChange={onChange}
                    width={Math.max(width, 136)}
                    error={error}
                    disabled={readOnly}
                />
            )
        case "color": {
            const field = (
                <TextInput
                    label={label}
                    value={text}
                    readOnly
                    error={error}
                    width={Math.max(width, 136)}
                    inputProps={{ tabIndex: -1 }}
                    sx={{
                        "& .MuiInputBase-root": {
                            cursor: readOnly ? "default" : "pointer",
                        },
                        "& input": { cursor: "inherit" },
                    }}
                    end={
                        <Box
                            sx={{
                                width: 18,
                                height: 18,
                                borderRadius: "4px",
                                bgcolor: rgbToHex(text),
                                border: "1px solid rgba(255, 255, 255, 0.2)",
                            }}
                        />
                    }
                />
            )
            return readOnly ? (
                field
            ) : (
                <ColorPickerButton
                    title={label}
                    value={rgbToHex(text)}
                    onChange={(hex) => onChange(hexToRgb(hex))}
                    presets={PRESET_COLORS}>
                    {field}
                </ColorPickerButton>
            )
        }
        case "slider":
        case "timer":
            return (
                <TextInput
                    label={label}
                    type="number"
                    value={text}
                    onChange={onChange}
                    onBlur={onBlur}
                    error={error}
                    width={width}
                    readOnly={readOnly}
                    end={widget.type === "timer" ? "sec" : undefined}
                    inputProps={
                        widget.type === "timer"
                            ? { min: 0, step: 1 }
                            : {
                                  min:
                                      widget.min === ""
                                          ? undefined
                                          : widget.min,
                                  max:
                                      widget.max === ""
                                          ? undefined
                                          : widget.max,
                                  step:
                                      widget.step === ""
                                          ? undefined
                                          : widget.step,
                              }
                    }
                />
            )
        default:
            return (
                <TextInput
                    label={label}
                    value={text}
                    onChange={onChange}
                    onBlur={onBlur}
                    error={error}
                    width={width}
                    readOnly={readOnly}
                />
            )
    }
}

/**
 * The fixups a message can have, for MessageField: the item's variables
 * (and BEE2's, like $connectioncount), then the rest its instances use
 */
export function fixupOptions(availableVariables = [], formData) {
    const all = new Map()
    for (const variable of availableVariables) {
        if (!variable.fixupName) continue
        all.set(variable.fixupName.toLowerCase(), {
            name: variable.fixupName,
            about: variable.displayName,
        })
    }
    for (const fixup of formData?.instanceFixups ?? []) {
        const key = fixup.name.toLowerCase()
        if (!all.has(key)) {
            all.set(key, {
                name: fixup.name,
                about: `In ${(fixup.files ?? []).join(", ")}`,
            })
        }
    }
    return [...all.values()]
}

/** A message's text, and the $fixups in it (odd parts) */
const fixupParts = (text) => text.split(/(\$[A-Za-z_][A-Za-z0-9_]*)/)

/**
 * A message with fixups in it, like "Speed is $speed": they show as chips
 * while it isn't edited (red: the item has no fixup like that), and typing
 * $ lists the item's fixups. fixups: [{ name, about }].
 */
export function MessageField({
    label = "Message",
    value,
    onChange,
    fixups = [],
    error = false,
    placeholder,
}) {
    const text = value ?? ""
    const [focused, setFocused] = useState(false)
    const [caret, setCaret] = useState(0)
    const [highlight, setHighlight] = useState(0)
    // Escape closes the list until something else is typed
    const [dismissed, setDismissed] = useState(null)
    const fieldRef = useRef(null)
    const inputRef = useRef(null)

    const typed = focused ? /\$(\w*)$/.exec(text.slice(0, caret)) : null
    const matches = typed
        ? fixups.filter((fixup) =>
              fixup.name
                  .slice(1)
                  .toLowerCase()
                  .includes(typed[1].toLowerCase()),
          )
        : []
    const open =
        Boolean(typed) && matches.length > 0 && dismissed !== `${caret}:${text}`
    const known = new Set(fixups.map((fixup) => fixup.name.toLowerCase()))
    const chips = !focused && /\$[A-Za-z_]/.test(text)

    const track = (e) => setCaret(e.target.selectionStart ?? 0)
    const pick = (fixup) => {
        const start = caret - typed[0].length
        const at = start + fixup.name.length
        onChange(text.slice(0, start) + fixup.name + text.slice(caret))
        setCaret(at)
        requestAnimationFrame(() => inputRef.current?.setSelectionRange(at, at))
    }

    return (
        <Box ref={fieldRef} sx={{ ...WIDE, position: "relative" }}>
            <TextField
                fullWidth
                inputRef={inputRef}
                size="small"
                label={label}
                value={text}
                error={error}
                placeholder={placeholder}
                onChange={(e) => {
                    onChange(e.target.value)
                    track(e)
                    setHighlight(0)
                }}
                onSelect={track}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={(e) => {
                    if (!open) return
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault()
                        const step = e.key === "ArrowDown" ? 1 : -1
                        setHighlight(
                            (highlight + step + matches.length) %
                                matches.length,
                        )
                    } else if (e.key === "Enter" || e.key === "Tab") {
                        e.preventDefault()
                        pick(matches[Math.min(highlight, matches.length - 1)])
                    } else if (e.key === "Escape") {
                        e.stopPropagation()
                        setDismissed(`${caret}:${text}`)
                    }
                }}
                slotProps={{
                    inputLabel: { shrink: true },
                    input: {
                        endAdornment: (
                            <InputAdornment
                                position="end"
                                sx={{
                                    "& p": {
                                        fontSize: 12,
                                        color: FAINT,
                                        whiteSpace: "nowrap",
                                    },
                                }}>
                                Type $ for fixups
                            </InputAdornment>
                        ),
                        // The chips show instead while it isn't edited
                        sx: chips
                            ? { "& input": { color: "transparent" } }
                            : {},
                    },
                }}
                sx={FIELD}
            />
            {chips && (
                <Box
                    aria-hidden
                    sx={{
                        position: "absolute",
                        top: 0,
                        left: 14,
                        right: 128,
                        height: 40,
                        display: "flex",
                        alignItems: "center",
                        overflow: "hidden",
                        whiteSpace: "pre",
                        pointerEvents: "none",
                        fontSize: 14,
                    }}>
                    {fixupParts(text).map((part, i) =>
                        i % 2 === 1 ? (
                            <Box
                                key={i}
                                component="span"
                                sx={{
                                    px: 0.5,
                                    py: "1px",
                                    borderRadius: "4px",
                                    bgcolor: "rgba(255, 255, 255, 0.08)",
                                    fontFamily: MONO,
                                    fontSize: 13,
                                    color: known.has(part.toLowerCase())
                                        ? undefined
                                        : ERROR.text,
                                }}>
                                {part}
                            </Box>
                        ) : (
                            part
                        ),
                    )}
                </Box>
            )}
            <Popper
                open={open}
                anchorEl={fieldRef.current}
                placement="bottom-start"
                sx={{ zIndex: 1500 }}>
                <Paper
                    sx={{
                        mt: 0.5,
                        minWidth: 240,
                        maxWidth: 360,
                        maxHeight: 280,
                        overflow: "auto",
                    }}>
                    <MenuList dense>
                        {matches.map((fixup, i) => (
                            <MenuItem
                                key={fixup.name}
                                selected={i === highlight}
                                // Picked without the field losing focus
                                onMouseDown={(e) => {
                                    e.preventDefault()
                                    pick(fixup)
                                }}>
                                <Box sx={{ minWidth: 0 }}>
                                    <ClippedText
                                        sx={{ fontFamily: MONO, fontSize: 13 }}>
                                        {fixup.name}
                                    </ClippedText>
                                    <ClippedText
                                        component="div"
                                        sx={{ fontSize: 12, color: DIM }}>
                                        {fixup.about}
                                    </ClippedText>
                                </Box>
                            </MenuItem>
                        ))}
                    </MenuList>
                </Paper>
            </Popper>
        </Box>
    )
}

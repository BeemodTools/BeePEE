import { useEffect, useRef, useState } from "react"
import {
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    List,
    ListItem,
    ListItemButton,
    ListItemText,
    Tooltip,
    Typography,
} from "@mui/material"
import { AutoFixHigh, FileUpload, FolderOpen } from "@mui/icons-material"
import Toast from "./Toast"
import missingIcon from "../assets/missing.png"

/** How full Portal 2's model cache is before it's worth saying */
const NEARLY_FULL = 0.75

const megabytes = (bytes) => Math.round(bytes / 1024 / 1024)
const vertexCount = (vertices) => `${vertices.toLocaleString("en-US")} vertices`

/** What's wrong with an exported package's editor models, or null */
function modelProblem({ heavy, bytes, cacheBytes }) {
    if (bytes > cacheBytes * NEARLY_FULL) {
        return `models use ${megabytes(bytes)} of Portal 2's ${megabytes(cacheBytes)} MB`
    }
    if (!heavy.length) return null
    return heavy.length === 1
        ? "1 model is too detailed"
        : `${heavy.length} models are too detailed`
}

function ItemImage({ icon }) {
    const [src, setSrc] = useState(null)
    useEffect(() => {
        let cancelled = false
        if (icon) {
            window.package
                .loadFile(icon)
                .then((loaded) => {
                    if (!cancelled) setSrc(loaded)
                })
                .catch(() => {})
        }
        return () => {
            cancelled = true
        }
    }, [icon])
    return (
        <img
            src={src || missingIcon}
            alt=""
            onError={() => setSrc(null)}
            style={{ width: 40, height: 40, borderRadius: 4, marginRight: 16 }}
        />
    )
}

/** How fixing an item's model went, or what's wrong with it */
function ItemStatus({ item, fix, cap }) {
    if (fix === "working") {
        return <CircularProgress size={20} aria-label="Fixing" />
    }
    let color = "text.secondary"
    let text = vertexCount(item.vertices)
    let tip = ""
    if (fix?.error) {
        color = "error.main"
        text = "Couldn't fix"
        tip = fix.error
    } else if (fix?.animated) {
        text = "Can't fix"
        tip = "This kind of model can't be made simpler automatically."
    } else if (fix && fix.vertices <= cap) {
        color = "success.main"
        text = "Fixed"
        tip = `It went from ${vertexCount(item.vertices)} to ${fix.vertices.toLocaleString("en-US")}.`
    } else if (fix) {
        text = fix.changed ? vertexCount(fix.vertices) : "Can't fix"
        tip = fix.changed
            ? `It had ${vertexCount(item.vertices)}. Any fewer would ruin its shape.`
            : "Any fewer vertices would ruin its shape."
    }
    return (
        <Tooltip title={tip}>
            <Typography
                variant="body2"
                sx={{
                    color,
                    fontVariantNumeric: "tabular-nums",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                }}>
                {text}
            </Typography>
        </Tooltip>
    )
}

/** The items whose editor models are too detailed, to fix */
function HeavyModelsDialog({ open, exported, fixes, ...props }) {
    const { heavy, cap } = exported
    const { fixing, stopping, onFix, onUndo, onStop, onClose } = props
    const done = heavy.filter((item) => fixes[item.id]).length
    const left = heavy.length - done
    return (
        <Dialog
            open={open}
            onClose={fixing ? undefined : onClose}
            maxWidth="sm"
            fullWidth>
            <DialogTitle>Models that are too detailed</DialogTitle>
            <DialogContent sx={{ "&&": { px: 1, py: 2 } }}>
                <List dense disablePadding>
                    {heavy.map((item) => {
                        const fix = fixes[item.id]
                        return (
                            <ListItem key={item.id} disablePadding>
                                <ListItemButton
                                    sx={{ px: 2, py: 0.5, borderRadius: 1 }}
                                    onClick={() =>
                                        window.package.openItemEditor({
                                            id: item.id,
                                        })
                                    }>
                                    <ItemImage icon={item.icon} />
                                    <ListItemText
                                        primary={item.name}
                                        slotProps={{
                                            primary: {
                                                noWrap: true,
                                                title: item.name,
                                            },
                                        }}
                                        sx={{ mr: 2 }}
                                    />
                                    <ItemStatus
                                        item={item}
                                        fix={fix === "undone" ? null : fix}
                                        cap={cap}
                                    />
                                </ListItemButton>
                                {done > 0 && (
                                    // Every row has room for it, so that
                                    // they line up
                                    <Button
                                        size="small"
                                        color="inherit"
                                        disabled={fixing}
                                        aria-label={`Undo ${item.name}`}
                                        sx={{
                                            mr: 1,
                                            visibility: fix?.changed
                                                ? "visible"
                                                : "hidden",
                                        }}
                                        onClick={() => onUndo(item)}>
                                        Undo
                                    </Button>
                                )}
                            </ListItem>
                        )
                    })}
                </List>
            </DialogContent>
            <DialogActions>
                <Button
                    color="inherit"
                    disabled={stopping}
                    onClick={fixing ? onStop : onClose}>
                    {fixing ? "Stop" : "Close"}
                </Button>
                {fixing || left > 0 ? (
                    <Button
                        variant="contained"
                        startIcon={<AutoFixHigh />}
                        disabled={fixing}
                        onClick={onFix}>
                        {fixing
                            ? `Fixing ${done} of ${heavy.length}`
                            : "Fix all"}
                    </Button>
                ) : (
                    <Button
                        variant="contained"
                        startIcon={<FileUpload />}
                        onClick={() => {
                            onClose()
                            window.package.exportAgain()
                        }}>
                        Export again
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    )
}

/**
 * Says a package was exported, and what's wrong with its editor models:
 * Portal 2 loads every exported item's into the same 256 MB
 */
function ExportToast() {
    // What the last export sent ({ file, bytes, cacheBytes, cap, heavy }),
    // and when. It stays after the toast closes, for its closing animation.
    const [exported, setExported] = useState(null)
    const [open, setOpen] = useState(false)
    const [listOpen, setListOpen] = useState(false)
    // How fixing each item went: "working", "undone", or what fixItemModel
    // answered
    const [fixes, setFixes] = useState({})
    const [fixing, setFixing] = useState(false)
    const [stopping, setStopping] = useState(false)
    // The fixing that's going on, an object of its own: another export or
    // Stop ends it
    const run = useRef(null)

    useEffect(() => {
        window.package.onPackageExported?.((data) => {
            run.current = null
            setFixing(false)
            setStopping(false)
            setFixes({})
            setExported({ ...data, time: Date.now() })
            setOpen(true)
            setListOpen(false)
        })
        return () => window.package.onPackageExported?.(null)
    }, [])

    if (!exported) return null
    const { heavy } = exported
    const problem = modelProblem(exported)

    const showList = () => {
        setListOpen(true)
        setOpen(false)
    }

    const fixAll = async () => {
        showList()
        const mine = { stopped: false }
        run.current = mine
        setFixing(true)
        for (const item of heavy) {
            if (mine.stopped) break
            if (fixes[item.id]) continue
            setFixes((now) => ({ ...now, [item.id]: "working" }))
            let result
            try {
                result = await window.package.fixItemModel(item.id)
                if (!result.success) result = { error: result.error }
            } catch (error) {
                result = { error: error.message }
            }
            // There's been another export, with a list of its own
            if (run.current !== mine) return
            setFixes((now) => ({ ...now, [item.id]: result }))
        }
        setFixing(false)
        setStopping(false)
    }

    const undo = async (item) => {
        const result = await window.package.undoFixItemModel(item.id)
        setFixes((now) => ({
            ...now,
            [item.id]: result.success ? "undone" : { error: result.error },
        }))
    }

    return (
        <>
            <Toast
                // A new export's starts over
                key={exported.time}
                open={open}
                severity={problem ? "warning" : "success"}
                duration={problem ? 12000 : 6000}
                onClose={() => setOpen(false)}
                actions={
                    heavy.length > 0 ? (
                        <>
                            <Button size="small" onClick={fixAll}>
                                Fix
                            </Button>
                            <Button
                                size="small"
                                color="inherit"
                                sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
                                onClick={showList}>
                                See which
                            </Button>
                        </>
                    ) : (
                        <Tooltip title="Show in folder">
                            <IconButton
                                size="small"
                                color="inherit"
                                aria-label="Show in folder"
                                onClick={() =>
                                    window.package.showItemInFolder(
                                        exported.file,
                                    )
                                }>
                                <FolderOpen fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    )
                }>
                {problem ? `Exported, but ${problem}` : "Exported"}
            </Toast>
            <HeavyModelsDialog
                open={listOpen}
                exported={exported}
                fixes={fixes}
                fixing={fixing}
                stopping={stopping}
                onFix={fixAll}
                onUndo={undo}
                onStop={() => {
                    // The one being fixed is finished first
                    run.current.stopped = true
                    setStopping(true)
                }}
                onClose={() => setListOpen(false)}
            />
        </>
    )
}

export default ExportToast

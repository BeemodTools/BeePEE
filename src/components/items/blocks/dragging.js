/**
 * Dragging blocks and tests: what's dragged is a block (to a well of blocks:
 * the top level, Then, Else, Cases, a Random's option) or a test (to an If's
 * test slot, or an And's or Or's tests, or a Not's). A dashed outline holds
 * its place while a copy follows the cursor, and a gold line in the well
 * under the cursor shows where it'll land.
 */
import { createContext, useContext } from "react"

/**
 * What's being dragged (its draggable's data) and where it would land:
 * { active, target: { id, index, line, reason } }. Wells read it to show
 * that.
 */
export const DragState = createContext({ active: null, target: null })
export const useDragState = () => useContext(DragState)

/** The id of a block's well (owner "root": the top level) */
export const wellId = (owner, container) => `well:${owner}:${container}`

/** The id of a test's card, and of a well of tests, in an If's slot */
const pathKey = (path) => path.join(".")
export const testId = (ifId, path) => `test:${ifId}:${pathKey(path)}`
export const testWellId = (ifId, path) => `tests:${ifId}:${pathKey(path)}`

/** What draggables of a kind go in (blocks in blocks' wells...) */
const WELL_KIND = { block: "blocks", test: "tests" }

/** A dragged card's element, in the page */
const cardNode = (id) =>
    document.querySelector(`[data-drag-id="${CSS.escape(String(id))}"]`)

/**
 * The innermost well under the cursor (keyboard dragging: under the dragged
 * copy's top) that takes the dragged kind, leaving out the dragged card's
 * own: dnd-kit's collision detection
 */
export function innermostWell({
    active,
    collisionRect,
    droppableRects,
    droppableContainers,
    pointerCoordinates,
}) {
    const kind = WELL_KIND[active.data.current?.kind]
    const point = pointerCoordinates ?? {
        x: collisionRect.left + 24,
        y: collisionRect.top + 24,
    }
    const dragged = cardNode(active.id)
    let best = null
    for (const container of droppableContainers) {
        if (container.disabled || container.data.current?.kind !== kind) {
            continue
        }
        const rect = droppableRects.get(container.id)
        if (
            !rect ||
            point.x < rect.left ||
            point.x > rect.right ||
            point.y < rect.top ||
            point.y > rect.bottom
        ) {
            continue
        }
        const node = container.node.current
        if (dragged && node && dragged.contains(node)) continue
        const area = rect.width * rect.height
        if (!best || area < best.area) best = { container, area }
    }
    return best
        ? [
              {
                  id: best.container.id,
                  data: {
                      droppableContainer: best.container,
                      value: best.area,
                  },
              },
          ]
        : []
}

/**
 * Where a card dropped in a well lands, by the cursor's height: its index
 * among the well's cards (leaving out the dragged one), and the line's top
 * in the well (null: the well is empty)
 */
export function placement(id, y, draggedId) {
    const well = document.querySelector(`[data-well="${CSS.escape(id)}"]`)
    if (!well) return { index: 0, line: null }
    const cards = [...well.children].filter(
        (child) =>
            child.dataset.dragId !== undefined &&
            child.dataset.dragId !== String(draggedId),
    )
    const rects = cards.map((card) => card.getBoundingClientRect())
    let index = rects.findIndex((rect) => y < rect.top + rect.height / 2)
    if (index === -1) index = rects.length
    if (rects.length === 0) return { index, line: null }
    // From the well's padding box, as absolute positions are
    const top = well.getBoundingClientRect().top + well.clientTop
    // In the gap after the card before it (2px tall, in an 8px gap; an And's
    // or Or's word is further down), or above the first
    const line = index === 0 ? rects[0].top - 5 : rects[index - 1].bottom + 3
    return { index, line: line - top }
}

/** Why a well won't take a dragged block (null: it will) */
export function dropReason(well, active) {
    if (active?.kind !== "block") return null
    const type = active.block?.type
    const nested = well.owner !== "root"
    if (type === "rawVbsp" && nested) {
        return "Raw VBSP blocks can't go inside other blocks"
    }
    if (well.accepts === "cases" && type !== "case") {
        return "Only Case blocks go here"
    }
    if (well.accepts !== "cases" && type === "case" && nested) {
        return "Case blocks go in a Switch Case"
    }
    return null
}

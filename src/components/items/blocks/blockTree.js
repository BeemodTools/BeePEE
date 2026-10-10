/**
 * Blocks in their wells (a block's Then, Else, Cases, a Random's options):
 * finding, changing and moving them without changing the blocks they're in
 */
import { BLOCK_DEFINITIONS } from "./definitions"

/** The wells of blocks a block has (Then, Else, a Random's options...) */
const containersOf = (block) =>
    BLOCK_DEFINITIONS[block?.type]?.childContainers ?? []

/** Blocks with fn applied to each well's list of blocks in them, deeply */
const mapWells = (blocks, fn) =>
    blocks.map((block) => {
        let next = block
        for (const key of containersOf(block)) {
            if (Array.isArray(block[key])) {
                next = { ...next, [key]: fn(block[key], block, key) }
            }
        }
        return next
    })

/** A block, by its id (in a well too) */
export function findBlock(blocks = [], id) {
    for (const block of blocks) {
        if (block?.id === id) return block
        for (const key of containersOf(block)) {
            const found = findBlock(block[key] ?? [], id)
            if (found) return found
        }
    }
    return null
}

/** Blocks with one of them (by its id) changed by fn */
export function updateBlock(blocks, id, fn) {
    const visit = (list) =>
        mapWells(
            list.map((block) => (block?.id === id ? fn(block) : block)),
            (inner) => visit(inner),
        )
    return visit(blocks)
}

/** Blocks without one (by its id), and that one */
function takeBlock(blocks, id) {
    let taken = null
    const without = (list) =>
        mapWells(
            list.filter((block) => {
                if (block?.id !== id) return true
                taken = block
                return false
            }),
            (inner) => without(inner),
        )
    return [without(blocks), taken]
}

/** Blocks without one, by its id (in a well too) */
export const removeBlock = (blocks, id) => takeBlock(blocks, id)[0]

/** Blocks with another put right after one (by its id), in its well */
export function insertAfter(blocks, id, added) {
    const visit = (list) =>
        mapWells(
            list.flatMap((block) =>
                block?.id === id ? [block, added] : [block],
            ),
            (inner) => visit(inner),
        )
    return visit(blocks)
}

/**
 * Blocks with one (by its id) moved to a well: { owner, container, index },
 * index among the well's other blocks
 */
export function moveBlock(blocks, id, { owner, container, index }) {
    const [rest, moved] = takeBlock(blocks, id)
    if (!moved) return blocks
    const insert = (list) => [
        ...list.slice(0, index),
        moved,
        ...list.slice(index),
    ]
    if (owner === "root") return insert(rest)
    return updateBlock(rest, owner, (block) => ({
        ...block,
        [container]: insert(block[container] ?? []),
    }))
}

/** The Switch Case a Case is in */
export function findSwitchOf(blocks = [], id) {
    for (const block of blocks) {
        if (
            block?.type === "switchCase" &&
            (block.cases ?? []).some((each) => each?.id === id)
        ) {
            return block
        }
        for (const key of containersOf(block)) {
            const found = findSwitchOf(block[key] ?? [], id)
            if (found) return found
        }
    }
    return null
}

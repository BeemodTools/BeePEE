import { useDraggable } from "@dnd-kit/core"
import { BlockCard } from "./card"
import { definitionOf } from "./definitions"
import { Word } from "./fields"
import { validateBlock } from "./validation"
import IfBlock from "./IfBlock"
import RandomBlock from "./RandomBlock"
import RandomNumberBlock from "./RandomNumberBlock"
import MathBlock from "./MathBlock"
import ShowErrorBlock from "./ShowErrorBlock"
import ChangeInstanceBlock from "./ChangeInstanceBlock"
import AddOverlayBlock from "./AddOverlayBlock"
import AddGlobalInstanceBlock from "./AddGlobalInstanceBlock"
import OffsetInstanceBlock from "./OffsetInstanceBlock"
import DebugBlock from "./DebugBlock"
import SetInstVarBlock from "./SetInstVarBlock"
import GetConfigBlock from "./GetConfigBlock"
import RawVbspBlock from "./RawVbspBlock"
import RandomSelectionBlock from "./RandomSelectionBlock"
import CaseBlock from "./CaseBlock"
import SwitchCaseBlock from "./SwitchCaseBlock"

/** Each type's block */
const BLOCKS = {
    if: IfBlock,
    ifElse: IfBlock,
    random: RandomBlock,
    randomNumber: RandomNumberBlock,
    operation: MathBlock,
    error: ShowErrorBlock,
    changeInstance: ChangeInstanceBlock,
    addOverlay: AddOverlayBlock,
    addGlobalEnt: AddGlobalInstanceBlock,
    offsetInstance: OffsetInstanceBlock,
    debug: DebugBlock,
    setInstVar: SetInstVarBlock,
    getConfig: GetConfigBlock,
    rawVbsp: RawVbspBlock,
    randomSelection: RandomSelectionBlock,
    case: CaseBlock,
    switchCase: SwitchCaseBlock,
}

/**
 * A block's card, by its type. Its blocks get: card, the card's props (its
 * type's look, its issues, its actions and drag handle); set (a property)
 * and update (the whole block); issues, and errors (the fields with one);
 * and what their fields need (availableInstances, availableVariables,
 * formData, editingNames, blocks). lifted: the copy following the cursor.
 */
export function BlockView({
    block,
    drag,
    lifted = false,
    onUpdateBlock,
    onDeleteBlock,
    onDuplicateBlock,
    renderChildren = () => null,
    ...props
}) {
    const definition = definitionOf(block.type)
    const issues = validateBlock(
        block,
        props.blocks,
        props.availableVariables,
        props.formData,
    )
    // An If's tests' issues are on their own cards
    const own = issues.filter((issue) => !issue.inTest)
    const errors = new Set(
        own.filter((issue) => issue.type === "error").map((i) => i.field),
    )
    const card = {
        kind: definition.kind,
        icon: definition.icon,
        name: definition.name,
        help: definition.help,
        issues: own,
        lifted,
        onDuplicate: () => onDuplicateBlock?.(block.id),
        onDelete: () => onDeleteBlock?.(block.id),
        ...drag,
    }
    const update = (next) => onUpdateBlock?.(block.id, next)
    const set = (property, value) => update({ ...block, [property]: value })

    const Block = BLOCKS[block.type]
    if (!Block) {
        return (
            <BlockCard
                {...card}
                fields={<Word>BeePEE can't edit this block yet</Word>}
            />
        )
    }
    return (
        <Block
            {...props}
            block={block}
            card={card}
            set={set}
            update={update}
            issues={issues}
            errors={errors}
            renderChildren={renderChildren}
        />
    )
}

/**
 * A block, dragged by its handle: to another place in its well, or another
 * well (see dragging.js). The blocks in its wells are SortableBlocks too.
 */
function SortableBlock(props) {
    const { block } = props
    const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
        id: block.id,
        data: { kind: "block", block },
    })
    const renderChildren = (list = []) =>
        list.map((child) => (
            <SortableBlock key={child.id} {...props} block={child} />
        ))
    return (
        <BlockView
            {...props}
            renderChildren={renderChildren}
            drag={{
                cardRef: setNodeRef,
                handle: { ...attributes, ...listeners },
                placeholder: isDragging,
                cardProps: { "data-drag-id": block.id },
            }}
        />
    )
}

export default SortableBlock

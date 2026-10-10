import { BlockCard } from "./card"
import { TextInput, Word } from "./fields"

/** The axes of an offset, along the instance's own: [label, index] */
const AXES = [
    ["x Forward", 0],
    ["y Left", 1],
    ["z Up", 2],
]

/** An Offset Instance block: how far the instance moves ("x y z", in units) */
function OffsetInstanceBlock({ block, card, set, errors }) {
    const parts = String(block.offset || "0 0 0").split(" ")
    return (
        <BlockCard
            {...card}
            fields={
                <>
                    {AXES.map(([label, i]) => (
                        <TextInput
                            key={label}
                            label={label}
                            type="number"
                            value={parts[i] ?? "0"}
                            onChange={(value) =>
                                set(
                                    "offset",
                                    [0, 1, 2]
                                        .map((j) =>
                                            j === i ? value : (parts[j] ?? "0"),
                                        )
                                        .join(" "),
                                )
                            }
                            width={88}
                            error={errors.has("offset")}
                        />
                    ))}
                    <Word small>units</Word>
                </>
            }
        />
    )
}

export default OffsetInstanceBlock

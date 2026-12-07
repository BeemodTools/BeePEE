// MDL conversion using STUDIOMDL from Source SDK
const fs = require("fs")
const path = require("path")
const { exec } = require("child_process")
const { convertObjFileTo3ds } = require("./objTo3ds")
const { promisify } = require("util")
const { app } = require("electron")
const sharp = require("sharp")
const { findPortal2Resources } = require("../data")
const { convertImageToVTF } = require("./vtfConverter")
const { isDev } = require("./isDev.js")
const { logger } = require("./logger")
const { runConditions } = require("./vbspEvaluator")
const {
    makeEditorModel,
    modelSize,
    MAX_VERTICES,
    EDITOR_SUFFIX,
} = require("./editorModel")

const execAsync = promisify(exec)

/** "1 texture", "3 textures" */
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`

/** Lines of studiomdl's output logged when it fails (it ends with the error) */
const STUDIOMDL_OUTPUT_LINES = 12

/**
 * Helper to create directory with retry logic for EPERM errors
 * Windows sometimes holds file handles briefly - retry with delays
 */
async function mkdirWithRetry(dirPath, maxAttempts = 5) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
            if (!fs.existsSync(dirPath)) {
                fs.mkdirSync(dirPath, { recursive: true })
            }
            return true
        } catch (error) {
            if (error.code === "EPERM" || error.code === "EBUSY") {
                if (attempt < maxAttempts - 1) {
                    console.warn(
                        `Could not create ${dirPath} (${error.code}), retrying in ${(attempt + 1) * 200} ms`,
                    )
                    await new Promise((resolve) =>
                        setTimeout(resolve, (attempt + 1) * 200),
                    )
                } else {
                    throw error
                }
            } else {
                throw error
            }
        }
    }
}

/**
 * Helper to get STUDIOMDL path
 */
function getStudioMDLPath() {
    const studiomdlPath = isDev
        ? path.join(__dirname, "..", "libs", "studiomdl", "studiomdl.exe")
        : path.join(
              process.resourcesPath,
              "extraResources",
              "studiomdl",
              "studiomdl.exe",
          )

    return studiomdlPath
}

/**
 * Generate a QC file for STUDIOMDL compilation
 * @param {string} objPath - Path to the OBJ file
 * @param {string} outputPath - Path where the QC file should be saved
 * @param {Object} options - QC generation options
 * @returns {Promise<string>} - Path to the generated QC file
 */
async function generateQCFile(objPath, outputPath, options = {}) {
    const modelName =
        options.modelName || path.basename(objPath, path.extname(objPath))
    const scale = options.scale || 1.0
    // Materials folder can be different from model name (for shared materials)
    const materialsFolder = options.materialsFolder || modelName
    // Parent folder for models - all variants go in same folder
    const modelFolder = options.modelFolder || modelName

    // Get relative path from QC to OBJ (they should be in same directory)
    const objFileName = path.basename(objPath)

    // Generate QC content
    // All models for an item go in the same folder: bpee/{itemID}/{variant}.mdl
    // $cdmaterials should point to where VMT files are stored (relative to materials/ folder)
    const qcContent = `$modelname "props_map_editor/bpee/${modelFolder}/${modelName}.mdl"
$staticprop
$body body "${objFileName}"
$surfaceprop "default"
$cdmaterials "models/props_map_editor/bpee/${materialsFolder}/"
$scale ${scale}
$sequence idle "${objFileName}" fps 30
`

    fs.writeFileSync(outputPath, qcContent, "utf-8")

    return outputPath
}

/** "12,345" */
const grouped = (n) => n.toLocaleString("en-US")

/** "0.7 MB" */
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

/**
 * The materials of an MTL that what's behind them shows through (marked by
 * the VMF2OBJ converter)
 */
function seeThroughMaterials(mtl) {
    const materials = new Set()
    let material = null
    for (const line of mtl.split(/\r?\n/)) {
        if (line.startsWith("newmtl ")) {
            material = line.slice("newmtl ".length).trim()
        } else if (material && line.startsWith("# beepee:")) {
            materials.add(material)
        }
    }
    return materials
}

/**
 * Make the editor model of a converted OBJ (see editorModel.js) and write it
 * next to the OBJ "x.obj": for studiomdl, in Source's axes
 * ("x_sourcecoords.obj"), and for previews ("x_editor.obj" and its MTL)
 * @param {string} objPath - BeePEE's OBJ (Three.js frame)
 * @param {{sourceObjPath?: string, insideOnly?: boolean}} options
 *   sourceObjPath: an OBJ to make it of instead (the VMF's props at their
 *   lowest detail); insideOnly: lighten's
 * @returns {Promise<string>} the path of the OBJ for studiomdl
 */
async function writeEditorModel(objPath, options) {
    const sourcePath = options.sourceObjPath ?? objPath
    const base = objPath.replace(/\.obj$/i, "")
    const editorMtlPath = `${base}${EDITOR_SUFFIX}.mtl`
    const source = fs.readFileSync(sourcePath, "utf8")

    // Its MTL is the source's: the same textures, in the same folder
    const mtllib = source.match(/^mtllib\s+(.+?)\s*$/m)?.[1]
    const sourceMtl = mtllib && path.join(path.dirname(sourcePath), mtllib)
    const hasMtl = !!sourceMtl && fs.existsSync(sourceMtl)
    if (hasMtl) fs.copyFileSync(sourceMtl, editorMtlPath)
    const seeThrough = hasMtl
        ? seeThroughMaterials(fs.readFileSync(sourceMtl, "utf8"))
        : new Set()

    const made = await makeEditorModel(source, {
        mtllib: hasMtl ? path.basename(editorMtlPath) : undefined,
        insideOnly: options.insideOnly,
        isSeeThrough: (material) => seeThrough.has(material),
    })
    const studiomdlObjPath = `${base}_sourcecoords.obj`
    fs.writeFileSync(studiomdlObjPath, made.studiomdlObj)
    fs.writeFileSync(`${base}${EDITOR_SUFFIX}.obj`, made.previewObj)

    const { counts } = made
    const steps = [
        `${grouped(counts.source)} vertices as converted${options.sourceObjPath ? " (props at their lowest detail)" : ""}`,
    ]
    if (counts.merged < counts.source) {
        steps.push(
            `${grouped(counts.merged)} with the corners that are the same shared`,
        )
    }
    if (counts.vertices < counts.merged) {
        steps.push(`${grouped(counts.vertices)} made lighter`)
    }
    console.log(`Editor model: ${steps.join(", ")}`)
    return studiomdlObjPath
}

/**
 * Converts an OBJ file to MDL format using STUDIOMDL: its editor model (see
 * writeEditorModel)
 * @param {string} objPath - Path to the source OBJ file (rotated for Three.js viewing)
 * @param {string} outputDir - Directory where MDL files should be created (temp location)
 * @param {Object} options - Conversion options
 * @param {string} options.packageMaterialsDir - Directory containing the VTF/VMT materials for this model
 * @param {string} [options.sourceObjPath] - Make the editor model of this OBJ instead (writeEditorModel's)
 * @returns {Promise<{mdlPath: string, vvdPath: string, vtxPath: string}>}
 */
async function convertObjToMDL(objPath, outputDir, options = {}) {
    if (!objPath || !fs.existsSync(objPath)) {
        throw new Error(`OBJ file not found: ${objPath}`)
    }

    const studiomdlPath = getStudioMDLPath()
    if (!fs.existsSync(studiomdlPath)) {
        throw new Error(`STUDIOMDL not found at: ${studiomdlPath}`)
    }

    // Ensure output directory exists (with retry for EPERM errors)
    await mkdirWithRetry(outputDir)

    const modelName =
        options.modelName || path.basename(objPath, path.extname(objPath))

    // The editor model, lighter than the OBJ and in Source's axes
    const unrotatedObjPath = await writeEditorModel(objPath, options)

    // Generate QC file pointing to the UN-ROTATED OBJ (Source Engine coordinates)
    const qcPath = path.join(path.dirname(unrotatedObjPath), `${modelName}.qc`)
    await generateQCFile(unrotatedObjPath, qcPath, {
        modelName,
        scale: options.scale,
        materialsFolder: options.materialsFolder, // Allow override for shared materials
        modelFolder: options.modelFolder, // Allow override for model parent folder
    })

    // Get Portal 2 game directory for STUDIOMDL -game parameter
    let gameDir = null
    try {
        const p2Resources = await findPortal2Resources()
        if (p2Resources?.root) {
            gameDir = path.join(p2Resources.root, "portal2")
        }
    } catch (error) {
        console.warn("Could not find Portal 2:", error.message)
    }

    if (!gameDir || !fs.existsSync(gameDir)) {
        throw new Error(
            "Portal 2 game directory not found. STUDIOMDL requires -game parameter.",
        )
    }

    // Copy materials to Portal 2 game directory for STUDIOMDL compilation
    // Materials should ALREADY be converted to VTF/VMT format before calling this function
    const gameMaterialsDir = path.join(
        gameDir,
        "materials",
        "models",
        "props_map_editor",
    )
    await mkdirWithRetry(gameMaterialsDir)

    // Copy materials from package resources to Portal 2 (temporarily for compilation)
    const packageMaterialsDir = options.packageMaterialsDir
    if (packageMaterialsDir && fs.existsSync(packageMaterialsDir)) {
        // Copy all VTF/VMT files to Portal 2
        const copyDir = (src, dest) => {
            if (!fs.existsSync(dest)) {
                try {
                    fs.mkdirSync(dest, { recursive: true })
                } catch (e) {
                    // Ignore if already exists
                    if (e.code !== "EEXIST") throw e
                }
            }
            const entries = fs.readdirSync(src, { withFileTypes: true })
            for (const entry of entries) {
                const srcPath = path.join(src, entry.name)
                const destPath = path.join(dest, entry.name)
                if (entry.isDirectory()) {
                    copyDir(srcPath, destPath)
                } else {
                    fs.copyFileSync(srcPath, destPath)
                }
            }
        }
        copyDir(packageMaterialsDir, gameMaterialsDir)
    } else {
        console.warn(
            `No converted materials to copy for studiomdl: ${packageMaterialsDir}`,
        )
    }

    // Run STUDIOMDL
    const cmd = `"${studiomdlPath}" -game "${gameDir}" -nop4 -verbose "${qcPath}"`

    let compileOutput = ""
    try {
        const { stdout, stderr } = await execAsync(cmd, {
            cwd: path.dirname(studiomdlPath),
            maxBuffer: 1024 * 1024 * 10, // 10MB buffer for large outputs
            timeout: 120000, // 2 minute timeout
        })
        compileOutput = stdout

        if (stderr && !stderr.includes("already exists"))
            console.warn(`studiomdl reported: ${stderr.trim()}`)

        // STUDIOMDL outputs to the game directory structure
        // The model will be at: gameDir/models/props_map_editor/bpee/{modelFolder}/{modelName}.mdl
        const modelFolder = options.modelFolder || modelName
        const compiledBasePath = path.join(
            gameDir,
            "models",
            "props_map_editor",
            "bpee",
            modelFolder,
            modelName,
        )
        const mdlPath = `${compiledBasePath}.mdl`
        const vvdPath = `${compiledBasePath}.vvd`

        // STUDIOMDL can create various VTX formats, check which ones exist
        const dx90VtxPath = `${compiledBasePath}.dx90.vtx`
        const dx80VtxPath = `${compiledBasePath}.dx80.vtx`
        const swVtxPath = `${compiledBasePath}.sw.vtx`
        const legacyVtxPath = `${compiledBasePath}.vtx` // Sometimes just .vtx

        // Check if files were created
        if (!fs.existsSync(mdlPath)) {
            throw new Error(
                `MDL file was not created at expected location: ${mdlPath}`,
            )
        }

        console.log(`Compiled ${path.basename(mdlPath)} with studiomdl`)

        // Collect all VTX files that exist
        const result = {
            mdlPath: fs.existsSync(mdlPath) ? mdlPath : null,
            vvdPath: fs.existsSync(vvdPath) ? vvdPath : null,
        }

        // Portal 2 expects .dx90.vtx format
        // If STUDIOMDL created just .vtx, we need to also copy it as .dx90.vtx
        if (fs.existsSync(dx90VtxPath)) {
            result.dx90_vtxPath = dx90VtxPath
        } else if (fs.existsSync(legacyVtxPath)) {
            // Legacy .vtx exists, copy it as dx90
            result.dx90_vtxPath = legacyVtxPath // Will be renamed during copy
            result.vtxPath = legacyVtxPath // Also keep original
        }

        // Portal 2 only loads the DX9 VTX (it has no .dx80.vtx or .sw.vtx of
        // its own): the others would only make the package bigger
        for (const unused of [dx80VtxPath, swVtxPath]) {
            fs.rmSync(unused, { force: true })
        }

        return result
    } catch (error) {
        // studiomdl prints its errors at the end of its output
        const output = (error.stdout ?? compileOutput)
            .trim()
            .split(/\r?\n/)
            .slice(-STUDIOMDL_OUTPUT_LINES)
            .join("\n")
        if (output) console.error(`studiomdl's output ended with:\n${output}`)
        throw new Error(`STUDIOMDL compilation failed: ${error.message}`)
    }
}

/**
 * VMT for an editor model texture (a patch of item_lighting_common.vmt)
 * @param {string} folderName - Folder under materials/models/props_map_editor/bpee
 * @param {string} textureName - Texture file name without extension
 * @param {"translucent"|"alphatest"|null} [alphaMode] - How the texture's alpha
 *   is used; the VMF2OBJ converter marks this in the MTL ("# beepee:<mode>")
 * @returns {string}
 */
function editorVmt(folderName, textureName, alphaMode = null) {
    // $selfillum makes the shader read the base alpha as a self-illumination
    // mask instead of opacity, so transparent textures go without it (like
    // Valve's own translucent editor materials)
    const materialLines =
        alphaMode === "translucent"
            ? "$model 1\n$translucent 1\n"
            : alphaMode === "alphatest"
              ? "$model 1\n$alphatest 1\n$alphatestreference .5\n"
              : "$selfillum 1\n$model 1\n"
    return `patch
{
include "materials/models/props_map_editor/item_lighting_common.vmt"
insert
{
$basetexture "models/props_map_editor/bpee/${folderName}/${textureName}"
${materialLines}}
}
`
}

/**
 * Convert materials from PNG to VTF/VMT format and copy to package resources
 * @param {string} materialsSourceDir - Directory containing PNG materials from VMF2OBJ
 * @param {string} materialTargetDir - Target directory in package resources
 * @param {string} tempDir - Temporary models directory (for MTL file)
 * @param {string} itemName - Name of the item
 */
async function convertMaterialsToPackage(
    materialsSourceDir,
    materialTargetDir,
    tempDir,
    itemName,
) {
    if (!materialsSourceDir || !fs.existsSync(materialsSourceDir)) {
        console.warn(
            `No textures to convert: ${materialsSourceDir} doesn't exist`,
        )
        return
    }
    return logger.section("Converting textures to VTF", () =>
        writePackageMaterials(
            materialsSourceDir,
            materialTargetDir,
            tempDir,
            itemName,
        ),
    )
}

async function writePackageMaterials(
    materialsSourceDir,
    materialTargetDir,
    tempDir,
    itemName,
) {
    let converted = 0
    let failed = 0

    // Find all PNG/TGA files and convert them to VTF + create VMT
    // FLAT structure - all VTFs go directly in materialTargetDir
    const convertMaterials = async (src, flatDest) => {
        if (!fs.existsSync(src)) {
            console.warn(`Texture folder not found: ${src}`)
            return
        }

        await mkdirWithRetry(flatDest)

        const entries = fs.readdirSync(src, { withFileTypes: true })
        for (const entry of entries) {
            const srcPath = path.join(src, entry.name)

            if (entry.isDirectory()) {
                // Recurse into subdirectories but keep output FLAT
                await convertMaterials(srcPath, flatDest)
            } else if (entry.name.match(/\.png$/i)) {
                // Only process PNG files (TGAs were already converted to PNG by VMF2OBJ)
                // Textures are ALREADY cartoonified by VMF2OBJ stage, just convert to VTF
                // Extract just the filename, ignore any directory structure
                const baseFileName = path.basename(entry.name, ".png")
                const vtfPath = path.join(flatDest, baseFileName + ".vtf")
                const vmtPath = path.join(flatDest, baseFileName + ".vmt")

                try {
                    // Convert PNG directly to VTF (already cartoonified by VMF2OBJ)
                    await convertImageToVTF(srcPath, vtfPath, {
                        format: "DXT5",
                        generateMipmaps: true,
                        skipVMT: true,
                    })

                    // Create VMT file immediately after VTF
                    fs.writeFileSync(
                        vmtPath,
                        editorVmt(itemName, baseFileName),
                        "utf-8",
                    )
                    converted++
                } catch (error) {
                    failed++
                    console.error(
                        `Failed to convert ${entry.name} to VTF:`,
                        error.message,
                    )
                }
            }
        }
    }

    // Parse MTL file to get material names and their texture paths
    // Try to find the MTL file - it might have a different name than itemName
    // VMF2OBJ outputs {baseName}.mtl or {baseName}_0.mtl based on the VMF filename
    let mtlFilePath = path.join(tempDir, itemName + "_0.mtl")

    // If not found, search for any .mtl file in temp directory
    if (!fs.existsSync(mtlFilePath)) {
        const tempFiles = fs.readdirSync(tempDir)
        // First try *_0.mtl, then any .mtl file
        let mtlFile = tempFiles.find((f) => f.endsWith("_0.mtl"))
        if (!mtlFile) {
            mtlFile = tempFiles.find((f) => f.endsWith(".mtl"))
        }
        if (mtlFile) {
            mtlFilePath = path.join(tempDir, mtlFile)
        }
    }

    const materialMap = {}
    const alphaModes = {}
    if (fs.existsSync(mtlFilePath)) {
        const mtlContent = fs.readFileSync(mtlFilePath, "utf-8")
        const lines = mtlContent.split("\n")
        let currentMaterial = null

        for (const line of lines) {
            if (line.startsWith("newmtl ")) {
                currentMaterial = line.substring(7).trim()
            } else if (currentMaterial && line.startsWith("map_Kd ")) {
                const texturePath = line
                    .substring(7)
                    .trim()
                    .replace("materials/", "")
                materialMap[currentMaterial] = texturePath
            } else if (currentMaterial && line.startsWith("# beepee:")) {
                // Translucent/alphatest marker written by the VMF2OBJ converter
                alphaModes[currentMaterial] = line.substring(9).trim()
            }
        }
    } else {
        console.warn(
            `No MTL file in ${tempDir}, so every texture gets an opaque VMT`,
        )
    }

    // Convert all materials from temp_models/materials/ to resources/materials/models/props_map_editor/
    // And create VMT files based on MATERIAL NAMES, not file paths
    await convertMaterials(materialsSourceDir, materialTargetDir)

    // Now create VMT files based on TEXTURE filenames (not material names!)
    // STUDIOMDL references materials by their TEXTURE filename, not the MTL material name
    const createdVmts = new Set()

    for (const [materialName, texturePath] of Object.entries(materialMap)) {
        try {
            // Extract just the texture filename (no path, no extension)
            // Use split on BOTH / and \ since MTL files use forward slashes
            const textureFileName = texturePath
                .split(/[/\\]/)
                .pop()
                .replace(/\.(png|tga)$/i, "")

            // VMT filename MUST match the texture filename (what STUDIOMDL uses)
            const vmtPath = path.join(
                materialTargetDir,
                textureFileName + ".vmt",
            )

            fs.writeFileSync(
                vmtPath,
                editorVmt(itemName, textureFileName, alphaModes[materialName]),
                "utf-8",
            )
            createdVmts.add(textureFileName)
        } catch (error) {
            console.error(
                `Failed to write the VMT for ${materialName}:`,
                error.message,
            )
        }
    }

    // Fallback: Create VMT files for any VTF that doesn't have a corresponding VMT
    // This handles cases where MTL parsing failed or was incomplete
    if (fs.existsSync(materialTargetDir)) {
        const vtfFiles = fs
            .readdirSync(materialTargetDir)
            .filter((f) => f.endsWith(".vtf"))
        for (const vtfFile of vtfFiles) {
            const baseName = vtfFile.replace(".vtf", "")
            if (!createdVmts.has(baseName)) {
                const vmtPath = path.join(materialTargetDir, baseName + ".vmt")
                if (!fs.existsSync(vmtPath)) {
                    fs.writeFileSync(
                        vmtPath,
                        editorVmt(itemName, baseName),
                        "utf-8",
                    )
                }
            }
        }
    }

    const transparent = Object.values(alphaModes).length
    // A warning when textures failed (the model would show them missing)
    const summarize = failed > 0 ? console.warn : console.log
    summarize(
        `Converted ${converted} of ${plural(converted + failed, "texture")} for ${plural(Object.keys(materialMap).length, "material")}` +
            (transparent ? ` (${transparent} transparent)` : ""),
    )
}

/**
 * Copy compiled MDL files to package resources directory and clean up Portal 2 directory
 * @param {Object} compiledFiles - Object containing paths to compiled MDL files
 * @param {string} packagePath - Root path of the package
 * @param {string} itemName - Name of the item (for the model filename)
 * @param {string} materialsSourceDir - DEPRECATED: Materials should be converted before calling this
 * @returns {Promise<Object>} - Object containing final paths
 */
async function copyMDLToPackage(
    compiledFiles,
    packagePath,
    itemName,
    materialsSourceDir = null,
    sharedFolder = null,
    useStaging = false,
) {
    // STAGING MODE: Copy to .bpee/models/ instead of resources/models/ (applied on Save)
    // FINAL MODE: Copy directly to resources/models/ (used when saving staged files)
    const folderName = sharedFolder || itemName
    const baseDir = useStaging ? ".bpee" : "resources"
    const targetDir = path.join(
        packagePath,
        baseDir,
        "models",
        "props_map_editor",
        "bpee",
        folderName,
    )

    // Ensure target directory exists (with retry for EPERM errors)
    await mkdirWithRetry(targetDir)

    const copiedFiles = {}
    const filesToDelete = []

    // Copy each file type (ALL files: .mdl, .vvd, .vtx)
    for (const [fileType, sourcePath] of Object.entries(compiledFiles)) {
        if (sourcePath && fs.existsSync(sourcePath)) {
            const fileName = path.basename(sourcePath)
            const targetPath = path.join(targetDir, fileName)

            fs.copyFileSync(sourcePath, targetPath)

            copiedFiles[fileType] = targetPath

            // Only add to delete list once (avoid deleting same file twice if it's used for multiple types)
            if (!filesToDelete.includes(sourcePath)) {
                filesToDelete.push(sourcePath)
            }
        }
    }

    // Clean up: Delete the compiled files from Portal 2 directory
    let cleanupDir = null
    for (const filePath of filesToDelete) {
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath)
                if (!cleanupDir) cleanupDir = path.dirname(filePath)
            }
        } catch (error) {
            console.warn(
                `Could not remove the compiled ${path.basename(filePath)} from Portal 2's folder: ${error.message}`,
            )
        }
    }

    // Try to clean up empty directories
    if (cleanupDir) {
        try {
            const itemIdDir = cleanupDir
            if (
                fs.existsSync(itemIdDir) &&
                fs.readdirSync(itemIdDir).length === 0
            ) {
                fs.rmdirSync(itemIdDir)
                const bpeeDir = path.dirname(itemIdDir)
                if (
                    fs.existsSync(bpeeDir) &&
                    fs.readdirSync(bpeeDir).length === 0
                ) {
                    fs.rmdirSync(bpeeDir)
                }
            }
        } catch (error) {
            // Ignore cleanup failures
        }
    }

    // Return the relative path for editoritems (relative to resources/models/)
    // Use folderName (shared folder) not itemName
    const relativeModelPath = `bpee/${folderName}/${itemName}.mdl`

    return {
        copiedFiles,
        relativeModelPath,
        targetDir,
    }
}

/**
 * Main function: Convert OBJ to MDL and place in package
 * @param {string} objPath - Path to source OBJ file
 * @param {string} packagePath - Root path of the package
 * @param {string} itemName - Name of the item
 * @param {Object} options - Conversion options
 * @returns {Promise<Object>} - Object with MDL paths and metadata
 */
async function convertAndInstallMDL(
    objPath,
    packagePath,
    itemName,
    options = {},
) {
    return logger.section(
        `Making ${itemName}.mdl`,
        () => makeMDL(objPath, packagePath, itemName, options),
        // Made alongside other models: keep its lines together
        { buffered: !!options.logBuffered },
    )
}

async function makeMDL(objPath, packagePath, itemName, options) {
    // STAGING MODE: Use .bpee/tempmdl instead of temp_models
    const useStaging = options.useStaging !== false // Default to true
    const tempDir = path.dirname(objPath)

    // Step 1: Convert materials from PNG to VTF/VMT FIRST (unless using shared materials)
    let materialTargetDir

    if (options.skipMaterialConversion && options.sharedMaterialsPath) {
        materialTargetDir = options.sharedMaterialsPath
    } else {
        const materialsSourceDir = path.join(tempDir, "materials")

        // STAGING MODE: Copy to .bpee/materials/ instead of resources/materials/
        const baseDir = useStaging ? ".bpee" : "resources"
        materialTargetDir = path.join(
            packagePath,
            baseDir,
            "materials",
            "models",
            "props_map_editor",
            "bpee",
            itemName,
        )

        await convertMaterialsToPackage(
            materialsSourceDir,
            materialTargetDir,
            tempDir,
            itemName,
        )
    }

    // Step 2: Compile OBJ to MDL using STUDIOMDL

    // Extract the materials folder name from the path
    // e.g., ".../bpee/old_aperture_walls/" -> "old_aperture_walls"
    const materialsFolderName = path.basename(materialTargetDir)

    // Use sharedModelFolder if provided, otherwise use itemName
    const modelFolderName = options.sharedModelFolder || itemName

    const compiledFiles = await convertObjToMDL(objPath, tempDir, {
        modelName: itemName,
        scale: options.scale || 1.0,
        packageMaterialsDir: materialTargetDir, // Pass the materials location
        materialsFolder: materialsFolderName, // Use shared folder name for $cdmaterials
        modelFolder: modelFolderName, // Use shared folder for all model variants
        sourceObjPath: options.sourceObjPath,
        insideOnly: options.insideOnly,
    })

    // Step 3: Copy MDL files to package
    const result = await copyMDLToPackage(
        compiledFiles,
        packagePath,
        itemName,
        null,
        modelFolderName,
        useStaging,
    )

    console.log(`Model: ${result.relativeModelPath}`)

    // What it takes of the 256 MB all editor models share
    const measured = modelSize(result.copiedFiles.mdlPath ?? "")
    const size = measured && { ...measured, cap: MAX_VERTICES }
    if (size) {
        console.log(
            `${itemName}.mdl: ${grouped(size.vertices)} vertices, ${megabytes(size.bytes)}`,
        )
        if (size.vertices > MAX_VERTICES) {
            console.warn(
                `${itemName}.mdl has more than the ${grouped(MAX_VERTICES)} vertices editor models should have: simplifying it more would change its shape`,
            )
        }
    }

    // The editor model for previews, and the collision model made of it
    const editorObjPath = objPath.replace(/\.obj$/i, `${EDITOR_SUFFIX}.obj`)
    const editorMtlPath = objPath.replace(/\.obj$/i, `${EDITOR_SUFFIX}.mtl`)

    // Step 4: Generate 3DS collision model
    let threeDSResult = null
    try {
        // 3DS file should be named after the item (same as MDL)
        const threeDSFileName = `${itemName}.3ds`
        const threeDSPath = path.join(tempDir, threeDSFileName)

        // Convert OBJ to 3DS with collision scale and rotation (default 0.0078 scale, 90deg roll)
        const collisionScale = options.collisionScale || 0.0078
        const collisionRoll = options.collisionRoll || 90
        const collisionPitch = options.collisionPitch || 0
        const collisionYaw = options.collisionYaw || 0
        await convertObjTo3DS(
            editorObjPath,
            threeDSPath,
            collisionScale,
            collisionRoll,
            collisionPitch,
            collisionYaw,
        )

        // Copy 3DS to package (STAGING MODE or final location)
        // Use sharedModelFolder if provided (for multi-model items), otherwise use itemName
        const folderName = options.sharedModelFolder || itemName
        threeDSResult = await copy3DSToPackage(
            threeDSPath,
            packagePath,
            folderName,
            itemName,
            useStaging,
        )

        console.log(`Collision model: ${threeDSResult.relativeModelPath}`)
    } catch (threeDSError) {
        console.warn(
            `Could not make the collision model: ${threeDSError.message}`,
        )
        // Don't throw - 3DS is optional, MDL is the main output
        threeDSResult = { success: false, error: threeDSError.message }
    }

    return {
        success: true,
        ...result,
        compiledFiles,
        threeDSResult,
        // Its vertices and bytes, and the vertex cap (null: unknown)
        size,
        editorObjPath,
        editorMtlPath: fs.existsSync(editorMtlPath) ? editorMtlPath : null,
        // Staging information
        isStaged: useStaging,
        stagingPaths: useStaging
            ? {
                  models: path.join(packagePath, ".bpee", "models"),
                  materials: path.join(packagePath, ".bpee", "materials"),
                  tempmdl: tempDir,
              }
            : null,
    }
}

// THE INSTANCE OF EACH VALUE OF A VARIABLE
// ===========================================

/** How many values a variable has (its SubTypes are one per value, in order) */
const VALUE_COUNTS = { CubeType: 5, ButtonType: 3, TimerDelay: 31 }

/**
 * The instance BEE2 places for each value of one of the item's variables
 * ("Cube Type", or its property, CubeType): the item's VBSP conditions run on
 * its first instance, with the variable's fixup set to the value and the
 * others to their defaults (see vbspEvaluator.js)
 * @returns {{property: string, defaultValue: string, values: Array<{value: string, file: string|null, overlay: boolean, uncertain: boolean}>}}
 *   file: the item's instance, or when its conditions remove it, the first
 *   one they add on top (overlay: true; some items' own instance is a dummy
 *   their conditions swap for others). null: none. uncertain: tests BeePEE
 *   can't tell decide it.
 */
function variableValueInstances(item, variableName) {
    const normalize = (name) => String(name).replace(/[\s_]/g, "").toLowerCase()
    const editorItems = item.getEditorItems()
    const properties = editorItems.Item?.Properties ?? {}
    const property = Object.keys(properties).find(
        (key) =>
            normalize(key) === normalize(variableName) ||
            normalize(item.getDisplayNameForVariable(key)) ===
                normalize(variableName),
    )
    if (!property) {
        throw new Error(`"${item.name}" has no ${variableName} property`)
    }
    const count =
        VALUE_COUNTS[property] ??
        (item.getVariableType(property) === "boolean" ? 2 : 0)
    if (!count) {
        throw new Error(`BeePEE doesn't know the values of ${variableName}`)
    }

    // The fixups the editor gives the instance: each property's default
    const fixups = { connectioncount: "0" }
    for (const [key, value] of Object.entries(properties)) {
        fixups[item.getFixupNameForVariable(key)] = String(
            value?.DefaultValue ?? "",
        )
    }
    const fixup = item.getFixupNameForVariable(property)
    // AutoDrop's and AutoRespawn's fixups ($disable_...) are the other way
    // round on droppers
    const itemClass = String(editorItems.Item?.ItemClass ?? "").toLowerCase()
    const inverted =
        ["AutoDrop", "AutoRespawn"].includes(property) &&
        itemClass === "itemcubedropper"

    const instances = Object.fromEntries(
        Object.entries(item.instances ?? {})
            .filter(([, instance]) => instance?.Name && !instance._toRemove)
            .map(([key, instance]) => [key, instance.Name]),
    )
    // Files as the item names them
    const sameFile = (a, b) =>
        a.replace(/\\/g, "/").toLowerCase() ===
        b.replace(/\\/g, "/").toLowerCase()
    const named = (file) =>
        file === null
            ? null
            : (Object.values(instances).find((name) => sameFile(name, file)) ??
              file)

    const first =
        instances["0"] ??
        instances[
            Object.keys(instances)
                .filter((key) => /^\d+$/.test(key))
                .sort((a, b) => a - b)[0]
        ] ??
        null
    if (!first) throw new Error(`"${item.name}" has no instances`)
    const text = item.readVbspText()?.text ?? ""

    const values = []
    for (let n = 0; n < count; n++) {
        const { file, overlays, uncertain } = runConditions({
            text,
            itemId: item.id,
            instances,
            file: first,
            fixups: { ...fixups, [fixup]: String(inverted ? 1 - n : n) },
        })
        const overlay = file === null && overlays.length > 0
        values.push({
            value: String(n),
            file: named(overlay ? overlays[0] : file),
            overlay,
            uncertain,
        })
    }
    return {
        property,
        defaultValue: String(properties[property]?.DefaultValue ?? "0"),
        values,
    }
}

/**
 * Convert OBJ file to 3DS format (see objTo3ds.js)
 * @param {string} objPath - Path to the source OBJ file
 * @param {string} outputPath - Path where 3DS should be saved
 * @param {number} scale - Scale factor for collision model (default: 0.9 for smaller collision)
 * @param {number} roll - Roll rotation in degrees around X-axis (default: 90)
 * @param {number} pitch - Pitch rotation in degrees around Y-axis (default: 0)
 * @param {number} yaw - Yaw rotation in degrees around Z-axis (default: 0)
 * @returns {Promise<string>} - Path to the created 3DS file
 */
async function convertObjTo3DS(
    objPath,
    outputPath,
    scale = 0.9,
    roll = 90,
    pitch = 0,
    yaw = 0,
) {
    if (!objPath || !fs.existsSync(objPath)) {
        throw new Error(`OBJ file not found: ${objPath}`)
    }

    // Ensure output directory exists (with retry for EPERM errors)
    await mkdirWithRetry(path.dirname(outputPath))

    try {
        await convertObjFileTo3ds(objPath, outputPath, {
            scale,
            roll,
            pitch,
            yaw,
        })
        return outputPath
    } catch (error) {
        throw new Error(`3DS conversion failed: ${error.message}`)
    }
}

/**
 * Copy 3DS collision model to package resources
 * @param {string} threeDSPath - Path to the source 3DS file
 * @param {string} packagePath - Root path of the package
 * @param {string} folderName - Folder name (matches MDL folder structure)
 * @param {string} itemName - Name of the item (for filename)
 * @returns {Promise<Object>} - Object with copied file info and relative path
 */
async function copy3DSToPackage(
    threeDSPath,
    packagePath,
    folderName,
    itemName,
    useStaging = false,
) {
    if (!threeDSPath || !fs.existsSync(threeDSPath)) {
        throw new Error(`3DS file not found: ${threeDSPath}`)
    }

    // STAGING MODE: Copy to .bpee/models/puzzlemaker instead of resources/models/puzzlemaker
    const baseDir = useStaging ? ".bpee" : "resources"
    const targetDir = path.join(
        packagePath,
        baseDir,
        "models",
        "puzzlemaker",
        "selection_bpee",
        folderName,
    )

    // Ensure target directory exists (with retry for EPERM errors)
    await mkdirWithRetry(targetDir)

    // Copy the 3DS file with the correct name
    const fileName = `${itemName}.3ds`
    const targetPath = path.join(targetDir, fileName)

    fs.copyFileSync(threeDSPath, targetPath)

    // Return the relative path for editoritems
    // Path should be relative to resources/models/
    // This creates the path that Portal 2 expects: puzzlemaker/selection_bpee/{folderName}/{itemName}.3ds
    const relativeModelPath = `puzzlemaker/selection_bpee/${folderName}/${fileName}`

    return {
        targetPath,
        relativeModelPath,
        targetDir,
    }
}

module.exports = {
    getStudioMDLPath,
    generateQCFile,
    convertObjToMDL,
    convertMaterialsToPackage,
    editorVmt,
    copyMDLToPackage,
    convertAndInstallMDL,
    variableValueInstances,
    convertObjTo3DS,
    copy3DSToPackage,
}

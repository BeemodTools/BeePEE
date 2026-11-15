const js = require("@eslint/js")
const globals = require("globals")
const reactHooks = require("eslint-plugin-react-hooks")
const reactRefresh = require("eslint-plugin-react-refresh")
const prettier = require("eslint-plugin-prettier")
const prettierConfig = require("eslint-config-prettier")

const files = ["**/*.{js,jsx,cjs,mjs}"]

// ESLint 9 doesn't count <Foo /> as a use of Foo, so mark JSX tag names as
// used, the way eslint-plugin-react's jsx-uses-vars does
const jsxUsesVars = {
    meta: { schema: [] },
    create(context) {
        return {
            JSXOpeningElement(node) {
                let { name } = node
                // <div> is a tag, not a variable
                if (name.type === "JSXIdentifier" && /^[a-z]/.test(name.name))
                    return
                while (name.type === "JSXMemberExpression") name = name.object
                if (name.type === "JSXIdentifier")
                    context.sourceCode.markVariableAsUsed(name.name, node)
            },
        }
    },
}

module.exports = [
    {
        // ESLint doesn't read .gitignore. design-sync's templates are generated.
        ignores: [
            "dist/**",
            "release/**",
            "packages/**",
            ".design-sync/templates/**",
        ],
    },
    ...[
        js.configs.recommended,
        reactHooks.configs["recommended-latest"],
        reactRefresh.configs.vite,
        prettierConfig,
    ].map((config) => ({ ...config, files })),
    {
        files,
        plugins: {
            prettier,
            local: { rules: { "jsx-uses-vars": jsxUsesVars } },
        },
        languageOptions: {
            ecmaVersion: "latest",
            parserOptions: { ecmaFeatures: { jsx: true } },
        },
        rules: {
            "local/jsx-uses-vars": "error",
            // core.autocrlf checks files out with CRLF; Git stores LF either way
            "prettier/prettier": ["error", { endOfLine: "auto" }],
        },
    },
    {
        // An 850,000-character line of asset names: Prettier's check would
        // spend over ten minutes diffing it
        files: ["backend/utils/baseAssets.js"],
        rules: { "prettier/prettier": "off" },
    },
    {
        files: ["src/**", ".design-sync/**"],
        languageOptions: { globals: globals.browser },
    },
    {
        // The Electron main process, build scripts and tool configs run in Node
        files: ["backend/**", "scripts/**", "*.{js,cjs,mjs}"],
        languageOptions: { globals: globals.node },
    },
    {
        files: ["**/__tests__/**"],
        languageOptions: { globals: globals.jest },
    },
]
